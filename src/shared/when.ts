import type { Task } from './types.ts';
/** The next time a task has to run after `from`. */
export function nextRun(t: Pick<Task, 'every' | 'hours' | 'time' | 'dow'>, from: number): number {
  if (t.every === 'hours') return from + Math.max(1, t.hours || 1) * 3600_000;
  const [h, m] = t.time.split(':').map(Number), d = new Date(from);
  d.setHours(h ?? 8, m ?? 0, 0, 0);
  for (let i = 0; i < 9; i++) {
    const day = d.getDay(), fits = t.every === 'day' || (t.every === 'weekday' ? day > 0 && day < 6 : day === t.dow);
    if (fits && d.getTime() > from) return d.getTime();
    d.setDate(d.getDate() + 1); d.setHours(h ?? 8, m ?? 0, 0, 0);
  }
  return from + 7 * 86400_000;
}
