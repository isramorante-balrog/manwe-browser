const LOCAL = /^(?:localhost|.+\.localhost)$/i, IP4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
export const search = (q: string): string => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

/** What the person typed in the bar: an address, or something to look for in Google. */
export function toUrl(typed: string): string {
  const t = typed.trim();
  if (!t) return '';
  if (/^(?:https?|view-source):/i.test(t) && !/\s/.test(t)) return URL.canParse(t) ? t : search(t);
  if (/^about:blank$/i.test(t)) return 'about:blank';
  if (/^\?/.test(t)) return search(t.slice(1).trim());
  if (/\s/.test(t) || /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(t)) return search(t);
  const u = URL.parse(`https://${t}`);
  if (!u || u.username) return search(t);
  const h = u.hostname, near = LOCAL.test(h) || IP4.test(h) || h.startsWith('[');
  if (near) return IP4.test(h) && !t.startsWith(h) ? search(t) : `http://${t}`;
  // One word with a port or a path is a server of the office. One word alone is a search.
  if (!h.includes('.')) return /^[^/]+(?::\d+|\/)/.test(t) ? `http://${t}` : search(t);
  return /\.(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i.test(h) ? `https://${t}` : search(t);
}

export const hostOf = (url: string): string => URL.parse(url)?.hostname.replace(/^www\./, '') ?? '';
export const isWeb = (url: string): boolean => /^https?:\/\//i.test(url);
/** Whether a host is one of the listed sites or lives under one. */
export const inSites = (host: string, sites: string[]): boolean => { const h = host.replace(/^www\./, '').toLowerCase(); return sites.some(s => { const x = s.trim().replace(/^(?:https?:\/\/)?(?:www\.)?/i, '').replace(/[/:].*$/, '').toLowerCase(); return !!x && (h === x || h.endsWith(`.${x}`)); }); };

/** This computer and private networks. A page could use Claude to reach them. */
export function isNear(url: string): boolean {
  const h = (URL.parse(url)?.hostname ?? '').replace(/^\[|\]$/g, '').toLowerCase();
  return LOCAL.test(h) || h === '0.0.0.0' || h === '::1' || h === '::' || /^(?:127|10)\./.test(h) && IP4.test(h) || /^(?:192\.168|169\.254)\.\d+\.\d+$/.test(h) || /^172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(h)
    || /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/.test(h) || /^(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]|::ffff):/.test(h) || /\.(?:local|lan|internal|intranet|corp|home|home\.arpa)$/.test(h) || (!!h && !/[.:]/.test(h));
}
