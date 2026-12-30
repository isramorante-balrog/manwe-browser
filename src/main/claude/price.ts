import type Anthropic from '@anthropic-ai/sdk';
import type { Money } from '../../shared/types.ts';
import type { Store } from '../store.ts';

/** Dollars per million tokens: input, output, cached input. Published prices, checked in December 2026. */
const PRICES: [RegExp, number, number, number][] = [
  [/^claude-haiku-5-5/, 0.1, 0.5, 0.01], [/^claude-haiku-4-5/, 1, 5, 0.1], [/^claude-sonnet-5-[56]/, 2, 10, 0.1], [/^claude-sonnet-5(?!-\d)/, 2, 10, 0.2], [/^claude-sonnet-4-6/, 3, 15, 0.3],
  [/^claude-opus-5-[56]/, 4, 20, 0.2], [/^claude-opus-(?:5(?!-\d)|4-[678])/, 5, 25, 0.5], [/^claude-fable-5-2/, 8, 40, 0.2], [/^claude-fable-5/, 10, 50, 1],
];
/** A model without a known price is counted as the dearest one, so that a limit never lets more through than it says. */
const row = (model: string) => PRICES.find(([re]) => re.test(model)) ?? [/./, 10, 50, 1] as const;
const long = (model: string, input: number) => /^claude-haiku-5-5/.test(model) && input > 100000 ? 5 : 1;
export function price(model: string, fresh: number, output: number, read = 0, wrote = 0): number {
  const [, i, o, c] = row(model), x = long(model, fresh + read + wrote);
  return (fresh * i + wrote * i * 1.25 + read * c + output * o) * x / 1e6;
}
type Usage = Anthropic.Beta.BetaUsage;
export function cost(model: string, u: Usage): number {
  // When another model had to answer, each one is paid at its own price.
  const parts = (u.iterations ?? []).filter(x => 'input_tokens' in x && 'output_tokens' in x) as { model?: string; input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }[];
  const one = (m: string, x: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }) => price(m, x.input_tokens, x.output_tokens, x.cache_read_input_tokens ?? 0, x.cache_creation_input_tokens ?? 0);
  return Math.max(parts.reduce((n, p) => n + one(p.model ?? model, p), 0), one(model, u)) + (u.server_tool_use?.web_search_requests ?? 0) * 0.01;
}
/** Rough on purpose: the real count comes with each answer. */
export const tokens = (s: string): number => Math.ceil(s.length / 3.2);

const month = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
/** What was spent, and what is about to be. Nothing goes out without room for it. */
export class Purse {
  private held = 0; private by = new Map<string, number>();
  constructor(private s: Store<Omit<Money, 'cap'>>, private cap: () => number, private changed: () => void) {}
  private fix(): Omit<Money, 'cap'> { if (this.s.value.month !== month()) this.s.set({ month: month(), usd: 0, days: {}, projects: {}, agents: {} }); return this.s.value; }
  get state(): Money { return { ...this.fix(), cap: this.cap() }; }
  /** Dollars left this month, without those that other requests are using now. */
  left(): number { return Math.max(0, this.cap() - this.fix().usd - this.held); }
  /** The same for one agent, which has its own limit besides that of everyone. */
  leftOf(agent: string, cap: number): number { return Math.max(0, cap - (this.fix().agents[agent] ?? 0) - (this.by.get(agent) ?? 0)); }
  hold(usd: number, agent?: string): () => void {
    const add = (n: number) => { this.held = Math.max(0, this.held + n); if (agent) this.by.set(agent, Math.max(0, (this.by.get(agent) ?? 0) + n)); };
    add(usd); let on = true; return () => { if (on) { on = false; add(-usd); } };
  }
  spend(usd: number, project?: string, agent?: string): void {
    const m = this.fix(), day = String(new Date().getDate());
    m.usd += usd; m.days[day] = (m.days[day] ?? 0) + usd;
    if (project) m.projects[project] = (m.projects[project] ?? 0) + usd;
    if (agent) m.agents[agent] = (m.agents[agent] ?? 0) + usd;
    // At once: closing the browser must not forget what was paid.
    this.s.now(); this.changed();
  }
}
/** How many tokens the answer may have with the money that is left. Less than this is not worth asking. */
export const LEAST = 1024;
export function room(model: string, usd: number, input: number, cached: number, most: number): { out: number; hold: number } {
  const [, , o] = row(model), inn = price(model, 0, 0, cached, Math.max(0, input - cached)), out = Math.min(most, Math.floor((usd - inn) * 1e6 / (o * long(model, input))));
  return { out, hold: inn + Math.max(0, out) * o * long(model, input) / 1e6 };
}
