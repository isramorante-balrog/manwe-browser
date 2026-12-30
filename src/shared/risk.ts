/** What the page says about the thing Claude is about to touch. */
export interface Target { role: string; name: string; type?: string; /** Words of the button that sends its form. */ submit?: string; /** Password, code or card: only the person types there. */ secret?: boolean; /** Where Enter sends a message. */ writes?: boolean; search?: boolean; href?: string }

// Whole words, without accents, in Spanish and English. A net for what cannot be undone, not a promise to catch everything.
const RISK = new RegExp(`(?:^|[^a-z])(?:${[
  'pagar?', 'pago', 'comprar?', 'compra', 'ordenar', 'pedido', 'suscribir(?:se|me|te)?', 'suscribete', 'contratar', 'donar', 'transferir', 'retirar', 'depositar', 'reservar?', 'enviar?', 'envia(?:r|lo)?', 'mandar', 'responder', 'publicar?', 'postear', 'tuitear', 'compartir', 'comentar', 'invitar',
  'eliminar?', 'elimina', 'borrar?', 'borra', 'quitar', 'vaciar', 'descartar', 'cancelar (?:la )?(?:suscripcion|cuenta|plan|pedido|cita|reserva)', 'confirmar?', 'confirma', 'aceptar?', 'acepto', 'autorizar?', 'permitir', 'conceder', 'firmar', 'aprobar', 'rechazar', 'instalar', 'desactivar', 'restablecer', 'reiniciar', 'apagar', 'cerrar cuenta', 'crear cuenta', 'registrar(?:se|me)?', 'registrate', 'postular(?:se|me)?', 'aplicar (?:ahora|al empleo)', 'seguir', 'dejar de seguir', 'bloquear', 'reportar', 'guardar cambios',
  'pay', 'buy', 'purchase', 'order', 'checkout', 'subscribe', 'donate', 'transfer', 'withdraw', 'deposit', 'book', 'reserve', 'send', 'reply', 'post', 'publish', 'tweet', 'share', 'comment', 'invite', 'submit', 'delete', 'remove', 'erase', 'empty', 'discard', 'cancel (?:my )?(?:subscription|account|plan|order|booking|membership)', 'unsubscribe', 'confirm', 'accept', 'agree', 'i agree', 'authorize', 'allow', 'grant', 'sign(?! in| out| up with)', 'approve', 'reject', 'install', 'disable', 'reset', 'restart', 'shut down', 'close account', 'create account', 'sign up', 'register', 'apply now', 'easy apply', 'follow', 'unfollow', 'block', 'report', 'save changes', 'place (?:your )?order', 'merge', 'deploy', 'revoke',
].join('|')})(?![a-z])`);
const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** The words only count when they are the label of a control, not in the middle of a headline. */
const says = (s: string | undefined): boolean => !!s && plain(s).length <= 60 && RISK.test(plain(s));

const PRESS = new Set(['button', 'menuitem', 'link', 'switch', 'checkbox', 'option', 'tab', 'submit', 'image', 'generic', '']);
const CLICKS = new Set(['left_click', 'double_click', 'triple_click', 'middle_click', 'left_mouse_down', 'left_mouse_up', 'left_click_drag']);
/** Whether the person has to say yes to this one, even when Claude works alone. */
export function risky(name: string, input: { text?: unknown }, t?: Target): boolean {
  if (name === 'file_upload') return true;
  if (CLICKS.has(name)) return !t || t.role === 'canvas' ? false : t.type === 'submit' && !t.search ? says(t.name) || says(t.submit) || !t.name : PRESS.has(t.role) && says(t.name);
  if (name === 'key' || name === 'hold_key') {
    const keys = String(input.text ?? '').toLowerCase().split(/\s+/);
    if (!keys.some(k => /(?:^|\+)(?:enter|return|space|kp_enter)$/.test(k)) || !t) return false;
    if (keys.some(k => /(?:^|\+)space$/.test(k)) && !keys.some(k => /enter|return/.test(k))) return PRESS.has(t.role) && says(t.name);
    return !!t.writes || (!t.search && (says(t.submit) || (PRESS.has(t.role) && says(t.name))));
  }
  // A line break inside the text is an Enter.
  if (name === 'type') return /[\r\n]/.test(String(input.text ?? '')) && !!t && (!!t.writes || (!t.search && says(t.submit)));
  return false;
}
export const LOOKS = new Set(['screenshot', 'zoom', 'read_page', 'find', 'get_page_text', 'list_tabs', 'switch_tab', 'new_tab', 'scroll', 'scroll_to', 'hover', 'mouse_move', 'wait']);
