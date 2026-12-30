import { randomUUID } from 'node:crypto';
import type { Task } from '../shared/types.ts';
import { nextRun } from '../shared/when.ts';
import type { Store } from './store.ts';

/** Tasks that Claude repeats while the browser is open. */
export class Schedule {
  private going = new Set<string>();
  constructor(private s: Store<Task[]>, private run: (t: Task) => Promise<string>, private changed: () => void, private failed: (t: Task, e: Error) => void) {}
  start(): void { this.tick(); setInterval(() => { this.tick(); }, 20000).unref(); }
  get list(): Task[] { return this.s.value; }
  private put(l: Task[]): void { this.s.set(l); this.s.now(); this.changed(); }
  save(t: Omit<Task, 'id'> & { id?: string }): Task {
    const v: Task = { ...t, id: t.id ?? randomUUID(), name: t.name.trim().slice(0, 120) || t.prompt.slice(0, 40), next: t.on ? nextRun(t, Date.now()) : undefined };
    this.put(this.list.some(x => x.id === v.id) ? this.list.map(x => x.id === v.id ? { ...v, last: x.last, chat: x.chat } : x) : [...this.list, v]); return v;
  }
  /** Without its agent a task would run with other instructions and limits, so it is turned off. */
  without(agent: string): void { if (this.list.some(t => t.agent === agent)) this.put(this.list.map(t => t.agent === agent ? { ...t, agent: undefined, on: false, next: undefined } : t)); }
  remove(id: string): void { this.put(this.list.filter(t => t.id !== id)); }
  /** One that was missed while the browser was closed runs once, not once for each time. */
  private tick(): void { for (const t of this.list) if (t.on && t.next && t.next <= Date.now()) void this.now(t.id); }
  async now(id: string): Promise<string | undefined> {
    const t = this.list.find(x => x.id === id); if (!t || this.going.has(id)) return undefined;
    this.going.add(id);
    // The next time is written first: a failure must not repeat it, and spend, every few seconds.
    this.put(this.list.map(x => x.id === id ? { ...x, last: Date.now(), next: x.on ? nextRun(x, Date.now()) : undefined } : x));
    try { const chat = await this.run(t); this.put(this.list.map(x => x.id === id ? { ...x, chat } : x)); return chat; }
    catch (e) { this.failed(t, e as Error); return undefined; } finally { this.going.delete(id); }
  }
}
