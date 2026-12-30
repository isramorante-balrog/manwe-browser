import { app, net } from 'electron';
import type { Update } from '../shared/types.ts';
const REPO = 'isramorante-balrog/manwe-browser';
export const newer = (a: string, b: string): boolean => { const n = (s: string) => s.replace(/^v/, '').split('.').map(Number), x = n(a), y = n(b); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };
/** Looks for a new version. It only tells: the person downloads and installs it. */
export async function check(from = `https://api.github.com/repos/${REPO}/releases/latest`): Promise<Update | null> {
  const r = await net.fetch(from, { headers: { accept: 'application/vnd.github+json' }, credentials: 'omit' });
  // Nothing published yet.
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const j = await r.json() as { tag_name?: unknown }, v = typeof j.tag_name === 'string' ? j.tag_name : '';
  return /^v?\d+\.\d+\.\d+$/.test(v) && newer(v, app.getVersion()) ? { version: v.replace(/^v/, ''), url: `https://github.com/${REPO}/releases/tag/${v}` } : null;
}
