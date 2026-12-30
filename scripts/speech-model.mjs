// Brings the speech model for the tests: node scripts/speech-model.mjs <folder>. The browser downloads it by itself.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const to = path.resolve(process.argv[2] ?? 'speech'), name = 'sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8', files = { 'encoder.int8.onnx': 'encoder.onnx', 'decoder.int8.onnx': 'decoder.onnx', 'tokens.txt': 'tokens.txt', 'test_wavs/en.wav': 'en.wav' };
if (Object.values(files).every(f => existsSync(path.join(to, f)))) process.exit(0);
const r = await fetch(`https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${name}.tar.bz2`); if (!r.ok) throw new Error(`GitHub ${r.status}`);
const data = Buffer.from(await r.arrayBuffer()); if (createHash('sha256').update(data).digest('hex') !== '7a38ed8b13f014ad632b09ff8d22e0c6f1359dd046af9235d281dfae841b9ab9') throw new Error('The file is not the expected one');
const tmp = mkdtempSync(path.join(tmpdir(), 'model-')); writeFileSync(path.join(tmp, 'm.tar.bz2'), data); execFileSync('tar', ['-xjf', 'm.tar.bz2'], { cwd: tmp, stdio: 'inherit' });
mkdirSync(to, { recursive: true }); for (const [a, b] of Object.entries(files)) copyFileSync(path.join(tmp, name, a), path.join(to, b));
