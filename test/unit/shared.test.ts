import { expect, test } from 'vitest';
import { hostOf, inSites, isNear, search, toUrl } from '../../src/shared/address.ts';
import { risky, type Target } from '../../src/shared/risk.ts';
import { Phrases } from '../../src/shared/voice.ts';
import { nextRun } from '../../src/shared/when.ts';

test('the bar tells addresses from searches', () => {
  expect(toUrl('example.com')).toBe('https://example.com');
  expect(toUrl('example.com/a?b=c d')).toBe(search('example.com/a?b=c d'));
  expect(toUrl('http://x.test/a')).toBe('http://x.test/a');
  expect(toUrl('localhost:3000/x')).toBe('http://localhost:3000/x');
  expect(toUrl('192.168.1.1')).toBe('http://192.168.1.1');
  expect(toUrl('3.5')).toBe(search('3.5'));
  expect(toUrl('servidor:8080')).toBe('http://servidor:8080');
  expect(toUrl('rutina de pierna')).toBe('https://www.google.com/search?q=rutina%20de%20pierna');
  expect(toUrl('gym')).toBe(search('gym'));
  expect(toUrl('javascript:alert(1)')).toBe(search('javascript:alert(1)'));
  expect(toUrl('file:///etc/passwd')).toBe(search('file:///etc/passwd'));
  expect(toUrl('  ')).toBe('');
});
test('sites and private networks', () => {
  expect(hostOf('https://www.banco.mx/x')).toBe('banco.mx');
  expect(inSites('mi.banco.mx', ['https://banco.mx/'])).toBe(true);
  expect(inSites('otrobanco.mx', ['banco.mx'])).toBe(false);
  expect(inSites('a.com', ['', ' '])).toBe(false);
  for (const u of ['http://127.0.0.1:7345', 'http://localhost', 'http://10.0.0.5', 'http://192.168.0.1', 'http://172.20.1.1', 'http://169.254.169.254/', 'http://[::1]/', 'http://router/', 'http://nas.local', 'http://2130706433/', 'http://0x7f.1/', 'http://[::ffff:127.0.0.1]/']) expect(isNear(u), u).toBe(true);
  for (const u of ['https://example.com', 'http://172.40.1.1', 'http://8.8.8.8']) expect(isNear(u), u).toBe(false);
});
const b = (name: string, more: Partial<Target> = {}): Target => ({ role: 'button', name, ...more });
test('actions with consequences need a yes', () => {
  for (const n of ['Enviar', 'Pagar ahora', 'Comprar', 'Eliminar', 'Publicar', 'Confirmar pedido', 'Aceptar', 'Send', 'Place order', 'Delete account', 'Buy now', 'Post', 'I agree', 'Suscríbete', 'Envía']) expect(risky('left_click', {}, b(n)), n).toBe(true);
  for (const n of ['Buscar', 'Siguiente', 'Search', 'Next', 'Menú', 'Sign in', 'Abrir', 'Borrador', 'Postal code', 'Sender', 'Paypal']) expect(risky('left_click', {}, b(n)), n).toBe(false);
  expect(risky('left_click', {}, { role: 'textbox', name: 'Enviar a' })).toBe(false);
  expect(risky('left_click', {}, b('Ir', { type: 'submit', submit: 'Pagar' }))).toBe(true);
  expect(risky('left_click', {}, { role: 'link', name: 'Cómo borrar una cuenta de correo electrónico en tres pasos sin perder tus fotos' })).toBe(false);
});
test('Enter counts as pressing the button of the form', () => {
  const box: Target = { role: 'textbox', name: 'Mensaje' };
  expect(risky('key', { text: 'Enter' }, { ...box, writes: true })).toBe(true);
  expect(risky('key', { text: 'Enter' }, { ...box, search: true, submit: 'Enviar' })).toBe(false);
  expect(risky('key', { text: 'Enter' }, { ...box, submit: 'Pagar' })).toBe(true);
  expect(risky('key', { text: 'Tab Enter' }, { ...box, submit: 'Pagar' })).toBe(true);
  expect(risky('key', { text: 'ctrl+a' }, { ...box, writes: true })).toBe(false);
  expect(risky('type', { text: 'hola\n' }, { ...box, writes: true })).toBe(true);
  expect(risky('type', { text: 'hola' }, { ...box, writes: true })).toBe(false);
  expect(risky('file_upload', {}, undefined)).toBe(true);
});
test('sound is cut into phrases', () => {
  const got: number[] = [], p = new Phrases(x => got.push(x.length / 16000)), noise = (v: number) => Float32Array.from({ length: 1600 }, (_, i) => Math.sin(i / 3) * v);
  const say = (s: number, v: number) => { for (let i = 0; i < s * 10; i++) p.push(noise(v)); };
  say(2, 0.0005); say(1, 0.2); say(1, 0.0005); say(2, 0.2); say(1, 0.0005);
  expect(got.length).toBe(2); expect(got[0]).toBeGreaterThan(1.2); expect(got[0]).toBeLessThan(2.1);
  say(40, 0.2); expect(got.length).toBe(4); expect(Math.max(...got)).toBeLessThan(14.2);
  p.flush(); say(5, 0.0005); p.flush(); expect(got.length).toBe(5);
});
test('scheduled tasks know their next time', () => {
  const at = (s: string) => new Date(s).getTime(), t = { every: 'day' as const, hours: 0, time: '08:30', dow: 1 };
  expect(nextRun(t, at('2026-12-30T07:00'))).toBe(at('2026-12-30T08:30'));
  expect(nextRun(t, at('2026-12-30T08:30'))).toBe(at('2026-12-31T08:30'));
  expect(nextRun({ ...t, every: 'weekday' }, at('2027-01-01T09:00'))).toBe(at('2027-01-04T08:30'));
  expect(nextRun({ ...t, every: 'week', dow: 3 }, at('2026-12-30T09:00'))).toBe(at('2027-01-06T08:30'));
  expect(nextRun({ ...t, every: 'hours', hours: 6 }, 0)).toBe(6 * 3600_000);
});
