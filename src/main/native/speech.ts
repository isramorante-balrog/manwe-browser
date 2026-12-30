// Recognizes speech on this computer. It runs in its own process: the model needs half a gigabyte, returned as soon as it ends.
import { createHash } from 'node:crypto';
import { closeSync, createReadStream, mkdirSync, openSync, renameSync, rmSync, writeSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import unbzip2 from 'unbzip2-stream';
import type { OfflineRecognizer } from 'sherpa-onnx';

let recognizer: OfflineRecognizer | null = null;
const port = process.parentPort;
const ops: Record<string, (...a: never[]) => unknown> = {
  /** Checks the downloaded file and takes out only the parts of the model. */
  unpack: async (file: string, sum: string, size: number, want: Record<string, string>, dir: string) => {
    const hash = createHash('sha256'), tmp = `${dir}.part`;
    rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
    let read = 0, told = 0, left = 0, pad = 0, fd: number | null = null, head = Buffer.alloc(0);
    const source = createReadStream(file).on('data', d => {
      hash.update(d); read += d.length;
      if (read - told > size / 100) { told = read; port.postMessage({ event: 'unpack', progress: read / size }); }
    });
    // The unpacker is an old kind of stream: the wrapper gives it a modern reader, with its errors.
    const tar = new Readable().wrap(source.pipe(unbzip2())); source.on('error', e => tar.destroy(e));
    try {
      for await (const part of tar as unknown as AsyncIterable<Buffer>) {
        let at = 0;
        while (at < part.length) {
          if (left) { const n = Math.min(left, part.length - at); if (fd !== null) writeSync(fd, part, at, n); left -= n; at += n; if (!left && fd !== null) { closeSync(fd); fd = null; } continue; }
          if (pad) { const n = Math.min(pad, part.length - at); pad -= n; at += n; continue; }
          const n = Math.min(512 - head.length, part.length - at);
          head = Buffer.concat([head, part.subarray(at, at + n)]); at += n;
          if (head.length < 512) continue;
          const name = path.posix.basename(head.toString('utf8', 0, 100).replace(/\0.*$/s, ''));
          left = head[0] ? parseInt(head.toString('latin1', 124, 136), 8) || 0 : 0; pad = (512 - left % 512) % 512;
          if (left && Object.hasOwn(want, name)) fd = openSync(path.join(tmp, want[name]!), 'w');
          head = Buffer.alloc(0);
        }
      }
      if (hash.digest('hex') !== sum) throw new Error('DAMAGED');
      rmSync(dir, { recursive: true, force: true }); renameSync(tmp, dir);
    } finally { if (fd !== null) closeSync(fd); rmSync(tmp, { recursive: true, force: true }); }
  },
  load: async (dir: string, from: string, to: string) => {
    const { createOfflineRecognizer } = await import('sherpa-onnx');
    recognizer = createOfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { canary: { encoder: path.join(dir, 'encoder.onnx'), decoder: path.join(dir, 'decoder.onnx'), srcLang: from, tgtLang: to, usePnc: 1 }, tokens: path.join(dir, 'tokens.txt'), numThreads: 1, provider: 'cpu', debug: 0 } });
  },
  text: (pcm: Float32Array) => {
    const s = recognizer!.createStream();
    try { s.acceptWaveform(16000, pcm); recognizer!.decode(s); return recognizer!.getResult(s).text.trim(); } finally { s.free(); }
  },
};
port.on('message', ({ data }: { data: { id: number; op: string; args: unknown[] } }) => {
  void (async () => {
    try { port.postMessage({ id: data.id, result: await ops[data.op]!(...data.args as never[]) }); }
    catch (e) { port.postMessage({ id: data.id, error: String((e as Error)?.message ?? e) }); }
  })();
});
