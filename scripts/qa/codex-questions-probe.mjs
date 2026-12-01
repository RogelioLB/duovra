// QA 1.0.14 · incidencia 2: ¿qué herramienta de preguntas ofrece Codex en el modo normal y en el modo
// plan, con y sin `features.default_mode_request_user_input`? SIN invocar modelos (API simulada).
// No usa `native-qa-blocked.mjs` (mismo criterio que `duo-readonly-claude-protocol.mjs`): no conecta CDP, no
// abre Duovra ni su base de datos y no toca la instalación personal; CODEX_HOME y proyecto son temporales.
// Uso: node scripts/qa/codex-questions-probe.mjs
import { startCodexMock, toolNames } from './codex-mock-harness.mjs';

const results = {};
for (const variant of ['sin-feature', 'con-feature']) {
  const codex = await startCodexMock({
    respond: () => [{ type: 'message', text: 'ok' }],
    extraConfig: variant === 'con-feature' ? '[features]\ndefault_mode_request_user_input = true\n' : '',
  });
  try {
    const { thread } = await codex.request('thread/start', { model: 'gpt-6-luna', cwd: codex.project, approvalPolicy: 'on-request', sandbox: 'workspace-write' });
    for (const mode of ['default', 'plan']) {
      const before = codex.bodies.length;
      await codex.request('turn/start', { threadId: thread.id, input: [{ type: 'text', text: 'hola', text_elements: [] }], model: 'gpt-6-luna',
        collaborationMode: { mode, settings: { model: 'gpt-6-luna', reasoning_effort: 'high', developer_instructions: null } } });
      await codex.waitFor((n) => n.method === 'turn/completed' && codex.notifications.filter((x) => x.method === 'turn/completed').length > Object.keys(results[variant] ?? {}).length);
      const body = codex.bodies[before];
      const names = body ? toolNames(body) : [];
      (results[variant] ??= {})[mode] = { requestUserInput: names.filter((n) => /user_input|ask/i.test(n)), tools: names.length };
    }
  } finally {
    codex.close();
  }
}
console.log(JSON.stringify(results, null, 2));
