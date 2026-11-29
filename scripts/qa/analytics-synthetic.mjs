// QA sintética de Analytics v2 contra un despliegue AISLADO (Workers y D1 de QA, nunca los de producción).
// Comprueba recepción, deduplicación, conflictos, rechazos, agregación, histogramas, umbral de publicación
// y la API del panel con una sesión sintética firmada con el SESSION_SECRET del Worker de QA.
//
// Uso (las URL y el secreto de QA llegan por entorno; nada se guarda en el repositorio):
//   QA_INGEST=https://duovra-analytics-qa-ingest.<sub>.workers.dev QA_PANEL=https://duovra-analytics-qa.<sub>.workers.dev \
//   QA_SESSION_SECRET=... QA_EMAIL=qa@example.invalid QA_D1=duovra-analytics-qa QA_CONFIG=<config wrangler del panel de QA> node scripts/qa/analytics-synthetic.mjs [--phase=ingest|verify|purge-seed|purge-check]
//
// Se niega a ejecutarse si alguna URL o la D1 no contiene "-qa".
import { execFileSync } from 'node:child_process';
import { randomUUID, webcrypto as crypto } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const { QA_INGEST, QA_PANEL, QA_SESSION_SECRET, QA_EMAIL = 'qa@example.invalid', QA_D1, QA_OUT = 'output/qa/analytics-synthetic' } = process.env;
const phase = process.argv.find((a) => a.startsWith('--phase='))?.slice(8) ?? 'ingest';
for (const [name, value] of Object.entries({ QA_INGEST, QA_PANEL, QA_D1 })) {
  if (!value || !value.includes('-qa')) throw new Error(`${name} debe apuntar a un recurso de QA (contiene "-qa")`);
}

const DAY = 86_400_000;
const day = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'OK ' : 'FAIL'} ${name}${detail ? ' · ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(body, { type = 'application/json', raw } = {}) {
  const res = await fetch(`${QA_INGEST}/api/v1/ingest`, { method: 'POST', headers: { 'content-type': type }, body: raw ?? JSON.stringify(body) });
  return res.status;
}
function d1(sql, attempt = 1) {
  let out;
  try {
    out = execFileSync('npx', ['wrangler', 'd1', 'execute', QA_D1, '--remote', '--json', ...(process.env.QA_CONFIG ? ['--config', process.env.QA_CONFIG] : []), '--command', JSON.stringify(sql)],
    { cwd: 'services/analytics', encoding: 'utf8', shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'], timeout: 90_000 });
  } catch (error) {
    // wrangler puede quedarse colgado al terminar en Windows: un reintento con tiempo límite.
    if (attempt < 2) return d1(sql, attempt + 1);
    throw error;
  }
  return JSON.parse(out)[0].results;
}

// Tres perfiles sintéticos (A, B, C) aportan ayer y anteayer; D solo aporta `errors` (queda bajo el umbral 3).
const y1 = day(-1), y2 = day(-2);
const hist = (bin, n = 1) => Array.from({ length: 9 }, (_, i) => (i === bin ? n : 0));
const profile = (seed) => [
  { day: y1, metric: 'opens', key: 'total', value: 2 + seed },
  { day: y1, metric: 'active_installations', key: 'day', value: 1 },
  { day: y2, metric: 'active_installations', key: 'day', value: 1 },
  { day: y2, metric: 'active_installations', key: 'month', value: 1 },
  { day: y1, metric: 'messages', key: 'total', value: 5 * (seed + 1) },
  { day: y1, metric: 'models', key: 'claude_haiku', value: 1 + seed },
  { day: y1, metric: 'features', key: 'chat', value: 3 },
  { day: y1, metric: 'language', key: seed === 1 ? 'en' : 'es', value: 1 },
  { day: y1, metric: 'startup_ms', key: 'total', counts: hist(1 + seed) },
  { day: y1, metric: 'session_seconds', key: 'total', counts: hist(3, 2) },
  { day: y1, metric: 'ram_mib', key: 'backend', counts: hist(4) },
  { day: y1, metric: 'cpu_percent', key: 'webview', counts: hist(1) },
];
const batch = (events, scope = 'optional', batchId = randomUUID()) => ({ schema: 2, batchId, version: '1.0.12', scope, events });

async function ingestPhase() {
  const a = batch(profile(0)), b = batch(profile(1)), c = batch(profile(2));
  const lone = batch([{ day: y1, metric: 'errors', key: 'network', value: 4 }]);
  for (const [name, body] of [['A', a], ['B', b], ['C', c], ['D (bajo umbral)', lone]]) check(`lote ${name} aceptado (202)`, (await post(body)) === 202);
  check('reintento idéntico de A (202, sin duplicar)', (await post(a)) === 202);
  check('reintento de A con eventos reordenados (202, sin duplicar)', (await post({ ...a, events: [...a.events].reverse() })) === 202);
  check('mismo UUID que A con otro contenido (409)', (await post({ ...a, events: a.events.map((e) => (e.metric === 'opens' ? { ...e, value: 99 } : e)) })) === 409);
  await sleep(61_000); // límite por IP: 10 peticiones por minuto
  check('campo identificativo installationId (400)', (await post({ ...batch(profile(0)), installationId: 'x' })) === 400);
  check('día futuro (400)', (await post(batch([{ day: day(1), metric: 'opens', key: 'total', value: 1 }]))) === 400);
  check('métrica optativa en lote automatic (400)', (await post(batch([{ day: y1, metric: 'errors', key: 'network', value: 1 }], 'automatic'))) === 400);
  check('histograma con valor en lugar de counts (400)', (await post(batch([{ day: y1, metric: 'startup_ms', key: 'total', value: 300 }]))) === 400);
  check('Content-Type no JSON (415)', (await post(null, { type: 'text/plain', raw: '{}' })) === 415);
  check('cuerpo de más de 32 KiB (413)', (await post(null, { raw: 'x'.repeat(40_000) })) === 413);
  const get = await fetch(`${QA_INGEST}/api/v1/ingest`);
  check('GET en ingestión (405)', get.status === 405);
  const auto = batch([{ day: y1, metric: 'opens', key: 'total', value: 1 }], 'automatic');
  check('lote automatic con métrica elegible (202)', (await post(auto)) === 202);
  const panelOnIngest = await fetch(`${QA_INGEST}/api/v1/stats?from=${y2}&to=${y1}`);
  check('estadísticas no se sirven en el Worker de ingestión (404)', panelOnIngest.status === 404);
  await sleep(61_000);
  const burst = [];
  for (let i = 0; i < 30; i++) burst.push(await post(batch([{ day: y1, metric: 'features', key: 'plans', value: 1 }])));
  check('ráfaga de 30 lotes desde una IP limitada (429)', burst.includes(429), burst.join(','));
  return { a: a.batchId, b: b.batchId, c: c.batchId, d: lone.batchId, auto: auto.batchId, burstAccepted: burst.filter((s) => s === 202).length };
}

async function session() {
  const enc = new TextEncoder();
  const b64 = (bytes) => Buffer.from(bytes).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = b64(enc.encode(JSON.stringify({ v: 1, e: QA_EMAIL, iat: now, exp: now + 3600, p: 'session' })));
  const key = await crypto.subtle.importKey('raw', enc.encode('duovra-analytics-session-v1\0' + QA_SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `__Host-duovra_session=${body}.${b64(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body))))}`;
}

async function verifyPhase(ids) {
  // D1: solo recibos (UUID, hash, día) y totales; ninguna fila por lote.
  const receipts = d1('SELECT batch_id, received_day FROM analytics_receipts');
  const expected = 5 + ids.burstAccepted;
  check('recibos = lotes distintos aceptados (deduplicación)', receipts.length === expected, `${receipts.length}/${expected}`);
  const columns = d1("SELECT name FROM pragma_table_info('analytics_receipts')").map((r) => r.name).join(',');
  check('los recibos no guardan contenido ni emisor', columns === 'batch_id,payload_hash,received_day,receipt_nonce', columns);
  const row = (metric, key, d = y1, scope = 'optional') => d1(`SELECT * FROM analytics_totals WHERE day='${d}' AND metric='${metric}' AND category='${key}' AND scope='${scope}'`)[0];
  const opens = row('opens', 'total');
  check('agregación de opens = 2+3+4, 3 lotes (sin duplicar reintentos)', opens?.value === 9 && opens?.reports === 3, JSON.stringify({ v: opens?.value, r: opens?.reports }));
  check('scope automatic separado del optional', row('opens', 'total', y1, 'automatic')?.value === 1);
  check('instalaciones activas por día (3) y mes (3)', row('active_installations', 'day')?.value === 3 && row('active_installations', 'month', y2)?.value === 3);
  const startup = row('startup_ms', 'total');
  check('histograma startup_ms en cubetas 1,2,3', [startup?.c1, startup?.c2, startup?.c3].join() === '1,1,1' && startup?.value === 0);
  const sessionRow = row('session_seconds', 'total');
  check('histograma session_seconds suma muestras (3×2 en cubeta 3)', sessionRow?.c3 === 6);
  // API del panel con sesión sintética de QA.
  const cookie = await session();
  const noAuth = await fetch(`${QA_PANEL}/api/v1/stats?from=${y2}&to=${y1}`);
  check('estadísticas sin sesión (403)', noAuth.status === 403);
  const forged = await fetch(`${QA_PANEL}/api/v1/stats?from=${y2}&to=${y1}`, { headers: { cookie: cookie.replace(/.$/, (ch) => (ch === 'A' ? 'B' : 'A')) } });
  check('sesión con firma alterada (403)', forged.status === 403);
  const res = await fetch(`${QA_PANEL}/api/v1/stats?from=${y2}&to=${y1}`, { headers: { cookie } });
  check('estadísticas con sesión de QA (200, no-store)', res.status === 200 && /no-store/.test(res.headers.get('cache-control') ?? ''));
  const stats = await res.json();
  const metric = (m, k) => stats.metrics.find((x) => x.metric === m && x.key === k);
  check('API: opens publica la suma de los dos scopes (10)', metric('opens', 'total')?.value === 10);
  check('API: errors con 1 lote queda suprimido (umbral 3)', metric('errors', 'network')?.suppressed === true && metric('errors', 'network')?.value === null);
  check('API: histograma con muestras y sin valores exactos', metric('startup_ms', 'total')?.samples === 3 && metric('startup_ms', 'total')?.value === null);
  check('API: media diaria de instalaciones activas = 3', stats.activeInstallations === 3, String(stats.activeInstallations));
  const text = JSON.stringify(stats);
  check('API: sin UUID de lote, correos ni hashes', !Object.values(ids).some((id) => typeof id === 'string' && text.includes(id)) && !text.includes('@') && !/[0-9a-f]{64}/.test(text));
  return { cookie };
}

function purgeSeed() {
  const old = day(-100), oldReceipt = day(-20);
  d1(`INSERT INTO analytics_totals (day, version, scope, metric, category, value, reports) VALUES ('${old}', '1.0.12', 'optional', 'opens', 'total', 7, 3)`);
  d1(`INSERT INTO analytics_receipts (batch_id, payload_hash, received_day, receipt_nonce) VALUES ('${randomUUID()}', 'qa', '${oldReceipt}', 'qa')`);
  check('filas antiguas sembradas para la purga', d1(`SELECT COUNT(*) AS n FROM analytics_totals WHERE day='${old}'`)[0].n === 1);
}
function purgeCheck() {
  check('cron de retención: totales de hace 100 días purgados', d1(`SELECT COUNT(*) AS n FROM analytics_totals WHERE day < '${day(-82)}'`)[0].n === 0);
  check('cron de retención: recibos de más de 10 días purgados', d1(`SELECT COUNT(*) AS n FROM analytics_receipts WHERE received_day < '${day(-10)}'`)[0].n === 0);
  check('cron de retención: datos vigentes conservados', d1(`SELECT COUNT(*) AS n FROM analytics_totals WHERE day='${y1}'`)[0].n > 0);
}

mkdirSync(QA_OUT, { recursive: true });
let extra = {};
if (phase === 'ingest') {
  const ids = await ingestPhase();
  writeFileSync(`${QA_OUT}/ids.json`, JSON.stringify(ids));
  await verifyPhase(ids);
} else if (phase === 'verify') {
  await verifyPhase(JSON.parse(readFileSync(`${QA_OUT}/ids.json`, 'utf8')));
} else if (phase === 'purge-seed') purgeSeed();
else if (phase === 'purge-check') purgeCheck();
else if (phase === 'cookie') extra = { cookie: await session() };
else throw new Error('Fase desconocida');
if (extra.cookie) writeFileSync(`${QA_OUT}/.cookie`, extra.cookie);
writeFileSync(`${QA_OUT}/${phase}.json`, JSON.stringify({ when: new Date().toISOString(), results }, null, 2));
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed}/${results.length} correctas`);
process.exit(failed ? 1 : 0);
