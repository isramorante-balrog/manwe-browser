// What the tests that drive the real browser share: a small web on this computer and the browser itself.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

export const root = path.resolve(import.meta.dirname, '../..');
export const wait = ms => new Promise(ok => setTimeout(ok, ms));
export async function until(f, what, ms = 15000) { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await f(); if (last) return last; } catch (e) { last = e; } await wait(80); } throw new Error(`Never happened: ${what}. Last: ${last instanceof Error ? last.message : JSON.stringify(last)}`); }

/** pages: path or host/path → html, or (req, res, url) => void. */
export async function web(pages) {
  const hits = [], server = createServer((q, r) => {
    const host = (q.headers.host ?? '').replace(/:\d+$/, ''), u = new URL(q.url, `http://${host}`); hits.push(`${host}${u.pathname}${u.search}`);
    const p = pages[`${host}${u.pathname}`] ?? pages[u.pathname];
    if (typeof p === 'function') p(q, r, u); else if (p === undefined) { r.writeHead(404); r.end('no'); } else { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(p); }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const port = server.address().port;
  return { port, hits, at: (host, p = '/') => `http://${host}:${port}${p}`, close: () => { server.closeAllConnections(); server.close(); } };
}

export async function launch({ env = {}, args = [], data, exe, size } = {}) {
  const dir = data ?? mkdtempSync(path.join(tmpdir(), 'manwe-')), downloads = path.join(dir, 'down'); mkdirSync(downloads, { recursive: true });
  const app = await _electron.launch({ executablePath: exe, args: [...(exe ? [] : [root]), ...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--host-resolver-rules=MAP *.test 127.0.0.1', '--lang=es', ...args], env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_proxy$/i.test(k))), LC_ALL: 'C.UTF-8', LANGUAGE: 'es', MANWE_DATA: dir, MANWE_DOWNLOADS: downloads, MANWE_RULES: '', MANWE_SUGGEST: 'http://nada.test:1/', ...env } });
  const log = []; app.process().stderr.on('data', d => log.push(String(d))); app.process().stdout.on('data', d => log.push(String(d)));
  const ui = await until(() => app.windows().find(w => w.url().startsWith('manwe://app/')), 'the window', 20000).catch(e => { app.process().kill('SIGKILL'); throw new Error(`${e.message}\n${log.join('').slice(-3000)}`); });
  const errors = []; ui.on('pageerror', e => errors.push(String(e))); ui.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await ui.locator('.tabs').waitFor(); await ui.locator('.tab').first().waitFor({ timeout: 20000 });
  app.context().setDefaultTimeout(8000);
  if (size) await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].setContentSize(s[0], s[1]), size);
  const call = async (name, ...a) => { const r = await ui.evaluate(([n, x]) => window.manwe.call(n, ...x), [name, a]); if (r.e !== undefined) throw new Error(r.e); return r.v; };
  const boot = () => call('boot'), shape = async () => (await boot()).shape;
  /** The page of a tab, for the test to look inside. */
  const page = url => until(() => app.windows().find(w => w.url().includes(url)), `a page with ${url}`);
  const open = async url => { await call('tab:go', url); await until(async () => { const s = await shape(), t = s.tabs.find(x => x.id === s.active); return t.url.startsWith(url) && !t.loading; }, `open ${url}`); return page(url); };
  const close = async () => { const p = app.process(); if (p.exitCode !== null || p.signalCode) return; const over = new Promise(ok => { p.once('exit', ok); });
    void app.evaluate(({ dialog, app: a }) => { dialog.showMessageBoxSync = () => 0; a.quit(); }).catch(() => {}); await Promise.race([over, wait(8000)]);
    if (p.exitCode === null) {
      // What was still open tells why.
      const left = await Promise.race([app.evaluate(({ BrowserWindow, webContents }) => ({ windows: BrowserWindow.getAllWindows().length, pages: webContents.getAllWebContents().map(c => `${c.getType()} ${c.getURL()} ${c.isLoading()}`) })).catch(String), wait(2000)]);
      console.error(`  SLOW to close: ${JSON.stringify(left) ?? 'no answer'}\n${log.join('').slice(-1500)}`); process.exitCode = 1; p.kill('SIGKILL'); await Promise.race([over, wait(3000)]);
    }
    if (!data) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
  return { app, ui, call, boot, shape, page, open, close, dir, downloads, log, errors };
}
let n = 0;
/** ONLY=word runs the tests whose name has it. Those marked always prepare the others. */
export async function test(name, f, always = false) { if (process.env.ONLY && !always && !new RegExp(process.env.ONLY).test(name)) return; try { await f(); n++; console.log(`  ok ${name}`); } catch (e) { console.error(`  FAILED ${name}\n${e?.stack ?? e}`); process.exitCode = 1; if (always) throw e; } }
export const summary = what => { console.log(`${what}: ${n} passed`); };
export { assert };
