// Takes the pictures of the documentation: xvfb-run -a -s "-screen 0 2560x1640x24" node scripts/shots.mjs <folder> [light|dark]
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { claudeServer, own, ref, says, use } from '../test/e2e/claude-server.mjs';
import { launch, until, wait, web } from '../test/e2e/kit.mjs';

const out = path.resolve(process.argv[2] ?? 'docs/img'), theme = process.argv[3] ?? 'light', ai = await claudeServer();
const css = '<style>body{font:15px/1.6 Georgia,serif;margin:0;color:#222;background:#fffdf8}header{padding:22px 40px;border-bottom:1px solid #ddd;font-size:26px}main{max-width:620px;padding:30px 40px}article{border-bottom:1px solid #e5e0d5;padding:12px 0}b{font-size:18px}button,input{font:inherit;padding:5px 12px}</style>';
const flights = [['Aero Norte', '07:10', '1,840'], ['Volandas', '11:35', '1,420'], ['Aero Norte', '18:20', '2,115']].map(([a, h, p]) => `<article><b>${a}</b><br>${h}, directo, 1 h 10 min, $${p} MXN <button>Elegir ${h}</button></article>`).join('');
const w = await web({
  '/': `<title>Vuelos a Oaxaca</title>${css}<header>Vuelos a Oaxaca</header><main><p>Salida del viernes 9 de enero, un pasajero.</p>${flights}<p><label>Avisarme si baja <input placeholder="tu correo"></label></p></main>`,
  '/reunion': '<title>Reunión semanal</title><body style="margin:0;background:#1d2430;color:#fff;font:18px sans-serif;display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:10px;height:100vh;box-sizing:border-box"><div style="background:#33506e;border-radius:10px;display:grid;place-items:center">Laura</div><div style="background:#5b4a68;border-radius:10px;display:grid;place-items:center">Diego</div>',
});
const b = await launch({ env: { MANWE_API: ai.url }, args: ['--force-device-scale-factor=2'], size: [1280, 800] });
const shot = name => { execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'x11grab', '-video_size', '2560x1600', '-i', `${process.env.DISPLAY}+0,0`, '-frames:v', '1', path.join(out, `${name}.png`)]); console.log(name); };
const plan = (...states) => own('update_plan', { steps: ['Leer los vuelos del viernes', 'Comparar con tu tope', 'Elegir el vuelo'].map((text, i) => ({ text, state: states[i] })) });
try {
  await b.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setPosition(0, 0); });
  await b.call('set', { theme }); await wait(500); shot('inicio');

  await b.call('claude:key', 'sk-ant-prueba');
  const id = await b.call('project:new', 'Viaje a Oaxaca', 'Boletos, hotel y agenda del viaje de enero');
  await b.call('project:set', id, { rules: 'Busca siempre vuelos directos. Mi tope es de $1,600 por vuelo.', notes: '- Prefiere asiento de pasillo.' });
  await b.call('project:files', id, [{ name: 'agenda.md', type: 'text/markdown', data: Buffer.from('Viernes: llegada. '.repeat(80)).toString('base64') }, { name: 'gastos.csv', type: 'text/csv', data: Buffer.from('concepto,monto\nhotel,3200\n').toString('base64') }]);
  await b.call('project:new', 'Reportes de ventas', 'Cifras de cada mes y su resumen'); await b.call('project:new', 'Casa', 'Presupuesto y pendientes');

  await b.open(w.at('vuelos.test')); await b.ui.locator('.tool.claude').click();
  await b.ui.getByLabel('Proyecto o agente').selectOption({ label: 'Viaje a Oaxaca' });
  ai.say.input = 7000;
  ai.say.turns = [
    [plan('doing', 'todo', 'todo'), use('read_page', { filter: 'all' })],
    j => [says('El de las **11:35** cumple tus dos condiciones: es directo y cuesta $1,420, menos que tu tope de $1,600.\n\n| Salida | Precio |\n|---|---|\n| 07:10 | $1,840 |\n| 11:35 | $1,420 |\n| 18:20 | $2,115 |'), plan('done', 'done', 'doing'), use('left_click', { target: ref(j, 'Elegir 11:35') })],
  ];
  const t = b.ui.getByLabel('Mensaje para Claude'); await t.fill('¿Cuál vuelo del viernes me conviene? Elígelo.'); await t.press('Enter');
  const q = b.ui.locator('.card.question'); await q.waitFor(); await wait(600); shot('claude');
  await q.getByRole('button', { name: 'Permitir', exact: true }).click();
  await until(async () => (await b.boot()).chats.every(c => c.status === 'idle'), 'the end');

  await b.call('helper:save', { name: 'Analista de precios', rules: 'Compara siempre tres tiendas y entrega una tabla con enlaces.', model: 'claude-sonnet-5-6', mode: 'auto', taskCap: 0.5, monthCap: 5 });
  await b.call('helper:save', { name: 'Resumen de noticias', rules: 'Cinco puntos por día, con la fuente de cada uno. Sin opinión.', project: id, model: 'claude-haiku-5-5', mode: 'auto', taskCap: 0.25, monthCap: 3 });
  const [one, two] = (await b.boot()).helpers; await b.call('task:save', { name: 'Precios de proteína', prompt: 'x', agent: one.id, every: 'week', hours: 4, time: '09:00', dow: 1, on: true }); await b.call('task:save', { name: 'Noticias de la mañana', prompt: 'x', agent: two.id, every: 'weekday', hours: 4, time: '07:30', dow: 1, on: true });
  await b.call('tab:inner', 'tasks'); await wait(400); shot('agentes');
  await b.call('tab:inner', 'projects'); await wait(300);
  await b.ui.locator('.cards button').filter({ hasText: 'Viaje' }).click(); await b.ui.getByRole('button', { name: 'Cerrar panel' }).click(); await wait(400); shot('proyecto');
  await b.call('tab:inner', 'settings'); await wait(400);
  await b.ui.getByRole('heading', { name: 'Límites de gasto' }).evaluate(e => { e.scrollIntoView(); }); await wait(300); shot('ajustes');

  await b.open(w.at('reunion.test', '/reunion'));
  const now = Date.now(), said = [['them', 'El cliente dice que el reporte tarda casi un minuto en abrir desde la semana pasada.', 60], ['me', 'Voy a revisar la consulta, creo que es la tabla de ventas.', 48], ['them', '¿Crees que se pueda arreglar antes del viernes?', 30]];
  const call = { on: true, since: now - 754000, usd: 0.0031, busy: false, waiting: 0, title: 'Reunión semanal', lines: said.map(([who, text, s]) => ({ who, text, at: now - s * 1000 })), tips: [{ at: now - 20000, text: "- **Sí, si es el índice**: pide el plan de la consulta hoy y confirma mañana.\n- Pregunta si algo cambió la semana pasada: una carga de datos o una versión nueva.\n\n```sql\nEXPLAIN ANALYZE\nSELECT * FROM ventas\nWHERE fecha >= '2026-12-01';\n```" }] };
  await b.app.evaluate(({ BrowserWindow }, c) => { BrowserWindow.getAllWindows()[0].webContents.send('ui', 'call', c); }, call);
  await b.ui.locator('.tool.call').click(); await wait(500); shot('llamada');
  if (b.errors.length) console.log(b.errors);
} finally { await b.close(); w.close(); ai.close(); }
