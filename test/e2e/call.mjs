// A call in a tab: its sound becomes text with the real speech model, and the stand-in for Claude suggests.
// MANWE_SPEECH is a folder with the unpacked model (encoder.onnx, decoder.onnx, tokens.txt) and MANWE_VOICE a WAV with English speech.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { claudeServer } from './claude-server.mjs';
import { assert, launch, summary, test, until, wait, web } from './kit.mjs';
const speech = process.env.MANWE_SPEECH, voice = process.env.MANWE_VOICE;
if (!speech || !voice || !existsSync(path.join(speech, 'encoder.onnx'))) { console.log('Call: skipped, MANWE_SPEECH and MANWE_VOICE are missing'); process.exit(0); }
const ai = await claudeServer(), w = await web({
  '/voz.wav': (_q, r) => { r.writeHead(200, { 'content-type': 'audio/wav' }); r.end(readFileSync(voice)); },
  '/llamada': '<title>Reunión</title><body style="margin:0;background:#c00"><h1>Reunión de prueba</h1><audio id=a src="/voz.wav"></audio><button onclick="a.play()">Hablar</button>',
});
const b = await launch({ env: { MANWE_API: ai.url, MANWE_SPEECH: speech }, args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  await b.call('claude:key', 'sk-ant-prueba'); await b.call('set', { callLang: 'en', callAuto: false, callMic: false });
  const p = await b.open(w.at('localhost', '/llamada')); const id = (await b.shape()).active;
  await test('the quick button explains it the first time and starts', async () => {
    await b.ui.locator('.tool.call').click(); await b.ui.getByText('Avisa a los demás').waitFor(); await b.ui.getByRole('button', { name: /^Escuchar «Reunión/ }).click();
    await until(async () => (await b.boot()).call.on, 'the listening', 30000); await b.ui.locator('.rec').waitFor();
  }, true);
  await test('what is said in the tab is written, also with another tab in front', async () => {
    await b.call('tab:new', {}); assert.notEqual((await b.shape()).active, id); await wait(500); await p.evaluate(() => document.getElementById('a').play());
    const c = await until(async () => { const x = (await b.boot()).call; return x.lines.map(l => l.text).join(' ').length > 20 && !x.waiting && x; }, 'the words', 40000); console.log(`     «${c.lines.map(l => l.text).join(' ')}»`); assert.equal(c.lines[0].who, 'them'); assert.ok(c.lines.map(l => l.text).join(' ').length > 20);
  });
  await test('Claude suggests with the words and the picture, and it is paid', async () => {
    ai.say.text = 'Pregunta por la fecha.'; await b.ui.getByLabel('Pídele algo sobre la llamada').fill('¿qué digo?'); await b.ui.getByRole('button', { name: 'Enviar' }).click(); await b.ui.getByText('Pregunta por la fecha.').waitFor();
    const j = ai.seen.at(-1).body; assert.equal(j.model, 'claude-haiku-5-5'); assert.ok(j.messages[0].content.some(x => x.type === 'image')); assert.match(JSON.stringify(j.messages), /THEM: /); assert.match(JSON.stringify(j.messages), /¿qué digo\?/); assert.ok((await b.boot()).call.usd > 0);
  });
  await test('the limit of the call holds and the transcript stays', async () => { await b.call('set', { callCap: 0.00001 }); await assert.rejects(b.call('call:tip', 'otra'), /CALL_CAP/); await b.call('set', { callCap: 0.5 }); });
  await test('it ends, and the minutes go to a project', async () => {
    await b.ui.getByRole('button', { name: 'Terminar' }).click(); await until(async () => !(await b.boot()).call.on, 'the end'); ai.say.text = '# Minuta\nTodo bien.'; const pr = await b.call('project:new', 'Cliente'); await b.ui.getByRole('button', { name: 'Hacer minuta' }).click(); await b.ui.getByRole('heading', { name: 'Minuta' }).waitFor();
    await b.ui.getByRole('button', { name: 'Guardar en el proyecto' }).click(); const s = await until(async () => (await b.boot()).projects.find(x => x.id === pr).sources[0], 'the source'); assert.match((await b.call('project:source', pr, s.id)).data, /Todo bien\.[\s\S]*Transcripción/); await b.ui.getByRole('button', { name: 'Borrar', exact: true }).click(); await until(async () => !(await b.boot()).call.lines.length, 'the erasing');
  });
  await test('the second time one press is enough, and closing the tab ends it', async () => {
    await b.call('set', { callMic: true }); await b.call('tab:show', id); await b.ui.locator('.tool.call').click(); await until(async () => (await b.boot()).call.on, 'the listening', 30000); await b.call('tab:close', id); await until(async () => !(await b.boot()).call.on, 'the end with the tab');
  });
  assert.deepEqual(b.errors, []); summary('Call');
} finally { await b.close(); ai.close(); w.close(); }
