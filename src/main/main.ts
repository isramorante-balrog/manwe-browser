import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, net, Notification, protocol, session, shell, type MenuItemConstructorOptions, type Session } from 'electron';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { hostOf, inSites, isWeb } from '../shared/address.ts';
import { DEFAULTS, type Attachment, type Bookmark, type Chat, type Download, type Helper, type Inner, type Money, type PromptAnswer, type Settings, type Task, type Visit } from '../shared/types.ts';
import { Ads } from './adblock.ts';
import { Call } from './call.ts';
import { Agent, type Send } from './claude/agent.ts';
import { Client, DRIVES, type Secret } from './claude/client.ts';
import { Purse } from './claude/price.ts';
import { fromExport, Projects, toSource } from './claude/projects.ts';
import { Downloads, home } from './downloads.ts';
import { Permissions } from './permissions.ts';
import { Schedule } from './schedule.ts';
import { Speech } from './speech.ts';
import { flushAll, Store } from './store.ts';
import { agent, Tabs } from './tabs.ts';
import { check } from './updates.ts';

/** Only for the tests of the source code: an installed browser listens to none of these but the folder. */
const TEST = app.isPackaged ? {} as Record<string, string | undefined> : process.env;
if (process.env.MANWE_DATA) app.setPath('userData', path.resolve(process.env.MANWE_DATA));
app.setAppUserModelId('io.github.isramorante.manwe');
protocol.registerSchemesAsPrivileged([{ scheme: 'manwe', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) app.exit(0);

const file = (n: string) => path.join(app.getPath('userData'), n);
const linkIn = (argv: string[]) => argv.slice(1).find(a => isWeb(a) && URL.canParse(a));
let win: BrowserWindow, tabs: Tabs, pending = linkIn(process.argv);
let leaving = false, again: string[] | undefined;
app.on('second-instance', (_e, argv) => {
  // Opened again while it was still closing: it comes back as soon as this one ends.
  if (leaving) { again = [...(app.isPackaged ? [] : [app.getAppPath()]), ...[linkIn(argv)].filter(u => u !== undefined)]; return; }
  if (!win || win.isDestroyed()) { pending ??= linkIn(argv); return; }
  if (win.isMinimized()) win.restore(); win.focus(); const u = linkIn(argv); if (u) tabs.open({ url: u }); });
app.on('open-url', (e, u) => { e.preventDefault(); if (tabs) tabs.open({ url: u }); else pending = u; });

void app.whenReady().then(async () => {
  const settings = new Store<Settings>(file('settings.json'), { ...DEFAULTS, lang: /^es/i.test(app.getLocale()) ? 'es' : 'en', callLang: /^es/i.test(app.getLocale()) ? 'es' : 'en' }, v => ({ ...DEFAULTS, ...v }));
  const history = new Store<Visit[]>(file('history.json'), []), marks = new Store<Bookmark[]>(file('bookmarks.json'), []), last = new Store<{ tabs: ReturnType<Tabs['session']>; box?: Electron.Rectangle; max?: boolean }>(file('session.json'), { tabs: [] });
  const S = () => settings.value, es = () => S().lang === 'es', L = (a: string, b: string) => es() ? a : b;
  const send = (name: string, data?: unknown) => { if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send('ui', name, data); };

  /* ---------- the window ---------- */
  const dist = path.join(import.meta.dirname, '../renderer');
  protocol.handle('manwe', async q => {
    const u = new URL(q.url), f = path.join(dist, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
    if (u.host !== 'app' || !f.startsWith(dist + path.sep)) return new Response(null, { status: 404 });
    const r = await net.fetch(pathToFileURL(f).href).catch(() => new Response(null, { status: 404 })), h = new Headers(r.headers);
    if (f.endsWith('.js')) h.set('content-type', 'text/javascript');
    h.set('content-security-policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: https: http:; connect-src 'self'; media-src blob: mediastream:; worker-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
    return new Response(r.body, { status: r.status, headers: h });
  });
  const dark = () => nativeTheme.shouldUseDarkColors, look = () => ({ color: '#00000000', symbolColor: dark() ? '#c9d6ea' : '#33455f', height: 40 });
  nativeTheme.themeSource = S().theme;
  win = new BrowserWindow({ width: 1360, height: 860, ...last.value.box, minWidth: 760, minHeight: 480, show: false, title: 'Manwë', backgroundColor: dark() ? '#0c1424' : '#dfe8f3', titleBarStyle: 'hidden', ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 14, y: 13 } } : { titleBarOverlay: look() }), webPreferences: { preload: path.join(import.meta.dirname, '../preload/ui.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: true } });
  if (last.value.max) win.maximize();
  nativeTheme.on('updated', () => { if (process.platform !== 'darwin' && !win.isDestroyed()) win.setTitleBarOverlay(look()); });
  win.webContents.setWindowOpenHandler(h => { if (isWeb(h.url)) tabs.open({ url: h.url }); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => { e.preventDefault(); });
  // The window itself only uses the microphone and the sound of a call, when the person starts one.
  let source: { kind: 'tab'; id: number } | { kind: 'screen' } | undefined;
  session.defaultSession.setPermissionCheckHandler((w, kind) => w === win.webContents && ['media', 'clipboard-sanitized-write'].includes(kind));
  session.defaultSession.setPermissionRequestHandler((w, kind, done) => { done(w === win.webContents && ['media', 'display-capture', 'clipboard-sanitized-write'].includes(kind)); });
  session.defaultSession.setDisplayMediaRequestHandler((_q, done) => {
    void (async () => {
      const s = source; source = undefined;
      if (s?.kind === 'tab') { const w = tabs.wc(tabs.get(s.id)); if (w) { done({ video: w.mainFrame, audio: w.mainFrame, enableLocalEcho: true }); return; } }
      if (s?.kind === 'screen') { const { desktopCapturer } = await import('electron'), l = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }); if (l[0]) { done({ video: l[0], ...(process.platform === 'win32' ? { audio: 'loopback' as const } : {}) }); return; } }
      done({});
    })().catch(() => { try { done({}); } catch { /* cancelled */ } });
  });

  /* ---------- the web ---------- */
  const ads = new Ads({ on: () => S().adblock, paused: () => S().adPaused, rules: TEST.MANWE_RULES, blocked: id => { const t = tabs.list.find(x => tabs.wc(x)?.id === id); if (t) { t.blocked++; tabs.tell(); } } });
  const perms = new Permissions(new Store(file('permissions.json'), {}), () => tabs, l => { send('prompts', l); }, w => !!tabs.of(w)?.chat);
  const downs = new Downloads({ s: new Store<Download[]>(file('downloads.json'), []), win: () => win, folder: () => TEST.MANWE_DOWNLOADS ?? home(), askWhere: () => S().askDownload, lang: () => S().lang, changed: l => { send('downloads', l); },
    ended: (d, w) => { const t = tabs.of(w); claude.downloaded(t, d.url, d.id, d.state === 'done'); if (d.state === 'done' && !win.isFocused()) note(L('Descarga terminada', 'Download finished'), d.name, () => { tabs.inner('downloads'); }); } });
  const setup = (s: Session) => {
    const secret = s !== web; s.setUserAgent(agent(), `${app.getLocale()},${es() ? 'es,en' : 'en,es'}`); ads.attach(s); perms.attach(s, secret); downs.attach(s, secret);
    if (process.platform !== 'darwin') try { s.setSpellCheckerLanguages(['es', 'en-US'].filter(x => s.availableSpellCheckerLanguages.includes(x))); } catch { /* without dictionaries */ }
  };
  const web = session.fromPartition('persist:web'); setup(web);
  app.on('login', (e, w, _d, info, done) => { e.preventDefault(); void perms.ask({ kind: 'login', host: `${info.host}${info.port && ![80, 443].includes(info.port) ? `:${info.port}` : ''}`, realm: info.realm }, w ?? undefined).then(a => { if (a.ok) done(a.user ?? '', a.pass ?? ''); else done(); }); });
  app.on('select-client-certificate', (e, _w, url, list, done) => {
    e.preventDefault(); const l = list.slice(0, 6);
    void dialog.showMessageBox(win, { type: 'question', message: L(`${hostOf(url)} pide un certificado`, `${hostOf(url)} asks for a certificate`), buttons: [...l.map(c => `${c.subjectName} (${c.issuerName})`), L('Ninguno', 'None')], cancelId: l.length, defaultId: l.length }).then(r => { const c = l[r.response]; if (c) done(c); else done(); });
  });
  const note = (title: string, body: string, click: () => void) => { if (!Notification.isSupported()) return; const n = new Notification({ title, body: body.slice(0, 200) }); n.on('click', () => { if (win.isMinimized()) win.restore(); win.focus(); click(); }); n.show(); };
  const icons = new Map<string, string>();
  tabs = new Tabs({
    win, web, lang: () => S().lang, setup, changed: s => { send('tabs', s); keep(); }, event: send,
    visited: (url, title, icon) => {
      if (icon && isWeb(icon)) icons.set(hostOf(url), icon);
      const l = history.value, i = l.findIndex(v => v.url === url), old = i >= 0 ? l.splice(i, 1)[0] : undefined, again = old && Date.now() - old.at < 5000;
      l.unshift({ url, title: title || old?.title || hostOf(url), at: Date.now(), count: (old?.count ?? 0) + (again ? 0 : 1) }); if (l.length > 20000) l.length = 20000; history.later();
    },
    gone: id => { claude.gone(id); send('gone', id); }, opened: t => { claude.opened(t); }, refuses: (t, u) => claude.refuses(t, u),
  });
  const keep = () => { last.value.tabs = tabs.session(); last.later(); };

  /* ---------- Claude ---------- */
  const client = new Client(new Store<Secret>(file('key.json'), {}), TEST.MANWE_API);
  const purse = new Purse(new Store<Omit<Money, 'cap'>>(file('money.json'), { month: '', usd: 0, days: {}, projects: {}, agents: {} }), () => S().monthCap, () => { send('money', purse.state); });
  const projects = new Projects(file('projects'));
  const helpers = new Store<Helper[]>(file('agents.json'), []), staff = (l: Helper[]) => { helpers.set(l); helpers.now(); send('helpers', l); };
  const claude: Agent = new Agent({
    dir: file('chats'), client, purse, projects, tabs, settings: S, helper: id => helpers.value.find(h => h.id === id), show: c => { send('chat', c); }, delta: (id, t) => { send('delta', { id, t }); }, listed: () => { send('chats', claude.list()); },
    alert: (c: Chat, why) => { if (win.isFocused()) return; win.flashFrame(true); note(why === 'ask' ? L('Claude necesita tu respuesta', 'Claude needs your answer') : why === 'error' ? L('Claude se detuvo', 'Claude stopped') : L('Claude terminó', 'Claude finished'), why === 'ask' ? c.ask?.text ?? c.title : c.title, () => { send('open-chat', c.id); }); },
  });
  const speech = new Speech(s => { send('speech', s); }, TEST.MANWE_SPEECH), call = new Call({ client, purse, projects, speech, settings: S, changed: s => { send('call', s); }, ended: () => { tabs.awake.clear(); tabs.place(); } });
  const schedule = new Schedule(new Store<Task[]>(file('tasks.json'), []), t => claude.send({ text: t.prompt, project: t.project, agent: t.agent, auto: true }), () => { send('tasks', schedule.list); }, (t, e) => { note(L(`No se pudo hacer «${t.name}»`, `“${t.name}” could not run`), e.message, () => { tabs.inner('tasks'); }); });
  const state = () => ({ key: !!client.key, safe: client.safe, money: purse.state, models: client.models.filter(m => DRIVES.test(m.id)) });
  const wide = () => projects.list(id => claude.count(id)), told = () => { send('projects', wide()); };

  /* ---------- what the window can ask ---------- */
  const T = (id?: number) => { const t = tabs.get(id ?? tabs.active); if (!t) throw new Error('NO_TAB'); return t; }, W = (id?: number) => tabs.wc(T(id));
  const suggest = async (q: string): Promise<{ kind: 'mark' | 'seen' | 'search'; text: string; url?: string }[]> => {
    const k = q.trim().toLowerCase(); if (!k) return [];
    const fits = (x: { url: string; title: string }) => k.split(/\s+/).every(p => x.title.toLowerCase().includes(p) || x.url.toLowerCase().includes(p)), m = marks.value.filter(fits).slice(0, 3);
    const h = history.value.filter(v => fits(v) && !m.some(x => x.url === v.url)).map(v => ({ v, s: v.count + (hostOf(v.url).startsWith(k) ? 50 : 0) - (Date.now() - v.at) / 864e5 })).sort((a, b) => b.s - a.s).slice(0, 5);
    let g: string[] = [];
    if (S().suggest && !tabs.now?.secret && !/[:/@]/.test(k)) { try { const r = await net.fetch(`${TEST.MANWE_SUGGEST ?? 'https://suggestqueries.google.com/complete/search'}?client=chrome&ie=utf-8&oe=utf-8&hl=${S().lang}&q=${encodeURIComponent(q)}`, { credentials: 'omit', signal: AbortSignal.timeout(1500) }); g = ((await r.json()) as [string, string[]])[1].filter(x => typeof x === 'string').slice(0, 6); } catch { /* without suggestions */ } }
    return [...m.map(x => ({ kind: 'mark' as const, text: x.title, url: x.url })), ...h.map(({ v }) => ({ kind: 'seen' as const, text: v.title, url: v.url })), ...g.filter(x => !isWeb(x)).map(text => ({ kind: 'search' as const, text }))];
  };
  const pick = async (o: Electron.OpenDialogOptions) => (await dialog.showOpenDialog(win, o)).filePaths;
  const write = async (name: string, data: string | Buffer, filters?: Electron.FileFilter[]) => { const r = await dialog.showSaveDialog(win, { defaultPath: path.join(home(), name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')), filters }); if (r.filePath) writeFileSync(r.filePath, data); return !!r.filePath; };
  const ops = {
    boot: () => ({ settings: S(), shape: tabs.shape(), claude: state(), speech: speech.state, call: call.state, platform: process.platform, version: app.getVersion(), chats: claude.list(), projects: wide(), tasks: schedule.list, helpers: helpers.value, bookmarks: marks.value, downloads: downs.list, prompts: perms.list, ads: { at: ads.at, error: ads.error, ready: ads.ready }, packaged: app.isPackaged }),
    set: (v: Partial<Settings>) => {
      for (const [k, x] of Object.entries(v)) if (k in DEFAULTS && typeof x === typeof DEFAULTS[k as keyof Settings] && (typeof x !== 'number' || Number.isFinite(x))) (S() as unknown as Record<string, unknown>)[k] = x;
      settings.later(); if (v.theme) nativeTheme.themeSource = S().theme; if (v.lang) menu(); if ('login' in v && app.isPackaged) app.setLoginItemSettings({ openAtLogin: S().login }); send('settings', { ...S() }); send('money', purse.state);
      // A running task leaves at once what the person has just forbidden.
      if (v.banned) for (const t of tabs.list) if (t.chat && inSites(hostOf(t.url), S().banned)) claude.stop(t.chat);
    },
    layout: (b: Electron.Rectangle, cover: boolean) => { tabs.layout({ x: Math.round(b.x), y: Math.round(b.y), width: Math.max(1, Math.round(b.width)), height: Math.max(1, Math.round(b.height)) }, !!cover); },
    /** A still picture of the page, to keep it in sight while a menu is above it. */
    snap: async () => { const w = W(); if (!w || T().inner || T().error) return ''; const i = await w.capturePage().catch(() => undefined); return i && !i.isEmpty() ? `data:image/jpeg;base64,${i.toJPEG(80).toString('base64')}` : ''; },
    'tab:new': (q: { secret?: boolean; url?: string } = {}) => { tabs.open({ secret: !!q.secret, url: q.url && isWeb(q.url) ? q.url : undefined }); },
    'tab:close': (id: number) => { tabs.close(id); }, 'tab:show': (id: number) => { tabs.show(id); }, 'tab:move': (id: number, to: number) => { tabs.move(id, to); }, 'tab:reopen': () => { tabs.reopen(); },
    'tab:go': (text: string, id?: number) => { const u = tabs.typed(text); if (u) { tabs.go(T(id), u, text.trim()); W(id)?.focus(); } }, 'tab:inner': (k: Inner) => { tabs.inner(k); },
    'tab:back': () => { W()?.navigationHistory.goBack(); }, 'tab:forward': () => { W()?.navigationHistory.goForward(); }, 'tab:stop': () => { W()?.stop(); },
    'tab:reload': (hard?: boolean) => { const t = T(), w = W(); if (t.error && t.error.code !== 'crash') tabs.go(t, t.error.url); else if (hard) w?.reloadIgnoringCache(); else w?.reload(); },
    'tab:pin': (id: number) => { const t = T(id); t.pinned = !t.pinned; tabs.move(id, t.pinned ? tabs.list.filter(x => x.pinned && x !== t).length : tabs.list.filter(x => x.pinned).length); },
    'tab:mute': (id: number) => { const t = T(id); t.muted = !t.muted; W(id)?.setAudioMuted(t.muted); tabs.tell(); }, 'tab:copy': (id: number) => { const t = T(id); if (isWeb(t.url)) tabs.open({ url: t.url, near: id, secret: t.secret }); },
    'tab:others': (id: number) => { for (const t of [...tabs.list]) if (t.id !== id && !t.pinned) tabs.close(t.id); }, 'tab:zoom': (by: number) => { tabs.zoom(by); }, 'tab:trust': () => { tabs.trust(T()); }, 'tab:focus': () => { W()?.focus(); },
    'tab:print': () => { W()?.print(); }, 'tab:pdf': async () => { const w = W(); if (w) await write(`${T().title || 'pagina'}.pdf`, await w.printToPDF({ printBackground: true })); }, 'tab:tools': () => { W()?.toggleDevTools(); },
    'tab:menu': (id: number) => {
      const t = T(id);
      Menu.buildFromTemplate([{ label: L('Recargar', 'Reload'), enabled: !!W(id), click: () => { W(id)?.reload(); } }, { label: L('Duplicar', 'Duplicate'), enabled: isWeb(t.url), click: () => { ops['tab:copy'](id); } }, { label: t.pinned ? L('Soltar pestaña', 'Unpin tab') : L('Fijar pestaña', 'Pin tab'), click: () => { ops['tab:pin'](id); } }, { label: t.muted ? L('Activar sonido', 'Unmute') : L('Silenciar', 'Mute'), enabled: !!W(id), click: () => { ops['tab:mute'](id); } }, { type: 'separator' }, { label: L('Cerrar', 'Close'), click: () => { tabs.close(id); } }, { label: L('Cerrar las demás', 'Close the others'), click: () => { ops['tab:others'](id); } }, { label: L('Reabrir la última cerrada', 'Reopen last closed'), click: () => { tabs.reopen(); } }]).popup({ window: win });
    },
    find: (q: string, next: boolean, back: boolean) => { const w = W(); if (!w) return; if (q) w.findInPage(q, { findNext: !next, forward: !back }); else w.stopFindInPage('clearSelection'); }, 'find:stop': () => { W()?.stopFindInPage('keepSelection'); },
    suggest, icon: (hosts: string[]) => Object.fromEntries(hosts.flatMap(h => icons.has(h) ? [[h, icons.get(h)!]] : [])),
    'mark:toggle': () => { const t = T(); if (!isWeb(t.url)) return; marks.set(marks.value.some(b => b.url === t.url) ? marks.value.filter(b => b.url !== t.url) : [{ url: t.url, title: t.title || hostOf(t.url), at: Date.now() }, ...marks.value]); send('bookmarks', marks.value); },
    'mark:drop': (url: string) => { marks.set(marks.value.filter(b => b.url !== url)); send('bookmarks', marks.value); },
    'mark:import': async () => {
      const [f] = await pick({ properties: ['openFile'], filters: [{ name: 'HTML', extensions: ['html', 'htm'] }] }); if (!f) return 0;
      const un = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
      const l = [...readFileSync(f, 'utf8').matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map(m => ({ url: un(m[1]!), title: un(m[2]!).trim(), at: Date.now() })).filter(b => isWeb(b.url) && !marks.value.some(x => x.url === b.url));
      marks.set([...marks.value, ...l]); send('bookmarks', marks.value); return l.length;
    },
    'mark:export': () => { const e = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); return write('marcadores.html', `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<DL><p>\n${marks.value.map(b => `<DT><A HREF="${e(b.url)}">${e(b.title)}</A>`).join('\n')}\n</DL><p>\n`); },
    'history:list': (q = '') => { const k = q.toLowerCase(); return history.value.filter(v => !k || v.title.toLowerCase().includes(k) || v.url.toLowerCase().includes(k)).slice(0, 400); }, 'history:drop': (url: string) => { history.set(history.value.filter(v => v.url !== url)); },
    clear: async (w: { history?: boolean; cookies?: boolean; cache?: boolean; permissions?: boolean }) => { if (w.history) { history.set([]); history.now(); } if (w.cache) await web.clearCache(); if (w.cookies) await web.clearStorageData(); if (w.permissions) perms.forget(); },
    perms: () => perms.kept, 'perms:drop': (k: string) => { perms.forget(k); },
    'down:act': (id: string, what: Parameters<Downloads['act']>[1]) => downs.act(id, what), prompt: (id: string, a: PromptAnswer) => { perms.answer(id, a); },
    'ads:update': async () => { await ads.update(); if (ads.error) throw new Error(ads.error); return ads.at; },
    'ads:pause': () => { const h = hostOf(T().url); if (!h) return; ops.set({ adPaused: inSites(h, S().adPaused) ? S().adPaused.filter(x => !inSites(h, [x])) : [...S().adPaused, h] }); W()?.reload(); },
    copy: (text: string) => { void clipboard.writeText(text); },
    insert: async (text: string) => { const w = W(); if (!w || T().inner) throw new Error('NO_PAGE'); w.focus(); for (const f of [w.focusedFrame, ...w.mainFrame.framesInSubtree]) if (f && !f.isDestroyed() && await tabs.ask(f, 'insert', text).catch(() => false)) return; throw new Error('NO_FIELD'); },
    selection: async () => { const t = T(), w = W(); if (!w || t.inner) return null; for (const f of w.mainFrame.framesInSubtree) { const s = await tabs.ask(f, 'selection').catch(() => ''); if (s) return { text: s, from: t.title, url: t.url }; } return null; },
    save: (name: string, text: string) => write(name, text), open: (u: string) => isWeb(u) ? shell.openExternal(u) : undefined,
    'claude:key': async (k: string) => { await client.set(k); send('claude', state()); }, 'claude:models': async () => { await client.list(); send('claude', state()); },
    'chat:get': (id: string) => claude.get(id), 'chat:send': (q: Send) => claude.send({ chat: q.chat, project: q.project, agent: q.agent, text: String(q.text ?? ''), files: q.files, tab: q.tab, page: q.page, model: q.model }), 'chat:cost': (q: Send) => claude.estimate(q), 'chat:stop': (id: string) => { claude.stop(id); }, 'chat:pause': (id: string, on: boolean) => { claude.pause(id, on); }, 'chat:answer': (id: string, a: string, v: { ok: boolean; always?: boolean; text?: string }) => { claude.answer(id, a, v); }, 'chat:drop': (id: string) => { claude.remove(id); }, 'chat:name': (id: string, n: string) => { claude.rename(id, n); },
    page: () => claude.pageText(T()),
    'project:new': (name: string, about?: string) => { const p = projects.create(name, about); told(); return p.id; }, 'project:set': (id: string, v: { name?: string; about?: string; rules?: string; notes?: string }) => { projects.change(id, { ...(typeof v.name === 'string' && v.name.trim() ? { name: v.name.trim().slice(0, 200) } : {}), ...(typeof v.about === 'string' ? { about: v.about } : {}), ...(typeof v.rules === 'string' ? { rules: v.rules } : {}), ...(typeof v.notes === 'string' ? { notes: v.notes } : {}) }); told(); }, 'project:drop': (id: string) => { projects.remove(id); if (helpers.value.some(h => h.project === id)) staff(helpers.value.map(h => h.project === id ? { ...h, project: undefined } : h)); told(); },
    'project:files': (id: string, l: Attachment[]) => { const bad: { name: string; why: string }[] = []; for (const f of l) { try { projects.add(id, toSource(f.name, f.type, Buffer.from(f.data, 'base64'), 'archivo')); } catch (e) { bad.push({ name: f.name, why: (e as Error).message }); } } told(); return bad; },
    'project:text': (id: string, name: string, text: string, from?: string) => { projects.add(id, toSource(name.trim() || L('Nota', 'Note'), 'text/plain', Buffer.from(text), from)); told(); }, 'project:page': async (id: string) => { const p = await claude.pageText(T()); projects.add(id, toSource(p.from, 'text/plain', Buffer.from(`${p.url}\n\n${p.text}`), p.url)); told(); return p.from; },
    'project:undoc': (id: string, s: string) => { projects.drop(id, s); told(); }, 'project:source': (id: string, s: string) => projects.must(id).sources.find(x => x.id === s),
    'project:folder': async (id: string, off?: boolean) => { if (off) projects.change(id, { folder: undefined }); else { const [f] = await pick({ properties: ['openDirectory', 'createDirectory'] }); if (f) projects.change(id, { folder: f }); } told(); },
    'project:import': async () => { const [f] = await pick({ properties: ['openFile'], filters: [{ name: 'claude.ai', extensions: ['zip', 'json'] }] }); if (!f) return null; const r = projects.bring(fromExport(f, readFileSync(f))); told(); return r; },
    'helper:save': (v: Partial<Helper>) => {
      const n = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0, h: Helper = { id: v.id ?? randomUUID(), name: String(v.name ?? '').trim().slice(0, 120), rules: String(v.rules ?? ''), project: v.project || undefined, model: String(v.model ?? ''), mode: v.mode === 'ask' ? 'ask' : 'auto', taskCap: n(v.taskCap), monthCap: n(v.monthCap) };
      if (!h.name) throw new Error('EMPTY');
      staff(helpers.value.some(x => x.id === h.id) ? helpers.value.map(x => x.id === h.id ? h : x) : [...helpers.value, h]); return h.id;
    },
    'helper:drop': (id: string) => { schedule.without(id); staff(helpers.value.filter(h => h.id !== id)); },
    'task:save': (t: Task) => schedule.save(t), 'task:drop': (id: string) => { schedule.remove(id); }, 'task:run': (id: string) => schedule.now(id),
    'speech:get': () => { void speech.download(); }, 'speech:stop': () => { speech.cancel(); }, 'speech:drop': () => { speech.forget(); },
    'call:source': (s: typeof source) => { if (s?.kind === 'tab') { const t = T(s.id); if (!W(s.id) || t.inner) throw new Error('NO_PAGE'); tabs.awake.add(s.id); W(s.id)!.setBackgroundThrottling(false); tabs.place(); } source = s; },
    'call:start': (title: string, project?: string) => call.start(title, project), 'call:hear': (who: 'me' | 'them', pcm: Float32Array) => { call.hear(who, pcm); }, 'call:see': (j: string) => { call.see(j); }, 'call:tip': (q?: string) => call.tip(q), 'call:stop': () => call.stop(), 'call:forget': () => { call.forget(); }, 'call:minutes': () => call.minutes(), 'call:text': () => call.text(),
    update: () => check(TEST.MANWE_UPDATES), quit: () => { app.quit(); },
  };
  ipcMain.handle('ui', async (e, name: string, args: unknown[]) => {
    if (e.senderFrame !== win.webContents.mainFrame || !e.senderFrame.url.startsWith('manwe://app/') || !Object.hasOwn(ops, name)) throw new Error('NO');
    // As data, because Electron puts its own words around the errors.
    try { return { v: await (ops[name as keyof typeof ops] as (...a: unknown[]) => unknown)(...args) }; } catch (x) { return { e: String((x as Error)?.message ?? x) }; }
  });

  /* ---------- keys ---------- */
  function menu(): void {
    const key = (label: string, accelerator: string | undefined, f: () => void, more?: MenuItemConstructorOptions): MenuItemConstructorOptions => ({ label, accelerator, click: (_i, w) => { if (w && w !== win) { if (accelerator === 'CmdOrCtrl+W') w.close(); return; } f(); }, ...more }), hid = (a: string, f: () => void) => key(a, a, f, { visible: false, acceleratorWorksWhenHidden: true }), ui = (n: string) => () => { win.webContents.focus(); send('key', n); };
    const mac = process.platform === 'darwin', back = mac ? 'Cmd+[' : 'Alt+Left', fwd = mac ? 'Cmd+]' : 'Alt+Right';
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(mac ? [{ role: 'appMenu' as const }, { role: 'editMenu' as const }] : []),
      { label: L('Archivo', 'File'), submenu: [key(L('Nueva pestaña', 'New tab'), 'CmdOrCtrl+T', () => { tabs.open(); }), key(L('Nueva pestaña privada', 'New private tab'), 'CmdOrCtrl+Shift+N', () => { tabs.open({ secret: true }); }), key(L('Reabrir pestaña', 'Reopen tab'), 'CmdOrCtrl+Shift+T', () => { tabs.reopen(); }), key(L('Cerrar pestaña', 'Close tab'), 'CmdOrCtrl+W', () => { tabs.close(tabs.active); }), key(L('Imprimir', 'Print'), 'CmdOrCtrl+P', () => { ops['tab:print'](); })] },
      { label: L('Ver', 'View'), submenu: [
        key(L('Dirección', 'Address'), 'CmdOrCtrl+L', ui('address')), hid('Alt+D', ui('address')), key(L('Buscar en la página', 'Find in page'), 'CmdOrCtrl+F', ui('find')), key(L('Recargar', 'Reload'), 'CmdOrCtrl+R', () => { ops['tab:reload'](); }), hid('F5', () => { ops['tab:reload'](); }), key(L('Recargar todo', 'Hard reload'), 'CmdOrCtrl+Shift+R', () => { ops['tab:reload'](true); }),
        key(L('Atrás', 'Back'), back, () => { ops['tab:back'](); }), key(L('Adelante', 'Forward'), fwd, () => { ops['tab:forward'](); }), key(L('Acercar', 'Zoom in'), 'CmdOrCtrl+Plus', () => { tabs.zoom(1); }), hid('CmdOrCtrl+=', () => { tabs.zoom(1); }), key(L('Alejar', 'Zoom out'), 'CmdOrCtrl+-', () => { tabs.zoom(-1); }), key(L('Tamaño normal', 'Actual size'), 'CmdOrCtrl+0', () => { tabs.zoom(0); }),
        key(L('Pantalla completa', 'Full screen'), mac ? 'Ctrl+Cmd+F' : 'F11', () => { win.setFullScreen(!win.isFullScreen()); }), key(L('Herramientas de desarrollo', 'Developer tools'), 'F12', () => { ops['tab:tools'](); }), hid('CmdOrCtrl+Shift+I', () => { ops['tab:tools'](); }),
        key(L('Marcar página', 'Bookmark'), 'CmdOrCtrl+D', () => { ops['mark:toggle'](); }), key(L('Historial', 'History'), mac ? 'Cmd+Y' : 'Ctrl+H', () => { tabs.inner('history'); }), key(L('Descargas', 'Downloads'), 'CmdOrCtrl+J', () => { tabs.inner('downloads'); }),
        hid('Ctrl+Tab', () => { tabs.step(1); }), hid('Ctrl+Shift+Tab', () => { tabs.step(-1); }), hid('Ctrl+PageDown', () => { tabs.step(1); }), hid('Ctrl+PageUp', () => { tabs.step(-1); }), ...Array.from({ length: 9 }, (_x, i) => hid(`CmdOrCtrl+${i + 1}`, () => { const t = i === 8 ? tabs.list.at(-1) : tabs.list[i]; if (t) tabs.show(t.id); })) ] },
      { label: 'Claude', submenu: [key(L('Panel de Claude', 'Claude panel'), 'CmdOrCtrl+Shift+A', ui('claude')), key(L('Escuchar llamada', 'Listen to call'), 'CmdOrCtrl+Shift+L', () => { win.webContents.focus(); void win.webContents.executeJavaScript("dispatchEvent(new Event('manwe-call'))", true); }), key(L('Detener a Claude', 'Stop Claude'), 'CmdOrCtrl+Shift+X', () => { claude.stopAll(); })] },
    ]));
    if (!mac) { win.setAutoHideMenuBar(true); win.setMenuBarVisibility(false); }
  }
  menu();

  /* ---------- the end ---------- */
  /** Chromium writes the key that opens the cookies and the API key only some seconds after making it. Until then it must end by itself. */
  const sealed = () => { try { return !!(JSON.parse(readFileSync(file('Local State'), 'utf8')) as { os_crypt?: { encrypted_key?: string } }).os_crypt?.encrypted_key; } catch { return false; } };
  let hard = false;
  const leave = async (e: Electron.Event) => {
    // On Windows, taking the window apart or hiding it freezes the program now and then (1 of 60 closings with Electron 45), and nothing in
    // this thread can get it out of that. So the cookies and the storage are written and the process ends with the window as it is, only
    // transparent. Another thread ends it if even that gets stuck.
    hard = process.platform === 'win32' && sealed(); web.flushStorageData(); const kept = web.cookies.flushStore().catch(() => { /* it goes on */ });
    if (process.platform === 'win32') new Worker(`setTimeout(() => process.kill(process.pid, 'SIGKILL'), ${hard ? 2500 : 6000})`, { eval: true });
    if (hard) { e.preventDefault(); speech.close(); win.setOpacity(0); }
    const end = () => {
      flushAll(); if (!hard && !again) { app.exit(0); return; }
      if (again) { app.releaseSingleInstanceLock(); spawn(process.env.APPIMAGE ?? process.execPath, again, { detached: true, stdio: 'ignore' }).unref(); }
      process.kill(process.pid, 'SIGKILL');
    };
    // Elsewhere it closes by itself; this is only for something stuck.
    if (!hard) { setTimeout(end, 3000); return; }
    await Promise.race([Promise.all([kept, new Promise(ok => setTimeout(ok, 400))]), new Promise(ok => setTimeout(ok, 1500))]); end();
  };
  win.on('close', e => {
    if (!leaving && (claude.busy || call.state.on || downs.busy)) {
      const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: [L('Cerrar', 'Close'), L('Seguir', 'Stay')], defaultId: 1, cancelId: 1, message: L('¿Cerrar Manwë?', 'Close Manwë?'), detail: L('Hay una tarea de Claude, una llamada o una descarga en marcha, y se detendrá.', 'A task of Claude, a call or a download is running, and it will stop.') });
      if (r) { e.preventDefault(); return; }
    }
    if (leaving) { if (hard) e.preventDefault(); return; }
    leaving = true; claude.stopAll(); last.value = { tabs: S().restore ? tabs.session() : [], box: win.getNormalBounds(), max: win.isMaximized() }; last.now(); flushAll();
    void leave(e);
  });
  win.on('closed', () => { app.quit(); }); app.on('window-all-closed', () => { app.quit(); });
  app.on('will-quit', () => { if (again) app.relaunch({ ...(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE } : {}), args: again }); });
  app.on('before-quit', () => { flushAll(); speech.close(); });

  await win.loadURL('manwe://app/'); win.show();
  // The first page waits for the blocker, but never for a network that does not answer.
  await Promise.race([ads.load(), new Promise(ok => setTimeout(ok, 6000))]); send('ads', { at: ads.at, error: ads.error, ready: ads.ready });
  if (S().restore) tabs.restore(last.value.tabs);
  if (pending) tabs.open({ url: pending }); else if (!tabs.list.length) tabs.open();
  if (client.key) void client.list().then(() => { send('claude', state()); }).catch(() => { /* told when it is used */ });
  schedule.start();
  const look4 = () => { if (S().updates) void check(TEST.MANWE_UPDATES).then(u => { if (u) send('update', u); }).catch(() => { /* another day */ }); };
  if (app.isPackaged || TEST.MANWE_UPDATES) { setTimeout(look4, 5000); setInterval(look4, 12 * 3600_000).unref(); }
}).catch((e: unknown) => { console.error(e); dialog.showErrorBox('Manwë', String((e as Error)?.stack ?? e)); app.exit(1); });
