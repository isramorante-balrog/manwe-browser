import { FiltersEngine, Request } from '@ghostery/adblocker';
import { getDomain } from 'tldts-experimental';
import { app, ipcMain, net, type IpcMainEvent, type IpcMainInvokeEvent, type Session, type WebContents } from 'electron';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { hostOf, inSites } from '../shared/address.ts';
import { save } from './store.ts';

const DAY = 86400_000;
interface Deps { on(): boolean; paused(): string[]; blocked(w: number): void; /** Tests bring their own rules. */ rules?: string }

/** Stops ads and trackers with the public lists (EasyList, EasyPrivacy, uBlock Origin), kept up to date by Ghostery. */
export class Ads {
  private engine?: FiltersEngine;
  at = 0; error = '';
  private file = path.join(app.getPath('userData'), 'ads.bin');
  constructor(private d: Deps) {
    ipcMain.on('ads:first', (e, url: string) => { e.returnValue = this.clean(e, url, true); });
    ipcMain.handle('ads:more', (e, url: string, seen: { ids: string[]; classes: string[]; hrefs: string[] }) => this.clean(e, url, false, seen));
  }
  async load(): Promise<void> {
    if (this.d.rules !== undefined) { this.engine = FiltersEngine.parse(this.d.rules); this.at = Date.now(); return; }
    if (existsSync(this.file)) { try { this.engine = FiltersEngine.deserialize(readFileSync(this.file)); this.at = statSync(this.file).mtimeMs; } catch { /* made by another version of the engine */ } }
    if (!this.engine || Date.now() - this.at > DAY) { if (this.engine) void this.update(); else await this.update(); }
    setInterval(() => { if (Date.now() - this.at > DAY) void this.update(); }, 3600_000).unref();
  }
  async update(): Promise<void> {
    try {
      // The ready-made engine first. If it was made for another version, the lists are read one by one.
      const e = await FiltersEngine.fromPrebuiltAdsAndTracking((u: string) => net.fetch(u));
      this.engine = e; this.at = Date.now(); this.error = '';
      save(this.file, e.serialize());
    } catch (e) { this.error = String((e as Error).message ?? e); }
  }
  get ready(): boolean { return !!this.engine; }
  private off(page: string): boolean { return !this.engine || !this.d.on() || inSites(hostOf(page), this.d.paused()); }

  attach(s: Session): void {
    s.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (q, done) => {
      if (q.resourceType === 'mainFrame' || !q.webContentsId) { done({}); return; }
      const page = q.webContents?.getURL() || q.referrer;
      if (this.off(page)) { done({}); return; }
      const { redirect, match } = this.engine!.match(Request.fromRawDetails({ requestId: String(q.id), url: q.url, type: (q.resourceType || 'other') as never, sourceUrl: q.frame?.url && /^http/.test(q.frame.url) ? q.frame.url : q.referrer || page, tabId: q.webContentsId }));
      if (redirect) { this.d.blocked(q.webContentsId); done({ redirectURL: redirect.dataUrl }); }
      else if (match) { this.d.blocked(q.webContentsId); done({ cancel: true }); }
      else done({});
    });
    s.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'], types: ['mainFrame', 'subFrame'] }, (q, done) => {
      const page = q.resourceType === 'mainFrame' ? q.url : q.webContents?.getURL() ?? q.url;
      const add = this.off(page) ? undefined : this.engine!.getCSPDirectives(Request.fromRawDetails({ url: q.url, type: q.resourceType as never, sourceUrl: q.url }));
      // A second policy next to the one of the site: both apply, and neither loosens the other.
      if (add) done({ responseHeaders: { ...q.responseHeaders, 'Content-Security-Policy': [...Object.entries(q.responseHeaders ?? {}).filter(([k]) => k.toLowerCase() === 'content-security-policy').flatMap(([, v]) => v), add] } });
      else done({});
    });
  }
  private clean(e: IpcMainEvent | IpcMainInvokeEvent, url: string, first: boolean, seen?: { ids: string[]; classes: string[]; hrefs: string[] }) {
    if (typeof url !== 'string' || this.off((e.sender as WebContents).getURL() || url) || inSites(hostOf(url), this.d.paused())) return null;
    const u = URL.parse(url); if (!u) return null;
    const c = this.engine!.getCosmeticsFilters({ url, hostname: u.hostname, domain: getDomain(u.hostname) ?? u.hostname, ...seen, getBaseRules: first, getInjectionRules: first, getExtendedRules: false, getRulesFromHostname: first, getRulesFromDOM: !first });
    return c.active === false ? null : { styles: c.styles, scripts: c.scripts };
  }
}
