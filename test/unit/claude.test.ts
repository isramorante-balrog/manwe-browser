import { strToU8, zipSync } from 'fflate';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { inside, read, room as place, tree } from '../../src/main/claude/folder.ts';
import { chords, one } from '../../src/main/claude/keys.ts';
import { cost, LEAST, price, Purse, room } from '../../src/main/claude/price.ts';
import { fromExport, office, toSource } from '../../src/main/claude/projects.ts';

test('each model is paid at its price', () => {
  expect(price('claude-opus-5-6', 1e6, 0)).toBeCloseTo(4); expect(price('claude-opus-5-6', 0, 1e6)).toBeCloseTo(20); expect(price('claude-opus-5-6', 0, 0, 1e6)).toBeCloseTo(0.2);
  expect(price('claude-opus-5', 1e6, 0)).toBeCloseTo(5); expect(price('claude-sonnet-5-6', 0, 1e6)).toBeCloseTo(10); expect(price('claude-haiku-5-5', 50000, 0)).toBeCloseTo(0.005); expect(price('claude-haiku-5-5', 200000, 0)).toBeCloseTo(0.1);
  expect(price('claude-del-futuro', 1e6, 0)).toBe(10);
  expect(cost('claude-opus-5-6', { input_tokens: 0, output_tokens: 0, server_tool_use: { web_search_requests: 3 } } as never)).toBeCloseTo(0.03);
});
test('an answer never costs more than what is left', () => {
  for (const usd of [0.01, 0.05, 0.3, 5]) { const r = room('claude-opus-5-6', usd, 2000, 0, 32000); if (r.out >= LEAST) expect(r.hold).toBeLessThanOrEqual(usd + 1e-9); }
  expect(room('claude-opus-5-6', 0.001, 5000, 0, 32000).out).toBeLessThan(LEAST);
});
test('the purse counts what other requests are using, and starts again each month', () => {
  const s = { value: { month: '2000-01', usd: 9, days: {}, projects: {}, agents: {} }, set(v: never) { this.value = v; }, now() {} }, p = new Purse(s as never, () => 10, () => {});
  expect(p.left()).toBe(10); const back = p.hold(4); expect(p.left()).toBe(6); back(); back(); expect(p.left()).toBe(10); p.spend(3, 'x'); expect(p.left()).toBe(7); expect(p.state.projects.x).toBe(3);
  const free = p.hold(1, 'a'); expect(p.leftOf('a', 2)).toBe(1); expect(p.leftOf('b', 2)).toBe(2); free(); p.spend(1.5, undefined, 'a'); expect(p.leftOf('a', 2)).toBeCloseTo(0.5); expect(p.left()).toBeCloseTo(5.5);
});
test('nothing outside the folder of the project is reached', () => {
  const up = mkdtempSync(path.join(tmpdir(), 'manwe-f-')), dir = path.join(up, 'a'); mkdirSync(dir); writeFileSync(path.join(up, 'no.txt'), 'x'); writeFileSync(path.join(dir, 'si.txt'), 'ok');
  expect(Buffer.from(read(dir, 'si.txt')).toString()).toBe('ok'); for (const p of ['../no.txt', path.join(up, 'no.txt'), 'x/../../no.txt', '../ab']) expect(() => inside(dir, p)).toThrow(/outside/);
  if (process.platform !== 'win32') { symlinkSync(up, path.join(dir, 'link')); symlinkSync(path.join(up, 'nuevo'), path.join(dir, 'roto')); expect(() => read(dir, 'link/no.txt')).toThrow(/outside/); expect(() => place(dir, 'roto')).toThrow(/outside/); }
  expect(place(dir, 'b/c.txt').endsWith(path.join('b', 'c.txt'))).toBe(true); expect(tree(dir)).toContain('si.txt  (2 bytes)'); expect(() => place(dir, '.')).toThrow();
});
test('Office documents become text', () => {
  const z = (o: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, strToU8(v)])));
  expect(office('a.docx', z({ 'word/document.xml': '<w:p><w:r><w:t>Hola &amp; adiós</w:t></w:r></w:p><w:p><w:t>dos</w:t></w:p>' }))).toBe('Hola & adiós\ndos');
  expect(office('a.xlsx', z({ 'xl/sharedStrings.xml': '<si><t>mes</t></si>', 'xl/workbook.xml': '<sheet name="Ventas" />', 'xl/worksheets/sheet1.xml': '<row><c r="A1" t="s"><v>0</v></c><c r="C1"><v>5</v></c></row>' }))).toBe('--- Ventas ---\nmes,,5');
  expect(toSource('x.md', '', strToU8('# hola')).kind).toBe('text'); expect(() => toSource('x.exe', '', new Uint8Array([77, 90, 0, 0]))).toThrow('KIND'); expect(() => toSource('x.txt', '', strToU8('  '))).toThrow('EMPTY');
});
test('a file that is not an export says so', () => { expect(() => fromExport('x.json', strToU8('hola'))).toThrow('EXPORT'); expect(() => fromExport('x.json', strToU8('[]'))).toThrow('EXPORT'); });
test('keys', () => { expect(chords('ctrl+a')[0]).toMatchObject({ mod: 2, key: { code: 'KeyA' } }); expect(chords('Tab Enter')).toHaveLength(2); expect(chords('shift+a')[0]!.key!.text).toBe('A'); expect(one('ñ').text).toBe('ñ'); expect(() => chords('noexiste')).toThrow(); });
