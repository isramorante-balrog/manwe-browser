import { app, dialog, shell, type BrowserWindow, type DownloadItem, type Session, type WebContents } from 'electron';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Download, Lang } from '../shared/types.ts';
import type { Store } from './store.ts';

/** Files that run something when they are opened. */
const RUNS = /\.(?:exe|msi|msix|bat|cmd|com|scr|ps1|vbs|js|jse|wsf|hta|jar|reg|lnk|appimage|deb|rpm|sh|run|command|pkg|dmg|app|desktop)$/i;
export class Downloads {
  private live = new Map<string, DownloadItem>(); private timer?: NodeJS.Timeout;
  constructor(private d: { s: Store<Download[]>; win(): BrowserWindow; folder(): string; askWhere(): boolean; lang(): Lang; changed(l: Download[]): void; ended(d: Download, w: WebContents | undefined): void }) { for (const x of d.s.value) if (x.state === 'going' || x.state === 'paused') x.state = 'stopped'; }
  get list(): Download[] { return this.d.s.value; }
  private tell(now = false): void { if (now) { clearTimeout(this.timer); this.timer = undefined; this.d.changed(this.list); } else this.timer ??= setTimeout(() => { this.tell(true); }, 250); }
  attach(s: Session, secret: boolean): void {
    s.on('will-download', (_e, item, w) => {
      const name = path.basename(item.getFilename()).replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_') || 'archivo', dir = this.d.folder(), p = path.parse(name);
      let to = path.join(dir, name); for (let i = 1; existsSync(to) || this.list.some(x => x.path === to && x.state === 'going'); i++) to = path.join(dir, `${p.name} (${i})${p.ext}`);
      if (this.d.askWhere()) item.setSaveDialogOptions({ defaultPath: to }); else item.setSavePath(to);
      const d: Download = { id: randomUUID(), name: path.basename(to), path: to, url: item.getURL().startsWith('data:') ? 'data:' : item.getURL().slice(0, 2000), got: 0, total: item.getTotalBytes(), state: 'going', at: Date.now() };
      this.live.set(d.id, item); this.d.s.set([d, ...this.list].slice(0, 500)); this.tell(true);
      item.on('updated', (_x, st) => { d.path = item.getSavePath() || d.path; d.name = path.basename(d.path); d.got = item.getReceivedBytes(); d.total = item.getTotalBytes(); d.state = item.isPaused() || st === 'interrupted' ? 'paused' : 'going'; this.tell(); });
      item.once('done', (_x, st) => {
        this.live.delete(d.id); d.path = item.getSavePath() || d.path; d.name = path.basename(d.path); d.got = item.getReceivedBytes(); d.state = st === 'completed' ? 'done' : st === 'cancelled' ? 'stopped' : 'failed';
        if (!secret) this.d.s.later(); this.tell(true); this.d.ended(d, w && !w.isDestroyed() ? w : undefined);
        // What a private tab brings stays as a file, but the list forgets it.
        if (secret) setTimeout(() => { this.drop(d.id); }, 60000);
      });
    });
  }
  private drop(id: string): void { this.d.s.set(this.list.filter(x => x.id !== id)); this.tell(true); }
  get busy(): boolean { return this.live.size > 0; }
  async act(id: string, what: 'open' | 'show' | 'pause' | 'resume' | 'stop' | 'drop' | 'clear'): Promise<void> {
    if (what === 'clear') { this.d.s.set(this.list.filter(x => this.live.has(x.id))); this.tell(true); return; }
    const d = this.list.find(x => x.id === id), i = this.live.get(id); if (!d) return;
    if (what === 'pause') i?.pause(); else if (what === 'resume') i?.resume(); else if (what === 'stop') i?.cancel();
    else if (what === 'drop') { i?.cancel(); this.drop(id); }
    else if (!existsSync(d.path)) throw new Error('NO_FILE');
    else if (what === 'show') shell.showItemInFolder(d.path);
    else {
      const es = this.d.lang() === 'es';
      if (RUNS.test(d.path) && (await dialog.showMessageBox(this.d.win(), { type: 'warning', buttons: es ? ['Abrir', 'Cancelar'] : ['Open', 'Cancel'], defaultId: 1, cancelId: 1, message: es ? `${d.name} es un programa` : `${d.name} is a program`, detail: es ? `Vino de ${d.url.slice(0, 150)}. Ábrelo solo si confías en quien lo hizo.` : `It came from ${d.url.slice(0, 150)}. Open it only if you trust who made it.` })).response) return;
      const e = await shell.openPath(d.path); if (e) throw new Error(e);
    }
    this.tell(true);
  }
}
export const home = (): string => app.getPath('downloads');
