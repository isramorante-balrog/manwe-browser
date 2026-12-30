import Anthropic from '@anthropic-ai/sdk';
import { net, safeStorage } from 'electron';
import type { Store } from '../store.ts';

const HOME = 'https://api.anthropic.com';
export interface Secret { key?: string; /** Whether the system protects it. */ safe?: boolean }
export class Client {
  private made?: { key: string; c: Anthropic };
  models: { id: string; name: string }[] = [];
  constructor(private s: Store<Secret>, private url = HOME) {}
  get key(): string {
    const v = this.s.value; if (!v.key) return '';
    try { return v.safe ? safeStorage.decryptString(Buffer.from(v.key, 'base64')) : Buffer.from(v.key, 'base64').toString('utf8'); } catch { return ''; }
  }
  get safe(): boolean { return !!this.s.value.safe; }
  /** Tries the key before keeping it. */
  async set(key: string): Promise<void> {
    const k = key.trim();
    if (!k) { this.s.set({}); this.s.now(); this.made = undefined; this.models = []; return; }
    if (/\s/.test(k) || k.startsWith('sk-ant-admin')) throw new Error('KEY');
    await this.list(this.make(k));
    // On a Linux without a keyring the system only offers a fixed password, which protects nothing.
    const safe = safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
    this.s.set({ key: (safe ? safeStorage.encryptString(k) : Buffer.from(k)).toString('base64'), safe }); this.s.now(); this.made = undefined;
  }
  private make(apiKey: string): Anthropic {
    // Everything is explicit, so keys and addresses in the environment of this computer change nothing.
    return new Anthropic({ apiKey, authToken: null, baseURL: this.url, maxRetries: 2, fetch: ((u: string | URL | Request, i?: RequestInit) => net.fetch(typeof u === 'string' ? u : u instanceof URL ? u.href : u.url, { ...i, redirect: 'error', credentials: 'omit' })) as never });
  }
  get api(): Anthropic { const k = this.key; if (!k) throw new Error('NO_KEY'); if (this.made?.key !== k) this.made = { key: k, c: this.make(k) }; return this.made.c; }
  async list(c?: Anthropic): Promise<{ id: string; name: string }[]> {
    try { const l: { id: string; name: string }[] = []; for await (const m of (c ?? this.api).models.list({ limit: 100 }, { timeout: 20000 })) l.push({ id: m.id, name: m.display_name }); this.models = l; return l; }
    catch (e) { throw plain(e); }
  }
}
/** Models that may decline a request and let another one answer it. */
export const SPARE = /^claude-(?:fable-5|opus-5|sonnet-5-[56])/;
/** Models that take the browser tool. */
export const DRIVES = /^claude-(?:haiku-5-5|sonnet-5|opus-5|opus-4-8|fable-5|mythos-5)/;
export const spare = (model: string) => SPARE.test(model) ? { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const } : {};

/** Errors as a code the window can explain, and the words of the service. */
export function plain(e: unknown): Error {
  if (e instanceof Anthropic.APIUserAbortError) return new Error('STOPPED');
  if (e instanceof Anthropic.APIConnectionError) return new Error('NET', { cause: e });
  if (e instanceof Anthropic.APIError) {
    const s = typeof e.status === 'number' ? e.status : 500, m = ((e.error as { error?: { message?: string } } | undefined)?.error?.message ?? e.message).replace(/\s+/g, ' ').slice(0, 300);
    return new Error(`${s === 401 || s === 403 ? 'KEY' : s === 402 || /credit balance/i.test(m) ? 'CREDIT' : s === 429 ? 'RATE' : s === 404 ? 'MODEL' : s >= 500 ? 'BUSY' : 'API'}: ${m}`);
  }
  return e instanceof Error ? e : new Error(String(e));
}
