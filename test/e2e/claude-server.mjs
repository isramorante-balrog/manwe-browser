// Stands in for the Claude API, with its shape. No test talks to the real one.
import { createServer } from 'node:http';
export async function claudeServer() {
  const seen = [], problems = [], say = { turns: [], text: 'Listo.', delay: 0, status: 0, input: 100 };
  const history = new Map();
  /** What the real service would reject: calls without an answer, and a past that changed. */
  const judge = j => {
    const m = j.messages; if (m.at(-1).role !== 'user') problems.push('the last message is not from the user');
    for (let i = 0; i < m.length; i++) {
      const uses = m[i].role === 'assistant' ? m[i].content.filter(b => b.type === 'tool_use') : [], back = (m[i + 1]?.content ?? []).filter?.(b => b.type === 'tool_result') ?? [];
      if (uses.length && (back.length !== uses.length || uses.some((u, k) => back[k].tool_use_id !== u.id || back[k].toolset_name !== u.toolset_name))) problems.push(`the calls of message ${i} have no exact answer`);
      if (m[i].role === 'assistant' && m[i - 1]?.role === 'assistant') problems.push(`two messages in a row of ${m[i].role}`);
    }
    const key = JSON.stringify([j.system, m[0]]), plain = JSON.stringify(m), old = history.get(key); if (old && !plain.startsWith(old.slice(0, -1))) problems.push('the past of a conversation changed'); if (j.tools) history.set(key, plain);
  };
  const server = createServer((q, r) => {
    let body = ''; q.on('data', d => { body += d; }).on('end', async () => {
      const j = body ? JSON.parse(body) : undefined; seen.push({ url: q.url, headers: q.headers, body: j });
      const fail = (s, type, message) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify({ type: 'error', error: { type, message } })); };
      if (q.headers.authorization !== 'Bearer sk-ant-prueba') { fail(401, 'authentication_error', 'invalid key'); return; }
      if (say.status) { fail(say.status, 'x', 'no way'); return; }
      if (q.method === 'GET') { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: ['claude-opus-5-6', 'claude-haiku-5-5'].map(id => ({ type: 'model', id, display_name: id, created_at: '2026-01-01T00:00:00Z' })), has_more: false, first_id: null, last_id: null })); return; }
      judge(j);
      const next = say.turns.shift(), blocks = typeof next === 'function' ? next(j) : next ?? [{ type: 'text', text: say.text }];
      r.writeHead(200, { 'content-type': 'text/event-stream' }); const e = async o => { r.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`); if (say.delay) await new Promise(ok => setTimeout(ok, say.delay)); };
      await e({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: say.input, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
      for (const [index, b] of blocks.entries()) {
        await e({ type: 'content_block_start', index, content_block: b.type === 'tool_use' ? { id: `t${seen.length}_${index}`, ...b, input: {} } : b.type === 'thinking' ? { type: 'thinking', thinking: '', signature: '' } : { type: 'text', text: '' } });
        for (const delta of b.type === 'tool_use' ? [{ type: 'input_json_delta', partial_json: JSON.stringify(b.input) }] : b.type === 'thinking' ? [{ type: 'thinking_delta', thinking: b.thinking }, { type: 'signature_delta', signature: 'sig' }] : b.text.match(/[\s\S]{1,40}/g).map(text => ({ type: 'text_delta', text }))) await e({ type: 'content_block_delta', index, delta });
        await e({ type: 'content_block_stop', index });
      }
      await e({ type: 'message_delta', delta: { stop_reason: blocks.some(b => b.type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 200 } }); await e({ type: 'message_stop' }); r.end();
    });
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, problems, say, close: () => { server.closeAllConnections(); server.close(); } };
}
export const use = (name, input = {}) => ({ type: 'tool_use', name, toolset_name: 'browser', input });
export const own = (name, input = {}) => ({ type: 'tool_use', name, input });
export const says = text => ({ type: 'text', text });
/** The text of the results of the last turn, as Claude would read them. */
export const results = j => j.messages.at(-1).content.filter(b => b.type === 'tool_result').map(b => typeof b.content === 'string' ? b.content : (b.content ?? []).map(c => c.text ?? `[${c.type}]`).join('\n'));
/** The reference that a reading gave to something. */
export const ref = (j, name) => { const all = JSON.stringify(j.messages).replace(/\\\\?"/g, '"'), m = [...all.matchAll(new RegExp(`"${name}" \\[(ref_[\\w]+)\\]`, 'g'))].at(-1); if (!m) throw new Error(`no ref for ${name} in ${results(j).join('\n').slice(0, 1500)}`); return { type: 'ref', ref: m[1] }; };
