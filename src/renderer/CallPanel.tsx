import { Copy, Download, Eraser, FileText, FolderPlus, Headphones, PhoneOff, Send, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DEFAULTS, type SpeechLang } from '../shared/types.ts';
import { api, get, go, L, now, save, set, size, toast, usd, useApp, why } from './api.ts';
import { listen, stopListening } from './listen.ts';
import { Md } from './md.tsx';

/** One press: if everything is ready it starts at once, and if it is listening it stops. */
export function toggleCall(): void {
  const s = get(); set({ panel: 'call' });
  if (s.call.on) { end(); return; }
  if (s.speech.ready && localStorage.getItem('call-told') && now() && !now()!.inner) void begin({ kind: 'tab', id: now()!.id });
}
export const end = (): void => { stopListening(); go('call:stop'); };
let starting = false;
async function begin(source: { kind: 'tab'; id: number } | { kind: 'screen' }): Promise<void> {
  if (starting) return; starting = true;
  try {
    localStorage.setItem('call-told', '1');
    const s = get(), title = source.kind === 'tab' ? s.shape.tabs.find(t => t.id === source.id)?.title ?? '' : L('Llamada en el equipo', 'Call on the computer'), has = await listen(source, title, s.project);
    if (!has.far && !has.mic) toast(L('No hay sonido que escuchar: revisa el micrófono.', 'There is no sound to listen to: check the microphone.'));
    else if (!has.mic && s.settings.callMic) toast(L('Sin micrófono: solo se oye a los demás.', 'Without microphone: only the others are heard.'));
  } catch (e) { toast((e as Error).name === 'NotAllowedError' || (e as Error).name === 'AbortError' ? L('No se pudo escuchar esa pestaña.', 'That tab could not be listened to.') : why(e)); }
  finally { starting = false; }
}
const LANGS: [SpeechLang, string][] = [['es', 'Español'], ['en', 'English'], ['de', 'Deutsch'], ['fr', 'Français']];

export function CallPanel() {
  const { call: c, speech, settings: s, projects, project, claude } = useApp(), [ask, setAsk] = useState(''), [mins, setMins] = useState(''), foot = useRef<HTMLDivElement>(null), t = now(), [clock, tick] = useState(0);
  useEffect(() => { foot.current?.scrollIntoView({ block: 'end' }); }, [c.lines.length, c.tips.length]);
  useEffect(() => { if (!c.on) return undefined; const i = setInterval(() => { tick(x => x + 1); }, 1000); return () => { clearInterval(i); }; }, [c.on]);
  const secs = Math.max(0, Math.floor((Date.now() - c.since) / 1000)), time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`; void clock;
  const tip = (q?: string) => { api('call:tip', q).catch((e: unknown) => { if ((e as Error).message === 'SILENCE' || (e as Error).message === 'NO_KEY') toast(why(e)); }); };
  const any = c.lines.length > 0 || c.tips.length > 0, all = () => api<string>('call:text');
  const keep = async (text: string) => { const p = project ?? projects[0]?.id; if (!p) { toast(L('Crea primero un proyecto.', 'Create a project first.')); return; } await api('project:text', p, `${c.title || L('Llamada', 'Call')} ${new Date(c.since).toLocaleDateString(s.lang)}.md`, text, L('llamada', 'call')); toast(L(`Guardado en «${projects.find(x => x.id === p)?.name}».`, `Saved in “${projects.find(x => x.id === p)?.name}”.`)); };
  return <section className="panel callpanel">
    <header><Headphones size={16} /><h2>{L('Llamada', 'Call')}</h2>{c.on && <span className="rec"><i />{time}</span>}{c.usd > 0 && <span className="dim">{usd(c.usd)}</span>}<span className="grow" />{c.on && <button className="btn stop" onClick={end}><PhoneOff size={14} />{L('Terminar', 'End')}</button>}<button className="tool" aria-label={L('Cerrar panel', 'Close panel')} onClick={() => { set({ panel: '' }); }}><X size={16} /></button></header>
    <div className="talk">
      {!c.on && !any && <div className="intro">
        <p>{L('Manwë escucha la llamada, la escribe aquí y Claude te sugiere respuestas, soluciones y preguntas mientras hablas.', 'Manwë listens to the call, writes it here and Claude suggests answers, solutions and questions while you talk.')}</p>
        <p className="notice">{L('Avisa a los demás de que usas un asistente que transcribe. En muchos lugares la ley lo pide.', 'Tell the others that you use an assistant that transcribes. In many places the law requires it.')}</p>
        {!speech.ready ? <div className="card"><strong>{L('Una sola vez: descarga el reconocimiento de voz', 'Only once: download the speech recognition')}</strong><p>{L(`Son ${size(speech.size)}. Funciona dentro de tu equipo: el sonido no sale de él.`, `It takes ${size(speech.size)}. It works inside your computer: the sound does not leave it.`)}</p>
          {speech.stage ? <><progress value={speech.progress ?? 0} /><div className="row"><span className="dim">{speech.stage === 'download' ? L('Descargando', 'Downloading') : L('Preparando', 'Preparing')} {Math.round((speech.progress ?? 0) * 100)} %</span><span className="grow" /><button className="btn" onClick={() => { go('speech:stop'); }}>{L('Cancelar', 'Cancel')}</button></div></> : <button className="btn main" onClick={() => { go('speech:get'); }}>{L('Descargar', 'Download')}</button>}{speech.error && <p className="bad">{why(speech.error)}</p>}</div>
          : <div className="col"><button className="btn main big" disabled={!t || !!t.inner} onClick={() => { void begin({ kind: 'tab', id: t!.id }); }}><Headphones size={16} />{t && !t.inner ? L(`Escuchar «${(t.title || '').slice(0, 30)}»`, `Listen to “${(t.title || '').slice(0, 30)}”`) : L('Abre la llamada en una pestaña', 'Open the call in a tab')}</button>
            <button className="btn" onClick={() => { void begin({ kind: 'screen' }); }}>{L('Llamada en otra aplicación (pantalla)', 'Call in another application (screen)')}</button>
            {get().platform !== 'win32' && <small className="dim">{L('En este sistema, de otras aplicaciones solo se oye tu micrófono. Usa la versión web de la llamada para oír a todos.', 'On this system, only your microphone is heard from other applications. Use the web version of the call to hear everyone.')}</small>}</div>}
        <Options />
        {!claude.key && <p className="dim">{L('Sin clave de Claude hay transcripción, pero no sugerencias.', 'Without a Claude key there is a transcript, but no suggestions.')}</p>}
      </div>}
      {c.on && !any && <p className="dim center">{L('Escuchando. Lo que se diga aparecerá aquí.', 'Listening. What is said will appear here.')}</p>}
      {[...c.lines.map(l => ({ at: l.at, l })), ...c.tips.map(x => ({ at: x.at, tip: x }))].sort((a, b) => a.at - b.at).map((x, i) => 'l' in x ? <p key={i} className={`line ${x.l.who}`}><b>{x.l.who === 'me' ? L('Yo', 'Me') : L('Llamada', 'Call')}</b>{x.l.text}</p>
        : <div key={i} className="tip"><Sparkles size={14} /><div>{x.tip.ask && <em>{x.tip.ask}</em>}<Md text={x.tip.text === '—' ? L('Nada que agregar por ahora.', 'Nothing to add for now.') : x.tip.text} /></div></div>)}
      {c.busy && <p className="dim thinking"><i className="spin" />{L('Claude está pensando', 'Claude is thinking')}</p>}
      {c.waiting > 2 && <p className="dim">{L('Este equipo va un poco atrás con la transcripción; no se pierde nada.', 'This computer is a bit behind with the transcript; nothing is lost.')}</p>}
      {c.error && <p className="bad">{why(c.error)}</p>}
      {mins && <div className="card minutes"><Md text={mins} /></div>}
      <div ref={foot} />
    </div>
    {c.on ? <form className="composer" onSubmit={e => { e.preventDefault(); tip(ask.trim() || undefined); setAsk(''); }}><Options small /><div className="row"><input value={ask} onChange={e => { setAsk(e.target.value); }} placeholder={L('Pídele algo sobre la llamada', 'Ask something about the call')} aria-label={L('Pídele algo sobre la llamada', 'Ask something about the call')} /><button className="btn main" disabled={!claude.key}>{ask.trim() ? <Send size={15} /> : <Sparkles size={15} />}{ask.trim() ? L('Enviar', 'Send') : L('Ayúdame ahora', 'Help me now')}</button></div></form>
      : any && <footer className="after">
        <button className="btn main" disabled={!claude.key || c.busy || !c.lines.length} onClick={() => { api<string>('call:minutes').then(setMins, (e: unknown) => { toast(why(e)); }); }}><FileText size={14} />{L('Hacer minuta', 'Write minutes')}</button>
        <button className="btn" onClick={() => { void (async () => { await keep(mins || await all()); })().catch((e: unknown) => { toast(why(e)); }); }}><FolderPlus size={14} />{L('Guardar en el proyecto', 'Save to the project')}</button>
        <button className="btn" onClick={() => { void all().then(x => { go('copy', mins || x); toast(L('Copiado.', 'Copied.')); }); }}><Copy size={14} />{L('Copiar', 'Copy')}</button>
        <button className="btn" onClick={() => { void all().then(x => { go('save', 'llamada.md', mins || x); }); }}><Download size={14} />{L('Archivo', 'File')}</button>
        <button className="btn" onClick={() => { setMins(''); go('call:forget'); }}><Eraser size={14} />{L('Borrar', 'Erase')}</button></footer>}
  </section>;
}
function Options({ small }: { small?: boolean }) {
  const { settings: s, projects, project, call } = useApp();
  return <div className={`options ${small ? 'small' : ''}`}>
    {!small && <><label>{L('Idioma de la llamada', 'Language of the call')}<select value={s.callLang} onChange={e => { save({ callLang: e.target.value as SpeechLang }); }}>{LANGS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      <label>{L('Contexto del proyecto', 'Project context')}<select value={project ?? ''} disabled={call.on} onChange={e => { set({ project: e.target.value || undefined }); }}><option value="">{L('Ninguno', 'None')}</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={s.callMic} onChange={e => { save({ callMic: e.target.checked }); }} />{L('Escuchar también mi micrófono', 'Listen to my microphone too')}</label></>}
    <label className="check"><input type="checkbox" checked={s.callAuto} onChange={e => { save({ callAuto: e.target.checked }); }} />{L('Sugerir sin que lo pida', 'Suggest without asking')}</label>
    <label className="check"><input type="checkbox" checked={s.callVideo} onChange={e => { save({ callVideo: e.target.checked }); }} />{L('Mostrarle la imagen a Claude', 'Show Claude the picture')}</label>
    {!small && <small className="dim">{L(`Límite por llamada: ${usd(s.callCap || DEFAULTS.callCap)}. Se cambia en Ajustes.`, `Limit per call: ${usd(s.callCap || DEFAULTS.callCap)}. Change it in Settings.`)}</small>}
  </div>;
}
