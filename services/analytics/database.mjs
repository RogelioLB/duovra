import { canonicalBatch, dayAt, earliestDay } from "./contract.mjs";
// Tope conservador de nuevos eventos aceptados: no equivale a la cuota D1,
// que incluye índices, borrados, lecturas y otras operaciones.
export const MAX_DAILY_EVENTS = 5000;
export const MAX_DAILY_BATCHES = 1000;
export class IngestCapacityError extends Error {}
export function budgetLimits(env) {
  const limit = (value, maximum) => {
    if (value === undefined) return maximum;
    if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value) || Number(value) > maximum) throw new Error("invalid capacity configuration");
    return Number(value);
  };
  return { events: limit(env.MAX_DAILY_EVENTS, MAX_DAILY_EVENTS), batches: limit(env.MAX_DAILY_BATCHES, MAX_DAILY_BATCHES) };
}
export async function ingest(db, body, now = Date.now(), limits = budgetLimits({})) {
  const normalized = canonicalBatch(body);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized)));
  const hash = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
  const nonce = crypto.randomUUID();
  const received = dayAt(now);
  const lastDay=body.events.reduce((last,event)=>event.day>last?event.day:last,"");
  // D1 batch ejecuta todas las sentencias en una transacción. Solo el ganador
  // del INSERT puede añadir eventos, incluso si dos peticiones llegan a la vez.
  const result = await db.batch([
    db.prepare(`INSERT INTO telemetry_batches
      (batch_id, installation_id, version, received_day, last_event_day, payload_hash, receipt_nonce)
      SELECT ?, ?, ?, ?, ?, ?, ?
      WHERE COALESCE((SELECT events FROM telemetry_budget WHERE day = ?), 0) + ? <= ?
        AND COALESCE((SELECT batches FROM telemetry_budget WHERE day = ?), 0) < ?
      ON CONFLICT(batch_id) DO NOTHING`)
      .bind(body.batchId, body.installationId, body.version, received, lastDay, hash, nonce,
        received, body.events.length, limits.events, received, limits.batches),
    db.prepare(`INSERT INTO telemetry_events (batch_id, day, hour, metric, category, value, samples, counts)
      SELECT b.batch_id, json_extract(e.value, '$.day'), json_extract(e.value, '$.hour'), json_extract(e.value, '$.metric'),
             json_extract(e.value, '$.key'), json_extract(e.value, '$.value'), json_extract(e.value, '$.samples'),
             json_extract(e.value, '$.counts')
      FROM telemetry_batches b CROSS JOIN json_each(?) e
      WHERE b.batch_id = ? AND b.receipt_nonce = ?`)
      .bind(JSON.stringify(body.events), body.batchId, nonce),
    db.prepare(`INSERT INTO telemetry_budget(day, events, batches)
      SELECT ?, ?, 1 FROM telemetry_batches WHERE batch_id = ? AND receipt_nonce = ?
      ON CONFLICT(day) DO UPDATE SET events = telemetry_budget.events + excluded.events, batches = telemetry_budget.batches + 1`)
      .bind(received, body.events.length, body.batchId, nonce),
    db.prepare("SELECT payload_hash FROM telemetry_batches WHERE batch_id = ?").bind(body.batchId)
  ]);
  if (result.length !== 4 || result.some(row => !row.success)) throw new Error("ingest failed");
  const saved = result[3].results?.[0];
  if (!saved) throw new IngestCapacityError("daily capacity");
  return saved.payload_hash === hash;
}
export async function purge(db, now = Date.now()) {
  const cutoff = earliestDay(now);
  // Purga acotada: tras una caída prolongada no se intenta una transacción mayor
  // que el presupuesto de D1. Los IDs dejan de ser necesarios al expirar todos sus eventos.
  const result = await db.batch([
    db.prepare("DELETE FROM telemetry_events WHERE rowid IN (SELECT rowid FROM telemetry_events WHERE day < ? ORDER BY day,hour LIMIT 1000)").bind(cutoff),
    db.prepare(`DELETE FROM telemetry_batches WHERE batch_id IN (
      SELECT b.batch_id FROM telemetry_batches b WHERE b.last_event_day < ?
      AND NOT EXISTS (SELECT 1 FROM telemetry_events e WHERE e.batch_id=b.batch_id)
      ORDER BY b.last_event_day LIMIT 500)`).bind(cutoff),
    db.prepare("DELETE FROM telemetry_budget WHERE day < ?").bind(cutoff)
  ]);
  if (result.length !== 3 || result.some(row => !row.success)) throw new Error("retention failed");
}
export async function readStats(db, range, now = Date.now()) {
  const cutoff = earliestDay(now);
  const from = range.from < cutoff ? cutoff : range.from;
  const to = range.to;
  const hourly = range.hours === 24;
  const timeParams = [from, to, cutoff];
  const timeFilter = hourly ? " AND (e.day, e.hour) >= (?, ?) AND (e.day, e.hour) <= (?, ?)" : "";
  if (hourly) timeParams.push(range.from, range.fromHour, range.to, range.toHour);
  const baseScope = `FROM telemetry_events e JOIN telemetry_batches b ON b.batch_id = e.batch_id
    WHERE e.day BETWEEN ? AND ? AND b.received_day >= ?${timeFilter}`;
  const scope = baseScope + (range.version === "all" ? "" : " AND b.version = ?");
  const params = range.version === "all" ? timeParams : [...timeParams, range.version];
  // Una pasada por filas para cada agregado, sin multiplicar por nueve las filas.
  const bins = Array.from({ length: 9 }, (_, i) => `SUM(json_extract(e.counts, '$[${i}]'))`);
  const aggregate = `SUM(e.value) AS value, SUM(e.samples) AS samples,
    CASE WHEN COUNT(e.counts) > 0 THEN json_array(${bins.join(", ")}) END AS counts`;
  const bucket = hourly ? "e.day, e.hour" : "e.day";
  const result = await db.batch([
    db.prepare(`SELECT e.metric, e.category AS key, ${aggregate} ${scope}
      GROUP BY e.metric, e.category ORDER BY e.metric, e.category`).bind(...params),
    db.prepare(`SELECT ${bucket}, e.metric, e.category AS key, ${aggregate} ${scope}
      GROUP BY ${bucket}, e.metric, e.category ORDER BY ${bucket}, e.metric, e.category`).bind(...params),
    db.prepare(`SELECT COUNT(DISTINCT b.installation_id) AS value ${scope}`).bind(...params),
    db.prepare(`SELECT DISTINCT b.version AS version ${baseScope} ORDER BY b.version`).bind(...timeParams),
    db.prepare(`SELECT ${bucket}, COUNT(DISTINCT b.installation_id) AS value ${scope} GROUP BY ${bucket} ORDER BY ${bucket}`).bind(...params)
  ]);
  if (result.length !== 5 || result.some(row => !row.success)) throw new Error("stats failed");
  const normalize = rows => rows.map(({ samples, counts, ...row }) => ({
    ...row, ...(samples === null ? {} : { samples }), ...(counts === null ? {} : { counts: JSON.parse(counts) })
  }));
  return {
    metrics: normalize(result[0].results),
    series: normalize(result[1].results),
    activeInstallations: to < cutoff ? null : result[2].results[0].value,
    activeSeries: result[4].results,
    versions: result[3].results.map(row => row.version)
  };
}
