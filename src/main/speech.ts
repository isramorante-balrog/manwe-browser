import { app, net, utilityProcess, type UtilityProcess } from 'electron';
import { once } from 'node:events';
import { createWriteStream, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { SpeechLang, SpeechState } from '../shared/types.ts';

/** Canary 180M Flash by NVIDIA (CC BY 4.0), converted by the sherpa-onnx project. It is downloaded once, when the person asks for it. */
const MODEL = { size: 153692328, sum: '7a38ed8b13f014ad632b09ff8d22e0c6f1359dd046af9235d281dfae841b9ab9', files: { 'encoder.int8.onnx': 'encoder.onnx', 'decoder.int8.onnx': 'decoder.onnx', 'tokens.txt': 'tokens.txt' } };
const URL_ = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8.tar.bz2';

class Worker {
  private child: UtilityProcess; private seq = 0; dead = false;
  private waiting = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>();
  constructor(progress?: (v: number) => void) {
    this.child = utilityProcess.fork(path.join(import.meta.dirname, 'speech.cjs'), [], { serviceName: 'Manwe speech' });
    this.child.on('message', (m: { id?: number; result?: unknown; error?: string; event?: string; progress?: number }) => {
      if (m.event) { progress?.(m.progress!); return; }
      const w = this.waiting.get(m.id!); this.waiting.delete(m.id!);
      if (m.error) w?.no(new Error(m.error)); else w?.ok(m.result);
    });
    this.child.on('exit', () => { this.dead = true; for (const w of this.waiting.values()) w.no(new Error('SPEECH')); this.waiting.clear(); });
  }
  call<T>(op: string, ...args: unknown[]): Promise<T> { if (this.dead) return Promise.reject(new Error('SPEECH')); return new Promise<T>((ok, no) => { const id = ++this.seq; this.waiting.set(id, { ok: ok as (v: unknown) => void, no }); this.child.postMessage({ id, op, args }); }); }
  stop(): void { this.dead = true; this.child.kill(); }
}

/** Turns speech into text on this computer. No sound leaves it. */
export class Speech {
  private at: Pick<SpeechState, 'stage' | 'progress' | 'error'> = {}; private ctl?: AbortController; private worker?: Worker; private lang?: SpeechLang; private loading?: Promise<unknown>;
  private home = path.join(app.getPath('userData'), 'speech'); private dir: string;
  constructor(private changed: (s: SpeechState) => void, dir?: string, private url = URL_) { this.dir = dir ?? path.join(this.home, 'canary-180m'); }
  get state(): SpeechState { return { ready: Object.values(MODEL.files).every(f => existsSync(path.join(this.dir, f))), size: MODEL.size, ...this.at }; }
  private tell(s: Speech['at']): void { this.at = s; this.changed(this.state); }
  async download(): Promise<void> {
    if (this.ctl || this.state.ready) return;
    const ctl = this.ctl = new AbortController(), file = path.join(this.home, 'model.part'); let un: Worker | undefined;
    try {
      this.tell({ stage: 'download', progress: 0 });
      mkdirSync(this.home, { recursive: true });
      const r = await net.fetch(this.url, { signal: ctl.signal });
      if (!r.ok || !r.body) throw new Error(`GitHub ${r.status}`);
      const out = createWriteStream(file); let broken: Error | undefined, done = 0, told = 0;
      out.on('error', e => { broken = e; ctl.abort(); });
      for await (const d of r.body as unknown as AsyncIterable<Uint8Array>) {
        if (broken) throw broken;
        done += d.length;
        if (done > MODEL.size) throw new Error('DAMAGED');
        if (!out.write(d)) await once(out, 'drain');
        if (done - told > MODEL.size / 200) { told = done; this.tell({ stage: 'download', progress: done / MODEL.size }); }
      }
      await new Promise<void>((ok, no) => { out.on('error', no); out.end(() => { ok(); }); });
      this.tell({ stage: 'unpack', progress: 0 });
      un = new Worker(progress => { this.tell({ stage: 'unpack', progress }); });
      ctl.signal.addEventListener('abort', () => un?.stop());
      await un.call('unpack', file, MODEL.sum, MODEL.size, MODEL.files, this.dir);
      this.tell({});
    } catch (e) { this.tell(ctl.signal.aborted ? {} : { error: String((e as Error).message) }); }
    finally { un?.stop(); this.ctl = undefined; rmSync(file, { force: true }); }
  }
  cancel(): void { this.ctl?.abort(); }
  forget(): void { this.close(); rmSync(this.dir, { recursive: true, force: true }); this.tell({}); }
  async open(lang: SpeechLang): Promise<void> {
    if (this.worker && !this.worker.dead && this.lang === lang) { await this.loading; return; }
    this.close(); if (!this.state.ready) throw new Error('NO_SPEECH');
    const w = this.worker = new Worker(); this.lang = lang; this.loading = w.call('load', this.dir, lang, lang);
    try { await this.loading; } catch (e) { w.stop(); throw e; }
  }
  text(pcm: Float32Array): Promise<string> { return this.worker ? this.worker.call<string>('text', pcm) : Promise.reject(new Error('SPEECH')); }
  close(): void { this.worker?.stop(); this.worker = undefined; }
}
