import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';

/** Resolves a path that Claude wrote, and refuses anything that ends outside the folder, links included. */
export function inside(root: string, p: string): string {
  const base = realpathSync(root), to = path.resolve(base, p);
  let real = to, tail = '';
  // A file that does not exist yet is judged by the closest folder that does.
  while (!existsSync(real)) { if (isLink(real)) throw new Error('That path is outside the folder of the project.'); tail = path.join(path.basename(real), tail); const up = path.dirname(real); if (up === real) break; real = up; }
  const all = path.join(realpathSync(real), tail).replace(/[\\/]+$/, ''), rel = path.relative(base, all);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) throw new Error('That path is outside the folder of the project.');
  return all;
}
const isLink = (p: string): boolean => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };
const SKIP = new Set(['node_modules', '.git', '.svn', '$RECYCLE.BIN', '__pycache__']);
export function tree(root: string, dir = '.', max = 400): string {
  const out: string[] = [], walk = (d: string, depth: number) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= max) return;
      const f = path.join(d, e.name), rel = path.relative(realpathSync(root), f).split(path.sep).join('/');
      if (e.isDirectory()) { out.push(`${rel}/`); if (depth < 3 && !SKIP.has(e.name)) walk(f, depth + 1); }
      else if (e.isFile()) out.push(`${rel}  (${statSync(f).size} bytes)`);
    }
  };
  walk(inside(root, dir), 0);
  return (out.join('\n') || '(empty)') + (out.length >= max ? '\n[Cut here: list a subfolder to see more.]' : '');
}
export function read(root: string, p: string): Uint8Array { const f = inside(root, p), s = statSync(f); if (!s.isFile()) throw new Error('That is not a file.'); if (s.size > 30 << 20) throw new Error('The file is larger than 30 MB.'); return readFileSync(f); }
export function room(root: string, p: string): string { const f = inside(root, p); if (f === realpathSync(root) || (existsSync(f) && !statSync(f).isFile())) throw new Error('That is not a file name.'); mkdirSync(path.dirname(f), { recursive: true }); return f; }
