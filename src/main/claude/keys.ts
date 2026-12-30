export interface Key { key: string; code: string; vk: number; text?: string }
const NAMED: Record<string, Key> = Object.fromEntries((<[string, string, number, string?][]>[
  ['Enter', 'Enter', 13, '\r'], ['Tab', 'Tab', 9], ['Escape', 'Escape', 27], ['Backspace', 'Backspace', 8], ['Delete', 'Delete', 46], ['Insert', 'Insert', 45], ['Home', 'Home', 36], ['End', 'End', 35], ['PageUp', 'PageUp', 33], ['PageDown', 'PageDown', 34],
  ['ArrowUp', 'ArrowUp', 38], ['ArrowDown', 'ArrowDown', 40], ['ArrowLeft', 'ArrowLeft', 37], ['ArrowRight', 'ArrowRight', 39], [' ', 'Space', 32, ' '],
  ...Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, `F${i + 1}`, 112 + i] as [string, string, number]),
]).map(([key, code, vk, text]) => [(key === ' ' ? 'space' : key).toLowerCase(), { key, code, vk, text }]));
const ALIAS: Record<string, string> = { return: 'enter', kp_enter: 'enter', esc: 'escape', del: 'delete', ins: 'insert', up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright', page_up: 'pageup', page_down: 'pagedown', prior: 'pageup', next: 'pagedown' };
const MODS: Record<string, number> = { alt: 1, option: 1, ctrl: 2, control: 2, meta: 4, cmd: 4, command: 4, super: 4, win: 4, shift: 8 };
const MODKEY: Record<number, Key> = { 1: { key: 'Alt', code: 'AltLeft', vk: 18 }, 2: { key: 'Control', code: 'ControlLeft', vk: 17 }, 4: { key: 'Meta', code: 'MetaLeft', vk: 91 }, 8: { key: 'Shift', code: 'ShiftLeft', vk: 16 } };
const SIGNS: Record<string, [string, number]> = { ',': ['Comma', 188], '.': ['Period', 190], '/': ['Slash', 191], ';': ['Semicolon', 186], '-': ['Minus', 189], '=': ['Equal', 187], '[': ['BracketLeft', 219], ']': ['BracketRight', 221], '\\': ['Backslash', 220], "'": ['Quote', 222], '`': ['Backquote', 192] };

export function one(name: string): Key {
  const n = ALIAS[name.toLowerCase()] ?? name.toLowerCase(), k = NAMED[n];
  if (k) return k;
  if ([...name].length !== 1) throw new Error(`Unknown key "${name}".`);
  const u = name.toUpperCase();
  if (/^[A-Z]$/.test(u)) return { key: name, code: `Key${u}`, vk: u.charCodeAt(0), text: name };
  if (/^\d$/.test(name)) return { key: name, code: `Digit${name}`, vk: name.charCodeAt(0), text: name };
  const s = SIGNS[name];
  return { key: name, code: s?.[0] ?? '', vk: s?.[1] ?? 0, text: name };
}
export const mods = (s?: string): number => (s ?? '').toLowerCase().split('+').reduce((n, m) => n | (MODS[m.trim()] ?? 0), 0);
export const modKeys = (m: number): Key[] => [2, 1, 8, 4].filter(b => m & b).map(b => MODKEY[b]!);
/** "ctrl+a", "Enter", "Tab Tab Enter". */
export function chords(text: string): { mod: number; key?: Key }[] {
  const l = text.trim().split(/\s+/).filter(Boolean);
  if (!l.length) throw new Error('No key was given.');
  return l.map(c => {
    const p = c === '+' ? ['+'] : c.endsWith('++') ? [...c.slice(0, -2).split('+'), '+'] : c.split('+');
    let mod = 0; const rest: string[] = [];
    p.forEach((x, i) => { const m = MODS[x.toLowerCase()]; if (m && !(i === p.length - 1 && !m)) mod |= m; else rest.push(x); });
    if (rest.length > 1) throw new Error(`"${c}" is not a key combination.`);
    if (!rest.length) return { mod };
    const k = one(rest[0]!);
    // With control, alt or command it is an order, not a letter.
    return { mod, key: mod & 7 ? { ...k, text: undefined } : mod & 8 && k.text && /^[a-z]$/.test(k.text) ? { ...k, key: k.key.toUpperCase(), text: k.text.toUpperCase() } : k };
  });
}
/** What each order does in a text field, which on macOS the keys alone do not do. */
export const COMMANDS: Record<string, string> = { a: 'selectAll', c: 'copy', v: 'paste', x: 'cut', z: 'undo', y: 'redo' };
