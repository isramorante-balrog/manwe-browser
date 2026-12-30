import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
import path from 'node:path';

/** Writes the whole file or nothing: a cut in the middle leaves the previous one. */
export function save(file: string, text: string | Uint8Array): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`, fd = openSync(tmp, 'w', 0o600);
  try { if (typeof text === 'string') writeSync(fd, text); else writeSync(fd, text); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(tmp, file);
}
const all = new Set<Store<unknown>>();
/** A small JSON file kept in memory. */
export class Store<T> {
  private timer?: NodeJS.Timeout;
  value: T;
  constructor(private file: string, first: T, fix: (v: T) => T = v => v) {
    let v = first;
    if (existsSync(file)) {
      try { const j = JSON.parse(readFileSync(file, 'utf8')) as T; v = Array.isArray(first) ? (Array.isArray(j) ? j : first) : { ...first, ...j }; }
      // A damaged file is put aside, never overwritten.
      catch { try { renameSync(file, `${file}.damaged-${Date.now()}`); } catch { /* read only */ } }
    }
    this.value = fix(v);
    all.add(this as Store<unknown>);
  }
  set(v: T): void { this.value = v; this.later(); }
  later(): void { this.timer ??= setTimeout(() => this.now(), 800); }
  now(): void { clearTimeout(this.timer); this.timer = undefined; save(this.file, JSON.stringify(this.value)); }
  flush(): void { if (this.timer) this.now(); }
}
export const flushAll = (): void => { for (const s of all) { try { s.flush(); } catch (e) { console.error('save', e); } } };
