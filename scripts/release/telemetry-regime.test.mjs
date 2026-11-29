import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { automaticMetrics, clientContract, loadLegalBasis, regimeProblems } from './telemetry-regime.mjs';

const basis = loadLegalBasis();
const contract = clientContract();
const complete = 'Política completa sin marcadores';
const clone = () => structuredClone(basis);
const accredit = (b, names) => {
  for (const m of b.metrics) if (names.includes(m.metric)) Object.assign(m, { regime: 'exempt', accredited: true, evidence: 'Informe jurídico interno de referencia sintético' });
  Object.assign(b, { controllerIdentified: true, processorAgreement: true });
  return b;
};

test('el manifiesto actual es coherente y no activa nada automáticamente', () => {
  assert.deepEqual(regimeProblems(basis), []);
  assert.deepEqual(automaticMetrics(basis), [], 'sin base jurídica acreditada todo sigue con consentimiento');
  assert.equal(basis.metrics.length, 15);
});
test('conserva las 15 métricas y las alinea con el cliente Rust', () => {
  assert.equal(contract.metrics.length, 13);
  assert.equal(contract.eligible.length, 7);
  assert.equal(contract.noticeRevision, basis.noticeRevision);
  const b = clone(); b.metrics.pop();
  assert.ok(regimeProblems(b).some((p) => /exactamente las 15/.test(p)));
});
test('una métrica no elegible nunca puede pasar a automática', () => {
  for (const name of ['language', 'ram_mib', 'cpu_percent', 'errors', 'failed_operations', 'unexpected_closes']) {
    const problems = regimeProblems(accredit(clone(), [name]), { contract, privacy: complete });
    assert.ok(problems.some((p) => p.includes(name) && /AUTOMATIC_ELIGIBLE/.test(p)), name);
  }
});
test('sin acreditación, responsable, encargado y política completa la activación queda bloqueada', () => {
  const unaccredited = clone();
  unaccredited.metrics.find((m) => m.metric === 'opens').regime = 'exempt';
  assert.ok(regimeProblems(unaccredited, { contract, privacy: complete }).some((p) => /sin base jurídica acreditada/.test(p)));
  const b = accredit(clone(), ['opens']);
  assert.ok(regimeProblems(b, { contract, privacy: 'x [PENDIENTE: correo] x' }).some((p) => /política de privacidad incompleta/.test(p)));
  b.controllerIdentified = false;
  assert.ok(regimeProblems(b, { contract, privacy: complete }).some((p) => /responsable/.test(p)));
  b.controllerIdentified = true; b.processorAgreement = false;
  assert.ok(regimeProblems(b, { contract, privacy: complete }).some((p) => /art\. 28/.test(p)));
  b.processorAgreement = true; b.noticeRevision = 2;
  assert.ok(regimeProblems(b, { contract, privacy: complete }).some((p) => /NOTICE_REVISION/.test(p)));
});
test('con todo acreditado solo pasan a automáticas las métricas acreditadas', () => {
  const b = accredit(clone(), ['opens', 'features']);
  assert.deepEqual(regimeProblems(b, { contract, privacy: complete }), []);
  assert.deepEqual(automaticMetrics(b), ['opens', 'features']);
});
test('el empaquetador fija el régimen solo en la build firmada y descarta el heredado', () => {
  const builder = readFileSync(new URL('./build-windows.mjs', import.meta.url), 'utf8');
  assert.match(builder, /regimeProblems\(legalBasis\)/);
  assert.match(builder, /env\.STUDIO_TELEMETRY_AUTOMATIC = automaticMetrics\(legalBasis\)\.join\(','\)/);
  assert.match(builder, /STUDIO_TELEMETRY_ENDPOINT\|STUDIO_TELEMETRY_AUTOMATIC/);
});
