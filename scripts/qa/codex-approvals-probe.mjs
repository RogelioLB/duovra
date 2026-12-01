// QA 1.0.14 · incidencias 17 y 18: solicitudes de aprobación que genera Codex App Server para un mismo
// comando, SIN invocar modelos (API Responses simulada en 127.0.0.1, CODEX_HOME y proyecto temporales).
// No usa `native-qa-blocked.mjs` (mismo criterio que `duo-readonly-claude-protocol.mjs`): no conecta
// CDP, no abre Duovra ni su base de datos y no toca la instalación personal.
//
// Escenarios (el modelo simulado llama a `exec` del modo código con `tools.exec_command`):
//   escalated — un comando con `sandbox_permissions: "require_escalated"`.
//   sandboxed — un comando que escribe fuera del proyecto con el sandbox predeterminado.
//   parallel  — tres comandos de lectura en la misma llamada.
// El «host» acepta cada solicitud (solo para este turno) y se registran todas.
// Uso: node scripts/qa/codex-approvals-probe.mjs
import { startCodexMock } from './codex-mock-harness.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const outside = join(tmpdir(), `duovra-1014-fuera-${process.pid}.txt`).replace(/\\/g, '/');
const SCENARIOS = {
  escalated: `const r = await tools.exec_command({ cmd: "echo escalado", sandbox_permissions: "require_escalated", justification: "Prueba de Duovra" }); text(JSON.stringify(r));`,
  sandboxed: `const r = await tools.exec_command({ cmd: "Set-Content -LiteralPath '${outside}' -Value x" }); text(JSON.stringify(r));`,
  parallel: `const rs = await Promise.all(["echo a", "echo b", "echo c"].map((cmd) => tools.exec_command({ cmd }))); text(JSON.stringify(rs));`,
};

const results = {};
for (const [name, code] of Object.entries(SCENARIOS)) {
  const codex = await startCodexMock({
    respond: (_body, i) => (i === 0 ? [{ type: 'custom_tool_call', call_id: 'call_exec', name: 'exec', input: code }] : [{ type: 'message', text: 'listo' }]),
  });
  const requests = [];
  codex.onServerRequest = (m) => {
    requests.push({ method: m.method, itemId: m.params?.itemId, approvalId: m.params?.approvalId ?? null, command: m.params?.command ?? null, reason: m.params?.reason ?? null });
    const result = m.method === 'item/permissions/requestApproval' ? { permissions: m.params.permissions ?? {}, scope: 'turn' } : { decision: 'accept' };
    codex.respondTo(m.id, result);
  };
  try {
    const { thread } = await codex.request('thread/start', { model: 'gpt-6-luna', cwd: codex.project, approvalPolicy: 'on-request', sandbox: 'workspace-write' });
    await codex.request('turn/start', { threadId: thread.id, input: [{ type: 'text', text: 'hola', text_elements: [] }], model: 'gpt-6-luna' });
    await codex.waitFor((n) => n.method === 'turn/completed', 60_000);
    const commands = codex.notifications.filter((n) => n.method === 'item/completed' && n.params?.item?.type === 'commandExecution')
      .map((n) => ({ id: n.params.item.id, command: n.params.item.command, status: n.params.item.status, exitCode: n.params.item.exitCode }));
    const perItem = {};
    for (const r of requests) perItem[r.itemId] = (perItem[r.itemId] ?? 0) + 1;
    results[name] = { requests, commands, requestsPerItem: perItem };
  } catch (error) {
    results[name] = { error: String(error?.message ?? error), stderr: codex.stderr().slice(-500) };
  } finally {
    codex.close();
  }
}
console.log(JSON.stringify(results, null, 2));
process.exit(0);
