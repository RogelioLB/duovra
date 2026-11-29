// Contrato v1 cerrado. No se aceptan campos o categorías fuera de estas listas.
export const VERSION = "1.0.12";
export const VERSIONS = Object.freeze([VERSION]);
export const LIVE_DAYS = 82;
export const MAX_EVENTS = 100;
export const MAX_BODY_BYTES = 32_768;
export const MEASURES = Object.freeze(["session_seconds", "startup_ms", "ram_mib", "cpu_percent"]);
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TOTAL = ["total"];
export const METRICS = Object.freeze(Object.fromEntries(Object.entries({
  opens: TOTAL, new_installations: TOTAL,
  models: ["claude_haiku", "claude_sonnet", "claude_opus", "codex_gpt6", "codex_gpt5", "other"],
  messages: TOTAL, session_seconds: TOTAL,
  features: ["chat", "projects", "context", "activity", "workbench", "live_preview", "settings", "plans", "questions", "worktrees", "backup", "restore", "export"],
  language: ["es", "en"],
  startup_ms: TOTAL,
  ram_mib: ["backend", "webview", "agents"],
  cpu_percent: ["backend", "webview", "agents"],
  unexpected_closes: ["unclean"],
  errors: ["storage", "provider", "network", "internal"],
  failed_operations: ["send", "queue", "backup", "restore", "worktree", "preview", "update", "export", "other"]
}).map(([metric, keys]) => [metric, Object.freeze(keys)])));
const MAX_VALUE = 1_000_000_000;
const PER_SAMPLE_LIMIT = Object.freeze({
  session_seconds: 7_776_000, startup_ms: 600_000, ram_mib: 1_048_576, cpu_percent: 100
});
export const HISTOGRAM_EDGES = Object.freeze({
  startup_ms: Object.freeze([250, 500, 1000, 2000, 4000, 8000, 16000, 32000]),
  ram_mib: Object.freeze([32, 64, 128, 256, 512, 1024, 2048, 4096]),
  cpu_percent: Object.freeze([1, 5, 10, 20, 35, 50, 75, 90])
});
export function dayAt(now = Date.now(), offset = 0) {
  return new Date(now + offset * DAY_MS).toISOString().slice(0, 10);
}
export function validDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const ms = Date.parse(day + "T00:00:00Z");
  return Number.isFinite(ms) && dayAt(ms) === day;
}
export function earliestDay(now = Date.now()) {
  return dayAt(now, 1 - LIVE_DAYS);
}
function exactObject(obj, keys) {
  return obj !== null && typeof obj === "object" && !Array.isArray(obj)
    && Object.keys(obj).length === keys.length
    && keys.every(key => Object.hasOwn(obj, key));
}
export function validHistogram(event) {
  const edges = HISTOGRAM_EDGES[event.metric];
  if (!Array.isArray(event.counts) || event.counts.length !== 9) return false;
  let samples = 0, minimum = 0, maximum = 0;
  for (let i = 0; i < 9; i++) {
    const count = event.counts[i];
    if (!Number.isSafeInteger(count) || count < 0 || count > event.samples) return false;
    samples += count;
    minimum += count * (i === 0 ? 0 : edges[i - 1] + 1);
    maximum += count * (i === 8 ? PER_SAMPLE_LIMIT[event.metric] : edges[i]);
  }
  return samples === event.samples && event.value >= minimum && event.value <= maximum;
}
export function validateBatch(body, now = Date.now()) {
  if (!exactObject(body, ["batchId", "installationId", "version", "events"])
    || typeof body.batchId !== "string" || !UUID.test(body.batchId)
    || typeof body.installationId !== "string" || !UUID.test(body.installationId)
    || !VERSIONS.includes(body.version) || !Array.isArray(body.events)
    || body.events.length < 1 || body.events.length > MAX_EVENTS) return false;
  const earliest = earliestDay(now), today = dayAt(now);
  const currentHour = new Date(now).getUTCHours();
  const unique = new Set();
  for (const event of body.events) {
    const measure = MEASURES.includes(event?.metric);
    const histogram = typeof event?.metric === "string" && Object.hasOwn(HISTOGRAM_EDGES, event.metric);
    const fields = ["day", "hour", "metric", "key", "value"];
    if (measure) fields.push("samples");
    if (histogram) fields.push("counts");
    if (!exactObject(event, fields)
      || !validDay(event.day) || event.day < earliest || event.day > today
      || !Number.isInteger(event.hour) || event.hour < 0 || event.hour > 23
      || (event.day === today && event.hour > currentHour)
      || typeof event.metric !== "string" || !Object.hasOwn(METRICS, event.metric)
      || typeof event.key !== "string" || !METRICS[event.metric].includes(event.key)
      || !Number.isSafeInteger(event.value) || event.value < 0 || event.value > MAX_VALUE
      || (measure && (!Number.isSafeInteger(event.samples) || event.samples < 1 || event.samples > 100_000))
      || (measure && event.value > PER_SAMPLE_LIMIT[event.metric] * event.samples)
      || (histogram && !validHistogram(event))
      || (!measure && event.value === 0)) return false;
    const identity = [event.day, event.hour, event.metric, event.key].join("|");
    if (unique.has(identity)) return false;
    unique.add(identity);
  }
  return true;
}
export function parseRange(url, now = Date.now()) {
  const keys = [...url.searchParams.keys()];
  if (keys.some(key => !["from", "to", "version", "hours", "offset"].includes(key))
    || !["from", "to"].every(k => url.searchParams.getAll(k).length === 1)
    || url.searchParams.getAll("version").length > 1
    || url.searchParams.getAll("hours").length > 1 || url.searchParams.getAll("offset").length > 1) return null;
  const from = url.searchParams.get("from"), to = url.searchParams.get("to");
  const version = url.searchParams.get("version") ?? "all";
  if (!validDay(from) || !validDay(to) || from > to || to > dayAt(now) || from < dayAt(now,-89)
    || (Date.parse(to) - Date.parse(from)) / DAY_MS >= 90
    || (version !== "all" && !VERSIONS.includes(version))) return null;
  if (url.searchParams.has("hours")) {
    if (url.searchParams.get("hours") !== "24") return null;
    const offset = url.searchParams.get("offset") ?? "0";
    if (offset !== "0" && offset !== "24") return null;
    const end = now - Number(offset) * HOUR_MS, start = end - 23 * HOUR_MS;
    if (from !== dayAt(start) || to !== dayAt(end)) return null;
    return { from, to, version, hours: 24, fromHour: new Date(start).getUTCHours(), toHour: new Date(end).getUTCHours() };
  }
  if (url.searchParams.has("offset")) return null;
  return { from, to, version };
}
export function canonicalBatch(body) {
  const events = body.events.map(({ day, hour, metric, key, value, samples, counts }) => ({
    day, hour, metric, key, value,
    ...(MEASURES.includes(metric) ? { samples } : {}),
    ...(Object.hasOwn(HISTOGRAM_EDGES, metric) ? { counts } : {})
  }));
  events.sort((a, b) => {
    const x = a.day + "|" + a.hour + "|" + a.metric + "|" + a.key, y = b.day + "|" + b.hour + "|" + b.metric + "|" + b.key;
    return x < y ? -1 : x > y ? 1 : 0;
  });
  return JSON.stringify({ batchId: body.batchId, installationId: body.installationId, version: body.version, events });
}
