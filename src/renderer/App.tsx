import { AlertTriangle, ArrowDownToLine, ArrowLeft, ArrowRight, Bookmark, Camera, ChevronDown, ChevronUp, Clock, EllipsisVertical, FolderKanban, Globe, History, Lock, Mic, MonitorUp, PhoneCall, Pin, Plus, Printer, RotateCw, Search, Settings2, ShieldCheck, ShieldOff, Sparkles, Star, Unlock, VenetianMask, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { hostOf, inSites, isWeb } from '../shared/address.ts';
import type { Prompt, PromptAnswer, Tab } from '../shared/types.ts';
import { api, get, go, keyed, L, now, save, set, useApp, type Panel } from './api.ts';
import { CallPanel, toggleCall } from './CallPanel.tsx';
import { ClaudePanel } from './ClaudePanel.tsx';
import { Page } from './Pages.tsx';

export const INNER: Record<string, () => string> = { start: () => L('Nueva pestaña', 'New tab'), settings: () => L('Ajustes', 'Settings'), history: () => L('Historial', 'History'), bookmarks: () => L('Marcadores', 'Bookmarks'), downloads: () => L('Descargas', 'Downloads'), projects: () => L('Proyectos', 'Projects'), tasks: () => L('Agentes y tareas', 'Agents and tasks') };
const titleOf = (t: Tab): string => t.inner ? INNER[t.inner]!() : t.title || hostOf(t.url) || t.url;

function Tabs() {
  const { shape: s } = useApp(), drag = useRef(0), strip = useRef<HTMLDivElement>(null);
  useEffect(() => { strip.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }, [s.active, s.tabs.length]);
  return <div className="tabs"><div className="strip" role="tablist" ref={strip} onWheel={e => { strip.current!.scrollLeft += e.deltaY; }}>
    {s.tabs.map((t, i) => <div key={t.id} role="tab" tabIndex={0} aria-selected={t.id === s.active} className={`tab ${t.pinned ? 'pinned' : ''} ${t.secret ? 'secret' : ''} ${t.chat ? 'driven' : ''}`} title={`${titleOf(t)}${t.inner ? '' : `\n${t.url}`}`}
      draggable onDragStart={() => { drag.current = t.id; }} onDragOver={e => { if (drag.current) e.preventDefault(); }} onDrop={() => { if (drag.current) go('tab:move', drag.current, i); drag.current = 0; }}
      onMouseDown={e => { if (e.button === 0) go('tab:show', t.id); if (e.button === 1) e.preventDefault(); }} onAuxClick={e => { if (e.button === 1) go('tab:close', t.id); }} onContextMenu={() => { go('tab:menu', t.id); }} onKeyDown={e => { if (e.key === 'Enter') go('tab:show', t.id); if (e.key === 'Delete') go('tab:close', t.id); }}>
      <span className="ico">{t.loading ? <i className="spin" /> : t.chat ? <Sparkles size={14} /> : t.secret && !t.icon ? <VenetianMask size={14} /> : t.icon ? <Icon src={t.icon} /> : t.pinned ? <Pin size={14} /> : <Globe size={14} />}</span>
      {!t.pinned && <span className="name">{titleOf(t)}</span>}
      {(t.audible || t.muted) && <button className="tiny" aria-label={L('Silenciar', 'Mute')} onMouseDown={e => { e.stopPropagation(); }} onClick={() => { go('tab:mute', t.id); }}>{t.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}</button>}
      {!t.pinned && <button className="tiny x" aria-label={L('Cerrar pestaña', 'Close tab')} onMouseDown={e => { e.stopPropagation(); }} onClick={() => { go('tab:close', t.id); }}><X size={13} /></button>}
    </div>)}
  </div><button className="tool plus" aria-label={L('Nueva pestaña', 'New tab')} onClick={() => { go('tab:new'); }}><Plus size={17} /></button><div className="grip" /></div>;
}
export function Icon({ src, size = 16 }: { src?: string; size?: number }) { const [bad, no] = useState(''); return !src || bad === src ? <Globe size={size - 2} /> : <img src={src} width={size} height={size} alt="" onError={() => { no(src); }} referrerPolicy="no-referrer" />; }

/* ---------- what opens above the page ---------- */
const covers = new Set<string>();
let layout: () => void = () => {};
/** While something is open above, the page steps aside and its picture stays in its place. */
function useCover(id: string, on: boolean, shot: (s: string) => void): void {
  useLayoutEffect(() => {
    if (!on) return undefined;
    let live = true; const first = !covers.size; covers.add(id);
    if (first) void api<string>('snap').then(s => { if (live) { shot(s); requestAnimationFrame(() => { layout(); }); } }, () => { layout(); });
    return () => { live = false; covers.delete(id); layout(); if (!covers.size) setTimeout(() => { if (!covers.size) shot(''); }, 120); };
  }, [id, on, shot]);
}

interface Hint { kind: 'mark' | 'seen' | 'search'; text: string; url?: string }
function Address({ shot }: { shot: (s: string) => void }) {
  const { shape } = useApp(), t = now(), url = t && !t.inner ? t.url : '', input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string>(), [hints, setHints] = useState<Hint[]>([]), [at, setAt] = useState(-1), seq = useRef(0);
  useEffect(() => { const f = () => { input.current?.focus(); input.current?.select(); }; keyed.set('address', f); }, []);
  useEffect(() => { setText(undefined); setHints([]); if (t?.inner === 'start') input.current?.focus(); else input.current?.blur(); }, [shape.active, url]);
  const open = text !== undefined && hints.length > 0; useCover('address', open, shot);
  const type = (v: string) => { setText(v); setAt(-1); const n = ++seq.current; if (!v.trim()) { setHints([]); return; } void api<Hint[]>('suggest', v).then(h => { if (n === seq.current && document.activeElement === input.current) setHints(h); }, () => {}); };
  const done = () => { seq.current++; setText(undefined); setHints([]); setAt(-1); };
  const go_ = (v: string) => { done(); go('tab:go', v); };
  const near = /^https:\/\/((?:www\.)?)([^/]+)(\/.*)?$/.exec(url), marked = get().bookmarks.some(b => b.url === url);
  return <div className={`address ${open ? 'open' : ''}`}>
    <Shield shot={shot} />
    {!!url && (url.startsWith('https:') ? <Lock size={13} className="lock" aria-label={L('Conexión segura', 'Secure connection')} /> : isWeb(url) ? <span className="warn" title={L('La conexión con este sitio no está cifrada', 'The connection with this site is not encrypted')}><Unlock size={13} />{L('No seguro', 'Not secure')}</span> : null)}
    <div className="field">
      {text === undefined && near && <div className="pretty" aria-hidden>{near[1]}<b>{near[2]}</b>{near[3] === '/' ? '' : near[3]}</div>}
      <input ref={input} id="address" aria-label={L('Dirección o búsqueda', 'Address or search')} spellCheck={false} autoComplete="off" className={text === undefined && near ? 'ghost' : ''} placeholder={t?.secret ? L('Busca en privado con Google o escribe una dirección', 'Search privately with Google or type an address') : L('Busca con Google o escribe una dirección', 'Search with Google or type an address')}
        value={text ?? url} onFocus={e => { setText(url); e.target.select(); }} onBlur={() => { setTimeout(done, 100); }} onChange={e => { type(e.target.value); }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hints.length) { const n = (at + (e.key === 'ArrowDown' ? 1 : -1) + hints.length + 1) % (hints.length + 1); setAt(n === hints.length ? -1 : n); } }
          else if (e.key === 'Enter') { const h = hints[at]; if (h ? h.url ?? h.text : text?.trim()) go_(h ? h.url ?? `? ${h.text}` : text!); input.current?.blur(); }
          else if (e.key === 'Escape') { if (hints.length) setHints([]); else { done(); go('tab:focus'); } }
        }} />
    </div>
    {isWeb(url) && <button className="tool in" aria-pressed={marked} aria-label={L('Guardar en marcadores', 'Bookmark')} title={L('Guardar en marcadores (Ctrl+D)', 'Bookmark (Ctrl+D)')} onClick={() => { go('mark:toggle'); }}><Star size={15} fill={marked ? 'currentColor' : 'none'} /></button>}
    {open && <ul className="hints" role="listbox">{hints.map((h, i) => <li key={i} role="option" aria-selected={i === at} onMouseDown={e => { e.preventDefault(); go_(h.url ?? `? ${h.text}`); }}>{h.kind === 'search' ? <Search size={14} /> : h.kind === 'mark' ? <Star size={14} /> : <Clock size={14} />}<span>{h.text}</span>{h.url && <small>{h.url.replace(/^https?:\/\/(?:www\.)?/, '')}</small>}</li>)}</ul>}
  </div>;
}
function Shield({ shot }: { shot: (s: string) => void }) {
  const { settings: s } = useApp(), t = now(), [open, set_] = useState(false), host = t && !t.inner ? hostOf(t.url) : '', off = !s.adblock || inSites(host, s.adPaused);
  useCover('shield', open, shot); useEffect(() => { set_(false); }, [t?.id, t?.url]);
  return <><button className={`shield ${off ? 'off' : ''}`} aria-expanded={open} title={off ? L('Bloqueador en pausa', 'Blocker paused') : L('Publicidad y rastreadores bloqueados', 'Ads and trackers blocked')} onClick={() => { set_(!open); }}>{off ? <ShieldOff size={15} /> : <ShieldCheck size={15} />}{!off && !!t?.blocked && <span>{t.blocked}</span>}</button>
    {open && <><div className="veil" onMouseDown={() => { set_(false); }} /><div className="pop shieldpop"><strong>{off ? L('Bloqueador en pausa', 'Blocker paused') : L(`${t?.blocked ?? 0} elementos bloqueados`, `${t?.blocked ?? 0} items blocked`)}</strong>
      <p>{off ? L('En este sitio se muestra la publicidad.', 'Ads are shown on this site.') : L('Si una página no carga bien o te pide quitar el bloqueador, ponlo en pausa solo para ese sitio.', 'If a page does not load well or asks you to turn the blocker off, pause it for that site only.')}</p>
      {host && s.adblock && <button className="btn" onClick={() => { set_(false); go('ads:pause'); }}>{off ? L(`Volver a bloquear en ${host}`, `Block again on ${host}`) : L(`Pausar en ${host}`, `Pause on ${host}`)}</button>}
      {!s.adblock && <button className="btn" onClick={() => { set_(false); save({ adblock: true }); go('tab:reload'); }}>{L('Encender el bloqueador', 'Turn the blocker on')}</button>}</div></>}</>;
}
function More({ shot }: { shot: (s: string) => void }) {
  const [open, set_] = useState(false), t = now(), web = !!t && !t.inner; useCover('more', open, shot);
  const Item = ({ icon, text, keys, run, off }: { icon: ReactNode; text: string; keys?: string; run: () => void; off?: boolean }) => <button role="menuitem" disabled={off} onClick={() => { set_(false); run(); }}>{icon}<span>{text}</span>{keys && <kbd>{keys}</kbd>}</button>;
  const inner = (k: string) => () => { go('tab:inner', k); };
  return <div className="more"><button className="tool" aria-label={L('Menú', 'Menu')} aria-expanded={open} onClick={() => { set_(!open); }}><EllipsisVertical size={17} /></button>
    {open && <><div className="veil" onMouseDown={() => { set_(false); }} /><div className="pop menu" role="menu">
      <Item icon={<Plus size={15} />} text={L('Nueva pestaña', 'New tab')} keys="Ctrl+T" run={() => { go('tab:new'); }} /><Item icon={<VenetianMask size={15} />} text={L('Nueva pestaña privada', 'New private tab')} keys="Ctrl+Shift+N" run={() => { go('tab:new', { secret: true }); }} /><hr />
      <Item icon={<FolderKanban size={15} />} text={L('Proyectos', 'Projects')} run={inner('projects')} /><Item icon={<Clock size={15} />} text={L('Agentes y tareas', 'Agents and tasks')} run={inner('tasks')} /><hr />
      <Item icon={<Bookmark size={15} />} text={L('Marcadores', 'Bookmarks')} run={inner('bookmarks')} /><Item icon={<History size={15} />} text={L('Historial', 'History')} keys="Ctrl+H" run={inner('history')} /><Item icon={<ArrowDownToLine size={15} />} text={L('Descargas', 'Downloads')} keys="Ctrl+J" run={inner('downloads')} /><hr />
      <div className="zoom"><span>{L('Tamaño', 'Zoom')}</span><button disabled={!web} aria-label={L('Alejar', 'Zoom out')} onClick={() => { go('tab:zoom', -1); }}>−</button><button disabled={!web} onClick={() => { go('tab:zoom', 0); }}>{Math.round((t?.zoom ?? 1) * 100)} %</button><button disabled={!web} aria-label={L('Acercar', 'Zoom in')} onClick={() => { go('tab:zoom', 1); }}>+</button></div>
      <Item icon={<Search size={15} />} text={L('Buscar en la página', 'Find in page')} keys="Ctrl+F" off={!web} run={() => { keyed.get('find')?.(); }} /><Item icon={<Printer size={15} />} text={L('Imprimir', 'Print')} keys="Ctrl+P" off={!web} run={() => { go('tab:print'); }} /><Item icon={<ArrowDownToLine size={15} />} text={L('Guardar como PDF', 'Save as PDF')} off={!web} run={() => { go('tab:pdf'); }} /><hr />
      <Item icon={<Settings2 size={15} />} text={L('Ajustes', 'Settings')} run={inner('settings')} /></div></>}</div>;
}
function Find() {
  const { found, shape } = useApp(), [q, setQ] = useState<string>(), box = useRef<HTMLInputElement>(null);
  useEffect(() => { keyed.set('find', () => { setQ(x => x ?? ''); setTimeout(() => { box.current?.focus(); box.current?.select(); }); }); }, []);
  useEffect(() => { setQ(undefined); set({ found: undefined }); }, [shape.active]);
  if (q === undefined) return null;
  const close = () => { setQ(undefined); set({ found: undefined }); go('find:stop'); go('tab:focus'); };
  return <div className="bar find"><Search size={14} /><input ref={box} value={q} aria-label={L('Buscar en la página', 'Find in page')} placeholder={L('Buscar en la página', 'Find in page')} onChange={e => { setQ(e.target.value); go('find', e.target.value, false, false); }} onKeyDown={e => { if (e.key === 'Enter') go('find', q, true, e.shiftKey); if (e.key === 'Escape') close(); }} />
    <span className="dim">{q && found ? `${found.at} / ${found.of}` : ''}</span><button className="tool" aria-label={L('Anterior', 'Previous')} onClick={() => { go('find', q, true, true); }}><ChevronUp size={15} /></button><button className="tool" aria-label={L('Siguiente', 'Next')} onClick={() => { go('find', q, true, false); }}><ChevronDown size={15} /></button><button className="tool" aria-label={L('Cerrar', 'Close')} onClick={close}><X size={15} /></button></div>;
}

const WHAT: Record<string, () => string> = { 'camera+mic': () => L('usar tu cámara y tu micrófono', 'use your camera and microphone'), camera: () => L('usar tu cámara', 'use your camera'), mic: () => L('usar tu micrófono', 'use your microphone'), geolocation: () => L('saber dónde estás', 'know where you are'), notifications: () => L('mostrarte notificaciones', 'show you notifications'), 'clipboard-read': () => L('leer lo que copiaste', 'read what you copied'), midi: () => L('usar tus instrumentos MIDI', 'use your MIDI devices'), midiSysex: () => L('controlar tus instrumentos MIDI', 'control your MIDI devices'), fileSystem: () => L('guardar cambios en este archivo', 'save changes to this file'), 'window-management': () => L('acomodar ventanas en tus pantallas', 'place windows on your screens'), 'idle-detection': () => L('saber si estás usando el equipo', 'know whether you are using the computer'), openExternal: () => L('abrir otra aplicación', 'open another application') };
export const what = (k: string): string => WHAT[k]?.() ?? (k.startsWith('open:') ? L(`abrir enlaces ${k.slice(5)}`, `open ${k.slice(5)} links`) : k === 'media' ? L('usar tu cámara o micrófono', 'use your camera or microphone') : k);
function Asked({ p }: { p: Prompt }) {
  const [user, setUser] = useState(''), [pass, setPass] = useState(''), [audio, setAudio] = useState(true), re = (a: PromptAnswer) => { go('prompt', p.id, a); };
  if (p.kind === 'login') return <form className="bar ask" onSubmit={e => { e.preventDefault(); re({ ok: true, user, pass }); }}><Lock size={16} /><span><b>{p.host}</b> {L('pide usuario y contraseña', 'asks for a user and a password')}{p.realm ? `: ${p.realm}` : ''}</span><input autoFocus value={user} onChange={e => { setUser(e.target.value); }} placeholder={L('Usuario', 'User')} aria-label={L('Usuario', 'User')} /><input type="password" value={pass} onChange={e => { setPass(e.target.value); }} placeholder={L('Contraseña', 'Password')} aria-label={L('Contraseña', 'Password')} /><button className="btn main">{L('Entrar', 'Sign in')}</button><button type="button" className="btn" onClick={() => { re({ ok: false }); }}>{L('Cancelar', 'Cancel')}</button></form>;
  if (p.kind === 'share') return <div className="bar ask share"><div className="row"><MonitorUp size={16} /><span><b>{hostOf(p.origin)}</b> {L('quiere ver tu pantalla. Elige qué compartir:', 'wants to see your screen. Choose what to share:')}</span><label><input type="checkbox" checked={audio} onChange={e => { setAudio(e.target.checked); }} />{L('Con sonido', 'With sound')}</label><button className="btn" onClick={() => { re({ ok: false }); }}>{L('No compartir', 'Do not share')}</button></div>
    <div className="sources">{p.sources.map(s => <button key={s.id} onClick={() => { re({ ok: true, source: s.id, audio }); }}>{s.image ? <img src={s.image} alt="" /> : <span className="noimg"><Globe size={20} /></span>}<span>{s.name}</span></button>)}</div></div>;
  return <div className="bar ask"><Camera size={16} style={p.what.startsWith('camera') ? undefined : { display: 'none' }} /><Mic size={16} style={p.what === 'mic' ? undefined : { display: 'none' }} /><span><b>{hostOf(p.origin)}</b> {L('quiere', 'wants to')} {what(p.what)}{p.detail ? <small> {p.detail}</small> : null}</span>
    <button className="btn main" onClick={() => { re({ ok: true, remember: true }); }}>{L('Permitir', 'Allow')}</button><button className="btn" onClick={() => { re({ ok: true }); }}>{L('Solo esta vez', 'Only this time')}</button><button className="btn" onClick={() => { re({ ok: false, remember: true }); }}>{L('Bloquear', 'Block')}</button><button className="tool" aria-label={L('Ahora no', 'Not now')} onClick={() => { re({ ok: false }); }}><X size={15} /></button></div>;
}
function Failed({ t }: { t: Tab }) {
  const e = t.error!, host = hostOf(e.url);
  const T: Record<string, [string, string]> = {
    cert: [L('La conexión con este sitio no es segura', 'The connection with this site is not secure'), L(`El certificado de ${host} no es válido. Alguien podría estar haciéndose pasar por el sitio para robar tus datos.`, `The certificate of ${host} is not valid. Someone could be posing as the site to steal your data.`)],
    name: [L('No se encuentra este sitio', 'This site cannot be found'), L(`Revisa que ${host} esté bien escrito.`, `Check that ${host} is spelled right.`)], offline: [L('No hay conexión a internet', 'There is no internet connection'), L('Revisa el cable, el wifi o el proxy.', 'Check the cable, the wifi or the proxy.')],
    refused: [L('El sitio no aceptó la conexión', 'The site refused the connection'), L(`${host} no responde en este momento.`, `${host} is not answering now.`)], timeout: [L('El sitio tardó demasiado', 'The site took too long'), L(`${host} no respondió a tiempo.`, `${host} did not answer in time.`)],
    crash: [L('Esta página se cerró por un error', 'This page stopped because of an error'), L('Vuelve a cargarla. Si se repite, el equipo puede tener poca memoria.', 'Load it again. If it happens again, the computer may be low on memory.')], redirects: [L('La página da vueltas sin llegar', 'The page goes in circles'), L(`Prueba a borrar las cookies de ${host}.`, `Try clearing the cookies of ${host}.`)],
  };
  const [a, b] = T[e.code] ?? [L('No se pudo abrir la página', 'The page could not be opened'), host];
  return <div className="failed"><AlertTriangle size={30} /><h1>{a}</h1><p>{b}</p><code>{e.code}</code><div className="row"><button className="btn main" onClick={() => { go('tab:reload'); }}>{L('Intentar de nuevo', 'Try again')}</button>{e.cert && <button className="btn" onClick={() => { go('tab:trust'); }}>{L('Continuar de todos modos', 'Go on anyway')}</button>}</div></div>;
}

export function App() {
  const s = useApp(), t = now(), box = useRef<HTMLDivElement>(null), [snap, setSnap] = useState(''), p = s.prompts[0], live = s.call.on;
  useLayoutEffect(() => {
    layout = () => { const r = box.current?.getBoundingClientRect(); if (r) go('layout', { x: r.x, y: r.y, width: r.width, height: r.height }, covers.size > 0); };
    const o = new ResizeObserver(() => { layout(); }); o.observe(box.current!); layout(); return () => { o.disconnect(); };
  }, []);
  useLayoutEffect(() => { layout(); });
  const panel = (n: Panel) => { set({ panel: get().panel === n ? '' : n }); };
  useEffect(() => {
    keyed.set('claude', () => { panel('claude'); }); const f = () => { toggleCall(); }; addEventListener('manwe-call', f);
    // A file dropped outside its place must not take the window away.
    const no = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }; addEventListener('dragover', no); addEventListener('drop', no);
    return () => { removeEventListener('manwe-call', f); removeEventListener('dragover', no); removeEventListener('drop', no); };
  }, []);
  const resize = (e: React.PointerEvent) => { const el = e.currentTarget; el.setPointerCapture(e.pointerId); const move = (x: PointerEvent) => { set({ settings: { ...get().settings, panel: Math.max(320, Math.min(innerWidth * 0.6, innerWidth - x.clientX)) } }); }; el.addEventListener('pointermove', move as never); el.addEventListener('pointerup', () => { el.removeEventListener('pointermove', move as never); save({ panel: Math.round(get().settings.panel) }); }, { once: true }); };
  const going = s.downloads.filter(d => d.state === 'going').length, waiting = s.chats.some(c => c.status === 'waiting'), busy = s.chats.some(c => c.status === 'working');
  return <div className={`app ${s.platform} ${t?.secret ? 'private' : ''}`}>
    <Tabs />
    <nav className="tools">
      <button className="tool" disabled={!t?.back || !!t.inner} aria-label={L('Atrás', 'Back')} onClick={() => { go('tab:back'); }}><ArrowLeft size={17} /></button>
      <button className="tool" disabled={!t?.forward || !!t.inner} aria-label={L('Adelante', 'Forward')} onClick={() => { go('tab:forward'); }}><ArrowRight size={17} /></button>
      <button className="tool" disabled={!t || !!t.inner} aria-label={t?.loading ? L('Detener', 'Stop') : L('Recargar', 'Reload')} onClick={() => { go(t?.loading ? 'tab:stop' : 'tab:reload'); }}>{t?.loading ? <X size={17} /> : <RotateCw size={16} />}</button>
      <Address shot={setSnap} />
      {going > 0 && <button className="tool" aria-label={L('Descargas en curso', 'Downloads in progress')} onClick={() => { go('tab:inner', 'downloads'); }}><ArrowDownToLine size={17} /><i className="dot" /></button>}
      <button className={`tool call ${live ? 'live' : ''}`} aria-pressed={s.panel === 'call'} title={L('Escuchar la llamada de esta pestaña (Ctrl+Shift+L)', 'Listen to the call of this tab (Ctrl+Shift+L)')} onClick={() => { if (live) panel('call'); else toggleCall(); }}><PhoneCall size={16} /><span>{live ? L('Escuchando', 'Listening') : L('Llamada', 'Call')}</span></button>
      <button className="tool claude" aria-pressed={s.panel === 'claude'} title="Claude (Ctrl+Shift+A)" onClick={() => { panel('claude'); }}><Sparkles size={16} /><span>Claude</span>{(waiting || busy) && <i className={`dot ${waiting ? 'wait' : ''}`} />}</button>
      <More shot={setSnap} />
    </nav>
    {t?.loading && <div className="progress" />}
    {s.update && <div className="bar"><ArrowDownToLine size={15} /><span>{L(`Hay una versión nueva: ${s.update.version}`, `There is a new version: ${s.update.version}`)}</span><button className="btn main" onClick={() => { go('tab:new', { url: s.update!.url }); set({ update: undefined }); }}>{L('Ver y descargar', 'See and download')}</button><button className="tool" aria-label={L('Cerrar', 'Close')} onClick={() => { set({ update: undefined }); }}><X size={15} /></button></div>}
    {p && <Asked key={p.id} p={p} />}
    <Find />
    <div className="body">
      <main ref={box} className="page">{t?.inner ? <Page kind={t.inner} secret={t.secret} /> : t?.error ? <Failed t={t} /> : snap ? <img className="snap" src={snap} alt="" /> : null}</main>
      {s.panel && <><div className="sash" onPointerDown={resize} /><aside style={{ width: s.settings.panel } as CSSProperties}>{s.panel === 'claude' ? <ClaudePanel /> : <CallPanel />}</aside></>}
    </div>
    {s.toast && <div className="toast" role="status">{s.toast}<button className="tiny" aria-label={L('Cerrar', 'Close')} onClick={() => { set({ toast: undefined }); }}><X size={13} /></button></div>}
  </div>;
}
