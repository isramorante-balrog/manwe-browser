// The browser itself: pages, ads, tabs, downloads, permissions, privacy.
import { readFileSync } from 'node:fs';
import { createServer as https } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assert, launch, summary, test, until, wait, web } from './kit.mjs';

const w = await web({
  '/': '<title>Hola</title><h1>Hola mundo</h1><p>palabra palabra</p><textarea id=t></textarea><input id=a><a id=dos href="/dos">dos</a><a id=nueva href="/dos" target=_blank>nueva</a>',
  '/dos': '<title>Dos</title><p>dos</p>',
  'ads.test/ad.js': (_q, r) => { r.end('window.ad=1'); }, 'ads.test/pixel': (_q, r) => { r.writeHead(200, { 'access-control-allow-origin': '*' }); r.end('x'); },
  '/file': (_q, r) => { r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename*=UTF-8\'\'datos%20%C3%B1.csv' }); r.end('a,b\n1,2\n'); },
  '/secreto': (q, r) => { if (q.headers.authorization === `Basic ${Buffer.from('ana:clave').toString('base64')}`) { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>Dentro</title>'); } else { r.writeHead(401, { 'www-authenticate': 'Basic realm="Oficina"' }); r.end(); } },
  '/cookie': (q, r) => { r.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'yo=1; Max-Age=9999' }); r.end(`<title>${q.headers.cookie ? 'conocido' : 'nuevo'}</title>`); },
  '/popup': '<title>Entrar</title><script>opener.postMessage("token-1","*");setTimeout(()=>close(),200)</script>',
  '/login': '<title>Login</title><button id=b onclick="window.open(\'/popup\',\'x\',\'width=400,height=300\')">Entrar</button><script>onmessage=e=>{document.title="recibido "+e.data}</script>',
  '/paste': '<title>Pegar</title><div id=z contenteditable>x</div><script>z.onpaste=e=>{document.title=[...e.clipboardData.files].map(f=>f.type).join()+"|"+e.clipboardData.getData("text")}</script>',
});
const fix = f => (q, r, u) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(f.replaceAll('PORT', w.port)); void q; void u; };
const pages = { ads: fix('<title>Anuncios</title><div class=publi id=p1>Compra ya</div><div id=ok>contenido</div><script src="http://ads.test:PORT/ad.js"></script><script>fetch("http://ads.test:PORT/pixel").catch(()=>{document.title="limpio"})</script><script>setTimeout(()=>{const d=document.createElement("div");d.className="tardio-ad";d.id="p2";d.textContent="tarde";document.body.append(d)},300)</script>') };
const w2 = await web({ '/ads': pages.ads });
const data = mkdtempSync(path.join(tmpdir(), 'manwe-'));
let b = await launch({ data, env: { MANWE_RULES: '||ads.test^\n##.publi\n##.tardio-ad\n' } });
const now = async () => { const s = await b.shape(); return s.tabs.find(t => t.id === s.active); };
try {
  await test('an address opens and a phrase goes to Google', async () => {
    const box = b.ui.locator('#address'); await box.click(); await box.fill(`uno.test:${w.port}/dos`); await box.press('Enter');
    await until(async () => (await now()).title === 'Dos', 'the page'); assert.equal((await now()).url, w.at('uno.test', '/dos'));
    await b.app.evaluate(({ session }) => { session.fromPartition('persist:web').protocol.handle('https', q => new Response(`<title>G ${new URL(q.url).host}${new URL(q.url).pathname} ${new URL(q.url).searchParams.get('q')}</title>`, { headers: { 'content-type': 'text/html' } })); });
    await box.click(); await box.fill('clima en cdmx'); await box.press('Enter'); await until(async () => (await now()).title === 'G www.google.com/search clima en cdmx', 'Google');
    await b.app.evaluate(({ session }) => { session.fromPartition('persist:web').protocol.unhandle('https'); });
    await b.call('tab:back'); await until(async () => (await now()).title === 'Dos', 'back');
  });
  await test('ads are stopped and hidden, also those that come late, and a site can be paused', async () => {
    const p = await b.open(w2.at('uno.test', '/ads')); await until(async () => (await now()).title === 'limpio', 'the blocked request');
    assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('p1')).display), 'none'); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('ok')).display), 'block'); assert.equal(await p.evaluate(() => window.ad), undefined);
    await until(() => p.evaluate(() => { const e = document.getElementById('p2'); return e && getComputedStyle(e).display === 'none'; }), 'the late ad'); assert.equal((await now()).blocked, 2);
    await b.call('ads:pause'); await until(() => p.evaluate(() => window.ad === 1 && getComputedStyle(document.getElementById('p1')).display === 'block'), 'the paused site'); await b.call('ads:pause');
  });
  await test('new tabs, small windows that answer to their page, and closing', async () => {
    const p = await b.open(w.at('uno.test')); await p.click('#nueva'); await until(async () => (await now()).title === 'Dos', 'the new tab'); const n = (await b.shape()).tabs.length;
    await b.call('tab:close', (await now()).id); await until(async () => (await b.shape()).tabs.length === n - 1, 'the close'); assert.equal((await now()).title, 'Hola');
    await b.call('tab:reopen'); await until(async () => (await now()).title === 'Dos', 'the reopened tab'); await b.call('tab:close', (await now()).id);
    const l = await b.open(w.at('uno.test', '/login')); await l.click('#b'); await until(async () => (await now()).title === 'recibido token-1', 'the sign-in window');
  });
  await test('downloads keep their name and do not overwrite', async () => {
    await b.open(w.at('uno.test')); const p = await b.page('uno.test');
    for (let i = 1; i < 3; i++) { await p.evaluate(() => { location.href = '/file'; }); await until(async () => (await b.boot()).downloads.filter(d => d.state === 'done').length === i, 'the download'); }
    assert.deepEqual((await b.boot()).downloads.map(d => d.name).sort(), ['datos ñ (1).csv', 'datos ñ.csv']); assert.equal(readFileSync(path.join(b.downloads, 'datos ñ.csv'), 'utf8'), 'a,b\n1,2\n'); assert.equal(readFileSync(path.join(b.downloads, 'datos ñ (1).csv'), 'utf8'), 'a,b\n1,2\n');
  });
  await test('text and pictures are pasted into a page, and code goes where the cursor is', async () => {
    const p = await b.open(w.at('uno.test', '/paste')); await p.click('#z');
    const paste = () => b.app.evaluate(({ webContents }, u) => { webContents.getAllWebContents().find(x => x.getURL() === u).paste(); }, w.at('uno.test', '/paste'));
    await b.app.evaluate(async ({ clipboard }) => { await clipboard.writeText('líneas\ncon ñ'); }); await paste(); await until(async () => (await now()).title.startsWith('|líneas'), 'the text');
    await b.app.evaluate(async ({ clipboard, ClipboardItem }) => { await clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }) })]); }); await paste(); await until(async () => (await now()).title.startsWith('image/png'), 'the picture');
    const q = await b.open(w.at('uno.test')); await q.click('#t'); await b.call('insert', 'const a = 1;\n  b();'); assert.equal(await q.inputValue('#t'), 'const a = 1;\n  b();');
    await q.evaluate(() => { document.activeElement.blur(); }); await assert.rejects(b.call('insert', 'x'), /NO_FIELD/);
  });
  await test('sites ask for permission and the answer is remembered', async () => {
    const p = await b.open(w.at('localhost')); assert.equal(await p.evaluate(() => Notification.permission), 'default'); assert.equal(await p.evaluate(async () => (await navigator.permissions.query({ name: 'geolocation' })).state), 'prompt');
    void p.evaluate(() => { void Notification.requestPermission().then(r => { document.title = r; }); }); await b.ui.locator('.bar.ask').getByRole('button', { name: 'Permitir' }).click(); await until(async () => (await now()).title === 'granted', 'the yes');
    await b.call('tab:reload'); await until(() => p.evaluate(() => Notification.permission === 'granted'), 'the memory');
    void p.evaluate(() => { navigator.geolocation.getCurrentPosition(() => {}, e => { document.title = `no ${e.code}`; }); }); await b.ui.locator('.bar.ask').getByRole('button', { name: 'Bloquear' }).click(); await until(async () => (await now()).title === 'no 1', 'the no');
  });
  await test('a server with a password asks for it', async () => {
    void b.call('tab:go', w.at('uno.test', '/secreto')); const f = b.ui.locator('form.bar.ask'); await f.getByLabel('Usuario').fill('ana'); await f.getByLabel('Contraseña').fill('clave'); await f.getByRole('button', { name: 'Entrar' }).click(); await until(async () => (await now()).title === 'Dentro', 'the page');
  });
  await test('a page without a valid certificate waits for the person', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'cert-')); execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'k'), '-out', path.join(dir, 'c'), '-days', '2', '-subj', '/CN=otro'], { stdio: 'ignore' });
    const s = https({ key: readFileSync(path.join(dir, 'k')), cert: readFileSync(path.join(dir, 'c')) }, (_q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Cifrado</title>'); }); await new Promise(ok => s.listen(0, '127.0.0.1', ok));
    try { await b.call('tab:go', `https://segura.test:${s.address().port}/`); await b.ui.getByRole('button', { name: 'Continuar de todos modos' }).click(); await until(async () => (await now()).title === 'Cifrado', 'the page'); } finally { s.closeAllConnections(); s.close(); rmSync(dir, { recursive: true, force: true }); }
  });
  await test('a site that does not exist says so', async () => { await b.call('tab:go', 'http://uno.test:9/'); await b.ui.locator('.failed').waitFor(); });
  await test('private tabs share nothing and leave no trace', async () => {
    await b.open(w.at('uno.test', '/cookie')); await b.call('tab:reload'); await until(async () => (await now()).title === 'conocido', 'the cookie');
    await b.call('tab:new', { secret: true }); await b.open(w.at('uno.test', '/cookie')); assert.equal((await now()).title, 'nuevo'); await b.open(w.at('oculto.test', '/dos')); await b.call('tab:close', (await now()).id);
    assert.equal((await b.call('history:list', 'oculto')).length, 0); assert.ok((await b.call('history:list', 'uno.test')).length > 3);
  });
  await test('find, zoom and bookmarks', async () => {
    await b.open(w.at('uno.test')); await b.app.evaluate(({ Menu }) => { Menu.getApplicationMenu().items.flatMap(i => i.submenu.items).find(i => i.accelerator === 'CmdOrCtrl+F').click(); });
    const f = b.ui.locator('.bar.find input'); await f.fill('palabra'); await b.ui.getByText('1 / 2').waitFor(); await f.press('Enter'); await b.ui.getByText('2 / 2').waitFor(); await f.press('Escape');
    await b.call('tab:zoom', 1); assert.equal((await now()).zoom, 1.1); await b.call('tab:zoom', 0); await b.call('mark:toggle'); assert.equal((await b.boot()).bookmarks[0].title, 'Hola');
  });
  await test('a page cannot reach the browser', async () => {
    const p = await b.open(w.at('uno.test')); assert.deepEqual(await p.evaluate(() => [typeof window.manwe, typeof window.require, typeof window.process]), ['undefined', 'undefined', 'undefined']);
    await p.evaluate(() => { location.href = 'manwe://app/'; }).catch(() => {}); await p.evaluate(() => { location.href = 'file:///etc/passwd'; }).catch(() => {}); await wait(400); assert.equal((await now()).url, w.at('uno.test')); assert.match(await p.evaluate(() => navigator.userAgent), /Chrome\/[\d.]+ Safari\/537\.36 Manwe\/1/);
  });
  await test('menus open above the page without losing it', async () => {
    await b.ui.getByRole('button', { name: 'Menú' }).click(); await b.ui.locator('.snap').waitFor(); await b.ui.getByRole('menuitem', { name: 'Ajustes' }).click(); await b.ui.getByRole('heading', { name: 'Ajustes' }).waitFor();
    for (const k of ['history', 'bookmarks', 'downloads', 'projects', 'tasks']) { await b.call('tab:inner', k); await b.ui.locator('.sheet h1').waitFor(); }
  });
  await test('the tabs come back the next time', async () => {
    const before = (await b.shape()).tabs.filter(t => !t.inner).map(t => t.url); assert.deepEqual(b.errors, []); await wait(100); await b.close(); b = await launch({ data });
    assert.deepEqual((await b.shape()).tabs.map(t => t.url), before);
  });
  assert.deepEqual(b.errors, []); summary('Browser');
} finally { await b.close(); w.close(); w2.close(); rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
