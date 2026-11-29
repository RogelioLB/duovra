// Régimen jurídico de Analytics para la build firmada. Fuente: services/analytics/legal-basis.json.
// Solo las métricas con régimen `exempt`, `accredited: true` y evidencia pasan al régimen automático
// (variable de compilación STUDIO_TELEMETRY_AUTOMATIC); todas las demás siguen con consentimiento.
// Cualquier incoherencia bloquea la build firmada: nunca se degrada a una activación parcial silenciosa.
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
export const loadLegalBasis = () => JSON.parse(read('services/analytics/legal-basis.json'));

/** Constantes del cliente Rust, para que manifiesto y binario no puedan divergir. */
export function clientContract(source = read('src-tauri/src/telemetry.rs')) {
  const list = (name) => [...(new RegExp(`const ${name}: \\[&str; \\d+\\] = \\[([^\\]]*)\\]`).exec(source)?.[1] ?? '').matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  return { metrics: list('METRICS'), eligible: list('AUTOMATIC_ELIGIBLE'), noticeRevision: Number(/const NOTICE_REVISION: i64 = (\d+);/.exec(source)?.[1]) };
}

const SERVER = { github_downloads: ['server_public', 'no_terminal_access'], active_installations: ['server_derived', 'derived'] };
const CLIENT_REGIMES = ['consent', 'exempt_candidate', 'exempt'];

/** Métricas del cliente que la build firmada recopilará automáticamente. */
export function automaticMetrics(basis) {
  return basis.metrics.filter((m) => m.origin === 'client' && m.regime === 'exempt' && m.accredited === true).map((m) => m.metric);
}

/** Lista de problemas (vacía si el manifiesto es coherente y cualquier activación automática está acreditada). */
export function regimeProblems(basis, { contract = clientContract(), privacy = read('docs/privacy.md') } = {}) {
  const problems = [];
  const names = basis.metrics.map((m) => m.metric);
  if (basis.schema !== 1) problems.push('Esquema del manifiesto desconocido');
  if (names.length !== 15 || new Set(names).size !== 15) problems.push('El manifiesto debe declarar exactamente las 15 métricas, sin repetir');
  const expected = [...Object.keys(SERVER), ...contract.metrics];
  for (const name of expected) if (!names.includes(name)) problems.push(`Falta la métrica ${name}`);
  for (const name of names) if (!expected.includes(name)) problems.push(`Métrica desconocida ${name}`);
  if (contract.metrics.length !== 13) problems.push('El cliente debe declarar 13 métricas propias');
  for (const m of basis.metrics) {
    const server = SERVER[m.metric];
    if (server) {
      if (m.origin !== server[0] || m.regime !== server[1]) problems.push(`${m.metric}: origen o régimen incorrecto`);
      continue;
    }
    if (m.origin !== 'client' || !CLIENT_REGIMES.includes(m.regime)) problems.push(`${m.metric}: régimen desconocido`);
    if (['exempt_candidate', 'exempt'].includes(m.regime) && !contract.eligible.includes(m.metric))
      problems.push(`${m.metric}: no figura entre las métricas que pueden ser automáticas (AUTOMATIC_ELIGIBLE)`);
    if (m.regime === 'exempt' && (m.accredited !== true || typeof m.evidence !== 'string' || m.evidence.trim().length < 20))
      problems.push(`${m.metric}: régimen automático sin base jurídica acreditada y documentada`);
    if (m.regime !== 'exempt' && m.accredited === true) problems.push(`${m.metric}: acreditado sin régimen automático`);
  }
  const automatic = automaticMetrics(basis);
  if (automatic.length) {
    if (basis.controllerIdentified !== true) problems.push('Régimen automático sin responsable del tratamiento identificado');
    if (basis.processorAgreement !== true) problems.push('Régimen automático sin acuerdo de encargado (art. 28 RGPD) con Cloudflare');
    if (/\[PENDIENTE/.test(privacy)) problems.push('Régimen automático con la política de privacidad incompleta ([PENDIENTE])');
    if (basis.noticeRevision !== contract.noticeRevision) problems.push('La revisión del aviso del manifiesto no coincide con NOTICE_REVISION');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(basis.reviewedOn ?? '')) problems.push('Falta la fecha de revisión jurídica');
  }
  return problems;
}
