import { strFromU8, unzipSync } from 'fflate';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { Project, ProjectInfo, Source } from '../../shared/types.ts';
import { save } from '../store.ts';
import { tokens } from './price.ts';

const TEXT = /\.(?:txt|md|markdown|csv|tsv|json|jsonl|xml|ya?ml|toml|ini|cfg|conf|log|html?|css|s[ac]ss|less|[cm]?[jt]sx?|vue|svelte|py|ipynb|rb|php|java|kt|kts|swift|go|rs|c|h|cc|cpp|hpp|cs|fs|vb|sql|sh|bash|zsh|fish|ps1|psm1|psd1|bat|cmd|r|jl|lua|pl|dart|scala|clj|ex|exs|erl|hs|tf|tex|srt|vtt|env|gitignore|dockerfile|rtf)$/i;
const BIG = { text: 2_000_000, file: 30 << 20 };
const un = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');

/** Opens a ZIP without letting a small file grow until it fills the memory. */
function unzip(data: Uint8Array, want: RegExp, most = 200 << 20): Record<string, Uint8Array> {
  let sum = 0;
  return unzipSync(data, { filter: f => { if (!want.test(f.name)) return false; sum += f.originalSize; if (sum > most) throw new Error('BIG'); return true; } });
}
/** The text of a Word, PowerPoint or Excel file. */
export function office(name: string, data: Uint8Array): string {
  const z = unzip(data, /\.xml$/), xml = (f: string) => z[f] ? strFromU8(z[f]) : '', number = (f: string) => Number(/(\d+)\.xml$/.exec(f)?.[1] ?? 0);
  const runs = (s: string) => [...s.matchAll(/<(?:w|a):t(?:\s[^>]*)?>([^<]*)<\/(?:w|a):t>|<(?:w|a):(tab|br)\b[^>]*\/?>/g)].map(m => m[2] === 'tab' ? '\t' : m[2] ? '\n' : un(m[1] ?? '')).join('');
  if (/\.docx$/i.test(name)) return xml('word/document.xml').split('</w:p>').map(runs).join('\n').trim();
  if (/\.pptx$/i.test(name)) return Object.keys(z).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => number(a) - number(b)).map(f => `--- ${number(f)} ---\n${xml(f).split('</a:p>').map(runs).join('\n').trim()}`).join('\n\n');
  const shared = xml('xl/sharedStrings.xml').split('</si>').map(s => [...s.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(m => un(m[1]!)).join(''));
  const names = [...xml('xl/workbook.xml').matchAll(/<sheet [^>]*name="([^"]*)"/g)].map(m => un(m[1]!));
  return Object.keys(z).filter(f => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort((a, b) => number(a) - number(b)).map((f, i) => {
    const rows = [...xml(f).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(r => {
      const cells: string[] = [];
      for (const c of r[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = [...(/\br="([A-Z]+)/.exec(c[1]!)?.[1] ?? '')].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1, v = /<v>([^<]*)<\/v>/.exec(c[2] ?? '')?.[1] ?? '', t = /\bt="(\w+)"/.exec(c[1]!)?.[1];
        const s = t === 's' ? shared[Number(v)] ?? '' : t === 'inlineStr' ? [...(c[2] ?? '').matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(m => un(m[1]!)).join('') : un(v);
        cells[at < 0 ? cells.length : at] = /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      }
      return Array.from(cells, x => x ?? '').join(',');
    });
    return `--- ${names[i] ?? f} ---\n${rows.join('\n')}`;
  }).join('\n\n');
}

export function toSource(name: string, type: string, data: Uint8Array, from?: string): Source {
  if (data.length > BIG.file) throw new Error('BIG');
  const base = { id: randomUUID(), name: name.slice(0, 200), at: Date.now(), from }, b64 = () => Buffer.from(data).toString('base64');
  if (/^image\/(?:png|jpeg|gif|webp)$/.test(type)) return { ...base, kind: 'image', type, data: b64(), tokens: 1600 };
  if (type === 'application/pdf' || /\.pdf$/i.test(name)) return { ...base, kind: 'pdf', type: 'application/pdf', data: b64(), tokens: Math.max(1500, (Buffer.from(data).toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 1) * 2200) };
  let text: string;
  if (/\.(?:docx|pptx|xlsx)$/i.test(name)) { text = office(name, data); if (!text) throw new Error('EMPTY'); }
  else {
    if (!TEXT.test(name) && !/^(?:text\/|application\/(?:json|xml|javascript|x-sh))/.test(type) && data.subarray(0, 8000).includes(0)) throw new Error('KIND');
    text = new TextDecoder().decode(data).replace(/^\uFEFF/, '');
  }
  if (!text.trim()) throw new Error('EMPTY');
  if (text.length > BIG.text) throw new Error('BIG');
  return { ...base, kind: 'text', data: text, tokens: tokens(text) };
}

const str = (v: unknown): string => typeof v === 'string' ? v : '';
/** Projects from the file that claude.ai gives under Settings, Privacy, Export data. */
export function fromExport(name: string, data: Uint8Array): Project[] {
  const texts = /\.zip$/i.test(name) || (data[0] === 0x50 && data[1] === 0x4b) ? Object.values(unzip(data, /(?:^|\/)projects(?:\.json|\/[^/]+\.json)$/i)).map(d => strFromU8(d)) : [new TextDecoder().decode(data)];
  const out: Project[] = [];
  for (const t of texts) {
    let j: unknown; try { j = JSON.parse(t); } catch { throw new Error('EXPORT'); }
    for (const p of (Array.isArray(j) ? j : (j as { projects?: unknown[] }).projects ?? [j]) as Record<string, unknown>[]) {
      if (!p || typeof p !== 'object' || !str(p.name) || 'chat_messages' in p) continue;
      const at = Date.parse(str(p.created_at)) || Date.now();
      const docs = (Array.isArray(p.docs) ? p.docs : []) as Record<string, unknown>[];
      out.push({ id: str(p.uuid) || randomUUID(), name: str(p.name).slice(0, 200), about: str(p.description), rules: str(p.prompt_template), notes: '', createdAt: at, updatedAt: Date.now(), usd: 0,
        sources: docs.filter(d => str(d.content).trim()).map(d => ({ id: str(d.uuid) || randomUUID(), name: str(d.filename) || 'documento', kind: 'text' as const, data: str(d.content), tokens: tokens(str(d.content)), at: Date.parse(str(d.created_at)) || at, from: 'claude.ai' })) });
    }
  }
  if (!out.length) throw new Error('EXPORT');
  return out;
}

const SAFE = /^[A-Za-z0-9-]{1,64}$/;
/** Each project in its own file, so that one with many documents does not slow the others. */
export class Projects {
  private all = new Map<string, Project>();
  constructor(private dir: string) {
    if (existsSync(dir)) for (const f of readdirSync(dir)) if (f.endsWith('.json')) { try { const p = JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as Project; if (SAFE.test(p.id)) this.all.set(p.id, p); } catch { console.error('project', f); } }
  }
  get(id?: string): Project | undefined { return id ? this.all.get(id) : undefined; }
  must(id: string): Project { const p = this.all.get(id); if (!p) throw new Error('GONE'); return p; }
  put(p: Project): Project { if (!SAFE.test(p.id)) throw new Error('GONE'); this.all.set(p.id, p); save(path.join(this.dir, `${p.id}.json`), JSON.stringify(p)); return p; }
  create(name: string, about = ''): Project { return this.put({ id: randomUUID(), name: name.trim().slice(0, 200) || 'Proyecto', about, rules: '', notes: '', sources: [], createdAt: Date.now(), updatedAt: Date.now(), usd: 0 }); }
  change(id: string, v: Partial<Pick<Project, 'name' | 'about' | 'rules' | 'notes' | 'folder' | 'usd'>>): Project { return this.put({ ...this.must(id), ...v, updatedAt: Date.now() }); }
  add(id: string, s: Source): Project { const p = this.must(id); return this.put({ ...p, sources: [...p.sources, s], updatedAt: Date.now() }); }
  drop(id: string, source: string): Project { const p = this.must(id); return this.put({ ...p, sources: p.sources.filter(s => s.id !== source), updatedAt: Date.now() }); }
  remove(id: string): void { this.must(id); this.all.delete(id); rmSync(path.join(this.dir, `${id}.json`), { force: true }); }
  /** One that was brought before gets the new version of its documents, and keeps what was added here. */
  bring(l: Project[]): { made: number; updated: number } {
    let made = 0, updated = 0;
    for (const p of l) {
      const id = SAFE.test(p.id) ? p.id : randomUUID(), old = this.all.get(id);
      if (old) { updated++; this.put({ ...old, name: p.name, about: p.about || old.about, rules: old.rules || p.rules, sources: [...p.sources, ...old.sources.filter(s => s.from !== 'claude.ai')], updatedAt: Date.now() }); }
      else { made++; this.put({ ...p, id }); }
    }
    return { made, updated };
  }
  list(chats: (id: string) => number): ProjectInfo[] { return [...this.all.values()].sort((a, b) => b.updatedAt - a.updatedAt).map(p => ({ ...p, sources: p.sources.map(({ data: _d, ...s }) => s), chats: chats(p.id) })); }
}
