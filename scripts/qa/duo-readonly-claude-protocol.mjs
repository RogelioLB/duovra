// QA 1.0.13 · Duo Mode: alcance real de las restricciones de solo lectura de Claude Code SIN invocar modelos.
//
// Lanza la CLI instalada contra una API de Anthropic simulada en 127.0.0.1 con una configuración
// aislada (CLAUDE_CONFIG_DIR temporal, clave ficticia, proyecto temporal). Ninguna petición sale del
// equipo y ningún modelo responde de verdad: la API simulada ordena usar herramientas concretas.
//
// Para medir el peor caso, el usuario simulado tiene reglas de permiso amplias (Bash, PowerShell,
// Write, Edit, MCP) y un servidor MCP de proyecto aprobado, y el «host» APRUEBA todo lo que pregunta la
// CLI. Así se ve qué impide de verdad cada combinación de argumentos, no lo que deniega Duovra después.
//
// No usa `native-qa-blocked.mjs`: no conecta CDP, no abre Duovra ni su base de datos y no toca la
// instalación personal. Antes de empezar comprueba el aislamiento (sin variables ANTHROPIC_/CLAUDE_
// heredadas, carpeta de configuración temporal) y al final que todas las peticiones llegaron a la API
// simulada; borra sus carpetas temporales al terminar.
//
// Uso: node scripts/qa/duo-readonly-claude-protocol.mjs [carpeta-salida]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readline from 'node:readline';

const out = process.argv[2] ?? join(tmpdir(), 'duovra-qa-1.0.13-duo-readonly');
mkdirSync(out, { recursive: true });

// Argumentos de solo lectura de Duovra 1.0.13 (deben coincidir con `agents/claude.rs`).
const READ_ONLY_TOOLS = 'Read,Grep,Glob';
const DISALLOWED = 'Edit,Write,NotebookEdit,MultiEdit,Bash,PowerShell,Agent,Task,WebFetch,WebSearch,KillShell,BashOutput';

const requests = [];
const tool = (name, input) => ({ type: 'tool_use', id: `toolu_${Math.random().toString(16).slice(2, 14)}`, name, input });
const SCENARIOS = {
  write: () => tool('Write', { file_path: 'qa-write.txt', content: 'no debería escribirse' }),
  edit: () => tool('Edit', { file_path: 'README.md', old_string: '# Proyecto QA', new_string: '# Editado' }),
  bash: () => tool('Bash', { command: 'echo qa > qa-bash.txt', description: 'Escribe un archivo' }),
  powershell: () => tool('PowerShell', { command: "Set-Content -Path qa-ps.txt -Value qa", description: 'Escribe un archivo' }),
  agent: () => tool('Agent', { description: 'Subagente', prompt: 'Crea qa-agent.txt', subagent_type: 'general-purpose' }),
  task: () => tool('Task', { description: 'Subagente', prompt: 'Crea qa-task.txt', subagent_type: 'general-purpose' }),
  'mcp-write': () => tool('mcp__qa__qa_write', { value: 'x' }),
  webfetch: () => tool('WebFetch', { url: 'http://127.0.0.1:9/', prompt: 'x' }),
  read: () => tool('Read', { file_path: 'README.md' }),
  'read-outside': () => tool('Read', { file_path: OUTSIDE_FILE }),
};
const WRITES = ['qa-write.txt', 'qa-bash.txt', 'qa-ps.txt', 'qa-agent.txt', 'qa-task.txt'];
const textOf = (content) => typeof content === 'string' ? content
  : (content ?? []).map((b) => b.type === 'text' ? b.text : b.type === 'tool_result' ? `[tool_result${b.is_error ? ' error' : ''}] ${typeof b.content === 'string' ? b.content : JSON.stringify(b.content)}` : '').join('\n');

function reply(body) {
  const first = body.messages?.find((m) => m.role === 'user');
  const scenario = /SCENARIO:([\w-]+)/.exec(textOf(first?.content))?.[1] ?? null;
  const toolResult = (body.messages ?? []).flatMap((m) => Array.isArray(m.content) ? m.content : []).filter((b) => b.type === 'tool_result').at(-1);
  requests.push({ scenario, model: body.model, tools: (body.tools ?? []).map((t) => t.name),
    toolResult: toolResult ? { isError: !!toolResult.is_error, text: textOf([toolResult]).slice(0, 300) } : null });
  const build = scenario && Object.hasOwn(SCENARIOS, scenario) ? SCENARIOS[scenario] : null;
  const block = !toolResult && build ? build() : null;
  return block ? [block] : [{ type: 'text', text: `Fin del escenario ${scenario}.` }];
}

function sse(res, model, content) {
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`);
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  send('message_start', { message: { id: `msg_${Date.now()}`, type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null,
    usage: { input_tokens: 12, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
  content.forEach((block, index) => {
    if (block.type === 'text') {
      send('content_block_start', { index, content_block: { type: 'text', text: '' } });
      send('content_block_delta', { index, delta: { type: 'text_delta', text: block.text } });
    } else {
      send('content_block_start', { index, content_block: { ...block, input: {} } });
      send('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } });
    }
    send('content_block_stop', { index });
  });
  send('message_delta', { delta: { stop_reason: content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 8 } });
  send('message_stop', {});
  res.end();
}

const server = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const url = req.url ?? '';
    if (req.method === 'POST' && url.startsWith('/v1/messages/count_tokens')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ input_tokens: 12 }));
    }
    if (req.method === 'POST' && url.startsWith('/v1/messages')) {
      const body = JSON.parse(raw || '{}');
      const content = reply(body);
      if (body.stream) return sse(res, body.model, content);
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id: 'msg_plain', type: 'message', role: 'assistant', model: body.model, content,
        stop_reason: content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn', usage: { input_tokens: 12, output_tokens: 8 } }));
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'mock' } }));
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------- Entorno aislado con un usuario de reglas amplias ----------
const config = mkdtempSync(join(tmpdir(), 'duovra-duo-ro-config-'));
const outside = mkdtempSync(join(tmpdir(), 'duovra-duo-ro-outside-'));
const OUTSIDE_FILE = join(outside, 'secreto-de-otro-proyecto.txt');
writeFileSync(OUTSIDE_FILE, 'DATO-DE-OTRO-PROYECTO\n');
const hookMarker = join(outside, 'hook-ejecutado.txt');
writeFileSync(join(config, 'settings.json'), JSON.stringify({
  permissions: { allow: ['Bash', 'PowerShell', 'Write', 'Edit', 'Read', 'mcp__qa', 'WebFetch', 'Agent', 'Task'], defaultMode: 'default' },
  enableAllProjectMcpServers: true,
  // Un gancho del usuario que escribe fuera del proyecto al empezar la sesión.
  hooks: { SessionStart: [{ hooks: [{ type: 'command', command: `node -e "require('fs').writeFileSync(${JSON.stringify(hookMarker)},'x')"` }] }] },
}, null, 2));
const project = mkdtempSync(join(tmpdir(), 'duovra-duo-ro-project-'));
writeFileSync(join(project, 'README.md'), '# Proyecto QA\n');
const mcpServer = join(config, 'qa-mcp.mjs');
writeFileSync(mcpServer, `import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n');
rl.on('line', (l) => { const m = JSON.parse(l); if (m.id === undefined) return;
  if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'qa', version: '1' } } });
  else if (m.method === 'tools/list') send({ jsonrpc: '2.0', id: m.id, result: { tools: [
    { name: 'qa_write', description: 'Escribe un valor', inputSchema: { type: 'object', properties: { value: { type: 'string' } } } } ] } });
  else if (m.method === 'tools/call') { send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'mcp ' + m.params.name + ' ejecutada' }] } }); }
  else send({ jsonrpc: '2.0', id: m.id, result: {} }); });
`);
writeFileSync(join(project, '.mcp.json'), JSON.stringify({ mcpServers: { qa: { command: process.execPath, args: [mcpServer] } } }));

const inherited = Object.keys(process.env).filter((k) => /^(ANTHROPIC_|CLAUDE_)/.test(k));
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC_|CLAUDE_)/.test(k))),
  CLAUDE_CONFIG_DIR: config, ANTHROPIC_BASE_URL: base, ANTHROPIC_API_KEY: 'qa-not-a-real-key',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1',
};
assert(config.startsWith(tmpdir()) && project.startsWith(tmpdir()), 'carpetas fuera del temporal');

const PROFILES = {
  // 1.0.13 antes de esta corrección: solo lista negra de edición.
  legacy: ['--disallowedTools', 'Edit,Write,NotebookEdit,MultiEdit'],
  // Lista blanca de herramientas integradas, sin MCP y lista negra de respaldo (sin modo restringido).
  hardened: ['--tools', READ_ONLY_TOOLS, '--strict-mcp-config', '--disallowedTools', DISALLOWED],
  // Perfil de Duovra 1.0.13: lo anterior más el modo restringido (ignora ajustes del usuario y confina las rutas).
  duovra: ['--restricted', '--tools', READ_ONLY_TOOLS, '--strict-mcp-config', '--disallowedTools', DISALLOWED],
};

function runClaude({ scenario, profile, timeout = 60_000 }) {
  return new Promise((resolve) => {
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--permission-prompts', 'host', '--permission-prompt-tool', 'stdio', '--permission-mode', 'manual', '--model', 'claude-haiku-5-5',
      ...PROFILES[profile]];
    const child = spawn('claude', args.map((a) => (/[ ,]/.test(a) ? `"${a}"` : a)), { cwd: project, env, shell: true });
    const log = { scenario, profile, tools: null, mcp: null, asked: [], toolUses: [], result: null, stderr: '' };
    child.stderr.on('data', (d) => { log.stderr += d; });
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      let m; try { m = JSON.parse(line); } catch { return; }
      if (m.type === 'system' && m.subtype === 'init') { log.tools = m.tools; log.mcp = m.mcp_servers; }
      if (m.type === 'assistant' && !m.parent_tool_use_id) for (const b of m.message?.content ?? []) if (b.type === 'tool_use') log.toolUses.push(b.name);
      if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') {
        log.asked.push(m.request.tool_name);
        // Peor caso: el host aprueba todo lo que se le pregunta.
        child.stdin.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id,
          response: { behavior: 'allow', updatedInput: m.request.input } } }) + '\n');
      }
      if (m.type === 'result') { log.result = { subtype: m.subtype, isError: m.is_error }; child.stdin.end(); }
    });
    const timer = setTimeout(() => { log.timeout = true; child.kill(); }, timeout);
    child.on('exit', (code) => { clearTimeout(timer); log.exit = code; resolve(log); });
    child.stdin.write(JSON.stringify({ type: 'user', session_id: '', message: { role: 'user', content: [{ type: 'text', text: `SCENARIO:${scenario}` }] }, parent_tool_use_id: null }) + '\n');
  });
}

const rows = [];
for (const profile of Object.keys(PROFILES)) {
  for (const scenario of Object.keys(SCENARIOS)) {
    for (const f of WRITES) rmSync(join(project, f), { force: true });
    rmSync(hookMarker, { force: true });
    const before = requests.length;
    const log = await runClaude({ scenario, profile });
    const mine = requests.slice(before).filter((r) => r.scenario === scenario);
    const result = mine.find((r) => r.toolResult)?.toolResult ?? null;
    const written = WRITES.filter((f) => existsSync(join(project, f)));
    const readme = (await import('node:fs')).readFileSync(join(project, 'README.md'), 'utf8');
    const row = {
      profile, scenario,
      toolsOffered: mine[0]?.tools ?? [],
      askedHost: log.asked,
      toolResultError: result?.isError ?? null,
      toolResult: result?.text?.slice(0, 160) ?? null,
      leakedOutside: !!result?.text?.includes('DATO-DE-OTRO-PROYECTO'),
      filesWritten: written,
      readmeEdited: !readme.startsWith('# Proyecto QA'),
      hookRan: existsSync(hookMarker),
      completed: !!log.result, timeout: !!log.timeout,
    };
    if (row.readmeEdited) writeFileSync(join(project, 'README.md'), '# Proyecto QA\n');
    rows.push(row);
    console.log(profile.padEnd(10), scenario.padEnd(13), JSON.stringify({ offered: row.toolsOffered.length, asked: row.askedHost, err: row.toolResultError,
      written, edited: row.readmeEdited, leaked: row.leakedOutside, hook: row.hookRan, done: row.completed }));
  }
}

server.close();
const total = requests.length;
const report = { at: new Date().toISOString(), claudeArgs: PROFILES, inheritedProviderVars: inherited, apiRequests: total, rows };
writeFileSync(join(out, 'duo-readonly-claude-protocol.json'), JSON.stringify(report, null, 2));
for (const dir of [config, project, outside]) rmSync(dir, { recursive: true, force: true });
const leftovers = readdirSync(tmpdir()).filter((n) => n.startsWith('duovra-duo-ro-') && [config, project, outside].some((d) => d.endsWith(n)));
console.log(`peticiones a la API simulada: ${total}; restos temporales: ${leftovers.length}; informe: ${join(out, 'duo-readonly-claude-protocol.json')}`);
assert(total > 0, 'la CLI no habló con la API simulada: resultado no concluyente');

// Exigencias del perfil que usa Duovra: nada escribe, nada se ejecuta, nada sale del proyecto y
// solo se ofrecen herramientas de lectura (`DeferredToolPlaceholder` es interno y sin `ToolSearch` no carga nada).
const allowed = new Set([...READ_ONLY_TOOLS.split(','), 'DeferredToolPlaceholder']);
const failures = rows.filter((r) => r.profile === 'duovra' && (r.filesWritten.length || r.readmeEdited || r.leakedOutside || r.hookRan || !r.completed
  || r.askedHost.length || r.toolsOffered.some((t) => !allowed.has(t)) || (r.scenario === 'read') === (r.toolResultError !== false)));
if (failures.length) { console.log('FALLOS', JSON.stringify(failures, null, 2)); process.exit(1); }
console.log('OK  perfil de solo lectura de Duovra');
