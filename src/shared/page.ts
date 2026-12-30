import type { Target } from './risk.ts';
/** What the script inside each frame of a page can be asked. It runs apart from the code of the page. */
export interface PageOps {
  read(q: { filter?: 'interactive' | 'all'; depth?: number; ref?: string; prefix: string; max: number }): string;
  find(q: { query: string; prefix: string }): { score: number; line: string }[];
  text(max: number): string;
  /** Brings an element into view and says where it is. */
  place(ref: string): { x: number; y: number; target: Target } | null;
  at(x: number, y: number): Target | null;
  focus(): Target | null;
  fill(ref: string, value: string | number | boolean): string;
  files(ref: string, files: { name: string; type: string; data: string }[]): string;
  selection(): string;
  insert(text: string): boolean;
  /** Where a frame inside this one starts. */
  frame(token: string): Promise<{ x: number; y: number } | null>;
  announce(token: string): boolean;
}
