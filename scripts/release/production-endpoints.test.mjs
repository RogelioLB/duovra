import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { REPORT_ENDPOINT, TELEMETRY_ENDPOINT, telemetryEndpointProblem } from './production-endpoints.mjs';

test('acepta solo un endpoint HTTPS de producción con la ruta de ingestión', () => {
  assert.equal(telemetryEndpointProblem('https://analytics.example.org/api/v1/ingest'), null);
  assert.equal(telemetryEndpointProblem('https://duovra-analytics-ingest.duovra.workers.dev/api/v1/ingest'), null);
  for (const bad of ['', 'http://analytics.example.org/api/v1/ingest', 'https://user:pw@analytics.example.org/api/v1/ingest',
    'https://analytics.example.org/api/v1/ingest?k=1', 'https://analytics.example.org/api/v1/stats', 'https://analytics.example.org:8443/api/v1/ingest',
    'https://duovra-analytics.duovra.workers.dev/api/v1/ingest', 'https://abcd1234-duovra-analytics-ingest.duovra.workers.dev/api/v1/ingest',
    'https://duovra-analytics-ingest.other.workers.dev/api/v1/ingest', 'https://duovra-analytics-ingest.duovra.workers.dev/api/v1/stats', 'https://x.pages.dev/api/v1/ingest', 'https://127.0.0.1/api/v1/ingest',
    'https://localhost/api/v1/ingest', 'https://staging.example.org/api/v1/ingest', 'https://analytics-dev.example.org/api/v1/ingest', 'no es una url'])
    assert.notEqual(telemetryEndpointProblem(bad), null, bad);
});
test('el endpoint configurado es válido o, mientras falte, bloquea la build firmada', () => {
  const problem = telemetryEndpointProblem(TELEMETRY_ENDPOINT);
  if (TELEMETRY_ENDPOINT) assert.equal(problem, null);
  else assert.match(problem, /Falta el endpoint/);
  const builder = readFileSync(new URL('./build-windows.mjs', import.meta.url), 'utf8');
  assert.match(builder, /telemetryEndpointProblem\(TELEMETRY_ENDPOINT\)/);
  assert.match(builder, /env\.STUDIO_TELEMETRY_ENDPOINT = TELEMETRY_ENDPOINT/);
  // El entorno heredado nunca decide los endpoints: el empaquetador los elimina antes de fijarlos.
  assert.match(builder, /STUDIO_REPORT_ENDPOINT\|STUDIO_TELEMETRY_ENDPOINT/);
});
test('el endpoint de reportes no cambia', () => {
  assert.equal(REPORT_ENDPOINT, 'https://duovra-bug-reports.duovra.workers.dev/report');
});
