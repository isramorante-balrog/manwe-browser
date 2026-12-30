export type Lang = 'es' | 'en';
/** Pages of the browser itself. They are drawn by the window, not by a web page. */
export type Inner = 'start' | 'settings' | 'history' | 'bookmarks' | 'downloads' | 'projects' | 'tasks';

export interface Settings {
  lang: Lang; theme: 'system' | 'dark' | 'light';
  adblock: boolean; /** Sites where the person paused the blocker. */ adPaused: string[];
  restore: boolean; suggest: boolean; askDownload: boolean; updates: boolean; /** Opens with the computer, so that the tasks run. */ login: boolean;
  model: string; effort: 'low' | 'medium' | 'high'; mode: 'ask' | 'auto'; reach: 'task' | 'all';
  web: boolean; /** Sites Claude never sees nor touches. */ banned: string[];
  /** Dollars. */ monthCap: number; taskCap: number; taskSteps: number;
  callModel: string; callLang: SpeechLang; callMic: boolean; callVideo: boolean; callAuto: boolean; callCap: number;
  panel: number; shortcuts: Shortcut[];
}
export interface Shortcut { id: string; name: string; text: string }
export type SpeechLang = 'es' | 'en' | 'de' | 'fr';

export interface Tab {
  id: number; title: string; url: string; icon?: string; inner?: Inner;
  loading: boolean; back: boolean; forward: boolean; audible: boolean; muted: boolean; secret: boolean; pinned: boolean;
  blocked: number; zoom: number; error?: { code: string; url: string; cert?: boolean };
  /** The conversation that is using it. */ chat?: string;
}
export interface Shape { tabs: Tab[]; active: number; full: boolean; closed: number }
export interface Visit { url: string; title: string; at: number; count: number }
export interface Bookmark { url: string; title: string; at: number }
export interface Download { id: string; name: string; path: string; url: string; got: number; total: number; state: 'going' | 'paused' | 'done' | 'failed' | 'stopped'; at: number }

/** A question the window shows above the page. */
export type Prompt = { id: string } & (
  | { kind: 'permission'; origin: string; what: string; detail?: string }
  | { kind: 'login'; host: string; realm: string }
  | { kind: 'share'; origin: string; sources: { id: string; name: string; image: string }[] });
export interface PromptAnswer { ok: boolean; remember?: boolean; user?: string; pass?: string; source?: string; audio?: boolean }

export interface Source { id: string; name: string; kind: 'text' | 'image' | 'pdf'; type?: string; /** Text, or base64 for pictures and PDF. */ data: string; tokens: number; at: number; from?: string }
export interface Project { id: string; name: string; about: string; rules: string; notes: string; folder?: string; sources: Source[]; createdAt: number; updatedAt: number; usd: number }
export type SourceInfo = Omit<Source, 'data'>;
export type ProjectInfo = Omit<Project, 'sources'> & { sources: SourceInfo[]; chats: number };

export interface Attachment { name: string; type: string; /** Base64. */ data: string }
export interface PlanStep { text: string; state: 'todo' | 'doing' | 'done' }
export type Line = { at: number } & (
  | { kind: 'you'; text: string; files?: string[] }
  | { kind: 'claude' | 'think' | 'error' | 'info'; text: string }
  | { kind: 'act'; name: string; text: string; site?: string; bad?: boolean }
  | { kind: 'said'; ok: boolean; text: string });
export interface Ask { id: string; kind: 'act' | 'risk' | 'permission' | 'takeover' | 'question' | 'file' | 'limit'; text: string; site?: string; /** Full text of what would be written. */ body?: string }
export interface Chat {
  id: string; project?: string; agent?: string; title: string; model: string; status: 'idle' | 'working' | 'waiting' | 'paused'; createdAt: number; updatedAt: number;
  usd: number; steps: number; tokens: number; lines: Line[]; plan: PlanStep[]; ask?: Ask;
}
export type ChatInfo = Pick<Chat, 'id' | 'project' | 'agent' | 'title' | 'status' | 'updatedAt' | 'usd'>;

/** Someone Claude works as: its own instructions, project, model and limits. */
export interface Helper { id: string; name: string; rules: string; project?: string; /** Empty for the one of the settings. */ model: string; mode: 'ask' | 'auto'; /** Dollars. 0 is without a limit of its own. */ taskCap: number; monthCap: number }
export interface Task { id: string; name: string; prompt: string; agent?: string; project?: string; every: 'hours' | 'day' | 'weekday' | 'week'; hours: number; time: string; dow: number; on: boolean; last?: number; next?: number; chat?: string }
export interface Money { month: string; usd: number; cap: number; days: Record<string, number>; projects: Record<string, number>; agents: Record<string, number> }
export interface ClaudeState { key: boolean; safe: boolean; money: Money; models: { id: string; name: string }[] }

export interface CallLine { who: 'me' | 'them'; text: string; at: number }
export interface CallState { on: boolean; since: number; usd: number; busy: boolean; lines: CallLine[]; tips: { at: number; text: string; ask?: string }[]; waiting: number; error?: string; title: string }
export interface SpeechState { ready: boolean; size: number; stage?: 'download' | 'unpack'; progress?: number; error?: string }
export interface Update { version: string; url: string }

export const DEFAULTS: Settings = {
  lang: 'es', theme: 'system', adblock: true, adPaused: [], restore: true, suggest: true, askDownload: false, updates: true, login: false,
  model: 'claude-opus-5-6', effort: 'medium', mode: 'ask', reach: 'task', web: false, banned: [],
  monthCap: 20, taskCap: 1, taskSteps: 40,
  callModel: 'claude-haiku-5-5', callLang: 'es', callMic: true, callVideo: true, callAuto: true, callCap: 0.5,
  panel: 400, shortcuts: [],
};
