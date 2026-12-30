// Checks an installed or unpacked browser: node test/e2e/packaged.mjs <path to the program>
// The released program refuses the Node inspector, so it is driven through Chromium's own port instead.
import { spawn } from 'node:child_process';
import { mkdirSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { assert, summary, test, until, wait, web } from './kit.mjs';
const exe = process.argv[2], port = await new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); }), data = mkdtempSync(path.join(tmpdir(), 'manwe-pack-'));
if (process.env.MANWE_SPEECH) { const d = path.join(data, 'speech/canary-180m'); mkdirSync(d, { recursive: true }); for (const f of ['encoder.onnx', 'decoder.onnx', 'tokens.txt']) copyFileSync(path.join(process.env.MANWE_SPEECH, f), path.join(d, f)); }
const w = await web({ '/': '<title>Hola</title><h1>Hola</h1><script src="https://www.google-analytics.com/analytics.js"></script>' });
const child = spawn(path.resolve(exe), [`--remote-debugging-port=${port}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], { env: { ...process.env, MANWE_DATA: data, MANWE_API: 'http://127.0.0.1:9' }, stdio: 'ignore' });
const browser = await until(() => chromium.connectOverCDP(`http://127.0.0.1:${port}`), 'the start', 60000);
try {
  const find = u => browser.contexts().flatMap(c => c.pages()).find(p => p.url().startsWith(u)), ui = await until(() => find('manwe://app/'), 'the window', 30000), errors = []; ui.on('pageerror', e => errors.push(String(e)));
  const call = async (n, ...a) => { const r = await ui.evaluate(([x, y]) => window.manwe.call(x, ...y), [n, a]); if (r.e !== undefined) throw new Error(r.e); return r.v; };
  await ui.locator('.tab').first().waitFor({ timeout: 30000 });
  await test('it opens, and it is the packaged one', async () => { assert.equal((await call('boot')).packaged, true); assert.equal(await ui.evaluate(async () => (await document.fonts.load('14px "IBM Plex Sans"')).length > 0), true); });
  await test('the real block lists arrive', async () => { await until(async () => (await call('boot')).ads.ready, 'the lists', 60000); });
  await test('a page opens and its tracker is stopped', async () => { await call('tab:go', `http://localhost:${w.port}/`); await until(async () => { const t = (await call('boot')).shape.tabs[0]; return t.title === 'Hola' && t.blocked === 1; }, 'the page'); });
  await test('the switches for tests do nothing in it', async () => { await call('claude:key', 'sk-ant-prueba').then(() => { throw new Error('accepted'); }, e => { assert.doesNotMatch(e.message, /accepted/); }); });
  if (process.env.MANWE_SPEECH) await test('the speech recognition starts', async () => { await call('call:start', 'prueba'); assert.equal((await call('boot')).call.on, true); await call('call:stop'); });
  assert.deepEqual(errors, []); await call('quit').catch(() => {}); await until(() => child.exitCode !== null, 'the end', 15000); summary('Packaged');
} finally { await wait(200); if (child.exitCode === null) child.kill('SIGKILL'); w.close(); void browser.close().catch(() => {}); await wait(500); rmSync(data, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); }
process.exit();
