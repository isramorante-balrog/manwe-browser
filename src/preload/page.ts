// Runs in every frame of every page, in a world of its own that the page cannot see.
import { ipcRenderer, webFrame } from 'electron';
import { DOMMonitor } from '@ghostery/adblocker-content';
import type { PageOps } from '../shared/page.ts';
import type { Target } from '../shared/risk.ts';

/* ---------- ads ---------- */
type Clean = { styles: string; scripts: string[] } | null;
if (/^https?:/.test(location.href)) {
  const apply = (c: Clean) => { if (!c) return false; for (const s of c.scripts) void webFrame.executeJavaScript(s).catch(() => {}); if (c.styles) webFrame.insertCSS(c.styles, { cssOrigin: 'user' }); return true; };
  // Synchronous on purpose: some ads are stopped only by acting before the first script of the page.
  const first = ipcRenderer.sendSync('ads:first', location.href) as Clean;
  if (apply(first)) {
    const watch = new DOMMonitor(u => { if (u.type === 'features') void ipcRenderer.invoke('ads:more', location.href, { ids: u.ids, classes: u.classes, hrefs: u.hrefs }).then(c => { apply(c as Clean); }).catch(() => {}); });
    const go = () => { watch.queryAll(window); watch.start(window); };
    if (document.readyState === 'loading') addEventListener('DOMContentLoaded', go, { once: true }); else go();
  }
}

/* ---------- permissions ---------- */
// The engine tells a page "denied" when nobody has decided yet, and then many sites never ask. This says "not yet" instead.
if (/^https?:/.test(location.href) && window === top) {
  const open = ipcRenderer.sendSync('undecided') as string[];
  if (open.length) void webFrame.executeJavaScript(`((l)=>{const M={camera:'media',microphone:'media',geolocation:'geolocation',notifications:'notifications'},q=Permissions.prototype.query;
Permissions.prototype.query=function query(d){return q.apply(this,arguments).then(s=>{if(s.state==='denied'&&l.includes(M[d&&d.name]))Object.defineProperty(s,'state',{configurable:true,get:()=>'prompt'});return s})};
if(l.includes('notifications')&&self.Notification){const r=Notification.requestPermission,p=Object.getOwnPropertyDescriptor(Notification,'permission');
Object.defineProperty(Notification,'permission',{configurable:true,get:()=>'default'});Notification.requestPermission=function requestPermission(f){return r.call(Notification).then(v=>{Object.defineProperty(Notification,'permission',p);l=l.filter(x=>x!=='notifications');if(typeof f==='function')f(v);return v})}}
})(${JSON.stringify(open)})`).catch(() => {});
}

/* ---------- what Claude sees and touches ---------- */
const refs = new Map<number, WeakRef<Element>>(), ids = new WeakMap<Element, number>();
let count = 0;
const refOf = (e: Element, prefix: string): string => { let n = ids.get(e); if (!n) { n = ++count; ids.set(e, n); refs.set(n, new WeakRef(e)); } return `${prefix}${n}`; };
const byRef = (ref: string): Element | null => { const e = refs.get(Number(/(\d+)$/.exec(ref)?.[1]))?.deref(); return e?.isConnected ? e : null; };
const cut = (s: string | null | undefined, n = 120): string => { const t = (s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

const ROLES: Record<string, string> = { A: 'link', BUTTON: 'button', SELECT: 'combobox', TEXTAREA: 'textbox', IMG: 'image', NAV: 'navigation', MAIN: 'main', HEADER: 'banner', FOOTER: 'contentinfo', ASIDE: 'complementary', FORM: 'form', TABLE: 'table', TR: 'row', TD: 'cell', TH: 'columnheader', UL: 'list', OL: 'list', LI: 'listitem', H1: 'heading', H2: 'heading', H3: 'heading', H4: 'heading', H5: 'heading', H6: 'heading', DIALOG: 'dialog', SUMMARY: 'button', IFRAME: 'iframe', VIDEO: 'video', AUDIO: 'audio', CANVAS: 'canvas', OPTION: 'option', LABEL: 'label', ARTICLE: 'article', SECTION: 'region', PROGRESS: 'progressbar' };
const INPUTS: Record<string, string> = { button: 'button', submit: 'button', reset: 'button', image: 'button', checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton', search: 'searchbox', file: 'file input', color: 'color', date: 'date' };
const role = (e: Element): string => cut(e.getAttribute('role')?.split(' ')[0], 30) || (e instanceof HTMLInputElement ? INPUTS[e.type] ?? 'textbox' : (e as HTMLElement).isContentEditable && !(e.parentElement as HTMLElement | null)?.isContentEditable ? 'textbox' : ROLES[e.tagName] ?? '');
const ACTIVE = new Set(['link', 'button', 'combobox', 'textbox', 'searchbox', 'checkbox', 'radio', 'slider', 'spinbutton', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'treeitem', 'file input', 'color', 'date', 'listbox', 'gridcell']);
const active = (e: Element, r: string): boolean => (r === 'link' ? e.hasAttribute('href') || e.hasAttribute('role') : ACTIVE.has(r)) || e.hasAttribute('onclick') || (e.hasAttribute('tabindex') && (e as HTMLElement).tabIndex >= 0 && r !== 'dialog' && r !== 'main');
/** A password, a code or a card. Its value never leaves the page. */
const secret = (e: Element | null): boolean => e instanceof HTMLInputElement && (e.type === 'password' || /(?:^|\s)(?:cc-(?!name|type)|one-time-code|(?:current|new)-password)/.test(e.autocomplete)
  || /(?:card.?num|cardnumber|cvv|cvc|csc|numero.?(?:de.?)?tarjeta|passw|contrasen|\bnip\b|\botp\b)/i.test(`${e.name} ${e.id} ${e.getAttribute('aria-label') ?? ''} ${e.placeholder}`));

function label(e: Element): string {
  const aria = e.getAttribute('aria-label'); if (aria?.trim()) return cut(aria);
  const by = e.getAttribute('aria-labelledby'); if (by) { const t = by.split(/\s+/).map(i => (e.getRootNode() as Document | ShadowRoot).getElementById?.(i)?.textContent ?? '').join(' '); if (t.trim()) return cut(t); }
  if (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement) {
    if (e instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(e.type)) return cut(e.value || e.title || e.type);
    const l = [...(e.labels ?? [])].map(x => (x as HTMLElement).innerText).join(' ');
    return cut(l || e.getAttribute('placeholder') || e.title || (e instanceof HTMLInputElement && e.type === 'image' ? e.alt : '') || e.name);
  }
  if (e instanceof HTMLImageElement) return cut(e.alt || e.title);
  if (e instanceof HTMLIFrameElement) return cut(e.title || e.name);
  const own = cut((e as HTMLElement).innerText ?? e.textContent);
  return own || cut(e.getAttribute('title') || e.querySelector('img[alt]')?.getAttribute('alt') || e.querySelector('svg title')?.textContent || e.querySelector('[aria-label]')?.getAttribute('aria-label'));
}
const shown = (e: Element): boolean => e.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: false });
const inView = (e: Element): boolean => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
const kids = (e: Element): Node[] => e.shadowRoot ? [...e.shadowRoot.childNodes] : e instanceof HTMLSlotElement && e.assignedNodes().length ? e.assignedNodes() : [...e.childNodes];
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK']);

function details(e: Element, r: string): string {
  const out: string[] = [];
  if (secret(e)) out.push((e as HTMLInputElement).value ? '(secret, filled)' : '(secret, empty)');
  else if (e instanceof HTMLSelectElement) out.push(`value="${cut(e.selectedOptions[0]?.text, 60)}"`, `options=${cut([...e.options].slice(0, 25).map(o => o.text.trim()).join(' | '), 400)}`);
  else if (e instanceof HTMLInputElement && (e.type === 'checkbox' || e.type === 'radio')) out.push(e.checked ? 'checked' : 'unchecked');
  else if ((e instanceof HTMLInputElement && !['button', 'submit', 'reset', 'image', 'file'].includes(e.type)) || e instanceof HTMLTextAreaElement) { if (e.value) out.push(`value="${cut(e.value, 200)}"`); }
  else if (r === 'link') { const h = e.getAttribute('href'); if (h && !h.startsWith('javascript:')) out.push(`href=${cut(h, 100)}`); }
  for (const a of ['aria-checked', 'aria-expanded', 'aria-selected']) { const v = e.getAttribute(a); if (v) out.push(`${a.slice(5)}=${cut(v, 10)}`); }
  if ((e as HTMLInputElement).disabled || e.getAttribute('aria-disabled') === 'true') out.push('disabled');
  if (e === document.activeElement && e !== document.body) out.push('focused');
  return out.length ? ` ${out.join(' ')}` : '';
}

function describe(e: Element | null): Target | null {
  if (!e) return null;
  // The click counts for the control around the icon or the word that was hit.
  let c: Element | null = e;
  for (let p: Element | null = e, i = 0; p && i < 12; p = p.parentElement ?? ((p.getRootNode() as ShadowRoot).host ?? null), i++) if (active(p, role(p)) || p instanceof HTMLLabelElement) { c = p; break; }
  const el = c, r = role(el), form = (el as HTMLInputElement).form ?? el.closest('form'), editable = (el as HTMLElement).isContentEditable;
  const send = form?.querySelector<HTMLElement>('button[type=submit],input[type=submit],button:not([type])');
  const button = el instanceof HTMLButtonElement || el instanceof HTMLInputElement;
  return {
    role: r, name: label(el), secret: secret(el), href: el instanceof HTMLAnchorElement ? el.href.slice(0, 300) : undefined,
    type: button && el.form && (el.type === 'submit' || el.type === 'image') ? 'submit' : undefined,
    submit: send ? label(send) : undefined,
    search: r === 'searchbox' || form?.getAttribute('role') === 'search' || !!form?.closest('search,[role=search]') || (form?.method === 'get' && !!form.querySelector('input[type=search],input[name=q],input[name=query],input[name=s]')),
    writes: editable || (el instanceof HTMLTextAreaElement && !form?.matches('[role=search],[method=get]')),
  };
}

function set(e: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, v: string): void {
  // Through the original setter, or the libraries that watch the field would not notice.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e) as object, 'value')?.set?.call(e, v);
  e.dispatchEvent(new Event('input', { bubbles: true, composed: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
}
const deepest = (x: number, y: number): Element | null => { let e = document.elementFromPoint(x, y); while (e?.shadowRoot) { const i = e.shadowRoot.elementFromPoint(x, y); if (!i || i === e) break; e = i; } return e; };

const ops: PageOps = {
  read({ filter, depth = 15, ref, prefix, max }) {
    const root = ref ? byRef(ref) : document.body;
    if (!root) return '';
    const out: string[] = []; let size = 0, full = false;
    const add = (d: number, s: string) => { if (full) return; const l = '  '.repeat(Math.min(d, 20)) + s; size += l.length + 1; if (size > max) { full = true; out.push('[Cut here: the page is longer. Use a smaller depth, or the ref of one part.]'); } else out.push(l); };
    const walk = (n: Node, d: number) => {
      if (full) return;
      if (n.nodeType === Node.TEXT_NODE) { const t = cut(n.textContent, 1000); if (t && filter !== 'interactive') add(d, `text "${t}"`); return; }
      if (!(n instanceof Element) || SKIP.has(n.tagName)) return;
      const r = role(n), hidden = !shown(n);
      if (hidden && !(n instanceof HTMLSlotElement) && getComputedStyle(n).display !== 'contents') return;
      const here = filter === 'all' || inView(n), act = active(n, r), named = !!r && (filter !== 'interactive' || act || r === 'iframe');
      let next = d, leaf = false;
      if ((named || act) && here) {
        const name = act || ['heading', 'image', 'iframe', 'cell', 'columnheader', 'label'].includes(r) ? label(n) : cut(n.getAttribute('aria-label'));
        add(d, `${r || 'clickable'}${name ? ` "${name}"` : ''} [${refOf(n, prefix)}]${details(n, r)}`);
        next = d + 1;
        // Its text is already the name.
        if (name && (act || ['heading', 'cell', 'columnheader', 'label'].includes(r))) leaf = true;
      }
      if (next > depth || n instanceof HTMLSelectElement) return;
      for (const k of kids(n)) { if (k.nodeType === Node.TEXT_NODE && !here) continue; if (leaf && k.nodeType === Node.TEXT_NODE) continue; walk(k, next); }
    };
    walk(root, 0);
    return out.join('\n');
  },
  find({ query, prefix }) {
    const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const words = plain(query).split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1), got: { score: number; line: string }[] = [];
    const KIND: Record<string, string> = { boton: 'button', button: 'button', enlace: 'link', link: 'link', campo: 'textbox', field: 'textbox', input: 'textbox', caja: 'textbox', box: 'textbox', imagen: 'image', image: 'image', menu: 'combobox', lista: 'list', titulo: 'heading', heading: 'heading', casilla: 'checkbox', checkbox: 'checkbox', video: 'video', tabla: 'table', table: 'table' };
    const visit = (e: Element) => {
      if (SKIP.has(e.tagName) || !shown(e)) return;
      const r = role(e);
      if (r && r !== 'region' && r !== 'main') {
        const name = label(e), hay = plain(`${name} ${e.getAttribute('placeholder') ?? ''} ${e.id} ${e.getAttribute('name') ?? ''} ${e.getAttribute('title') ?? ''} ${e.getAttribute('data-testid') ?? ''}`), exact = plain(name) === plain(query);
        let score = exact ? 5 : 0;
        for (const w of words) { if (KIND[w] === r || (KIND[w] === 'textbox' && r === 'searchbox')) score += 0.7; if (new RegExp(`(?:^|[^\\p{L}\\p{N}])${w}(?:[^\\p{L}\\p{N}]|$)`, 'u').test(hay)) score += 1.5; else if (hay.includes(w)) score += 0.8; if (r === 'searchbox' && /^(?:search|busca|buscar|busqueda)/.test(w)) score += 1.5; }
        if (score > 0) { if (active(e, r)) score += 0.5; score -= Math.min(1, name.length / 200); got.push({ score, line: `${r}${name ? ` "${name}"` : ''} [${refOf(e, prefix)}]${details(e, r)}` }); }
      }
      for (const k of kids(e)) if (k instanceof Element) visit(k);
    };
    if (document.body) visit(document.body);
    return got.sort((a, b) => b.score - a.score).slice(0, 20);
  },
  text(max) {
    const all = document.body?.innerText ?? '', best = [...document.querySelectorAll<HTMLElement>('article,main,[role=main]')].map(e => e.innerText).sort((a, b) => b.length - a.length)[0] ?? '';
    const t = (best.length > 400 && best.length > all.length * 0.25 ? best : all).replace(/\n{3,}/g, '\n\n').trim();
    return t.length > max ? `${t.slice(0, max)}\n[Cut here: the text is longer.]` : t;
  },
  place(ref) {
    const e = byRef(ref); if (!e) return null;
    const r0 = e.getBoundingClientRect();
    if (r0.top < 0 || r0.left < 0 || r0.bottom > innerHeight || r0.right > innerWidth) e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    // The first line of a link that wraps, because the middle of the whole box may be outside it.
    const r = [...e.getClientRects()].find(q => q.width > 0 && q.height > 0) ?? e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, target: describe(e)! };
  },
  at: (x, y) => describe(deepest(x, y)),
  focus: () => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return e && e !== document.body && !(e instanceof HTMLIFrameElement) ? describe(e) : null; },
  fill(ref, value) {
    const e = byRef(ref); if (!e) return 'stale';
    if (secret(e)) return 'secret';
    e.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    if (e instanceof HTMLSelectElement) {
      const o = [...e.options].find(x => x.value === String(value)) ?? [...e.options].find(x => x.text.trim().toLowerCase() === String(value).trim().toLowerCase());
      if (!o) return `There is no option "${value}". Options: ${cut([...e.options].map(x => x.text.trim()).join(' | '), 600)}`;
      set(e, o.value); return '';
    }
    if (e instanceof HTMLInputElement && (e.type === 'checkbox' || e.type === 'radio')) { if (e.checked !== (value === true || value === 'true')) e.click(); return ''; }
    if (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) { if (e.disabled || e.readOnly) return 'The field cannot be changed.'; e.focus(); set(e, String(value)); return ''; }
    if ((e as HTMLElement).isContentEditable) { (e as HTMLElement).focus(); getSelection()?.selectAllChildren(e); document.execCommand('insertText', false, String(value)); return ''; }
    return 'This element is not a form field. Click it instead.';
  },
  files(ref, list) {
    const e = byRef(ref); if (!e) return 'stale';
    const input = e instanceof HTMLInputElement && e.type === 'file' ? e : e.querySelector<HTMLInputElement>('input[type=file]') ?? (e instanceof HTMLLabelElement ? e.control as HTMLInputElement | null : null);
    if (input?.type !== 'file') return 'This element is not a file field.';
    const d = new DataTransfer();
    for (const f of input.multiple ? list : list.slice(0, 1)) d.items.add(new File([Uint8Array.from(atob(f.data), c => c.charCodeAt(0))], f.name, { type: f.type }));
    input.files = d.files;
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
    return '';
  },
  selection: () => { const a = document.activeElement; return (a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && !secret(a) && a.selectionStart !== null)) && a.selectionStart !== a.selectionEnd ? a.value.slice(a.selectionStart!, a.selectionEnd!) : getSelection()?.toString() ?? ''; },
  insert(text) {
    let a = document.activeElement as HTMLElement | null; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement as HTMLElement;
    if (!a || !(a.isContentEditable || a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && !secret(a) && a.selectionStart !== null))) return false;
    return document.execCommand('insertText', false, text);
  },
  frame: token => new Promise(ok => {
    const t = setTimeout(() => { waiting.delete(token); ok(null); }, 1500);
    waiting.set(token, w => {
      clearTimeout(t); waiting.delete(token);
      const f = frames(document).find(i => i.contentWindow === w);
      if (!f) { ok(null); return; }
      const r = f.getBoundingClientRect(), s = getComputedStyle(f);
      ok({ x: r.left + f.clientLeft + parseFloat(s.paddingLeft), y: r.top + f.clientTop + parseFloat(s.paddingTop) });
    });
  }),
  announce: token => { if (parent === window) return false; parent.postMessage({ manwe: token }, '*'); return true; },
};
const frames = (root: Document | ShadowRoot): HTMLIFrameElement[] => [...root.querySelectorAll<HTMLIFrameElement>('iframe,frame'), ...[...root.querySelectorAll('*')].flatMap(e => e.shadowRoot ? frames(e.shadowRoot) : [])];
const waiting = new Map<string, (w: MessageEventSource | null) => void>();
// First in line, so the page never hears these messages.
addEventListener('message', e => { const t = (e.data as { manwe?: unknown } | null)?.manwe; if (typeof t !== 'string') return; const w = waiting.get(t); if (!w) return; e.stopImmediatePropagation(); w(e.source); }, true);

ipcRenderer.on('page', (_e, id: number, op: keyof PageOps, args: unknown[]) => {
  void (async () => {
    try { ipcRenderer.send('page:re', id, null, await (ops[op] as (...a: unknown[]) => unknown)(...args)); }
    catch (e) { ipcRenderer.send('page:re', id, String((e as Error)?.message ?? e)); }
  })();
});
