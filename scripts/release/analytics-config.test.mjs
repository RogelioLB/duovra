import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildConfig, buildSplitConfigs, configProblems, parseJsonc, splitProblems } from './analytics-config.mjs';

// Valores sintéticos de forma válida; ninguno corresponde a una cuenta real.
const good = { origin: 'https://analytics.example.org', team: 'example-team', aud: 'a'.repeat(64),
  email: 'owner@example.org', databaseId: '00000000-0000-4000-8000-000000000000' };

test('la plantilla conserva workers.dev desactivado, Access, D1, cron, limitadores y recepción cerrada', () => {
  const example = parseJsonc(readFileSync(new URL('../../services/analytics/wrangler.example.jsonc', import.meta.url), 'utf8'));
  const p = configProblems(example);
  // La plantilla solo carece de los valores reales (origen, Access y D1).
  assert.ok(p.every((x) => /ANALYTICS_ORIGIN|ACCESS_|D1:/.test(x)), p.join('\n'));
});
test('una configuración completa es válida y deja la recepción cerrada', () => {
  const config = buildConfig(good);
  assert.deepEqual(configProblems(config), []);
  assert.equal(config.vars.INGEST_ENABLED, 'false');
  assert.deepEqual(config.routes, [{ pattern: 'analytics.example.org', custom_domain: true }]);
  assert.equal(config.vars.ACCESS_ISSUER, 'https://example-team.cloudflareaccess.com');
});
test('rechaza orígenes inseguros, Access incompleto, varios correos y la D1 de reportes', () => {
  for (const [field, value, pattern] of [
    ['origin', 'https://x.workers.dev', /ANALYTICS_ORIGIN/], ['origin', 'http://analytics.example.org', /ANALYTICS_ORIGIN/],
    ['origin', 'https://analytics.example.org/', /ANALYTICS_ORIGIN/], ['origin', 'https://staging.example.org', /build firmada/],
    ['aud', 'abc', /ACCESS_AUDIENCE/], ['team', 'Bad_Team', /ACCESS_ISSUER/], ['email', 'a@example.org,b@example.org', /exactamente un correo/],
    ['databaseId', 'f1279f8f-8bc2-4e03-8a67-137808c3efc0', /reportes/], ['databaseId', 'REEMPLAZAR', /database_id/]]) {
    assert.ok(configProblems(buildConfig({ ...good, [field]: value })).some((p) => pattern.test(p)), `${field}=${value}`);
  }
  const open = buildConfig(good); open.vars.INGEST_ENABLED = 'true';
  assert.ok(configProblems(open).some((p) => /INGEST_ENABLED/.test(p)));
  const leaky = buildConfig(good); leaky.vars.GITHUB_TOKEN = 'x';
  assert.ok(configProblems(leaky).some((p) => /secreto/.test(p)));
});

const goodSplit = { subdomain: 'duovra', team: 'example-team', aud: 'b'.repeat(64),
  email: 'owner@example.org', databaseId: '00000000-0000-4000-8000-000000000001' };
test('modo separado: panel privado e ingestión pública aislados, misma D1 y recepción cerrada', () => {
  const { panel, ingest } = buildSplitConfigs(goodSplit);
  assert.deepEqual(splitProblems(panel, ingest), []);
  assert.equal(panel.vars.ANALYTICS_ORIGIN, 'https://duovra-analytics.duovra.workers.dev');
  assert.equal(ingest.vars.ANALYTICS_ORIGIN, 'https://duovra-analytics-ingest.duovra.workers.dev');
  assert.equal(ingest.vars.INGEST_ENABLED, 'false');
  assert.equal(ingest.assets, undefined);
  assert.equal(panel.preview_urls, false); assert.equal(ingest.preview_urls, false);
  assert.ok(!Object.keys(ingest.vars).some((k) => k.startsWith('ACCESS_')));
});
test('modo separado: rechaza URLs de versión, mezclar roles, abrir la recepción y la D1 de reportes', () => {
  const cases = [
    (p) => { p.panel.preview_urls = true; }, (p) => { p.ingest.preview_urls = undefined; },
    (p) => { p.panel.vars.ANALYTICS_ROLE = 'ingest'; }, (p) => { p.ingest.assets = p.panel.assets; },
    (p) => { p.ingest.vars.INGEST_ENABLED = 'true'; }, (p) => { p.ingest.vars.ACCESS_AUDIENCE = 'b'.repeat(64); },
    (p) => { p.panel.vars.INGEST_ENABLED = 'false'; }, (p) => { p.panel.d1_databases[0].database_id = 'f1279f8f-8bc2-4e03-8a67-137808c3efc0'; },
    (p) => { p.ingest.d1_databases[0].database_id = '00000000-0000-4000-8000-000000000002'; },
    (p) => { p.panel.vars.ANALYTICS_ORIGIN = 'https://abcd-duovra-analytics.duovra.workers.dev'; },
    (p) => { p.ingest.vars.ANALYTICS_ORIGIN = 'https://duovra-analytics-ingest.other.workers.dev'; },
    (p) => { p.panel.vars.ACCESS_EMAIL_ALLOWLIST = 'a@example.org,b@example.org'; },
    (p) => { p.panel.observability = { enabled: true }; }, (p) => { delete p.panel.triggers; },
    (p) => { p.ingest.ratelimits = p.panel.ratelimits; }];
  for (const [i, mutate] of cases.entries()) {
    const pair = buildSplitConfigs(goodSplit); mutate(pair);
    assert.ok(splitProblems(pair.panel, pair.ingest).length > 0, `caso ${i}`);
  }
});

test('modo separado con Google: sin Access ni secretos en vars, cliente OAuth válido', () => {
  const { panel, ingest } = buildSplitConfigs({ ...goodSplit, googleClientId: '123456789012-abcdefghijklmnop.apps.googleusercontent.com' });
  assert.deepEqual(splitProblems(panel, ingest), []);
  assert.equal(panel.vars.AUTH_MODE, 'google');
  assert.ok(!('ACCESS_AUDIENCE' in panel.vars) && !('GOOGLE_CLIENT_SECRET' in panel.vars) && !('SESSION_SECRET' in panel.vars));
  const bad = buildSplitConfigs({ ...goodSplit, googleClientId: 'no-es-un-cliente' });
  assert.ok(splitProblems(bad.panel, bad.ingest).some((p) => /GOOGLE_CLIENT_ID/.test(p)));
  const leaky = buildSplitConfigs({ ...goodSplit, googleClientId: '123456789012-abcdefghijklmnop.apps.googleusercontent.com' });
  leaky.panel.vars.GOOGLE_CLIENT_SECRET = 'x';
  assert.ok(splitProblems(leaky.panel, leaky.ingest).some((p) => /secreto/.test(p)));
});

test('modo separado: la apertura autorizada exige INGEST_ENABLED="true" y conserva el resto de reglas', () => {
  const { panel, ingest } = buildSplitConfigs(goodSplit);
  assert.ok(splitProblems(panel, ingest, { open: true }).some((p) => /INGEST_ENABLED/.test(p)));
  ingest.vars.INGEST_ENABLED = 'true';
  assert.deepEqual(splitProblems(panel, ingest, { open: true }), []);
  ingest.vars.INGEST_ENABLED = 'yes';
  assert.ok(splitProblems(panel, ingest, { open: true }).some((p) => /INGEST_ENABLED/.test(p)));
  ingest.vars.INGEST_ENABLED = 'true'; panel.observability = { enabled: true };
  assert.ok(splitProblems(panel, ingest, { open: true }).some((p) => /observabilidad/.test(p)));
});
