import { BetaAbstractBrowserToolset20260801 as Toolset, ToolError, type BetaBrowserNavigateResult, type BetaBrowserState, type BetaConfirmContext, type BetaScreenshotResult, type BetaToolsetCallContext as Ctx } from '@anthropic-ai/sdk/helpers/beta/toolsets';
import type * as I from '@anthropic-ai/sdk/resources/beta';
import { nativeImage, type WebContents, type WebFrameMain } from 'electron';
import { randomUUID } from 'node:crypto';
import { hostOf, inSites, isNear, isWeb } from '../../shared/address.ts';
import { LOOKS, risky, type Target } from '../../shared/risk.ts';
import type { Page, Tabs } from '../tabs.ts';
import { chords, COMMANDS, modKeys, mods, one, type Key } from './keys.ts';

type Point = { type: 'coordinate'; x: number; y: number } | { type: 'ref'; ref: string };
type Any = { target?: Point; from?: Point; tab_id?: string; text?: string; url?: string; value?: unknown; paths?: string[] };
export interface Judge { name: string; text: string; site: string; risky: boolean; near: boolean }
export interface Hands {
  tabs: Tabs; chat: string; secret: boolean;
  reach(): 'task' | 'all'; banned(): string[];
  /** Whether it may be done, after asking the person when it has to. */
  allow(j: Judge): Promise<boolean>;
  did(name: string, text: string, site: string): void;
  file(path: string): { name: string; type: string; data: string };
}
/** Long side of the pictures. Bigger ones cost more and are not read better. */
const WIDE = 1280, TALL = 1100, PAGE = 50000;
const wait = (ms: number, s?: AbortSignal | null) => new Promise<void>(ok => { const t = setTimeout(ok, ms); s?.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
const quote = (s: string, n = 60): string => { const t = s.replace(/\s+/g, ' ').trim(); return `«${t.length > n ? `${t.slice(0, n)}…` : t}»`; };

/** The hands of Claude inside the browser: the official browser tool, over the tabs of the window. */
export class Hand extends Toolset {
  mine = new Set<number>(); on = 0;
  private news: NonNullable<BetaBrowserState['state_changes']> = [];
  private scale = new Map<number, number>(); private wired = new Map<number, () => void>(); private frames = new Map<string, string>(); private frameSeq = 0;
  constructor(private h: Hands) {
    super({
      configs: { file_upload: { enabled: true } },
      browserState: () => this.report(),
      urlPolicy: (_c, url) => { this.check(url); },
      confirm: c => this.judge(c),
      filePolicy: { resolveUploadPaths: (_c, p) => { p.forEach(x => this.h.file(x)); return p; }, resolveUploadDocuments: () => { throw new ToolError('Only files of the project or of this conversation can be uploaded, by their path.'); }, isPathVisible: () => false },
    });
  }

  /* ---------- tabs ---------- */
  private name = (t: Page): string => `tab-${t.id}`;
  /** The tabs of this conversation, or all of them when the person allows it. Private ones only if it began there. */
  private seen(): Page[] {
    const free = (t: Page) => this.mine.has(t.id) || (this.h.reach() === 'all' && !t.chat && !t.secret);
    return this.h.tabs.list.filter(t => free(t) && !inSites(hostOf(t.url), this.h.banned())).slice(0, 100);
  }
  private report(): BetaBrowserState {
    const l = this.seen(); if (!l.some(t => t.id === this.on)) this.on = l.at(-1)?.id ?? 0;
    const news = this.news; this.news = [];
    return { tabs: l.map(t => ({ tab_id: this.name(t), title: t.title, url: t.inner ? 'about:blank' : t.url, ...(t.id === this.on ? { active: true } : {}) })), ...(news.length ? { state_changes: news.filter(n => n.type !== 'tab_opened' || l.some(t => this.name(t) === n.tab_id)) } : {}) };
  }
  private tab(id?: string | null): Page {
    const l = this.seen(), t = id ? l.find(x => this.name(x) === id) : l.find(x => x.id === this.on) ?? l.at(-1);
    if (t) return t;
    if (id || l.length) throw new ToolError(`There is no tab ${id ?? ''}. Call list_tabs.`);
    throw new ToolError('No tab is open for you. Call new_tab first.');
  }
  take(t: Page): void { this.mine.add(t.id); this.on = t.id; this.h.tabs.hold(t, this.h.chat); }
  private web(id?: string | null): { t: Page; w: WebContents } {
    const t = this.tab(id), w = this.h.tabs.wc(t);
    if (!w || t.inner) throw new ToolError('This tab is empty. Use navigate to open a page.');
    if (t.error) throw new ToolError(`The page could not be opened (${t.error.code}).`);
    if (inSites(hostOf(w.getURL()), this.h.banned())) throw new ToolError('The person does not let you use this site.');
    if (!this.mine.has(t.id) || t.chat !== this.h.chat) this.take(t);
    this.on = t.id; this.hook(t, w);
    return { t, w };
  }
  /** Follows what a tab does while it is being used: new tabs and dialogs. */
  private hook(t: Page, w: WebContents): void {
    if (this.wired.has(t.id) && w.debugger.isAttached()) return;
    this.wired.get(t.id)?.();
    try { w.debugger.attach('1.3'); } catch (e) { if (!w.debugger.isAttached()) throw new ToolError(`The tab cannot be used now: ${String((e as Error).message)}`); }
    const hear = (_e: unknown, m: string, p: { type?: string; message?: string }) => {
      if (m !== 'Page.javascriptDialogOpening') return;
      const kind = p.type ?? 'dialog';
      // A question of the page is never answered with yes on its own. A plain notice is only closed.
      w.debugger.sendCommand('Page.handleJavaScriptDialog', { accept: kind === 'alert' || kind === 'beforeunload' }).catch(() => {});
      this.news.push({ type: 'dialog_dismissed', kind, message: p.message });
    };
    w.debugger.on('message', hear);
    void w.debugger.sendCommand('Page.enable').catch(() => {});
    void w.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
    this.wired.set(t.id, () => { if (w.isDestroyed()) return; w.debugger.off('message', hear); if (w.debugger.isAttached()) { try { w.debugger.detach(); } catch { /* gone */ } } });
  }
  opened(t: Page): void { if (t.opener && this.mine.has(t.opener) && !this.mine.has(t.id)) { this.take(t); this.news.push({ type: 'tab_opened', tab_id: this.name(t) }); } }
  gone(id: number): void { this.mine.delete(id); this.wired.delete(id); this.scale.delete(id); if (this.on === id) this.on = 0; }
  /** A link or a redirect that leads where Claude may not go. */
  refuses(t: Page, url: string): boolean {
    if (!this.mine.has(t.id) || !isWeb(url)) return false;
    const bad = inSites(hostOf(url), this.h.banned()) || (isNear(url) && !isNear(t.url) && !this.nearOk.has(hostOf(url)));
    if (bad) this.news.push({ type: 'navigation_refused' });
    return bad;
  }
  private nearOk = new Set<string>();
  download(url: string, id: string, ok: boolean): void { this.news.push(ok ? { type: 'download_completed', download_id: id, url } : { type: 'download_failed', download_id: id, url, error: 'The download did not finish.' } as never); }
  /** Gives the tabs back to the person. */
  release(): void { for (const f of this.wired.values()) f(); this.wired.clear(); for (const id of this.mine) { const t = this.h.tabs.get(id); if (t?.chat === this.h.chat) this.h.tabs.hold(t, undefined); } }

  /* ---------- permission ---------- */
  private address(url: string): string { return /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(url) ? url : `https://${url}`; }
  private check(url: string): void {
    const u = this.address(url.trim());
    if (u !== 'about:blank' && (!isWeb(u) || !URL.canParse(u))) throw new ToolError('Only http and https addresses can be opened.');
    if (inSites(hostOf(u), this.h.banned())) throw new ToolError('The person does not let you use this site.');
  }
  private async about(name: string, i: Any, id?: string): Promise<Target | undefined> {
    const t = this.tab(id ?? i.tab_id), w = this.h.tabs.wc(t); if (!w || t.inner) return undefined;
    if (i.target) return (i.target.type === 'ref' ? (await this.place(t, w, i.target.ref)).target : await this.under(t, w, i.target.x, i.target.y)) ?? undefined;
    if (name === 'key' || name === 'hold_key' || name === 'type') return await this.focused(w) ?? undefined;
    return undefined;
  }
  private async judge(c: BetaConfirmContext): Promise<boolean> {
    const i = c.input as Any, name = c.member, L = LOOKS.has(name);
    if (L) return true;
    const near = name === 'navigate' && isNear(this.address(i.url ?? ''));
    if (name === 'navigate' && /^(?:back|forward|reload)$/.test(i.url ?? '')) return true;
    if (name === 'close_tab') { const t = this.tab(i.tab_id); return this.mine.has(t.id) && !!t.opener || this.h.allow({ name, text: quote(t.title || t.url), site: hostOf(t.url), risky: false, near: false }); }
    const what = name === 'navigate' ? undefined : await this.about(name, i);
    // Before anything is asked: nobody can say yes to this.
    if (what?.secret && /^(?:type|form_input|key|hold_key)$/.test(name) && !(name === 'key' && /^(?:Tab|Escape|Enter|Return)$/i.test(i.text ?? ''))) throw new ToolError('This field takes a password, a code or a card. Only the person types there: call ask_person with kind "takeover".');
    const site = name === 'navigate' ? hostOf(this.address(i.url!)) : hostOf(this.tab(i.tab_id).url);
    const text = name === 'navigate' ? i.url! : [what?.name ? quote(what.name) : i.target?.type === 'coordinate' ? `${i.target.x}, ${i.target.y}` : '', name === 'type' || name === 'key' || name === 'hold_key' ? quote(i.text ?? '', 300) : name === 'form_input' ? quote(String(i.value), 300) : name === 'file_upload' ? (i.paths ?? []).join(', ') : ''].filter(Boolean).join(' ← ');
    return this.h.allow({ name, text, site, risky: risky(name, i, what), near });
  }
  protected override async execute(ctx: Ctx, name: Parameters<Toolset['execute']>[1], input: Parameters<Toolset['execute']>[2]) {
    const i = input as Any, t = i.tab_id ? this.h.tabs.list.find(x => this.name(x) === i.tab_id) : this.h.tabs.get(this.on);
    this.h.did(name, name === 'navigate' ? i.url ?? '' : i.text !== undefined ? quote(i.text, 200) : i.value !== undefined ? quote(String(i.value), 200) : (input as { query?: string }).query ?? '', t ? hostOf(t.url) : '');
    return super.execute(ctx, name, input);
  }

  /* ---------- frames ---------- */
  private ready(w: WebContents): WebFrameMain[] { return w.mainFrame.framesInSubtree.filter(f => !f.isDestroyed() && (f === w.mainFrame || (isWeb(f.url) || f.url === 'about:srcdoc' || f.url === 'about:blank'))).slice(0, 25); }
  /** References of the main page are ref_1; those of a frame inside it carry its number: ref_f2_1. */
  private prefix(w: WebContents, f: WebFrameMain): string { if (f === w.mainFrame) return 'ref_'; const k = `${f.processId}:${f.frameToken}`; let n = this.frames.get(k); if (!n) { n = `f${++this.frameSeq}`; this.frames.set(k, n); } return `ref_${n}_`; }
  private frameOf(w: WebContents, ref: string): WebFrameMain {
    const p = /^(ref_(?:f\d+_)?)\d+$/.exec(ref)?.[1], f = p && this.ready(w).find(x => this.prefix(w, x) === p);
    if (!f) throw new ToolError(`${ref} is stale or not found on the current page. Read the page again to get fresh references.`);
    return f;
  }
  private async origin(f: WebFrameMain): Promise<{ x: number; y: number }> {
    let x = 0, y = 0;
    for (let c: WebFrameMain = f; c.parent; c = c.parent) {
      const token = randomUUID(), at = this.h.tabs.ask(c.parent, 'frame', token);
      await this.h.tabs.ask(c, 'announce', token);
      const p = await at; if (!p) throw new ToolError('The frame that holds this element could not be located. Use a screenshot and coordinates.');
      x += p.x; y += p.y;
    }
    return { x, y };
  }
  private async place(t: Page, w: WebContents, ref: string): Promise<{ x: number; y: number; target: Target }> {
    const f = this.frameOf(w, ref), p = await this.h.tabs.ask(f, 'place', ref);
    if (!p) throw new ToolError(`${ref} is stale or not found on the current page. Read the page again to get fresh references.`);
    const o = await this.origin(f); void t;
    return { x: p.x + o.x, y: p.y + o.y, target: p.target };
  }
  /** From the pixels of the last picture to those of the page. */
  private css(t: Page, p: { x: number; y: number }): { x: number; y: number } { const s = this.scale.get(t.id) ?? 1; return { x: p.x / s, y: p.y / s }; }
  private async under(t: Page, w: WebContents, x: number, y: number): Promise<Target | null> {
    const p = this.css(t, { x, y }), z = w.getZoomFactor(), top = { x: p.x / z, y: p.y / z };
    const hit = await this.h.tabs.ask(w.mainFrame, 'at', top.x, top.y);
    if (hit?.role !== 'iframe') return hit;
    for (const f of this.ready(w).slice(1).reverse()) { try { const o = await this.origin(f), i = await this.h.tabs.ask(f, 'at', top.x - o.x, top.y - o.y); if (i && i.role !== 'iframe') return i; } catch { /* another one */ } }
    return hit;
  }
  private async focused(w: WebContents): Promise<Target | null> { const f = w.focusedFrame && !w.focusedFrame.isDestroyed() && w.focusedFrame.top === w.mainFrame ? w.focusedFrame : w.mainFrame; const a = await this.h.tabs.ask(f, 'focus').catch(() => null); if (a) return a; for (const x of this.ready(w)) { const b = await this.h.tabs.ask(x, 'focus').catch(() => null); if (b) return b; } return null; }
  private async point(t: Page, w: WebContents, p: Point): Promise<{ x: number; y: number }> {
    const z = w.getZoomFactor();
    if (p.type === 'ref') { const r = await this.place(t, w, p.ref); return { x: r.x * z, y: r.y * z }; }
    const r = this.css(t, p), b = t.view!.getBounds();
    if (!(r.x >= 0 && r.y >= 0 && r.x < b.width && r.y < b.height)) throw new ToolError(`(${p.x}, ${p.y}) is outside the page.`);
    return r;
  }

  /* ---------- mouse and keyboard ---------- */
  private send(w: WebContents, m: string, p: object): Promise<unknown> { return w.debugger.sendCommand(m, p).catch((e: Error) => { throw new ToolError(`The page did not take the action: ${e.message}`); }); }
  private mouse(w: WebContents, type: string, at: { x: number; y: number }, more: object = {}): Promise<unknown> { return this.send(w, 'Input.dispatchMouseEvent', { type, ...at, ...more }); }
  private async click(i: { target: Point; modifiers?: string; tab_id?: string | null }, button: 'left' | 'right' | 'middle', times: number, s?: AbortSignal | null): Promise<void> {
    const { t, w } = this.web(i.tab_id), at = await this.point(t, w, i.target), modifiers = mods(i.modifiers), buttons = { left: 1, right: 2, middle: 4 }[button];
    await this.mouse(w, 'mouseMoved', at, { modifiers });
    for (let n = 1; n <= times; n++) { await this.mouse(w, 'mousePressed', at, { button, buttons, clickCount: n, modifiers }); await this.mouse(w, 'mouseReleased', at, { button, buttons: 0, clickCount: n, modifiers }); }
    await this.settle(w, s);
  }
  /** Waits for what the action started, without waiting forever for pages that never stop loading. */
  private async settle(w: WebContents, s?: AbortSignal | null, most = 12000): Promise<void> {
    await wait(180, s);
    const end = Date.now() + most;
    while (!w.isDestroyed() && w.isLoadingMainFrame() && Date.now() < end && !s?.aborted) await wait(100, s);
    if (!w.isDestroyed()) await wait(120, s);
  }
  private async press(w: WebContents, k: Key, modifiers: number, hold = 0, s?: AbortSignal | null): Promise<void> {
    const p = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, modifiers }, cmd = modifiers & 6 ? COMMANDS[k.key.toLowerCase()] : undefined;
    await this.send(w, 'Input.dispatchKeyEvent', { type: k.text ? 'keyDown' : 'rawKeyDown', ...p, ...(k.text ? { text: k.text, unmodifiedText: k.text } : {}), ...(cmd ? { commands: [cmd] } : {}) });
    if (hold) await wait(hold, s);
    await this.send(w, 'Input.dispatchKeyEvent', { type: 'keyUp', ...p });
  }
  private async combo(w: WebContents, c: ReturnType<typeof chords>[number], hold = 0, s?: AbortSignal | null): Promise<void> {
    const down = modKeys(c.mod); let m = 0;
    const bit = (k: Key) => mods(k.key);
    for (const k of down) { m |= bit(k); await this.send(w, 'Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, modifiers: m }); }
    if (c.key) await this.press(w, c.key, m, hold, s); else if (hold) await wait(hold, s);
    for (const k of down.reverse()) { m &= ~bit(k); await this.send(w, 'Input.dispatchKeyEvent', { type: 'keyUp', key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, modifiers: m }); }
  }

  /* ---------- the tool ---------- */
  protected override async navigate(c: Ctx, i: I.BetaBrowserNavigateInput): Promise<BetaBrowserNavigateResult> {
    let t: Page; try { t = this.tab(i.tab_id); } catch (e) { if (i.tab_id) throw e; t = this.h.tabs.open({ back: true, secret: this.h.secret }); }
    if (!this.mine.has(t.id)) this.take(t);
    this.on = t.id;
    const w0 = this.h.tabs.wc(t), url = i.url.trim();
    if (/^(?:back|forward|reload)$/.test(url)) {
      const { w } = this.web(i.tab_id), h = w.navigationHistory;
      if (url === 'back') { if (!h.canGoBack()) throw new ToolError('There is no previous page.'); h.goBack(); } else if (url === 'forward') { if (!h.canGoForward()) throw new ToolError('There is no next page.'); h.goForward(); } else w.reload();
      await this.settle(w, c.signal, 20000);
      return { url: w.getURL(), title: w.getTitle() };
    }
    this.check(url); if (isNear(this.address(url))) this.nearOk.add(hostOf(this.address(url)));
    let status: number | undefined;
    this.h.tabs.go(t, this.address(url));
    const w = this.h.tabs.wc(t)!, got = (_e: unknown, _u: string, code: number) => { status = code; };
    if (w !== w0) this.hook(t, w);
    w.on('did-navigate', got);
    try { await this.settle(w, c.signal, 25000); } finally { if (!w.isDestroyed()) w.off('did-navigate', got); }
    if (t.error) throw new ToolError(`The page could not be opened: ${t.error.code}.`);
    if (inSites(hostOf(w.getURL()), this.h.banned())) throw new ToolError('It led to a site that the person does not let you use.');
    return { url: w.getURL(), status, title: w.getTitle() };
  }
  private async shot(t: Page, w: WebContents, part?: [number, number, number, number]): Promise<BetaScreenshotResult> {
    this.h.tabs.place();
    const b = t.view!.getBounds(), rect = part && { x: Math.round(part[0]), y: Math.round(part[1]), width: Math.round(part[2] - part[0]), height: Math.round(part[3] - part[1]) };
    let img = nativeImage.createEmpty();
    // The first picture of a page that was hidden can come out empty.
    for (let n = 0; n < 8 && img.isEmpty(); n++) { if (n) await wait(150); img = await w.capturePage(rect, { stayHidden: false }).catch(() => nativeImage.createEmpty()); }
    if (img.isEmpty()) throw new ToolError('The page could not be photographed. Use read_page.');
    const W = rect?.width ?? b.width, H = rect?.height ?? b.height, s = part ? Math.min(WIDE / W, TALL / H, 3) : Math.min(1, WIDE / W, TALL / H);
    if (!part) this.scale.set(t.id, s);
    return { data: img.resize({ width: Math.round(W * s), height: Math.round(H * s), quality: 'best' }).toJPEG(80).toString('base64'), mediaType: 'image/jpeg' };
  }
  protected override screenshot(_c: Ctx, i: I.BetaBrowserScreenshotInput): Promise<BetaScreenshotResult> { const { t, w } = this.web(i.tab_id); return this.shot(t, w); }
  protected override zoom(_c: Ctx, i: I.BetaBrowserZoomInput): Promise<BetaScreenshotResult> {
    const { t, w } = this.web(i.tab_id), r = i.region as unknown as number[], b = t.view!.getBounds(), p = this.css(t, { x: r[0]!, y: r[1]! }), q = this.css(t, { x: r[2]!, y: r[3]! });
    const box: [number, number, number, number] = [Math.max(0, p.x), Math.max(0, p.y), Math.min(b.width, q.x), Math.min(b.height, q.y)];
    if (!(box[2] - box[0] >= 4 && box[3] - box[1] >= 4)) throw new ToolError('That region is empty.');
    return this.shot(t, w, box);
  }
  protected override left_click(c: Ctx, i: I.BetaBrowserLeftClickInput) { return this.click(i as never, 'left', 1, c.signal); }
  protected override right_click(c: Ctx, i: I.BetaBrowserRightClickInput) { return this.click(i as never, 'right', 1, c.signal); }
  protected override middle_click(c: Ctx, i: I.BetaBrowserMiddleClickInput) { return this.click(i as never, 'middle', 1, c.signal); }
  protected override double_click(c: Ctx, i: I.BetaBrowserDoubleClickInput) { return this.click(i as never, 'left', 2, c.signal); }
  protected override triple_click(c: Ctx, i: I.BetaBrowserTripleClickInput) { return this.click(i as never, 'left', 3, c.signal); }
  protected override async hover(c: Ctx, i: I.BetaBrowserHoverInput) { const { t, w } = this.web(i.tab_id); await this.mouse(w, 'mouseMoved', await this.point(t, w, i.target as Point)); await wait(250, c.signal); }
  protected override async mouse_move(c: Ctx, i: I.BetaBrowserMouseMoveInput) { return this.hover(c, i as never); }
  protected override async left_mouse_down(_c: Ctx, i: I.BetaBrowserLeftMouseDownInput) { const { t, w } = this.web(i.tab_id); await this.mouse(w, 'mousePressed', await this.point(t, w, i.target as Point), { button: 'left', buttons: 1, clickCount: 1 }); }
  protected override async left_mouse_up(c: Ctx, i: I.BetaBrowserLeftMouseUpInput) { const { t, w } = this.web(i.tab_id); await this.mouse(w, 'mouseReleased', await this.point(t, w, i.target as Point), { button: 'left', clickCount: 1 }); await this.settle(w, c.signal); }
  protected override async left_click_drag(c: Ctx, i: I.BetaBrowserLeftClickDragInput) {
    const { t, w } = this.web(i.tab_id), a = await this.point(t, w, i.from as Point), b = await this.point(t, w, i.target as Point), held = { button: 'left', buttons: 1 };
    await this.mouse(w, 'mouseMoved', a); await this.mouse(w, 'mousePressed', a, { ...held, clickCount: 1 });
    for (let n = 1; n <= 8; n++) { await this.mouse(w, 'mouseMoved', { x: a.x + (b.x - a.x) * n / 8, y: a.y + (b.y - a.y) * n / 8 }, held); await wait(16); }
    await this.mouse(w, 'mouseReleased', b, { button: 'left', clickCount: 1 }); await this.settle(w, c.signal);
  }
  protected override async scroll(c: Ctx, i: I.BetaBrowserScrollInput) {
    const { t, w } = this.web(i.tab_id), at = await this.point(t, w, i.target as Point), n = Math.max(1, Math.min(10, i.scroll_amount ?? 3)) * 120, d = i.scroll_direction;
    await this.mouse(w, 'mouseWheel', at, { deltaX: d === 'left' ? -n : d === 'right' ? n : 0, deltaY: d === 'up' ? -n : d === 'down' ? n : 0 }); await wait(350, c.signal);
  }
  protected override async scroll_to(_c: Ctx, i: I.BetaBrowserScrollToInput) { const { t, w } = this.web(i.tab_id); await this.place(t, w, i.target.ref); await wait(150); }
  protected override async type_(c: Ctx, i: I.BetaBrowserTypeInput) {
    const { w } = this.web(i.tab_id), l = i.text.replace(/\r\n?/g, '\n');
    // Key by key when it is short, because some pages only listen to keys. Long text goes in at once.
    if (l.length <= 300) for (const ch of l) { if (c.signal?.aborted) return; const k = ch === '\n' ? one('Enter') : one(ch === ' ' ? 'space' : ch); if (k.code) await this.press(w, k, /^[A-Z]$/.test(ch) ? 8 : 0); else await this.send(w, 'Input.insertText', { text: ch }); }
    else await this.send(w, 'Input.insertText', { text: l });
    if (l.includes('\n')) await this.settle(w, c.signal); else await wait(80);
  }
  protected override async key(c: Ctx, i: I.BetaBrowserKeyInput) { const { w } = this.web(i.tab_id), l = this.keys(i.text); for (let n = Math.max(1, Math.min(100, i.repeat ?? 1)); n > 0 && !c.signal?.aborted; n--) for (const k of l) await this.combo(w, k); await this.settle(w, c.signal); }
  protected override async hold_key(c: Ctx, i: I.BetaBrowserHoldKeyInput) { const { w } = this.web(i.tab_id); for (const k of this.keys(i.text)) await this.combo(w, k, Math.max(0, Math.min(30, i.duration)) * 1000, c.signal); }
  private keys(s: string) { try { return chords(s); } catch (e) { throw new ToolError((e as Error).message); } }
  protected override async wait(c: Ctx, i: I.BetaBrowserWaitInput) { await wait(Math.max(0, Math.min(30, i.duration)) * 1000, c.signal); }

  protected override async read_page(_c: Ctx, i: I.BetaBrowserReadPageInput): Promise<string> {
    const { w } = this.web(i.tab_id), q = { filter: i.filter as 'interactive' | 'all' | undefined, depth: i.depth ?? 15 };
    if (i.ref) { const f = this.frameOf(w, i.ref), s = await this.h.tabs.ask(f, 'read', { ...q, ref: i.ref, prefix: this.prefix(w, f), max: PAGE }); if (!s) throw new ToolError(`${i.ref} is stale or not found on the current page. Read the page again to get fresh references.`); return s; }
    let out = await this.h.tabs.ask(w.mainFrame, 'read', { ...q, prefix: 'ref_', max: PAGE });
    for (const f of this.ready(w).slice(1)) { if (out.length > PAGE - 500) break; const s = await this.h.tabs.ask(f, 'read', { ...q, prefix: this.prefix(w, f), max: PAGE - out.length - 200 }).catch(() => ''); if (s) out += `\n\niframe ${f.url.slice(0, 120)}\n${s.replace(/^/gm, '  ')}`; }
    return out;
  }
  protected override async find(_c: Ctx, i: I.BetaBrowserFindInput): Promise<string> {
    const { w } = this.web(i.tab_id), l = (await Promise.all(this.ready(w).map(f => this.h.tabs.ask(f, 'find', { query: i.query, prefix: this.prefix(w, f) }).catch(() => [])))).flat().sort((a, b) => b.score - a.score).slice(0, 20);
    return l.length ? l.map(x => x.line).join('\n') : 'Nothing matches those words. The search compares words, so try the ones the page shows, or use read_page.';
  }
  protected override get_page_text(_c: Ctx, i: I.BetaBrowserGetPageTextInput): Promise<string> { const { w } = this.web(i.tab_id); return this.h.tabs.ask(w.mainFrame, 'text', PAGE); }
  protected override async form_input(_c: Ctx, i: I.BetaBrowserFormInputInput) {
    const { w } = this.web(i.tab_id), r = await this.h.tabs.ask(this.frameOf(w, i.target.ref), 'fill', i.target.ref, i.value);
    if (r === 'stale') throw new ToolError(`${i.target.ref} is stale or not found on the current page. Read the page again to get fresh references.`);
    if (r) throw new ToolError(r === 'secret' ? 'Only the person fills this field: call ask_person with kind "takeover".' : r);
  }
  protected override async file_upload(_c: Ctx, i: I.BetaBrowserFileUploadInput) {
    const { w } = this.web(i.tab_id), r = await this.h.tabs.ask(this.frameOf(w, i.target.ref), 'files', i.target.ref, (i.paths ?? []).map(p => this.h.file(p)));
    if (r) throw new ToolError(r === 'stale' ? 'That reference is stale. Read the page again.' : r);
  }
  private entry = (t: Page) => ({ tab_id: this.name(t), title: t.title, url: t.inner ? 'about:blank' : t.url, active: true });
  protected override new_tab() { const from = this.h.tabs.get(this.on), t = this.h.tabs.open({ back: true, near: from?.id, secret: this.h.secret }); this.take(t); this.news = this.news.filter(n => n.type !== 'tab_opened' || n.tab_id !== this.name(t)); return this.entry(t); }
  protected override switch_tab(_c: Ctx, i: I.BetaBrowserSwitchTabInput) { const t = this.tab(i.tab_id); this.take(t); return this.entry(t); }
  protected override list_tabs() { return this.report().tabs; }
  protected override close_tab(_c: Ctx, i: I.BetaBrowserCloseTabInput) { this.h.tabs.close(this.tab(i.tab_id).id); }
}
