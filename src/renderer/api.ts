import { useSyncExternalStore } from 'react';
import { DEFAULTS, type Attachment, type Bookmark, type CallState, type Chat, type ChatInfo, type ClaudeState, type Download, type Helper, type ProjectInfo, type Prompt, type Settings, type Shape, type SpeechState, type Tab, type Task, type Update } from '../shared/types.ts';

declare global { interface Window { manwe: { platform: string; call(name: string, ...args: unknown[]): Promise<{ v?: unknown; e?: string }>; on(f: (name: string, data: unknown) => void): void } } }
export async function api<T = void>(name: string, ...args: unknown[]): Promise<T> { const r = await window.manwe.call(name, ...args); if (r.e !== undefined) throw new Error(r.e); return r.v as T; }
/** For what needs no answer. A failure is shown. */
export const go = (name: string, ...args: unknown[]): void => { api(name, ...args).catch((e: unknown) => { toast(why(e)); }); };

export type Panel = '' | 'claude' | 'call';
export interface Quote { text: string; from: string; url: string }
export interface State {
  up: boolean; settings: Settings; shape: Shape; claude: ClaudeState; speech: SpeechState; call: CallState; platform: string; version: string;
  chats: ChatInfo[]; projects: ProjectInfo[]; tasks: Task[]; helpers: Helper[]; bookmarks: Bookmark[]; downloads: Download[]; prompts: Prompt[]; ads: { at: number; error: string; ready: boolean };
  panel: Panel; chat?: Chat; delta: string; project?: string; agent?: string; quote?: Quote; /** The project open in its page. */ opened?: string; toast?: string; update?: Update; found?: { at: number; of: number };
}
let state = { up: false, settings: DEFAULTS, panel: '', delta: '' } as unknown as State;
const heard = new Set<() => void>();
export const set = (v: Partial<State>): void => { state = { ...state, ...v }; for (const f of heard) f(); };
export const get = (): State => state;
export const useApp = (): State => useSyncExternalStore(f => { heard.add(f); return () => { heard.delete(f); }; }, get);
export const L = (es: string, en: string): string => state.settings.lang === 'es' ? es : en;
let gone: ReturnType<typeof setTimeout>;
export const toast = (t: string): void => { set({ toast: t }); clearTimeout(gone); gone = setTimeout(() => { set({ toast: undefined }); }, 6000); };
export const keyed = new Map<string, () => void>();
/** What to do when a tab closes. */
export const closed = new Map<number, () => void>();

window.manwe.on((name, data) => {
  const d = data as never;
  switch (name) {
    case 'tabs': set({ shape: d }); break;
    case 'settings': set({ settings: d }); look(); break;
    case 'claude': case 'speech': case 'call': case 'chats': case 'projects': case 'tasks': case 'bookmarks': case 'downloads': case 'prompts': case 'ads': case 'update': case 'found': set({ [name]: d }); break;
    // An agent that is gone cannot stay chosen for the next conversation.
    case 'helpers': set({ helpers: d, ...((d as Helper[]).some(h => h.id === state.agent) ? {} : { agent: undefined }) }); break;
    case 'money': set({ claude: { ...state.claude, money: d } }); break;
    case 'chat': if ((d as Chat).id === state.chat?.id) set({ chat: d, ...((d as Chat).lines.length !== state.chat?.lines.length || (d as Chat).status === 'idle' ? { delta: '' } : {}) }); break;
    case 'delta': if ((d as { id: string }).id === state.chat?.id) set({ delta: state.delta + (d as { t: string }).t }); break;
    case 'open-chat': void openChat(d); break;
    case 'ask-claude': set({ quote: d, panel: 'claude' }); keyed.get('compose')?.(); break;
    case 'gone': closed.get(d)?.(); break;
    case 'key': keyed.get(d)?.(); break;
  }
});
export async function openChat(id: string): Promise<void> { const chat = await api<Chat>('chat:get', id); set({ chat, delta: '', panel: 'claude', project: chat.project, agent: chat.agent }); }
export function look(): void { const t = state.settings.theme; document.documentElement.dataset.theme = t === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' : t; document.documentElement.lang = state.settings.lang; }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', look);
export const save = (v: Partial<Settings>): void => { set({ settings: { ...state.settings, ...v } }); go('set', v); };
export const now = (): Tab | undefined => state.shape.tabs.find(t => t.id === state.shape.active);

export const usd = (n: number): string => `US$${n < 0.01 && n > 0 ? n.toFixed(4) : n.toFixed(2)}`;
export const size = (n: number): string => n < 1024 ? `${n} B` : n < 1 << 20 ? `${(n / 1024).toFixed(0)} KB` : n < 1 << 30 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 2 ** 30).toFixed(2)} GB`;
export const when = (at: number): string => { const d = new Date(at), today = new Date().toDateString() === d.toDateString(); return d.toLocaleString(state.settings.lang, today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
export const b64 = (f: File): Promise<Attachment> => new Promise((ok, no) => { const r = new FileReader(); r.onerror = () => { no(new Error('NO_FILE')); }; r.onload = () => { ok({ name: f.name || `imagen-${Date.now()}.png`, type: f.type, data: (r.result as string).slice((r.result as string).indexOf(',') + 1) }); }; r.readAsDataURL(f); });

/** What went wrong and what to do about it. */
export function why(e: unknown): string {
  const m = String((e as Error)?.message ?? e), [code, ...rest] = m.split(': '), more = rest.join(': '), s = state.settings;
  const T: Record<string, string> = {
    AGENT_CAP: L('Este agente llegó a su límite de gasto del mes. Súbelo en su ficha o espera al próximo mes.', 'This agent reached its spending limit for the month. Raise it in its card or wait for next month.'), NO_AGENT: L('El agente de esta tarea ya no existe.', 'The agent of this task no longer exists.'),
    NO_KEY: L('Falta tu clave de la API de Claude. Agrégala en Ajustes.', 'Your Claude API key is missing. Add it in Settings.'),
    KEY: L('Claude no aceptó la clave. Revísala o crea otra en la consola de Anthropic.', 'Claude did not accept the key. Check it or make another one in the Anthropic console.'),
    CREDIT: L('Tu cuenta de la API no tiene saldo. Agrégalo en la consola de Anthropic.', 'Your API account has no credit. Add some in the Anthropic console.'),
    RATE: L('Tu cuenta llegó a su límite de solicitudes. Espera un minuto y continúa.', 'Your account reached its request limit. Wait a minute and go on.'),
    MODEL: L('Tu cuenta no puede usar ese modelo. Elige otro en Ajustes.', 'Your account cannot use that model. Choose another one in Settings.'),
    BUSY: L('El servicio de Claude no responde bien ahora. Intenta de nuevo en un momento.', 'The Claude service is having trouble. Try again in a moment.'),
    NET: L('No hay conexión con Claude. Revisa tu internet o el proxy.', 'No connection with Claude. Check your internet or proxy.'),
    CAP: L(`Llegaste a tu límite del mes (${usd(s.monthCap)}). Puedes subirlo en Ajustes.`, `You reached your monthly limit (${usd(s.monthCap)}). You can raise it in Settings.`),
    CALL_CAP: L(`Esta llamada llegó a su límite (${usd(s.callCap)}). La transcripción sigue.`, `This call reached its limit (${usd(s.callCap)}). The transcript goes on.`),
    REFUSED: L('Claude no quiso responder a esto.', 'Claude declined to answer this.'), CUT: L('La respuesta quedó cortada. Pide que continúe.', 'The answer was cut short. Ask it to go on.'),
    NO_PAGE: L('Abre primero una página web en esta pestaña.', 'Open a web page in this tab first.'), NO_FIELD: L('Haz clic primero en el campo de la página donde quieres insertarlo.', 'First click the field of the page where you want it.'),
    BIG: L('El archivo es demasiado grande.', 'The file is too big.'), KIND: L('No se puede leer este tipo de archivo.', 'This kind of file cannot be read.'), EMPTY: L('No tiene texto que se pueda leer.', 'There is no text to read in it.'),
    EXPORT: L('Este archivo no es una exportación de claude.ai con proyectos.', 'This file is not a claude.ai export with projects.'), SILENCE: L('Todavía no se oye nada.', 'Nothing has been heard yet.'),
    SPEECH: L('La transcripción se detuvo. Termina la llamada y vuelve a empezar.', 'The transcription stopped. End the call and start again.'), DAMAGED: L('La descarga llegó dañada. Intenta de nuevo.', 'The download arrived damaged. Try again.'),
    FULL: L('Esta conversación ya es demasiado larga. Empieza otra.', 'This conversation is too long. Start another one.'), OTHER_MODEL: L('Para cambiar de modelo empieza otra conversación.', 'To change the model start another conversation.'), WAIT: L('Espera a que termine para agregar archivos.', 'Wait until it finishes to add files.'), NO_FILE: L('El archivo ya no está ahí.', 'The file is no longer there.'), GONE: L('Ya no existe.', 'It no longer exists.'),
  };
  const t = T[code!]; return t ? more && ['KEY', 'MODEL', 'RATE'].includes(code!) ? `${t} (${more})` : t : code === 'API' ? L(`Claude rechazó la solicitud: ${more}`, `Claude rejected the request: ${more}`) : m;
}
