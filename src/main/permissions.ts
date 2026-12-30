import { desktopCapturer, ipcMain, session, webContents, type Session, type WebContents } from 'electron';
import { randomUUID } from 'node:crypto';
import { hostOf } from '../shared/address.ts';
import type { Prompt, PromptAnswer } from '../shared/types.ts';
import type { Store } from './store.ts';
import type { Tabs } from './tabs.ts';

type NewPrompt = Prompt extends infer P ? P extends Prompt ? Omit<P, 'id'> : never : never;
/** What any site may do without a question, as in the other browsers. */
const FREE = new Set(['fullscreen', 'pointerLock', 'keyboardLock', 'clipboard-sanitized-write', 'storage-access', 'top-level-storage-access', 'mediaKeySystem', 'speaker-selection', 'accessibility-events', 'background-sync', 'payment-handler', 'sensors', 'screen-wake-lock', 'persistent-storage']);
const ASK = new Set(['media', 'geolocation', 'notifications', 'clipboard-read', 'midi', 'midiSysex', 'fileSystem', 'openExternal', 'window-management', 'idle-detection']);
const originOf = (u: string): string => URL.parse(u)?.origin ?? '';

/** Asks the person what each site may do, and remembers it. */
export class Permissions {
  private open = new Map<string, { p: Prompt; done: (a: PromptAnswer) => void; from?: WebContents }>(); private once = new Set<string>();
  constructor(private s: Store<Record<string, boolean>>, private tabs: () => Tabs, private show: (l: Prompt[]) => void, private quiet: (w: WebContents) => boolean) {
    ipcMain.on('undecided', e => { const o = originOf(e.sender.getURL()); e.returnValue = ['notifications', 'geolocation', 'media'].filter(w => this.s.value[`${o}|${w}`] === undefined); });
  }
  get list(): Prompt[] { return [...this.open.values()].map(x => x.p); }
  get kept(): Record<string, boolean> { return this.s.value; }
  forget(key?: string): void { this.once.clear(); this.s.set(key ? Object.fromEntries(Object.entries(this.s.value).filter(([k]) => k !== key)) : {}); }
  ask(p: NewPrompt, from?: WebContents): Promise<PromptAnswer> {
    return new Promise(ok => {
      const id = randomUUID(), done = (a: PromptAnswer) => { if (!this.open.delete(id)) return; from?.off('destroyed', gone); from?.off('did-navigate', gone); this.show(this.list); ok(a); }, gone = () => { done({ ok: false }); };
      from?.once('destroyed', gone); from?.once('did-navigate', gone);
      this.open.set(id, { p: { ...p, id } as Prompt, done, from }); this.show(this.list);
    });
  }
  answer(id: string, a: PromptAnswer): void { this.open.get(id)?.done(a); }

  attach(s: Session, secret: boolean): void {
    const what = (kind: string, d: { externalURL?: string }) => kind === 'openExternal' ? `open:${URL.parse(d.externalURL ?? '')?.protocol ?? ''}` : kind;
    const known = (key: string) => this.once.has(key) || (secret ? undefined : this.s.value[key]);
    s.setPermissionCheckHandler((_w, kind, origin) => FREE.has(kind) || (kind as string) === 'deprecated-sync-clipboard-read' || known(`${originOf(origin)}|${kind}`) === true);
    s.setPermissionRequestHandler((w, kind, done, d) => {
      if (FREE.has(kind)) { done(true); return; }
      if (kind === 'display-capture') { done(true); return; }
      const o = originOf(d.requestingUrl || w.getURL()), key = `${o}|${what(kind, d as never)}`, before = known(key);
      // Reading a file that the person has just chosen needs no second question. Writing it does.
      if ((kind as string) === 'fileSystem' && (d as { fileAccessType?: string }).fileAccessType === 'readable') { done(true); return; }
      if (before !== undefined || !ASK.has(kind) || !o) { done(!!before); return; }
      // While Claude drives the tab nobody has seen the question: it stays as a no, for now.
      if (this.quiet(w)) { done(false); return; }
      const m = (d as { mediaTypes?: string[] }).mediaTypes ?? [], p = kind === 'media' ? m.length > 1 ? 'camera+mic' : m[0] === 'video' ? 'camera' : 'mic' : kind;
      void this.ask({ kind: 'permission', origin: o, what: p, detail: kind === 'openExternal' ? (d as { externalURL?: string }).externalURL?.slice(0, 200) : (d as { filePath?: string }).filePath }, w).then(a => {
        if (a.remember && !secret) { this.s.value[key] = a.ok; this.s.later(); } else if (a.ok) this.once.add(key);
        done(a.ok);
      });
    });
    s.setDisplayMediaRequestHandler((q, done) => {
      void (async () => {
        const f = q.frame; if (!f) { done({}); return; }
        const w = webContents.fromFrame(f), tabs = this.tabs().list.filter(t => !t.secret && !t.inner && this.tabs().wc(t));
        const found = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: false }).catch(() => []);
        const a = await this.ask({ kind: 'share', origin: originOf(q.securityOrigin || f.url), sources: [...found.map(x => ({ id: x.id, name: x.name, image: x.thumbnail.isEmpty() ? '' : x.thumbnail.toDataURL() })), ...tabs.map(t => ({ id: `tab:${t.id}`, name: t.title || hostOf(t.url), image: '' }))] }, w ?? undefined);
        const tab = a.source?.startsWith('tab:') ? this.tabs().wc(this.tabs().get(Number(a.source.slice(4)))) : undefined, src = found.find(x => x.id === a.source);
        if (!a.ok || (!tab && !src)) { done({}); return; }
        if (tab) { tab.setBackgroundThrottling(false); done({ video: tab.mainFrame, ...(q.audioRequested && a.audio ? { audio: tab.mainFrame, enableLocalEcho: true } : {}) }); }
        else done({ video: src, ...(q.audioRequested && a.audio && process.platform === 'win32' ? { audio: 'loopback' as const } : {}) });
      })().catch(() => { try { done({}); } catch { /* the page is gone */ } });
    });
  }
}
export const uiSession = (): Session => session.defaultSession;
