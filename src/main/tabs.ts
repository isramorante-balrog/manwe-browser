import { app, BrowserWindow, clipboard, dialog, Menu, nativeImage, session, WebContentsView, type MenuItemConstructorOptions, type Rectangle, type Session, type WebContents, type WebFrameMain } from 'electron';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { hostOf, isWeb, search, toUrl } from '../shared/address.ts';
import type { PageOps } from '../shared/page.ts';
import type { Inner, Lang, Shape, Tab } from '../shared/types.ts';

export interface Page extends Tab { view?: WebContentsView; typed?: string; used: number; opener?: number }
interface Deps {
  win: BrowserWindow; web: Session; lang(): Lang;
  setup(s: Session): void;
  visited(url: string, title: string, icon?: string): void;
  changed(s: Shape): void; event(name: string, data?: unknown): void;
  gone(id: number): void; opened(p: Page): void; refuses(p: Page, url: string): boolean;
}
const ERRORS: Record<number, string> = { [-105]: 'name', [-106]: 'offline', [-102]: 'refused', [-118]: 'timeout', [-7]: 'timeout', [-109]: 'unreachable', [-101]: 'reset', [-324]: 'empty', [-310]: 'redirects' };
const HUSH = -10000;

/** The tabs of the window. Each one is a page of Chromium, or a page of the browser itself. */
export class Tabs {
  list: Page[] = [];
  active = 0;
  private next = 1; private box: Rectangle = { x: 0, y: 0, width: 800, height: 600 }; private cover = false; private full = 0;
  private closed: { url: string; title: string }[] = [];
  private asks = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>(); private seq = 0;
  private trusted = new Set<string>(); private timer?: NodeJS.Timeout; private secrets?: Session;
  constructor(private d: Deps) {}

  get(id: number): Page | undefined { return this.list.find(t => t.id === id); }
  get now(): Page | undefined { return this.get(this.active); }
  of(w: WebContents | undefined | null): Page | undefined { return w ? this.list.find(t => t.view?.webContents === w) : undefined; }
  wc(t: Page | undefined): WebContents | undefined { const w = t?.view?.webContents; return w && !w.isDestroyed() ? w : undefined; }

  shape(): Shape { return { tabs: this.list.map(({ view: _v, typed: _t, used: _u, opener: _o, ...t }) => t), active: this.active, full: !!this.full, closed: this.closed.length }; }
  /** Many events arrive together: one message tells them all. */
  tell(): void { this.timer ??= setTimeout(() => { this.timer = undefined; if (!this.d.win.isDestroyed()) this.d.changed(this.shape()); }, 16); }

  open(q: { url?: string; inner?: Inner; secret?: boolean; back?: boolean; near?: number; typed?: string; pinned?: boolean; options?: Electron.WebContentsViewConstructorOptions } = {}): Page {
    const t: Page = { id: this.next++, title: '', url: q.url ?? '', inner: q.url ? undefined : q.inner ?? 'start', loading: false, back: false, forward: false, audible: false, muted: false, secret: !!q.secret, pinned: !!q.pinned, blocked: 0, zoom: 1, used: Date.now(), opener: q.near, typed: q.typed };
    const at = q.near ? this.list.findIndex(x => x.id === q.near) : -1;
    if (at < 0) this.list.push(t); else { let i = at + 1; while (this.list[i]?.opener === q.near) i++; this.list.splice(i, 0, t); }
    if (q.options) this.make(t, q.options); else if (q.url) this.go(t, q.url, q.typed);
    if (!q.back) this.show(t.id); else { this.place(); this.tell(); }
    this.d.opened(t);
    return t;
  }

  /** Goes to an address, or back to a page of the browser. */
  go(t: Page, url: string, typed?: string): void {
    if (!isWeb(url) && url !== 'about:blank' && !url.startsWith('view-source:http')) return;
    t.inner = undefined; t.error = undefined; t.url = url; t.typed = typed;
    if (!t.view) this.make(t);
    this.place(); this.tell();
    this.wc(t)?.loadURL(url).catch(() => { /* told by did-fail-load */ });
  }
  inner(kind: Inner): void {
    const t = this.list.find(x => x.inner === kind && kind !== 'start');
    if (t) { this.show(t.id); return; }
    if (this.now?.inner === 'start') { this.now.inner = kind; this.place(); this.tell(); } else this.open({ inner: kind });
  }

  private make(t: Page, given?: Electron.WebContentsViewConstructorOptions): void {
    const s = t.secret ? this.secrets ??= this.fresh() : this.d.web;
    const view = new WebContentsView({ ...given, webPreferences: { ...given?.webPreferences, session: s, preload: path.join(import.meta.dirname, '../preload/page.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: true, webviewTag: false, backgroundThrottling: true, spellcheck: true, safeDialogs: true } });
    view.setBackgroundColor('#ffffff');
    t.view = view;
    this.d.win.contentView.addChildView(view);
    this.wire(t, view.webContents);
  }
  private fresh(): Session { const s = session.fromPartition(`secret-${randomUUID()}`); this.d.setup(s); return s; }

  private wire(t: Page, w: WebContents): void {
    const sync = () => { if (w.isDestroyed()) return; t.back = w.navigationHistory.canGoBack(); t.forward = w.navigationHistory.canGoForward(); t.loading = w.isLoadingMainFrame(); t.zoom = Math.round(w.getZoomFactor() * 100) / 100; this.tell(); };
    w.on('did-start-navigation', e => { if (e.isMainFrame && !e.isSameDocument) { t.blocked = 0; t.error = undefined; t.loading = true; this.place(); this.tell(); } });
    w.on('did-navigate', (_e, url, code) => { t.url = url; t.icon = undefined; t.title = w.getTitle(); if (code < 400 && !t.secret && isWeb(url)) this.d.visited(url, t.title); sync(); });
    w.on('did-navigate-in-page', (_e, url, main) => { if (main) { t.url = url; if (!t.secret && isWeb(url)) this.d.visited(url, w.getTitle()); sync(); } });
    w.on('page-title-updated', (_e, title) => { t.title = title; if (!t.secret && isWeb(t.url) && !t.error) this.d.visited(t.url, title, t.icon); this.tell(); });
    w.on('page-favicon-updated', (_e, icons) => { t.icon = icons.find(i => /^(?:https?|data):/.test(i)); this.tell(); });
    w.on('did-start-loading', sync); w.on('did-stop-loading', sync);
    w.on('audio-state-changed', e => { t.audible = e.audible; this.tell(); });
    w.on('did-fail-load', (_e, code, text, url, main) => {
      if (!main || code === -3) return;
      // Typed without a scheme and with no https there: the old protocol gets a chance.
      if (t.typed && !/^https?:/i.test(t.typed) && url.startsWith('https://') && [-102, -107, -118, -324, -101].includes(code)) { const u = url.replace(/^https/, 'http'), was = t.url; t.typed = undefined; setImmediate(() => { if (this.list.includes(t) && t.url === was) this.go(t, u); }); return; }
      const cert = code <= -200 && code > -300;
      t.error = { code: cert ? 'cert' : ERRORS[code] ?? text, url, cert }; t.url = url; t.loading = false; this.place(); this.tell();
    });
    w.on('certificate-error', (e, url, _error, cert, done) => { const ok = this.trusted.has(`${URL.parse(url)?.host}|${cert.fingerprint}`); this.lastCert.set(URL.parse(url)?.host ?? '', cert.fingerprint); if (ok) e.preventDefault(); done(ok); });
    w.on('render-process-gone', (_e, x) => { if (x.reason !== 'clean-exit') { t.error = { code: 'crash', url: t.url }; t.loading = false; this.place(); this.tell(); } });
    w.on('will-navigate', e => { if (!/^(?:https?|about|blob|data|mailto|tel|sms|[a-z][a-z0-9+.-]*):/i.test(e.url) || /^(?:file|chrome|devtools|manwe|javascript):/i.test(e.url) || (e.isMainFrame && this.d.refuses(t, e.url))) e.preventDefault(); });
    w.on('will-redirect', e => { if (e.isMainFrame && this.d.refuses(t, e.url)) e.preventDefault(); });
    w.on('will-prevent-unload', e => {
      const es = this.d.lang() === 'es';
      if (!t.chat && dialog.showMessageBoxSync(this.d.win, { type: 'question', buttons: es ? ['Salir', 'Quedarme'] : ['Leave', 'Stay'], defaultId: 1, cancelId: 1, message: es ? '¿Salir de esta página?' : 'Leave this page?', detail: es ? 'Es posible que se pierda lo que no has guardado.' : 'Changes you made may not be saved.' }) === 0) e.preventDefault();
    });
    w.on('enter-html-full-screen', () => { this.full = t.id; this.place(); this.tell(); });
    w.on('leave-html-full-screen', () => { this.full = 0; this.place(); this.tell(); });
    w.on('found-in-page', (_e, r) => { this.d.event('found', { at: r.activeMatchOrdinal, of: r.matches }); });
    w.on('context-menu', (_e, p) => { this.menu(t, w, p); });
    w.on('focus', () => { this.d.event('page-focus'); });
    w.on('zoom-changed', (_e, dir) => { this.zoom(dir === 'in' ? 1 : -1, t); });
    w.on('destroyed', () => { if (this.list.includes(t)) this.drop(t); });
    w.on('did-create-window', win => { win.setMenuBarVisibility(false); this.wirePopup(win); });
    w.setWindowOpenHandler(h => this.opens(t, h));
    w.ipc.on('page:re', (_e, id: number, error: string | null, v: unknown) => { const a = this.asks.get(id); this.asks.delete(id); if (error) a?.no(new Error(error)); else a?.ok(v); });
  }
  private opens(t: Page, h: Electron.HandlerDetails): Electron.WindowOpenHandlerResponse {
    if (!isWeb(h.url) && h.url !== 'about:blank' && !h.url.startsWith('blob:')) return { action: 'deny' };
    // A small window keeps being one, because many sign-ins and payments talk to the page that opened them.
    if (h.disposition === 'new-window' && /(?:^|,)\s*(?:width|height|popup)/.test(h.features)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, parent: this.d.win, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: true, preload: path.join(import.meta.dirname, '../preload/page.cjs') } } };
    return { action: 'allow', outlivesOpener: true, createWindow: options => { const p = this.open({ url: h.url, secret: t.secret, near: t.id, back: h.disposition === 'background-tab', options: options as Electron.WebContentsViewConstructorOptions }); return p.view!.webContents; } };
  }
  private wirePopup(win: BrowserWindow): void {
    win.webContents.setWindowOpenHandler(h => { if (isWeb(h.url)) this.open({ url: h.url }); return { action: 'deny' }; });
    win.webContents.on('page-title-updated', (_e, title) => { win.setTitle(`${title} · ${hostOf(win.webContents.getURL())}`); });
  }
  private lastCert = new Map<string, string>();
  /** The person decided to go on in spite of the certificate, for this session only. */
  trust(t: Page): void { const h = URL.parse(t.error?.url ?? '')?.host ?? '', f = this.lastCert.get(h); if (!t.error?.cert || !f) return; this.trusted.add(`${h}|${f}`); this.go(t, t.error.url); }

  layout(box: Rectangle, cover: boolean): void { this.box = box; this.cover = cover; this.place(); }
  /** Only one page is in front. Those that Claude or a call are using stay awake out of sight. */
  place(): void {
    const { win } = this.d; if (win.isDestroyed()) return;
    for (const t of this.list) {
      const v = t.view; if (!v || v.webContents.isDestroyed()) continue;
      const front = t.id === this.active && !t.inner && !t.error && !this.cover;
      const [w, h] = win.getContentSize(), b = this.full === t.id ? { x: 0, y: 0, width: w!, height: h! } : this.box;
      if (!front && !t.chat && !this.awake.has(t.id)) { v.setVisible(false); continue; }
      v.setBounds(front ? b : { ...b, x: HUSH });
      v.setVisible(true);
    }
  }
  awake = new Set<number>();
  hold(t: Page, chat: string | undefined): void { t.chat = chat; this.wc(t)?.setBackgroundThrottling(!chat); this.place(); this.tell(); }

  show(id: number): void {
    const t = this.get(id); if (!t) return;
    if (this.full && this.full !== id) { void this.wc(this.get(this.full))?.executeJavaScript('document.exitFullscreen()').catch(() => {}); this.full = 0; }
    this.active = id; t.used = Date.now();
    // A tab from the last session loads when it is looked at.
    if (!t.inner && !t.view && t.url) this.go(t, t.url);
    this.place(); this.tell();
    if (!t.inner && !t.error) this.wc(t)?.focus(); else this.d.win.webContents.focus();
    this.d.event('shown', id);
  }
  close(id: number): void {
    const t = this.get(id); if (!t) return;
    const w = this.wc(t);
    if (!w) { this.drop(t); return; }
    // The page can still ask to stay.
    w.close({ waitForBeforeUnload: true });
  }
  private drop(t: Page): void {
    const i = this.list.indexOf(t); if (i < 0) return;
    this.list.splice(i, 1);
    if (this.full === t.id) this.full = 0;
    if (!t.secret && isWeb(t.url)) this.closed = [...this.closed, { url: t.url, title: t.title }].slice(-30);
    if (t.view && !this.d.win.isDestroyed()) this.d.win.contentView.removeChildView(t.view);
    t.view = undefined; this.awake.delete(t.id);
    this.d.gone(t.id);
    if (t.secret && !this.list.some(x => x.secret)) { void this.secrets?.clearStorageData(); this.secrets = undefined; }
    if (this.d.win.isDestroyed()) return;
    if (!this.list.length) this.open();
    else if (this.active === t.id) this.show((this.list.find(x => x.id === t.opener) ?? this.list[Math.min(i, this.list.length - 1)]!).id);
    this.tell();
  }
  reopen(): void { const c = this.closed.pop(); if (c) this.open({ url: c.url }); }
  move(id: number, to: number): void { const i = this.list.findIndex(t => t.id === id); if (i < 0) return; const [t] = this.list.splice(i, 1); this.list.splice(Math.max(0, Math.min(to, this.list.length)), 0, t!); this.tell(); }
  step(by: number): void { const i = this.list.findIndex(t => t.id === this.active); const n = this.list[(i + by + this.list.length) % this.list.length]; if (n) this.show(n.id); }
  zoom(by: number, t = this.now): void { const w = this.wc(t); if (!w) return; const STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5], z = w.getZoomFactor(), i = STEPS.findIndex(s => s >= z - 0.01); w.setZoomFactor(by ? STEPS[Math.max(0, Math.min(STEPS.length - 1, i + by))]! : 1); t!.zoom = w.getZoomFactor(); this.tell(); }

  /** Asks the script of one frame. */
  ask<K extends keyof PageOps>(f: WebFrameMain, op: K, ...args: Parameters<PageOps[K]>): Promise<Awaited<ReturnType<PageOps[K]>>> {
    return new Promise((ok, no) => {
      const id = ++this.seq, t = setTimeout(() => { this.asks.delete(id); no(new Error('The page does not answer.')); }, 10000);
      this.asks.set(id, { ok: v => { clearTimeout(t); ok(v as never); }, no: e => { clearTimeout(t); no(e); } });
      try { f.send('page', id, op, args); } catch (e) { clearTimeout(t); this.asks.delete(id); no(e as Error); }
    });
  }

  private menu(t: Page, w: WebContents, p: Electron.ContextMenuParams): void {
    const es = this.d.lang() === 'es', L = (a: string, b: string) => es ? a : b, m: MenuItemConstructorOptions[] = [], line = () => { if (m.length && m.at(-1)!.type !== 'separator') m.push({ type: 'separator' }); };
    if (isWeb(p.linkURL)) {
      m.push({ label: L('Abrir enlace en una pestaña nueva', 'Open link in new tab'), click: () => { this.open({ url: p.linkURL, secret: t.secret, near: t.id, back: true }); } },
        { label: L('Abrir enlace en una pestaña privada', 'Open link in private tab'), click: () => { this.open({ url: p.linkURL, secret: true }); } },
        { label: L('Copiar enlace', 'Copy link'), click: () => { void clipboard.writeText(p.linkURL); } }, { label: L('Guardar enlace', 'Save link'), click: () => { w.downloadURL(p.linkURL); } });
      line();
    }
    if (p.mediaType === 'image') {
      m.push({ label: L('Copiar imagen', 'Copy image'), click: () => { w.copyImageAt(p.x, p.y); } }, { label: L('Guardar imagen', 'Save image'), click: () => { w.downloadURL(p.srcURL); } });
      if (isWeb(p.srcURL)) m.push({ label: L('Abrir imagen en una pestaña nueva', 'Open image in new tab'), click: () => { this.open({ url: p.srcURL, near: t.id, secret: t.secret }); } });
      line();
    }
    if (p.isEditable) {
      for (const s of p.dictionarySuggestions.slice(0, 5)) m.push({ label: s, click: () => { w.replaceMisspelling(s); } });
      if (p.misspelledWord) m.push({ label: L('Agregar al diccionario', 'Add to dictionary'), click: () => { w.session.addWordToSpellCheckerDictionary(p.misspelledWord); } });
      line();
      m.push({ role: 'undo', label: L('Deshacer', 'Undo') }, { role: 'redo', label: L('Rehacer', 'Redo') }, { type: 'separator' }, { label: L('Cortar', 'Cut'), enabled: p.editFlags.canCut, click: () => { w.cut(); } });
    }
    if (p.selectionText || p.isEditable) m.push({ label: L('Copiar', 'Copy'), enabled: p.editFlags.canCopy, click: () => { w.copy(); } });
    if (p.isEditable) m.push({ label: L('Pegar', 'Paste'), enabled: p.editFlags.canPaste, click: () => { w.paste(); } }, { label: L('Pegar sin formato', 'Paste as plain text'), enabled: p.editFlags.canPaste, click: () => { w.pasteAndMatchStyle(); } });
    m.push({ label: L('Seleccionar todo', 'Select all'), click: () => { w.selectAll(); } });
    line();
    const words = p.selectionText.trim();
    if (words) m.push({ label: L('Preguntarle a Claude por esto', 'Ask Claude about this'), click: () => { this.d.event('ask-claude', { text: words.slice(0, 20000), from: t.title, url: t.url }); } }, { label: L(`Buscar «${words.slice(0, 30)}» en Google`, `Search Google for “${words.slice(0, 30)}”`), click: () => { this.open({ url: search(words.slice(0, 1000)), near: t.id, secret: t.secret }); } }, { type: 'separator' });
    else if (!p.linkURL && p.mediaType === 'none' && !p.isEditable) m.push({ label: L('Atrás', 'Back'), enabled: t.back, click: () => { w.navigationHistory.goBack(); } }, { label: L('Recargar', 'Reload'), click: () => { w.reload(); } }, { label: L('Imprimir…', 'Print…'), click: () => { w.print(); } }, { type: 'separator' });
    m.push({ label: L('Inspeccionar', 'Inspect'), click: () => { w.inspectElement(p.x, p.y); } });
    Menu.buildFromTemplate(m).popup({ window: this.d.win });
  }
  /** What to open again next time. */
  session(): { url: string; title: string; icon?: string; pinned: boolean; active: boolean }[] { return this.list.filter(t => !t.secret && isWeb(t.url) && !t.inner).map(t => ({ url: t.url, title: t.title, icon: t.icon, pinned: t.pinned, active: t.id === this.active })); }
  restore(l: ReturnType<Tabs['session']>): void {
    let on = 0;
    for (const s of l) { const t: Page = { id: this.next++, title: s.title, url: s.url, icon: s.icon, loading: false, back: false, forward: false, audible: false, muted: false, secret: false, pinned: s.pinned, blocked: 0, zoom: 1, used: 0 }; this.list.push(t); if (s.active) on = t.id; }
    if (this.list.length) this.show(on || this.list.at(-1)!.id);
  }
  typed(text: string): string { return toUrl(text); }
}
/** The engine and its version, as sites expect, plus the name of this browser: it does not pass itself off as another one. */
export const agent = (): string => `${app.userAgentFallback.replace(/ (?:Electron|Manwe|manwe-browser)\/\S+/g, '')} Manwe/${app.getVersion()}`;
export const shrink = (b: Buffer, width: number): string => { const i = nativeImage.createFromBuffer(b), s = i.getSize(); return (s.width > width ? i.resize({ width, quality: 'good' }) : i).toJPEG(75).toString('base64'); };
