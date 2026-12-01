// QA 1.0.14 · incidencia 2: ¿cómo se responde a una pregunta de `request_user_input_async` según el protocolo
// oficial de codex-cli? SIN invocar modelos: `codex app-server` instalado contra la API simulada
// (codex-mock-harness.mjs), CODEX_HOME y proyecto temporales. No abre Duovra ni toca la instalación personal.
//
// Guion: el «modelo» simulado llama a `request_user_input_async`; mientras el turno sigue activo (la siguiente
// respuesta de la API queda retenida), se entrega la respuesta con `turn/steer`, como hace Duovra 1.0.14.
// Se comprueba que el App Server publica la pregunta como `agentMessage` `delivery: async`, que acepta la
// intervención en el mismo turno y que la siguiente petición al modelo contiene la respuesta del usuario
// dentro de ese turno (un solo `turn/started`).
// Uso: node scripts/qa/codex-async-answer-probe.mjs
import assert from 'node:assert/strict';
import { startCodexMock } from './codex-mock-harness.mjs';

const ANSWER = 'SQLite (Recomendado)';
let release;
const held = new Promise((resolve) => { release = resolve; });
const codex = await startCodexMock({
  respond: async (_body, index) => {
    if (index === 0) {
      return [{ type: 'function_call', call_id: 'call_q', name: 'request_user_input_async',
        arguments: JSON.stringify({ questions: [{ title: '¿Qué base de datos uso?', options: ['SQLite (Recomendado)', 'PostgreSQL'] }] }) }];
    }
    if (index === 1) {
      await held; // el turno sigue activo: Codex está «trabajando» mientras espera la respuesta
      return [{ type: 'message', text: 'Sigo con el resto mientras respondes.' }];
    }
    return [{ type: 'message', text: 'Uso SQLite.' }];
  },
});
const result = {};
try {
  const { thread } = await codex.request('thread/start', { model: 'gpt-6-luna', cwd: codex.project, approvalPolicy: 'never', sandbox: 'read-only' });
  const { turn } = await codex.request('turn/start', { threadId: thread.id, input: [{ type: 'text', text: 'Prepara la persistencia', text_elements: [] }], model: 'gpt-6-luna' });
  const asked = await codex.waitFor((n) => n.method === 'item/completed' && n.params?.item?.type === 'agentMessage' && n.params.item.delivery === 'async');
  result.question = { delivery: asked.params.item.delivery, questions: asked.params.item.questions, turnId: asked.params.turnId };
  assert.equal(asked.params.turnId, turn.id, 'la pregunta pertenece al turno activo');
  assert(!codex.notifications.some((n) => n.method === 'turn/completed'), 'la herramienta no termina el turno');
  // Lo que Codex devuelve al modelo como resultado de la herramienta.
  await codex.waitFor(() => codex.bodies.length >= 2);
  const output = codex.bodies[1].input.find((i) => i.type === 'function_call_output' && i.call_id === 'call_q');
  result.toolOutput = typeof output?.output === 'string' ? output.output : JSON.stringify(output?.output ?? null);
  // Respuesta del usuario en el mismo turno (lo que hace Duovra 1.0.14 al elegir una opción).
  const steer = await codex.request('turn/steer', { threadId: thread.id, expectedTurnId: turn.id, input: [{ type: 'text', text: ANSWER, text_elements: [] }] });
  result.steer = steer;
  assert.equal(steer.turnId, turn.id, 'turn/steer acepta la respuesta en el turno que preguntó');
  release();
  await codex.waitFor((n) => n.method === 'turn/completed');
  const after = codex.bodies.slice(2);
  const delivered = after.some((b) => JSON.stringify(b.input).includes(ANSWER));
  result.answerReachedModelInSameTurn = delivered;
  result.turnsStarted = codex.notifications.filter((n) => n.method === 'turn/started').length;
  result.requests = codex.bodies.length;
  assert(delivered, 'la respuesta llega al modelo');
  assert.equal(result.turnsStarted, 1, 'sin turno nuevo: la respuesta se entregó en el mismo turno');
  result.ok = true;
} catch (error) {
  result.ok = false;
  result.error = String(error);
  process.exitCode = 1;
} finally {
  codex.close();
}
console.log(JSON.stringify(result, null, 2));
