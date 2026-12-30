import { ArrowUp, Bot, Check, ChevronDown, Circle, FileText, FolderKanban, Hand, History, KeyRound, LoaderCircle, MousePointerClick, NotebookPen, Paperclip, Pause, Play, Plus, Square, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Ask, Attachment, Chat, Line } from '../shared/types.ts';
import { api, b64, get, go, keyed, L, now, openChat, save, set, toast, usd, useApp, when, why } from './api.ts';
import { Code, Md } from './md.tsx';

const VERBS: Record<string, () => string> = {
  navigate: () => L('Abrir', 'Open'), new_tab: () => L('Abrir pestaña', 'Open a tab'), close_tab: () => L('Cerrar pestaña', 'Close tab'), list_tabs: () => L('Mirar las pestañas', 'Look at the tabs'), select_tab: () => L('Cambiar de pestaña', 'Switch tab'),
  left_click: () => L('Clic', 'Click'), right_click: () => L('Clic derecho', 'Right click'), middle_click: () => L('Clic central', 'Middle click'), double_click: () => L('Doble clic', 'Double click'), triple_click: () => L('Triple clic', 'Triple click'), left_click_drag: () => L('Arrastrar', 'Drag'), hover: () => L('Pasar el ratón', 'Hover'), mouse_move: () => L('Mover el ratón', 'Move the mouse'), scroll: () => L('Desplazar', 'Scroll'), scroll_to: () => L('Ir a un elemento', 'Go to an element'),
  type: () => L('Escribir', 'Type'), key: () => L('Tecla', 'Key'), hold_key: () => L('Mantener tecla', 'Hold key'), form_input: () => L('Rellenar', 'Fill in'), file_upload: () => L('Subir archivo', 'Upload file'), wait: () => L('Esperar', 'Wait'), screenshot: () => L('Mirar la página', 'Look at the page'), zoom: () => L('Mirar de cerca', 'Look closely'), read_page: () => L('Leer la página', 'Read the page'), get_page_text: () => L('Leer el texto', 'Read the text'), find: () => L('Buscar', 'Find'),
  save_note: () => L('Anotar en el proyecto', 'Note in the project'), list_files: () => L('Ver la carpeta', 'See the folder'), read_file: () => L('Leer archivo', 'Read file'), write_file: () => L('Escribir archivo', 'Write file'),
};
const verb = (n: string): string => VERBS[n]?.() ?? n.replace(/_/g, ' ');
const askText = (a: Pick<Ask, 'text'>): string => { const n = /^(usd|steps) ([\d.]+)( |$)/.exec(a.text); if (n) return n[1] === 'usd' ? L(`seguir después de gastar ${usd(Number(n[2]))}`, `go on after spending ${usd(Number(n[2]))}`) : L(`seguir después de ${n[2]} pasos`, `go on after ${n[2]} steps`); const m = /^(\w+): ([\s\S]*)$/.exec(a.text); return m && VERBS[m[1]!] ? `${verb(m[1]!)}${m[2] ? ` ${m[2]}` : ''}` : a.text; };

export function ClaudePanel() {
  const s = useApp(), c = s.chat, [list, setList] = useState(false), p = s.helpers.find(x => x.id === s.agent) ?? s.projects.find(x => x.id === (c?.project ?? s.project)), foot = useRef<HTMLDivElement>(null);
  useEffect(() => { foot.current?.scrollIntoView({ block: 'end' }); }, [c?.lines.length, s.delta, c?.ask?.id, c?.id]);
  const m = s.claude.money, part = m.cap ? Math.min(1, m.usd / m.cap) : 1;
  return <section className="panel">
    <header>
      <Pick />
      <span className="grow" />
      <button className="tool" aria-label={L('Conversaciones', 'Conversations')} aria-expanded={list} title={L('Conversaciones', 'Conversations')} onClick={() => { setList(!list); }}><History size={16} /></button>
      <button className="tool" aria-label={L('Conversación nueva', 'New conversation')} title={L('Conversación nueva', 'New conversation')} onClick={() => { set({ chat: undefined, delta: '' }); setList(false); keyed.get('compose')?.(); }}><Plus size={17} /></button>
      <button className="tool" aria-label={L('Cerrar panel', 'Close panel')} onClick={() => { set({ panel: '' }); }}><X size={16} /></button>
    </header>
    {list ? <Chats done={() => { setList(false); }} /> : !s.claude.key ? <Key /> : <>
      <div className="talk" aria-live="polite">
        {!c && <Hello name={p?.name} />}
        {c && <Lines c={c} />}
        {s.delta && <Md text={s.delta} />}
        {c?.ask && <Question key={c.ask.id} c={c} a={c.ask} />}
        {c?.status === 'working' && !s.delta && <p className="dim thinking"><i className="spin" />{L('Trabajando', 'Working')}</p>}
        <div ref={foot} />
      </div>
      {!!c?.plan.length && <ol className="plan">{c.plan.map((x, i) => <li key={i} className={x.state}>{x.state === 'done' ? <Check size={13} /> : x.state === 'doing' ? <LoaderCircle size={13} /> : <Circle size={13} />}{x.text}</li>)}</ol>}
      <Compose />
    </>}
    {s.claude.key && <footer className="money" title={L('Gasto de este mes en tu cuenta de la API', 'Spent this month on your API account')}><meter value={part} max={1} high={0.8} /><span>{L(`${usd(m.usd)} de ${usd(m.cap)} este mes`, `${usd(m.usd)} of ${usd(m.cap)} this month`)}</span>{!!c?.usd && <span className="grow right">{L('Esta conversación', 'This conversation')} {usd(c.usd)}</span>}</footer>}
  </section>;
}
function Pick() {
  const { projects, project, chat, helpers, agent } = useApp(), who = helpers.find(h => h.id === (chat ? chat.agent : agent));
  return <label className="pick">{who ? <Bot size={15} /> : <FolderKanban size={15} />}<select aria-label={L('Proyecto o agente', 'Project or agent')} value={who ? `a:${who.id}` : (chat ? chat.project : project) ?? ''} onChange={e => { const v = e.target.value, h = helpers.find(x => `a:${x.id}` === v); if (v === '+' || v === '*') { go('tab:inner', v === '+' ? 'projects' : 'tasks'); return; } set({ agent: h?.id, project: h ? h.project : v || undefined, chat: undefined, delta: '' }); }}>
    <option value="">{L('Sin proyecto', 'No project')}</option>{!!projects.length && <optgroup label={L('Proyectos', 'Projects')}>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}{!!helpers.length && <optgroup label={L('Agentes', 'Agents')}>{helpers.map(h => <option key={h.id} value={`a:${h.id}`}>{h.name}</option>)}</optgroup>}<option value="+">{L('Ver y crear proyectos…', 'See and create projects…')}</option><option value="*">{L('Ver y crear agentes…', 'See and create agents…')}</option></select><ChevronDown size={13} /></label>;
}
function Hello({ name }: { name?: string }) {
  const web = now() && !now()!.inner, run = (text: string) => { send({ text, page: false }); };
  return <div className="intro"><h3>{name ? L(`¿Qué hacemos en «${name}»?`, `What do we do in “${name}”?`) : L('¿Qué necesitas?', 'What do you need?')}</h3>
    <p>{L('Claude puede leer esta pestaña, abrir otras, llenar formularios y trabajar con tus archivos. Te pregunta antes de actuar.', 'Claude can read this tab, open others, fill in forms and work with your files. It asks before acting.')}</p>
    <div className="col">{web && <><button className="btn" onClick={() => { run(L('Resume esta página en pocas líneas.', 'Summarise this page in a few lines.')); }}>{L('Resumir esta página', 'Summarise this page')}</button><button className="btn" onClick={() => { run(L('Saca los datos importantes de esta página en una tabla.', 'Put the important data of this page in a table.')); }}>{L('Sacar los datos en una tabla', 'Put its data in a table')}</button></>}
      <button className="btn" onClick={() => { go('tab:inner', 'tasks'); }}>{L('Crear un agente o programar una tarea', 'Create an agent or schedule a task')}</button></div></div>;
}
export function Key() {
  const [k, setK] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  return <form className="intro" onSubmit={e => { e.preventDefault(); setBusy(true); setBad(''); api('claude:key', k).then(() => { setK(''); toast(L('Claude está conectado.', 'Claude is connected.')); }, (x: unknown) => { setBad(why(x)); }).finally(() => { setBusy(false); }); }}>
    <h3><KeyRound size={17} />{L('Conecta Claude con tu clave de la API', 'Connect Claude with your API key')}</h3>
    <p>{L('Se paga por uso en tu cuenta de Anthropic, aparte de la suscripción de claude.ai. Manwë no deja pasar del límite que pongas.', 'It is paid by use on your Anthropic account, apart from the claude.ai subscription. Manwë does not go past the limit you set.')}</p>
    <button type="button" className="btn" onClick={() => { go('tab:new', { url: 'https://platform.claude.com/settings/keys' }); }}>{L('Crear una clave', 'Create a key')}</button>
    <input type="password" autoComplete="off" value={k} onChange={e => { setK(e.target.value); }} placeholder="sk-ant-…" aria-label={L('Clave de la API', 'API key')} />
    <button className="btn main" disabled={busy || !k.trim()}>{busy ? L('Comprobando', 'Checking') : L('Conectar', 'Connect')}</button>{bad && <p className="bad">{bad}</p>}</form>;
}
function Chats({ done }: { done: () => void }) {
  const { chats, projects, helpers } = useApp(), [q, setQ] = useState('');
  return <div className="talk chats"><input type="search" value={q} onChange={e => { setQ(e.target.value); }} placeholder={L('Buscar conversaciones', 'Search conversations')} aria-label={L('Buscar conversaciones', 'Search conversations')} />
    {chats.filter(c => c.title.toLowerCase().includes(q.toLowerCase())).slice(0, 200).map(c => <div key={c.id} className="chatrow"><button onClick={() => { void openChat(c.id).then(done, (e: unknown) => { toast(why(e)); }); }}><span>{c.status !== 'idle' && <i className={`dot in ${c.status === 'waiting' ? 'wait' : ''}`} />}{c.title}</span><small>{helpers.find(h => h.id === c.agent)?.name ?? projects.find(p => p.id === c.project)?.name ?? L('Sin proyecto', 'No project')}, {when(c.updatedAt)}, {usd(c.usd)}</small></button>
      <button className="tool" aria-label={L('Borrar conversación', 'Delete conversation')} onClick={() => { if (get().chat?.id === c.id) set({ chat: undefined }); go('chat:drop', c.id); }}><Trash2 size={14} /></button></div>)}
    {!chats.length && <p className="dim center">{L('Todavía no hay conversaciones.', 'There are no conversations yet.')}</p>}</div>;
}
function Lines({ c }: { c: Chat }) {
  const out: { acts: (Line & { kind: 'act' })[]; l?: Line }[] = [];
  for (const l of c.lines) { if (l.kind === 'act') { const x = out.at(-1); if (x && !x.l) x.acts.push(l); else out.push({ acts: [l] }); } else out.push({ acts: [], l }); }
  return <>{out.map((x, i) => x.l ? <One key={i} l={x.l} c={c} /> : <details key={i} className="acts" open={i === out.length - 1 && c.status !== 'idle'}><summary><MousePointerClick size={13} />{x.acts.length === 1 ? L('1 paso', '1 step') : L(`${x.acts.length} pasos`, `${x.acts.length} steps`)}<span>{verb(x.acts.at(-1)!.name)} {x.acts.at(-1)!.text}</span></summary><ol>{x.acts.map((a, j) => <li key={j} className={a.bad ? 'bad' : ''}><b>{verb(a.name)}</b> {a.text} {a.site && <small>{a.site}</small>}</li>)}</ol></details>)}</>;
}
function One({ l, c }: { l: Line; c: Chat }) {
  if (l.kind === 'you') return <div className="you">{l.text}{!!l.files?.length && <small><Paperclip size={12} />{l.files.join(', ')}</small>}</div>;
  if (l.kind === 'claude') return <Md text={l.text} />;
  if (l.kind === 'think') return <details className="think"><summary>{L('Lo que pensó', 'What it thought')}</summary><p>{l.text}</p></details>;
  if (l.kind === 'said') return <p className={`said ${l.ok ? '' : 'no'}`}>{l.ok ? <Check size={13} /> : <X size={13} />}{l.ok ? L('Aceptaste', 'You said yes') : L('Dijiste que no', 'You said no')}: {askText(l)}</p>;
  if (l.kind === 'error') return <div className="card bad"><p>{why(l.text)}</p><div className="row">{/^AGENT_CAP/.test(l.text) ? <button className="btn" onClick={() => { go('tab:inner', 'tasks'); }}>{L('Ver los agentes', 'See the agents')}</button> : /^(?:CAP|NO_KEY|KEY|MODEL)/.test(l.text) ? <button className="btn" onClick={() => { go('tab:inner', 'settings'); }}>{L('Abrir Ajustes', 'Open Settings')}</button> : !l.text.startsWith('FULL') && c.lines.at(-1) === l && <button className="btn" onClick={() => { send({ text: L('Continúa donde te quedaste.', 'Go on where you stopped.'), page: false }); }}>{L('Continuar', 'Go on')}</button>}</div></div>;
  return <p className="dim info">{l.kind === 'info' && (l.text === 'STOPPED' ? L('Lo detuviste.', 'You stopped it.') : l.text === 'LONG' ? L('Esta conversación ya es larga y cada mensaje cuesta más. Conviene empezar otra.', 'This conversation is long and each message costs more. Consider starting another one.') : why(l.text))}</p>;
}
function Question({ c, a }: { c: Chat; a: Ask }) {
  const [text, setText] = useState(''), [file, more, next] = a.kind === 'limit' ? a.text.split(' ') : [], re = (ok: boolean, always = false) => { go('chat:answer', c.id, a.id, { ok, always, text: text.trim() || undefined }); };
  const write = a.kind === 'file';
  const head = a.kind === 'takeover' ? L('Te toca a ti', 'Your turn') : a.kind === 'question' ? L('Claude pregunta', 'Claude asks') : a.kind === 'risk' || a.kind === 'permission' ? L('Revisa antes de aceptar', 'Check before you accept') : a.kind === 'limit' ? L('Llegó al límite de la tarea', 'It reached the limit of the task') : L('Claude quiere', 'Claude wants to');
  const body = a.kind === 'limit' ? file === 'usd' ? L(`Lleva ${usd(Number(more))} gastados en esta tarea. ¿Sigue hasta otros ${usd(Number(next))}?`, `It has spent ${usd(Number(more))} on this task. Go on up to ${usd(Number(next))} more?`) : L(`Lleva ${more} pasos. ¿Sigue con otros ${next}?`, `It has taken ${more} steps. Go on with ${next} more?`) : write ? a.text.replace(/^replace /, L('Reemplazar ', 'Replace ')).replace(/^create /, L('Crear ', 'Create ')) : askText(a);
  return <div className={`card question ${a.kind}`} role="alertdialog" aria-label={head}><strong><Hand size={15} />{head}</strong><p>{body}{a.site && <small> {L('en', 'on')} {a.site}</small>}</p>
    {write && a.body !== undefined && <Code text={a.body} />}
    {(a.kind === 'question' || a.kind === 'takeover') && <textarea autoFocus={a.kind === 'question'} rows={2} value={text} onChange={e => { setText(e.target.value); }} placeholder={a.kind === 'question' ? L('Tu respuesta', 'Your answer') : L('Si quieres, dile algo', 'Tell it something, if you want')} aria-label={L('Tu respuesta', 'Your answer')} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); re(true); } }} />}
    <div className="row wrap">{a.kind === 'question' ? <button className="btn main" disabled={!text.trim()} onClick={() => { re(true); }}>{L('Responder', 'Answer')}</button> : a.kind === 'takeover' ? <button className="btn main" onClick={() => { re(true); }}>{L('Ya lo hice', 'Done')}</button> : <button className="btn main" onClick={() => { re(true); }}>{a.kind === 'limit' ? L('Seguir', 'Go on') : L('Permitir', 'Allow')}</button>}
      {a.kind === 'act' && a.site && <button className="btn" onClick={() => { re(true, true); }}>{L('Permitir en este sitio para esta tarea', 'Allow on this site for this task')}</button>}
      <button className="btn" onClick={() => { re(false); }}>{a.kind === 'question' ? L('Que decida', 'Let it decide') : 'No'}</button></div></div>;
}

async function deliver(q: { text: string; page: boolean; files?: Attachment[] }): Promise<void> {
  const s = get(), quote = s.quote, page = quote ?? (q.page ? await api('page') : undefined);
  const id = await api<string>('chat:send', { chat: s.chat?.id, project: s.chat ? undefined : s.project, agent: s.chat ? undefined : s.agent, text: q.text, files: q.files, tab: s.shape.active, page });
  set({ quote: undefined }); if (get().chat?.id !== id) await openChat(id);
}
const send = (q: Parameters<typeof deliver>[0]): void => { deliver(q).catch((e: unknown) => { toast(why(e)); }); };
const drafts = new Map<string, string>();

function Compose() {
  const { chat: c, quote, settings: s, shape, claude, agent, project } = useApp(), key = c?.id ?? '', [text, setText] = useState(drafts.get(key) ?? ''), [files, setFiles] = useState<Attachment[]>([]), [page, setPage] = useState(false), [cost, setCost] = useState<number>(), box = useRef<HTMLTextAreaElement>(null), pick = useRef<HTMLInputElement>(null);
  useEffect(() => { setText(drafts.get(key) ?? ''); setFiles([]); }, [key]);
  useEffect(() => { drafts.set(key, text); }, [key, text]);
  useEffect(() => { keyed.set('compose', () => { setTimeout(() => { box.current?.focus(); }); }); box.current?.focus(); }, []);
  useEffect(() => { const e = box.current; if (e) { e.style.height = 'auto'; e.style.height = `${Math.min(220, e.scrollHeight)}px`; } }, [text]);
  const web = shape.tabs.find(t => t.id === shape.active && !t.inner && !t.error), on = !!c && c.status !== 'idle', can = !!text.trim() || !!files.length;
  useEffect(() => { if (!can) { setCost(undefined); return undefined; } const t = setTimeout(() => { api<{ usd: number }>('chat:cost', { chat: c?.id, project: get().project, agent: get().agent, text, files }).then(x => { setCost(x.usd); }, () => {}); }, 400); return () => { clearTimeout(t); }; }, [text, files.length, c?.id, c?.tokens, agent, project]);
  const add = (l: Iterable<File>) => { void Promise.all([...l].map(b64)).then(a => { setFiles(f => [...f, ...a]); }, (e: unknown) => { toast(why(e)); }); };
  const fire = () => { if (!can) return; const q = { text, page: page && !!web, files }; setText(''); setFiles([]); setPage(false); drafts.delete(key); deliver(q).catch((e: unknown) => { toast(why(e)); setText(q.text); setFiles(q.files); }); };
  const cuts = /^\/[\p{L}\p{N}-]*$/u.test(text) ? s.shortcuts.filter(x => `/${x.name}`.startsWith(text)) : [];
  return <div className="composer" onDragOver={e => { e.preventDefault(); }} onDrop={e => { e.preventDefault(); if (e.dataTransfer.files.length) add(e.dataTransfer.files); else setText(t => t + e.dataTransfer.getData('text')); }}>
    {(!!files.length || quote) && <div className="chips">{quote && <span className="chip" title={quote.text}><FileText size={12} />{L('Texto de', 'Text from')} {quote.from.slice(0, 40)}<button aria-label={L('Quitar', 'Remove')} onClick={() => { set({ quote: undefined }); }}><X size={12} /></button></span>}{files.map((f, i) => <span key={i} className="chip"><Paperclip size={12} />{f.name}<button aria-label={L('Quitar', 'Remove')} onClick={() => { setFiles(files.filter(x => x !== f)); }}><X size={12} /></button></span>)}</div>}
    {(!!cuts.length || text === '/') && <ul className="cuts">{cuts.map(x => <li key={x.id}><button onClick={() => { setText(x.text); box.current?.focus(); }}><b>/{x.name}</b> {x.text}</button></li>)}<li><button onClick={() => { setText(''); go('tab:inner', 'settings'); }}><Plus size={12} /> {L('Crear un atajo', 'Create a shortcut')}</button></li></ul>}
    <textarea ref={box} rows={1} value={text} aria-label={L('Mensaje para Claude', 'Message for Claude')} placeholder={on ? L('Agrega una indicación mientras trabaja', 'Add a note while it works') : L('Pídele algo a Claude. Escribe / para tus atajos', 'Ask Claude something. Type / for your shortcuts')} onChange={e => { setText(e.target.value); }}
      onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files); } }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); fire(); } }} />
    <div className="row"><input ref={pick} type="file" multiple hidden onChange={e => { add(e.target.files ?? []); e.target.value = ''; }} /><button className="tool" disabled={on} aria-label={L('Adjuntar archivos', 'Attach files')} title={L('Adjuntar archivos', 'Attach files')} onClick={() => { pick.current?.click(); }}><Paperclip size={16} /></button>
      {web && !on && <button className={`tool txt ${page ? 'on' : ''}`} aria-pressed={page} title={L('Envía el texto de la página con tu mensaje', 'Sends the text of the page with your message')} onClick={() => { setPage(!page); }}><FileText size={14} />{L('Esta página', 'This page')}</button>}
      {!agent && <button className="tool txt" title={L('Cómo actúa Claude en las páginas. Lo delicado siempre se pregunta.', 'How Claude acts on pages. Delicate things are always asked.')} onClick={() => { save({ mode: s.mode === 'ask' ? 'auto' : 'ask' }); }}>{s.mode === 'ask' ? <Hand size={14} /> : <MousePointerClick size={14} />}{s.mode === 'ask' ? L('Pregunta', 'Asks') : L('Actúa solo', 'Acts alone')}</button>}
      <span className="grow" />{cost !== undefined && !on && <span className="dim cost" title={L('Lo que cuesta empezar. Cada paso en el navegador suma un poco.', 'What it costs to start. Each step in the browser adds a little.')}>≈ {usd(cost)}</span>}
      {on && <><button className="tool" aria-label={c.status === 'paused' ? L('Continuar', 'Go on') : L('Pausar', 'Pause')} disabled={c.status === 'waiting'} onClick={() => { go('chat:pause', c.id, c.status !== 'paused'); }}>{c.status === 'paused' ? <Play size={16} /> : <Pause size={16} />}</button><button className="btn stop" onClick={() => { go('chat:stop', c.id); }}><Square size={12} fill="currentColor" />{L('Detener', 'Stop')}</button></>}
      <button className="send" disabled={!can || !claude.key} aria-label={L('Enviar', 'Send')} onClick={fire}>{on ? <NotebookPen size={16} /> : <ArrowUp size={17} />}</button></div>
  </div>;
}
