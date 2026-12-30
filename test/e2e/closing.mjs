// Closes and opens the browser again, many times: node test/e2e/closing.mjs [times]
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assert, launch, summary, test, wait, web } from './kit.mjs';
const times = Number(process.argv[2] ?? 6), data = mkdtempSync(path.join(tmpdir(), 'manwe-close-')), w = await web({ '/': '<title>Uno</title><h1>Uno</h1><input>', '/dos': '<title>Dos</title><h1>Dos</h1>' }), took = [];
await test(`it closes soon and opens again, ${times} times`, async () => {
  for (let i = 0; i < times; i++) {
    const b = await launch({ data }), p = b.app.process(); let gone = 0; p.once('exit', () => { gone = Date.now(); });
    await b.open(w.at('uno.test')); await b.call('tab:new'); await b.open(w.at('dos.test', '/dos')); await b.call('tab:new', { secret: true }); await b.open(w.at('uno.test')); if (i % 2) await b.call('snap');
    const at = Date.now(); void b.app.evaluate(({ dialog, app, BrowserWindow }, how) => { dialog.showMessageBoxSync = () => 0; if (how) app.quit(); else BrowserWindow.getAllWindows()[0].close(); }, i % 3).catch(() => {});
    while (!gone && Date.now() - at < 12000) await wait(20);
    took.push(gone ? gone - at : Infinity); if (!gone) { p.kill('SIGKILL'); await wait(1500); }
  }
  console.log(`  took ${took.join(' ')} ms`); assert.ok(Math.max(...took) < 5000, 'one was slow');
});
await test('something stuck does not keep it half closed', async () => {
  const b = await launch({ data }), p = b.app.process(); let gone = 0; p.once('exit', () => { gone = Date.now(); }); const at = Date.now();
  void b.app.evaluate(({ app, BrowserWindow }) => { app.on('will-quit', e => { e.preventDefault(); }); if (process.platform === 'win32') BrowserWindow.getAllWindows()[0].on('close', () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20000); }); BrowserWindow.getAllWindows()[0].close(); }).catch(() => {});
  while (!gone && Date.now() - at < 12000) await wait(20);
  if (!gone) p.kill('SIGKILL'); assert.ok(gone && gone - at < 6000, `${gone - at} ms`);
  let c = await launch({ data }); assert.ok((await c.shape()).tabs.length);
  // The cookies of the last second are still there.
  let page = await c.open(w.at('uno.test')); await page.evaluate(() => { document.cookie = 'visto=si; max-age=9999'; localStorage.setItem('x', '1'); }); await c.close();
  c = await launch({ data }); page = await c.open(w.at('uno.test')); assert.deepEqual(await page.evaluate(() => [document.cookie, localStorage.getItem('x')]), ['visto=si', '1']); await c.close();
});
summary('Closing'); w.close(); await wait(300); rmSync(data, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); process.exit();
