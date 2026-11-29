import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createWorker } from "./worker.mjs";
import { validateBatch, earliestDay, parseRange } from "./contract.mjs";
import { accessConfig, verifyAccess } from "./access.mjs";
import { ingest, readStats, purge, MAX_DAILY_EVENTS, IngestCapacityError, budgetLimits } from "./database.mjs";
import { githubDownloads } from "./github.mjs";

const NOW = Date.parse("2026-11-28T12:00:00Z");
const DAY = "2026-11-28";
const ISSUER = "https://duovra-test.cloudflareaccess.com";
const AUD = "a".repeat(64);
const EMAIL = "synthetic@example.invalid";
const envConfig = { ACCESS_ISSUER: ISSUER, ACCESS_AUDIENCE: AUD, ACCESS_EMAIL_ALLOWLIST: EMAIL, ANALYTICS_ORIGIN:"https://synthetic.invalid" };
const RANGE = { from: DAY, to: DAY, version: "all" };
const base = () => ({
  batchId: crypto.randomUUID(), installationId: crypto.randomUUID(), version: "1.0.12",
  events: [{ day: DAY, hour: 12, metric: "opens", key: "total", value: 2 },
    { day: DAY, hour: 12, metric: "cpu_percent", key: "backend", value: 60, samples: 2, counts: [0,0,0,0,2,0,0,0,0] }]
});
function dbFixture(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL("./migrations/0001_initial.sql", import.meta.url), "utf8"));
  // Adapter sin mocks de SQL: ejecuta las consultas reales de producción en SQLite.
  const db = {
    prepare(query) {
      return { bind(...args) { return { query, args }; } };
    },
    async batch(statements) {
      sql.exec("BEGIN");
      try {
        const result = statements.map(({ query, args }) => {
          const stmt = sql.prepare(query);
          if (/^SELECT\b/i.test(query.trim())) return { success: true, results: stmt.all(...args).map(row => ({ ...row })) };
          stmt.run(...args);
          return { success: true, results: [] };
        });
        sql.exec("COMMIT");
        return result;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    }
  };
  return { db, sql };
}
const allow = { limit: async () => ({ success: true }) };
const deny = { limit: async () => ({ success: false }) };
const ip = { "CF-Connecting-IP": "192.0.2.1" };
const cryptoKeys = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...await crypto.subtle.exportKey("jwk", cryptoKeys.publicKey), kid: "synthetic", alg: "RS256", use: "sig" };
const enc = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
async function jwt(overrides = {}, head = {}) {
  const header = enc({ alg: "RS256", kid: jwk.kid, ...head });
  const payload = enc({ iss: ISSUER, aud: [AUD], email: EMAIL, exp: NOW / 1000 + 600, iat: NOW / 1000 - 1, ...overrides });
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cryptoKeys.privateKey, Buffer.from(header + "." + payload));
  return header + "." + payload + "." + Buffer.from(sig).toString("base64url");
}
const certs = () => Response.json({ keys: [jwk] });
function statsRequest(token, path = "/api/v1/stats?from=" + DAY + "&to=" + DAY + "&version=all") {
  return new Request("https://synthetic.invalid" + path, { headers: { ...ip, ...(token ? { "Cf-Access-Jwt-Assertion": token } : {}) } });
}
function ingestRequest(body, headers = {}) {
  return new Request("https://synthetic.invalid/api/v1/ingest", { method: "POST",
    headers: { ...ip, "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
}

test("allowlist cerrada, fechas reales, UUID, muestras y límites", () => {
  assert.equal(validateBatch(base(), NOW), true);
  for (const mutate of [
    b => { b.prompt = "synthetic forbidden"; }, b => { b.events[0].path = "synthetic"; },
    b => { b.events[0].key = "unknown"; }, b => { b.events[0].metric = "__proto__"; },
    b => { b.events[0].metric = "toString"; }, b => { b.events[0].value = -1; },
    b => { b.events[0].value = 0.5; }, b => { b.events[0].value = 0; }, b => { b.events[0].samples = 1; },
    b => { delete b.events[1].samples; }, b => { b.events[1].samples = 0; },
    b => { b.events[1].value = 201; }, b => { b.events[1].samples = 100_001; },
    b => { b.events[1] = { day: DAY, hour: 12, metric: "startup_ms", key: "total", value: 600_001, samples: 1, counts: [0,0,0,0,0,0,0,0,1] }; },
    b => { b.events[1] = { day: DAY, hour: 12, metric: "ram_mib", key: "backend", value: 1_048_577, samples: 1, counts: [0,0,0,0,0,0,0,0,1] }; },
    b => { delete b.events[0].hour; }, b => { b.events[0].hour = 24; },
    b => { b.events[0].hour = -1; }, b => { b.events[0].hour = 0.5; },
    b => { b.events[0].hour = "12"; }, b => { b.events[0].hour = 13; },
    b => { b.events[0].counts = [2,0,0,0,0,0,0,0,0]; },
    b => { delete b.events[1].counts; }, b => { b.events[1].counts.pop(); },
    b => { b.events[1].counts[4] = 1; }, b => { b.events[1].counts[4] = "2"; },
    b => { b.events[1].counts[0] = -1; }, b => { b.events[1].counts[4] = 2.5; },
    b => { b.events[1].value = 41; }, b => { b.events[1].value = 71; },
    b => { b.events[1].metric = "session_seconds"; b.events[1].key = "total"; },
    b => { b.events[0].day = "2026-02-30"; }, b => { b.events[0].day = "2026-11-29"; },
    b => { b.events[0].day = "2026-01-01"; }, b => { b.events.push({ ...b.events[0] }); },
    b => { b.installationId = "synthetic"; }, b => { b.version = "1.0.11"; },
    b => { b.events = []; }, b => { b.events = Array(101).fill(b.events[0]); },
    b => { b.events[0].value = 1_000_000_001; }
  ]) {
    const body = base(); mutate(body);
    assert.equal(validateBatch(body, NOW), false, mutate.toString());
  }
  const body = base(); body.events[0].day = earliestDay(NOW);
  assert.equal(validateBatch(body, NOW), true);
  body.events.push({ ...body.events[0], hour: 23 });
  assert.equal(validateBatch(body, NOW), true);
});

test("histogramas: extremos inclusivos de cada bin y overflow acotado", () => {
  for (const [metric,key,edges,max] of [
    ["startup_ms","total",[250,500,1000,2000,4000,8000,16000,32000],600000],
    ["ram_mib","backend",[32,64,128,256,512,1024,2048,4096],1048576],
    ["cpu_percent","backend",[1,5,10,20,35,50,75,90],100]
  ]) {
    for (let i=0;i<9;i++) {
      const lo=i===0?0:edges[i-1]+1, hi=i===8?max:edges[i];
      const b=base(), counts=Array(9).fill(0); counts[i]=2;
      const event={ day:DAY,hour:12,metric,key,value:2*lo,samples:2,counts };
      b.events=[event];
      assert.equal(validateBatch(b,NOW),true,metric+" bin "+i+" lower");
      event.value=2*hi;
      assert.equal(validateBatch(b,NOW),true,metric+" bin "+i+" upper");
      event.value=2*lo-1;
      assert.equal(validateBatch(b,NOW),false);
      event.value=2*hi+1;
      assert.equal(validateBatch(b,NOW),false);
    }
  }
  const b=base();
  b.events=[{day:DAY,hour:12,metric:"session_seconds",key:"total",value:0,samples:1}];
  assert.equal(validateBatch(b,NOW),true);
});

test("rango de consulta explícito y sin parámetros arbitrarios", () => {
  const valid = "https://synthetic.invalid/?from=" + DAY + "&to=" + DAY + "&version=all";
  assert.deepEqual(parseRange(new URL(valid), NOW), RANGE);
  assert.deepEqual(parseRange(new URL(valid.replace("&version=all", "")), NOW), RANGE);
  const hourly = valid.replace("from="+DAY,"from=2026-11-27")+"&hours=24";
  assert.deepEqual(parseRange(new URL(hourly),NOW),{from:"2026-11-27",to:DAY,version:"all",hours:24,fromHour:13,toHour:12});
  assert.deepEqual(parseRange(new URL("https://synthetic.invalid/?from=2026-11-26&to=2026-11-27&hours=24&offset=24"),NOW),{from:"2026-11-26",to:"2026-11-27",version:"all",hours:24,fromHour:13,toHour:12});
  assert.equal(parseRange(new URL(hourly+"&offset=25"),NOW),null);
  assert.equal(parseRange(new URL(valid+"&offset=24"),NOW),null);
  assert.deepEqual(parseRange(new URL(valid+"&hours=24"),Date.parse(DAY+"T23:59:59Z")),{...RANGE,hours:24,fromHour:0,toHour:23});
  for (const url of [valid+"&hours=24",hourly+"&hours=24",hourly.replace("hours=24","hours=23"),hourly.replace("hours=24","hours=024")]) {
    assert.equal(parseRange(new URL(url),NOW),null);
  }
  for (const url of [valid + "&version=all", valid + "&extra=synthetic", valid.replace("version=all", "version=foo"), valid.replace("from=" + DAY, "from=2026-01-01"), valid.replace("to=" + DAY, "to=2026-11-29")]) {
    assert.equal(parseRange(new URL(url), NOW), null);
  }
});

test("SQL real: duplicados, conflictos, instalación distinta, suma y muestras", async t => {
  const { db, sql } = dbFixture(t);
  const body = base();
  assert.equal(await ingest(db, body, NOW), true);
  assert.equal(await ingest(db, { ...body, events: [...body.events].reverse() }, NOW), true);
  assert.equal(await ingest(db, { ...body, events: [{ ...body.events[0], value: 3 }] }, NOW), false);
  assert.equal(await ingest(db, { ...body, installationId: crypto.randomUUID() }, NOW), false);
  assert.equal(await ingest(db, { ...body, batchId: crypto.randomUUID() }, NOW), true);
  assert.equal(await ingest(db, base(), NOW), true);
  const stats = await readStats(db, RANGE, NOW);
  assert.equal(stats.activeInstallations, 2);
  assert.deepEqual(stats.versions, ["1.0.12"]);
  assert.deepEqual(stats.metrics, [{ metric: "cpu_percent", key: "backend", value: 180, samples: 6, counts: [0,0,0,0,6,0,0,0,0] }, { metric: "opens", key: "total", value: 6 }]);
  assert.equal(stats.series.length, 2);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM telemetry_batches").get().n, 3);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM telemetry_events").get().n, 6);
  const failing = base(); failing.events.push({ ...failing.events[0] });
  await assert.rejects(ingest(db, failing, NOW));
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM telemetry_batches").get().n, 3, "transacción revertida");
  assert.equal(sql.prepare("SELECT events FROM telemetry_budget WHERE day = ?").get(DAY).events,6);
  assert.equal(sql.prepare("SELECT batches FROM telemetry_budget WHERE day = ?").get(DAY).batches,3);
});

test("SQL real: presupuesto global atómico, reintentos idempotentes y reinicio UTC", async t => {
  const { db, sql }=dbFixture(t);
  const first=base();
  sql.prepare("INSERT INTO telemetry_budget(day,events) VALUES (?,?)").run(DAY,MAX_DAILY_EVENTS-2);
  assert.equal(await ingest(db,first,NOW),true);
  assert.equal(await ingest(db,first,NOW),true);
  await assert.rejects(ingest(db,base(),NOW),IngestCapacityError);
  const conflict=structuredClone(first); conflict.events[0].value=3;
  assert.equal(await ingest(db,conflict,NOW),false);
  assert.equal(sql.prepare("SELECT events FROM telemetry_budget WHERE day=?").get(DAY).events,MAX_DAILY_EVENTS);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM telemetry_batches").get().n,1);
  const worker=createWorker({clock:()=>NOW});
  const env={ANALYTICS:db,ANALYTICS_ORIGIN:"https://synthetic.invalid",INGEST_ENABLED:"true",INGEST_IP_LIMIT:allow,INGEST_SERVICE_LIMIT:allow};
  const denied=await worker.fetch(ingestRequest(base()),env);
  assert.equal(denied.status,429);
  assert.equal(denied.headers.get("Retry-After"),"43200");
  assert.equal(await ingest(db,base(),NOW+86_400_000),true);
  assert.equal(sql.prepare("SELECT events FROM telemetry_budget WHERE day='2026-11-29'").get().events,2);
});

test("SQL real: peticiones concurrentes y máximo de lotes configurable", async t => {
  const { db, sql }=dbFixture(t);
  const limits=budgetLimits({MAX_DAILY_EVENTS:"10",MAX_DAILY_BATCHES:"1"});
  const first=base(), second=base();
  const results=await Promise.allSettled([ingest(db,first,NOW,limits),ingest(db,first,NOW,limits),ingest(db,second,NOW,limits)]);
  const accepted=sql.prepare("SELECT batch_id FROM telemetry_batches").all();
  assert.equal(accepted.length,1);
  const winner=accepted[0].batch_id;
  for (const [i,b] of [first,first,second].entries()) {
    if (b.batchId===winner) assert.deepEqual(results[i],{status:"fulfilled",value:true});
    else { assert.equal(results[i].status,"rejected"); assert.ok(results[i].reason instanceof IngestCapacityError); }
  }
  assert.equal(sql.prepare("SELECT events FROM telemetry_budget WHERE day=?").get(DAY).events,2);
  assert.equal(sql.prepare("SELECT batches FROM telemetry_budget WHERE day=?").get(DAY).batches,1);
  for(const env of [{MAX_DAILY_EVENTS:"5001"},{MAX_DAILY_BATCHES:"1001"},{MAX_DAILY_EVENTS:"0"},{MAX_DAILY_BATCHES:"1.5"}]) assert.throws(()=>budgetLimits(env));
});

test("SQL real: 24 horas cruzan medianoche, agregación por hora y día, histogramas sumados", async t => {
  const { db, sql } = dbFixture(t);
  const b=base();
  b.events=[
    {day:"2026-11-27",hour:12,metric:"opens",key:"total",value:100},
    {day:"2026-11-27",hour:13,metric:"opens",key:"total",value:1},
    {day:"2026-11-27",hour:23,metric:"opens",key:"total",value:2},
    {day:DAY,hour:0,metric:"opens",key:"total",value:3},
    {day:DAY,hour:12,metric:"opens",key:"total",value:4},
    {day:DAY,hour:13,metric:"opens",key:"total",value:200},
    {day:DAY,hour:0,metric:"startup_ms",key:"total",value:250,samples:1,counts:[1,0,0,0,0,0,0,0,0]},
    {day:DAY,hour:12,metric:"startup_ms",key:"total",value:750,samples:2,counts:[1,1,0,0,0,0,0,0,0]}
  ];
  // Future row inserted directly tests filtering independently of ingest validation.
  await ingest(db,b,NOW);
  const outside=base(); outside.events=[{day:"2026-11-27",hour:12,metric:"messages",key:"total",value:1}];
  await ingest(db,outside,NOW);
  const range={from:"2026-11-27",to:DAY,version:"all",hours:24,fromHour:13,toHour:12};
  const hourly=await readStats(db,range,NOW);
  assert.equal(hourly.activeInstallations,1);
  assert.deepEqual(hourly.metrics,[{metric:"opens",key:"total",value:10},{metric:"startup_ms",key:"total",value:1000,samples:3,counts:[2,1,0,0,0,0,0,0,0]}]);
  assert.deepEqual(hourly.series.filter(e=>e.metric==="opens").map(({day,hour,value})=>[day,hour,value]),[
    ["2026-11-27",13,1],["2026-11-27",23,2],[DAY,0,3],[DAY,12,4]
  ]);
  const daily=await readStats(db,{...RANGE,from:"2026-11-27"},NOW);
  assert.equal(daily.activeInstallations,2);
  assert.equal(daily.series.find(e=>e.metric==="startup_ms").samples,3);
  assert.deepEqual(daily.series.find(e=>e.metric==="startup_ms").counts,[2,1,0,0,0,0,0,0,0]);
  assert.ok(daily.series.every(e=>!("hour" in e)));
  assert.equal(sql.prepare("SELECT counts FROM telemetry_events WHERE metric='startup_ms' AND hour=12").get().counts,"[1,1,0,0,0,0,0,0,0]");
  const changed=structuredClone(b); changed.events[7].counts=[0,2,0,0,0,0,0,0,0];
  assert.equal(await ingest(db,changed,NOW),false);
  const changedHour=structuredClone(b); changedHour.events[0].hour=11;
  assert.equal(await ingest(db,changedHour,NOW),false);
});

test("SQL real: retención por evento y por recepción, sin filas antiguas en estadísticas", async t => {
  const { db, sql } = dbFixture(t);
  const old = Date.parse("2026-09-01T12:00:00Z");
  const b = base(); b.events.forEach(e => { e.day = "2026-09-01"; });
  await ingest(db, b, old);
  const late = base(); late.events[0].day = "2026-09-01";
  await ingest(db, late, old + 20 * 86_400_000);
  await ingest(db, base(), NOW);
  const oldRange = { from: "2026-09-01", to: "2026-09-01", version: "all" };
  assert.deepEqual((await readStats(db, oldRange, NOW)).metrics, []);
  assert.equal((await readStats(db, oldRange, NOW)).activeInstallations, null);
  await purge(db, NOW);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM telemetry_events WHERE day < ?").get(earliestDay(NOW)).n, 0);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM telemetry_batches WHERE received_day < ?").get(earliestDay(NOW)).n, 0);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM telemetry_budget WHERE day < ?").get(earliestDay(NOW)).n, 0);
  assert.equal((await readStats(db, RANGE, NOW)).activeInstallations, 2);
});

test("JWT criptográfico: issuer, audiencia, expiración, correo, firma y clave", async () => {
  const config = accessConfig(envConfig);
  assert.ok(config);
  assert.equal(accessConfig({ ...envConfig, ACCESS_ISSUER: "https://synthetic.invalid" }), null);
  const verify = async token => verifyAccess(statsRequest(token), config, { now: NOW, fetcher: async url => {
    assert.equal(url, ISSUER + "/cdn-cgi/access/certs");
    return certs();
  } });
  assert.equal(await verify(await jwt()), true);
  for (const claims of [{ iss: "https://wrong.cloudflareaccess.com" }, { aud: ["b".repeat(64)] }, { exp: NOW / 1000 },
    { nbf: NOW / 1000 + 1 }, { email: "other@example.invalid" }, { email: null }]) {
    assert.equal(await verify(await jwt(claims)), false);
  }
  assert.equal(await verify(await jwt({}, { alg: "none" })), false);
  assert.equal(await verify(await jwt({}, { kid: "other" })), false);
  const token = await jwt(); const parts = token.split(".");
  const sig = Buffer.from(parts[2], "base64url"); sig[0] ^= 1;
  assert.equal(await verify(parts[0] + "." + parts[1] + "." + sig.toString("base64url")), false);
  assert.equal(await verify(undefined), false);
  assert.equal(await verifyAccess(statsRequest(token), config, { now: NOW, fetcher: async () => { throw new Error("offline"); } }), false);
});

test("HTTP: ingest desactivado por defecto, límites, validación, idempotencia, no cache", async t => {
  const { db } = dbFixture(t);
  const worker = createWorker({ clock: () => NOW });
  const env = { ...envConfig, ANALYTICS: db, INGEST_ENABLED: "true", INGEST_IP_LIMIT: allow, INGEST_SERVICE_LIMIT: allow };
  const b = base();
  assert.equal((await worker.fetch(ingestRequest(b), { ...env, INGEST_ENABLED: "false" })).status, 503);
  assert.equal((await worker.fetch(ingestRequest(b), { ...env, INGEST_IP_LIMIT: deny })).status, 429);
  assert.equal((await worker.fetch(ingestRequest(b), { ...env, INGEST_SERVICE_LIMIT: deny })).status, 429);
  assert.equal((await worker.fetch(ingestRequest(b, { "Content-Type": "text/plain" }), env)).status, 415);
  assert.equal((await worker.fetch(ingestRequest(" ".repeat(32_769)), env)).status, 400);
  assert.equal((await worker.fetch(ingestRequest(b, { "Content-Length": "32769" }), env)).status, 413);
  assert.equal((await worker.fetch(ingestRequest({ ...b, text: "synthetic" }), env)).status, 400);
  assert.equal((await worker.fetch(ingestRequest(JSON.stringify(b).replace('"value":2','"value":999,"value":2')),env)).status,400);
  assert.equal((await worker.fetch(ingestRequest(JSON.stringify(b).replace('"value":2','"val\\u0075e":999,"value":2')),env)).status,400);
  const response = await worker.fetch(ingestRequest(b), env);
  assert.equal(response.status, 202);
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  assert.deepEqual(await response.json(), { accepted: true });
  assert.equal((await worker.fetch(ingestRequest(b), env)).status, 202);
  assert.equal((await worker.fetch(ingestRequest({ ...b, events: [{ ...b.events[0], value: 5 }] }), env)).status, 409);
});

test("HTTP: stats y todos los assets requieren JWT válido, sin identificadores ni caché", async t => {
  const { db } = dbFixture(t);
  await ingest(db, base(), NOW);
  let served = 0, githubCalls = 0;
  const worker = createWorker({ clock: () => NOW, fetcher: async url => {
    if (url.startsWith(ISSUER)) return certs();
    githubCalls++;
    assert.match(url, /^https:\/\/api\.github\.com\/repos\/yagues1\/duovra\/releases\?/);
    return Response.json([{ draft: false, assets: [{ id: 1, download_count: 7 }] }]);
  } });
  const env = { ...envConfig, ANALYTICS: db, STATS_LIMIT: allow, ASSET_LIMIT: allow,
    ASSETS: { fetch: async () => { served++; return new Response("synthetic", { headers: { "Content-Type": "text/html", "Cache-Control": "public, max-age=3600" } }); } } };
  for (const path of ["/", "/index.html", "/manifest.webmanifest", "/sw.js", "/assets/app.js"]) {
    assert.equal((await worker.fetch(statsRequest(undefined, path), env)).status, 403);
  }
  assert.equal(served, 0);
  assert.equal((await worker.fetch(statsRequest(), env)).status, 403);
  assert.equal(githubCalls, 0);
  const token = await jwt();
  const alternate=new Request("https://alternate.invalid/api/v1/stats?from="+DAY+"&to="+DAY,{headers:{...ip,"Cf-Access-Jwt-Assertion":token}});
  assert.equal((await worker.fetch(alternate,env)).status,403);
  assert.equal((await worker.fetch(statsRequest(token),{...env,ANALYTICS_ORIGIN:""})).status,503);
  assert.equal((await worker.fetch(statsRequest(token),{...env,ANALYTICS_ORIGIN:"https://preview.workers.dev"})).status,503);
  const res = await worker.fetch(statsRequest(token), env);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Cache-Control"), /no-store/);
  const data = await res.json();
  assert.equal(data.activeInstallations, 1);
  assert.deepEqual(data.activeSeries,[{day:DAY,value:1}]);
  assert.equal(data.githubDownloads, 7);
  assert.equal(data.retention.liveDays, 82);
  assert.equal(data.series[0].samples, 2);
  assert.deepEqual(data.series[0].counts,[0,0,0,0,2,0,0,0,0]);
  const hourlyResponse=await worker.fetch(statsRequest(token,"/api/v1/stats?from=2026-11-27&to="+DAY+"&hours=24"),env);
  assert.equal(hourlyResponse.status,200);
  const hourly=await hourlyResponse.json();
  assert.deepEqual(hourly.range,{from:"2026-11-27",to:DAY,hours:24,fromHour:13,toHour:12});
  assert.equal(hourly.series[0].hour,12);
  assert.doesNotMatch(JSON.stringify(data), /installation_id|batch_id|payload_hash|synthetic@example/);
  const asset = await worker.fetch(statsRequest(token, "/assets/app.js"), env);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get("Cache-Control"), /no-store/);
  assert.equal(asset.headers.get("Content-Type"), "text/html");
  assert.equal(served, 1);
  assert.equal((await worker.fetch(statsRequest(token), { ...env, STATS_LIMIT: deny })).status, 429);
});

test("GitHub: fallos no son cero, páginas incompletas y duplicados se rechazan", async () => {
  assert.deepEqual(await githubDownloads({ now: NOW, fetcher: async () => new Response("", { status: 429 }) }), { githubDownloads: null, githubObservedAt: null });
  assert.equal((await githubDownloads({ now: NOW, fetcher: async () => Response.json([]) })).githubDownloads, 0);
  assert.equal((await githubDownloads({ now: NOW, fetcher: async () => Response.json([{ assets: [{ id: 1, download_count: 3 }, { id: 1, download_count: 3 }] }]) })).githubDownloads, null);
});

test("Roles separados en workers.dev: ingestión pública aislada y panel privado sin ingestión", async t => {
  const { db } = dbFixture(t);
  let served = 0;
  const worker = createWorker({ clock: () => NOW, fetcher: async url => {
    if (url.startsWith(ISSUER)) return certs();
    return Response.json([]);
  } });
  const INGEST = "https://duovra-analytics-ingest.duovra.workers.dev", PANEL = "https://duovra-analytics.duovra.workers.dev";
  const assets = { fetch: async () => { served++; return new Response("synthetic", { headers: { "Content-Type": "text/html" } }); } };
  const ingestEnv = { ANALYTICS_ROLE: "ingest", ANALYTICS_ORIGIN: INGEST, ANALYTICS: db, INGEST_ENABLED: "true",
    INGEST_IP_LIMIT: allow, INGEST_SERVICE_LIMIT: allow, ASSETS: assets, STATS_LIMIT: allow, ASSET_LIMIT: allow, ...envConfig };
  ingestEnv.ANALYTICS_ORIGIN = INGEST;
  const panelEnv = { ...envConfig, ANALYTICS_ROLE: "dashboard", ANALYTICS_ORIGIN: PANEL, ANALYTICS: db, INGEST_ENABLED: "true",
    INGEST_IP_LIMIT: allow, INGEST_SERVICE_LIMIT: allow, STATS_LIMIT: allow, ASSET_LIMIT: allow, ASSETS: assets };
  const at = (origin, path, init = {}) => new Request(origin + path, { ...init, headers: { ...ip, ...(init.headers ?? {}) } });
  const post = (origin, body) => at(origin, "/api/v1/ingest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const token = await jwt();
  // Ingestión: acepta, deduplica y nunca expone estadísticas ni assets aunque haya JWT válido.
  const b = base();
  assert.equal((await worker.fetch(post(INGEST, b), ingestEnv)).status, 202);
  assert.equal((await worker.fetch(post(INGEST, b), ingestEnv)).status, 202);
  assert.equal((await worker.fetch(post(INGEST, b), { ...ingestEnv, INGEST_ENABLED: "false" })).status, 503);
  for (const path of ["/", "/index.html", "/sw.js", "/api/v1/stats?from=" + DAY + "&to=" + DAY, "/api/v1/other"]) {
    assert.equal((await worker.fetch(at(INGEST, path, { headers: { "Cf-Access-Jwt-Assertion": token } }), ingestEnv)).status, 404);
  }
  assert.equal(served, 0);
  // Panel: la ingestión no existe en su hostname, y todo lo demás exige JWT válido.
  assert.equal((await worker.fetch(post(PANEL, base()), panelEnv)).status, 404);
  assert.equal((await worker.fetch(at(PANEL, "/"), panelEnv)).status, 403);
  assert.equal((await worker.fetch(at(PANEL, "/api/v1/stats?from=" + DAY + "&to=" + DAY), panelEnv)).status, 403);
  assert.equal(served, 0);
  assert.equal((await worker.fetch(at(PANEL, "/", { headers: { "Cf-Access-Jwt-Assertion": token } }), panelEnv)).status, 200);
  const stats = await worker.fetch(at(PANEL, "/api/v1/stats?from=" + DAY + "&to=" + DAY, { headers: { "Cf-Access-Jwt-Assertion": token } }), panelEnv);
  assert.equal(stats.status, 200);
  assert.equal((await stats.json()).activeInstallations, 1);
  // Hostnames alternativos: URLs de versión/preview, el otro Worker o un origen distinto → 403.
  for (const other of ["https://abcd1234-duovra-analytics.duovra.workers.dev", INGEST, "https://synthetic.invalid"]) {
    assert.equal((await worker.fetch(at(other, "/", { headers: { "Cf-Access-Jwt-Assertion": token } }), panelEnv)).status, 403);
  }
  assert.equal((await worker.fetch(at(PANEL, "/api/v1/ingest", { method: "POST" }), ingestEnv)).status, 403);
  // workers.dev nunca en el modo combinado, ni roles desconocidos, ni pages.dev, ni hostnames no canónicos.
  assert.equal((await worker.fetch(at(PANEL, "/"), { ...panelEnv, ANALYTICS_ROLE: undefined })).status, 503);
  assert.equal((await worker.fetch(at(PANEL, "/"), { ...panelEnv, ANALYTICS_ROLE: "both" })).status, 503);
  assert.equal((await worker.fetch(at("https://x.pages.dev", "/"), { ...panelEnv, ANALYTICS_ORIGIN: "https://x.pages.dev" })).status, 503);
  assert.equal((await worker.fetch(at("https://a.b.c.workers.dev", "/"), { ...panelEnv, ANALYTICS_ORIGIN: "https://a.b.c.workers.dev" })).status, 503);
});
