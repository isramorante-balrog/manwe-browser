import { Check, Copy, TextCursorInput } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api, go, L, toast, why } from './api.ts';

function inline(s: string): ReactNode[] {
  return s.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)<>]+[^\s)<>.,;:!?])/g).map((p, i) => {
    if (i % 2 === 0) return p.split(/(?<![\w*])(\*[^*\s][^*]*\*)(?![\w*])/g).map((q, j) => j % 2 ? <em key={j}>{q.slice(1, -1)}</em> : q);
    if (p.startsWith('`')) return <code key={i}>{p.slice(1, -1)}</code>;
    if (p.startsWith('**')) return <strong key={i}>{inline(p.slice(2, -2))}</strong>;
    const m = /^\[([^\]]+)\]\((.+)\)$/.exec(p), url = m?.[2] ?? p;
    return <a key={i} href={url} title={url} onClick={e => { e.preventDefault(); go('tab:new', { url }); }}>{m?.[1] ?? p}</a>;
  });
}
export function Code({ text, lang }: { text: string; lang?: string }) {
  const [ok, set] = useState(false);
  return <div className="code"><header><span>{lang || L('texto', 'text')}</span>
    <button onClick={() => { api('insert', text).then(() => { toast(L('Insertado en la página.', 'Inserted in the page.')); }, (e: unknown) => { toast(why(e)); }); }} title={L('Lo escribe en el campo de la página donde está el cursor', 'Types it in the field of the page where the cursor is')}><TextCursorInput size={14} />{L('Insertar', 'Insert')}</button>
    <button onClick={() => { go('copy', text); set(true); setTimeout(() => { set(false); }, 1500); }}>{ok ? <Check size={14} /> : <Copy size={14} />}{ok ? L('Copiado', 'Copied') : L('Copiar', 'Copy')}</button></header><pre>{text}</pre></div>;
}
/** The part of Markdown that Claude writes. Everything ends as text of React, so a page cannot bring markup in. */
export function Md({ text }: { text: string }) {
  const out: ReactNode[] = [], lines = text.split('\n'); let i = 0;
  while (i < lines.length) {
    const l = lines[i]!, k = out.length;
    const f = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(l);
    if (f) { const body: string[] = []; i++; while (i < lines.length && !lines[i]!.trim().startsWith(f[1]!)) body.push(lines[i++]!); i++; out.push(<Code key={k} text={body.join('\n')} lang={f[2]} />); continue; }
    const h = /^(#{1,4})\s+(.*)/.exec(l); if (h) { out.push(<h4 key={k}>{inline(h[2]!)}</h4>); i++; continue; }
    if (/^\s*(?:---+|\*\*\*+)\s*$/.test(l)) { out.push(<hr key={k} />); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      const row = (s: string) => s.trim().slice(1, -1).split('|').map(c => c.trim()), head = row(l), rows: string[][] = []; i += 2; while (/^\s*\|.*\|\s*$/.test(lines[i] ?? '')) rows.push(row(lines[i++]!));
      out.push(<div key={k} className="scroll"><table><thead><tr>{head.map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{rows.map((r, j) => <tr key={j}>{r.map((c, n) => <td key={n}>{inline(c)}</td>)}</tr>)}</tbody></table></div>); continue;
    }
    const li = /^\s*(?:([-*•])|(\d+)[.)])\s+/;
    if (li.test(l)) {
      const num = /^\s*\d/.test(l), items: { d: number; t: string }[] = [];
      while (i < lines.length && (li.test(lines[i]!) || (/^\s{2,}\S/.test(lines[i]!) && !/^\s*```/.test(lines[i]!)))) { const x = lines[i++]!; if (li.test(x)) items.push({ d: Math.min(3, Math.floor(/^\s*/.exec(x)![0].length / 2)), t: x.replace(li, '') }); else items.at(-1)!.t += ` ${x.trim()}`; }
      const Tag = num ? 'ol' : 'ul'; out.push(<Tag key={k} start={num ? Number(/\d+/.exec(l)![0]) : undefined}>{items.map((x, j) => <li key={j} style={x.d ? { marginLeft: x.d * 14 } : undefined}>{inline(x.t)}</li>)}</Tag>); continue;
    }
    if (/^\s*>/.test(l)) { const q: string[] = []; while (/^\s*>/.test(lines[i] ?? '')) q.push(lines[i++]!.replace(/^\s*>\s?/, '')); out.push(<blockquote key={k}>{inline(q.join(' '))}</blockquote>); continue; }
    if (!l.trim()) { i++; continue; }
    const p: string[] = []; do p.push(lines[i++]!); while (i < lines.length && lines[i]!.trim() && !/^\s*(?:```|~~~|#{1,4}\s|>)/.test(lines[i]!) && !li.test(lines[i]!));
    out.push(<p key={k}>{p.flatMap((x, j) => j ? [<br key={`b${j}`} />, ...inline(x).map((n, q) => <span key={`${j}-${q}`}>{n}</span>)] : inline(x))}</p>);
  }
  return <div className="md">{out}</div>;
}
