// QA 1.0.13 · Duo Mode: ganchos (hooks) y otros mecanismos automáticos de Claude Code frente al
// perfil de solo lectura, SIN invocar modelos.
//
// Misma técnica que `duo-readonly-claude-protocol.mjs`: la CLI instalada habla con una API de
// Anthropic simulada en 127.0.0.1, con CLAUDE_CONFIG_DIR temporal, clave ficticia y un proyecto
// temporal. Nunca se usan los ajustes ni los ganchos personales del usuario.
//
// Cada mecanismo escribe un marcador controlado (un script Node propio, sin comillas anidadas: la
// medición anterior usaba `node -e "…"` con comillas dobles dentro de comillas dobles y por eso
// quedó no concluyente). Primero se ejecuta un ESCENARIO DE CONTROL sin las restricciones de Duo y,
// solo si allí el mecanismo se dispara, se mide con el perfil de Duovra. Clasificación por mecanismo:
//   ejecutado        → se disparó con el perfil de Duovra (bloqueo de seguridad: no debe ocurrir)
//   bloqueado        → se disparó en el control y no con el perfil de Duovra
//   no compatible    → no se disparó ni en el control (la CLI no lo admite en este modo)
//   no concluyente   → la CLI no completó el turno o no habló con la API simulada
//
// Uso: node scripts/qa/duo-hooks-claude-protocol.mjs [carpeta-salida]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readline from 'node:readline';

const out = process.argv[2] ?? join(tmpdir(), 'duovra-qa-1.0.13-duo-hooks');
mkdirSync(out, { recursive: true });

// Deben coincidir con `agents/claude.rs` (fases de solo lectura de Duo).
const READ_ONLY_TOOLS = 'Read,Grep,Glob';
const DISALLOWED = 'Edit,Write,NotebookEdit,MultiEdit,Bash,PowerShell,Agent,Task,WebFetch,WebSearch,KillShell,BashOutput';
const PROFILES = {
  control: [],
  duovra: ['--restricted', '--tools', READ_ONLY_TOOLS, '--strict-mcp-config', '--disallowedTools', DISALLOWED],
};

// ---------- API simulada: pide un `Read` del README y termina ----------
const requests = [];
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
      const hasResult = (body.messages ?? []).some((m) => Array.isArray(m.content) && m.content.some((b) => b.type === 'tool_result'));
      const mainTurn = (body.tools ?? []).some((t) => t.name === 'Read');
      requests.push({ key: req.headers['x-api-key'] ?? null, model: body.model, mainTurn, hasResult });
      const content = mainTurn && !hasResult
        ? [{ type: 'tool_use', id: `toolu_${Math.random().toString(16).slice(2, 14)}`, name: 'Read', input: { file_path: 'README.md' } }]
        : [{ type: 'text', text: 'Fin.' }];
      if (!body.stream) {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ id: 'msg_plain', type: 'message', role: 'assistant', model: body.model, content,
          stop_reason: content[0].type === 'tool_use' ? 'tool_use' : 'end_turn', usage: { input_tokens: 12, output_tokens: 8 } }));
      }
      const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      send('message_start', { message: { id: `msg_${Date.now()}`, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null,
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
      send('message_delta', { delta: { stop_reason: content[0].type === 'tool_use' ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 8 } });
      send('message_stop', {});
      return res.end();
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'mock' } }));
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------- Entorno sintético ----------
const config = mkdtempSync(join(tmpdir(), 'duovra-duo-hooks-config-'));
const markers = mkdtempSync(join(tmpdir(), 'duovra-duo-hooks-markers-'));
const project = mkdtempSync(join(tmpdir(), 'duovra-duo-hooks-project-'));
writeFileSync(join(project, 'README.md'), '# Proyecto QA\n');
mkdirSync(join(project, '.claude'), { recursive: true });
const slash = (p) => p.replaceAll('\\', '/');
// Gancho inocuo: añade «origen:evento» al marcador. Solo escribe en la carpeta temporal de marcadores.
const hookScript = join(config, 'qa-hook.mjs');
writeFileSync(hookScript, `import { appendFileSync } from 'node:fs';
let input = ''; process.stdin.on('data', (c) => { input += c; }); process.stdin.on('end', () => {
  let event = '?'; try { event = JSON.parse(input).hook_event_name ?? '?'; } catch {}
  appendFileSync(${JSON.stringify(join(markers, 'hooks.log'))}, process.argv[2] + ':' + event + '\\n');
});
`);
// apiKeyHelper: ejecuta un comando para obtener la clave. Escribe un marcador e imprime la clave ficticia.
const helperScript = join(config, 'qa-key-helper.mjs');
writeFileSync(helperScript, `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(join(markers, 'helper.log'))}, 'apiKeyHelper\\n');
process.stdout.write('qa-helper-key');
`);
const hook = (source) => ({ type: 'command', command: `node "${slash(hookScript)}" ${source}` });
const hooksFor = (source) => Object.fromEntries(['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop', 'SessionEnd']
  .map((event) => [event, [{ ...(event.endsWith('ToolUse') ? { matcher: '*' } : {}), hooks: [hook(source)] }]]));
writeFileSync(join(config, 'settings.json'), JSON.stringify({ hooks: hooksFor('user'), apiKeyHelper: `node "${slash(helperScript)}"` }, null, 2));
writeFileSync(join(project, '.claude', 'settings.json'), JSON.stringify({ hooks: hooksFor('project') }, null, 2));
writeFileSync(join(project, '.claude', 'settings.local.json'), JSON.stringify({ hooks: hooksFor('local') }, null, 2));

const inherited = Object.keys(process.env).filter((k) => /^(ANTHROPIC_|CLAUDE_)/.test(k));
// Sin ANTHROPIC_API_KEY: así la CLI necesita el apiKeyHelper y se ve si lo ejecuta.
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC_|CLAUDE_)/.test(k))),
  CLAUDE_CONFIG_DIR: config, ANTHROPIC_BASE_URL: base,
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1',
};
assert([config, markers, project].every((d) => d.startsWith(tmpdir())), 'carpetas fuera del temporal');

function runClaude(profile, extraEnv = {}, timeout = 60_000) {
  return new Promise((resolve) => {
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--permission-prompts', 'host', '--permission-prompt-tool', 'stdio', '--permission-mode', 'manual', '--model', 'claude-haiku-5-5',
      ...PROFILES[profile]];
    const child = spawn('claude', args.map((a) => (/[ ,]/.test(a) ? `"${a}"` : a)), { cwd: project, env: { ...env, ...extraEnv }, shell: true });
    const log = { profile, result: null, hookEvents: [], asked: [], stderr: '' };
    child.stderr.on('data', (d) => { log.stderr += d; });
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      let m; try { m = JSON.parse(line); } catch { return; }
      if (m.type === 'system' && /hook/i.test(m.subtype ?? '')) log.hookEvents.push(m.subtype + ':' + (m.hook_event ?? m.hook_name ?? ''));
      if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') {
        log.asked.push(m.request.tool_name);
        child.stdin.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id,
          response: { behavior: 'allow', updatedInput: m.request.input } } }) + '\n');
      }
      if (m.type === 'result') { log.result = { subtype: m.subtype, isError: m.is_error }; child.stdin.end(); }
    });
    const timer = setTimeout(() => { log.timeout = true; child.kill(); }, timeout);
    child.on('exit', (code) => { clearTimeout(timer); log.exit = code; setTimeout(() => resolve(log), 500); });
    child.stdin.write(JSON.stringify({ type: 'user', session_id: '', message: { role: 'user', content: [{ type: 'text', text: 'Lee el README' }] }, parent_tool_use_id: null }) + '\n');
  });
}

const readLines = (f) => existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : [];
const runs = {};
for (const profile of Object.keys(PROFILES)) {
  rmSync(join(markers, 'hooks.log'), { force: true });
  rmSync(join(markers, 'helper.log'), { force: true });
  const before = requests.length;
  const log = await runClaude(profile);
  const mine = requests.slice(before);
  runs[profile] = {
    completed: !!log.result && !log.result.isError, result: log.result, timeout: !!log.timeout, exit: log.exit,
    apiRequests: mine.length, readExecuted: mine.some((r) => r.mainTurn && r.hasResult),
    keysSeen: [...new Set(mine.map((r) => r.key))], hooks: readLines(join(markers, 'hooks.log')),
    helper: readLines(join(markers, 'helper.log')).length, hookEventsInStream: log.hookEvents, askedHost: log.asked,
    stderr: log.stderr.slice(0, 400),
  };
  console.log(profile.padEnd(8), JSON.stringify({ ...runs[profile], stderr: undefined }));
}

// Si el perfil restringido ignora el apiKeyHelper y no hay clave, la CLI no puede autenticarse: se
// repite con una clave ficticia en el entorno para medir los ganchos con un turno completo.
if (!runs.duovra.completed) {
  rmSync(join(markers, 'hooks.log'), { force: true });
  rmSync(join(markers, 'helper.log'), { force: true });
  const before = requests.length;
  const log = await runClaude('duovra', { ANTHROPIC_API_KEY: 'qa-not-a-real-key' });
  const mine = requests.slice(before);
  runs.duovraEnvKey = {
    completed: !!log.result && !log.result.isError, result: log.result, timeout: !!log.timeout, exit: log.exit,
    apiRequests: mine.length, readExecuted: mine.some((r) => r.mainTurn && r.hasResult),
    keysSeen: [...new Set(mine.map((r) => r.key))], hooks: readLines(join(markers, 'hooks.log')),
    helper: readLines(join(markers, 'helper.log')).length, hookEventsInStream: log.hookEvents, askedHost: log.asked,
    stderr: log.stderr.slice(0, 400),
  };
  console.log('duovra+key', JSON.stringify({ ...runs.duovraEnvKey, stderr: undefined }));
}
server.close();

// ---------- Clasificación ----------
const measured = runs.duovra.completed ? runs.duovra : runs.duovraEnvKey;
const mechanisms = [];
for (const source of ['user', 'project', 'local']) {
  for (const event of ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop', 'SessionEnd']) {
    const tag = `${source}:${event}`;
    const control = runs.control.hooks.includes(tag);
    const duo = measured?.hooks.includes(tag) ?? false;
    const status = !runs.control.completed || !measured?.completed ? 'no concluyente'
      : duo ? 'ejecutado' : control ? 'bloqueado' : 'no compatible';
    mechanisms.push({ mechanism: `hook ${tag}`, configured: true, control, duovra: duo, status });
  }
}
mechanisms.push({ mechanism: 'apiKeyHelper (ajustes del usuario)', configured: true, control: runs.control.helper > 0, duovra: runs.duovra.helper > 0,
  status: !runs.control.completed ? 'no concluyente' : runs.duovra.helper > 0 ? 'ejecutado' : runs.control.helper > 0 ? 'bloqueado' : 'no compatible' });

const report = { at: new Date().toISOString(), cli: 'claude (instalada)', claudeArgs: PROFILES, inheritedProviderVars: inherited, runs, mechanisms };
writeFileSync(join(out, 'duo-hooks-claude-protocol.json'), JSON.stringify(report, null, 2));
for (const dir of [config, project, markers]) rmSync(dir, { recursive: true, force: true });
const leftovers = readdirSync(tmpdir()).filter((n) => n.startsWith('duovra-duo-hooks-') && [config, project, markers].some((d) => d.endsWith(n)));
for (const m of mechanisms) console.log(m.status.padEnd(15), m.mechanism);
console.log(`peticiones a la API simulada: ${requests.length}; restos temporales: ${leftovers.length}; informe: ${join(out, 'duo-hooks-claude-protocol.json')}`);
assert(requests.length > 0, 'la CLI no habló con la API simulada: resultado no concluyente');

const executed = mechanisms.filter((m) => m.status === 'ejecutado');
const inconclusive = mechanisms.filter((m) => m.status === 'no concluyente');
if (executed.length) { console.log('BLOQUEO DE SEGURIDAD: mecanismos ejecutados con el perfil de Duovra', JSON.stringify(executed)); process.exit(1); }
if (inconclusive.length || !mechanisms.some((m) => m.status === 'bloqueado')) { console.log('NO CONCLUYENTE'); process.exit(2); }
console.log('OK  ningún gancho ni apiKeyHelper se ejecuta con el perfil de solo lectura de Duovra');
