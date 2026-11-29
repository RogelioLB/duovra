// Endpoints públicos que la build FIRMADA incrusta en tiempo de compilación (option_env! en Rust).
// No son secretos: el cliente solo hace POST a la ruta de ingestión. Ninguna credencial administrativa
// viaja en el binario. Las builds `--unsigned` (CI de PR y QA local) no llevan ninguno.
export const REPORT_ENDPOINT = 'https://duovra-bug-reports.duovra.workers.dev/report';

// Sin dominio propio, la ingestión vive en un Worker público dedicado (duovra-analytics-ingest),
// separado del panel privado (duovra-analytics). La build firmada solo lo incrusta cuando
// services/analytics/legal-basis.json declara cumplidos todos los requisitos generales
// (scripts/release/telemetry-regime.mjs, collectionReady); si no, Analytics queda inerte.
export const TELEMETRY_ENDPOINT = 'https://duovra-analytics-ingest.duovra.workers.dev/api/v1/ingest';

/** Único hostname workers.dev admitido para la ingestión: el Worker público separado del panel. */
export const INGEST_WORKERS_DEV_HOST = 'duovra-analytics-ingest.duovra.workers.dev';

/** Mismas reglas que `validated_endpoint` en src-tauri/src/telemetry.rs, más el origen de producción. */
export function telemetryEndpointProblem(raw) {
  if (!raw) return 'Falta el endpoint de producción de Analytics (scripts/release/production-endpoints.mjs)';
  let url;
  try { url = new URL(raw); } catch { return 'El endpoint de Analytics no es una URL'; }
  if (url.protocol !== 'https:') return 'El endpoint de Analytics debe usar HTTPS';
  if (url.username || url.password) return 'El endpoint de Analytics no puede llevar credenciales';
  if (url.search || url.hash || raw.includes('?') || raw.includes('#')) return 'El endpoint de Analytics no admite consulta ni fragmento';
  if (url.port) return 'El endpoint de Analytics usa el puerto HTTPS estándar';
  if (url.pathname !== '/api/v1/ingest') return 'La ruta del endpoint de Analytics debe ser /api/v1/ingest';
  // El Worker público de ingestión es el único hostname workers.dev válido: el del panel, las URLs de
  // versión y cualquier otro Worker se rechazan. Se analiza sin el sufijo para no confundir «.dev».
  const host = url.hostname === INGEST_WORKERS_DEV_HOST ? url.hostname.slice(0, -'.workers.dev'.length) : url.hostname;
  if (/(^|\.)(workers\.dev|pages\.dev|localhost|test|local)$/.test(host) || /^[\d.]+$/.test(host) || host.includes(':') || !host.includes('.'))
    return 'El endpoint de Analytics debe ser el Worker de ingestión de producción o un dominio propio (no otro workers.dev, pages.dev, loopback ni pruebas)';
  if (/(^|[.-])(staging|preview|dev|test|qa|sandbox)([.-]|$)/.test(host)) return 'El endpoint de Analytics no puede ser un entorno de pruebas';
  return null;
}
