import { useSyncExternalStore } from 'react';
import { getLocale } from '../i18n';
import { invoke } from './tauriTransport';

export type TelemetryDecision = 'pending' | 'disabled' | 'enabled' | 'unavailable';
export type TelemetryMetric = 'opens' | 'new_installations' | 'messages' | 'session_seconds' | 'startup_ms' | 'unexpected_closes'
  | 'models' | 'features' | 'language' | 'errors' | 'failed_operations' | 'ram_mib' | 'cpu_percent';
/**
 * Estado que publica el backend. Distingue el servicio (no configurado, configurado, inaccesible), el
 * régimen de la build (consentimiento, automático o mixto), el aviso (pendiente, mostrado, no aplicable)
 * y el régimen automático (inactivo, activo, con oposición). `decision` es solo el consentimiento: el
 * aviso informativo nunca lo modifica.
 */
export type TelemetryStatus = {
  decision: TelemetryDecision;
  available: boolean;
  service: 'unconfigured' | 'configured' | 'unreachable';
  mode: 'consent' | 'automatic' | 'hybrid';
  notice: 'not_applicable' | 'pending' | 'shown';
  automatic: 'inactive' | 'active' | 'objected';
  automaticMetrics: TelemetryMetric[];
  consentMetrics: TelemetryMetric[];
  noticeRevision: number;
};
export type TelemetryFeature = 'chat' | 'projects' | 'context' | 'activity' | 'workbench' | 'live_preview' | 'settings' | 'plans' | 'questions' | 'worktrees' | 'backup' | 'restore' | 'export';
/** Las 13 métricas que se originan en el equipo (las otras dos del catálogo se calculan en el servidor). */
export const TELEMETRY_METRICS: TelemetryMetric[] = ['opens', 'new_installations', 'messages', 'session_seconds', 'startup_ms',
  'unexpected_closes', 'models', 'features', 'language', 'errors', 'failed_operations', 'ram_mib', 'cpu_percent'];
const unavailable: TelemetryStatus = { decision: 'unavailable', available: false, service: 'unconfigured', mode: 'consent',
  notice: 'not_applicable', automatic: 'inactive', automaticMetrics: [], consentMetrics: TELEMETRY_METRICS, noticeRevision: 0 };
let status: TelemetryStatus | null = null;
let initializing: Promise<void> | undefined;
let readySent = false;
let lastLocale: 'es' | 'en' | undefined;
let allowedEnvironment = false;
let consentEpoch = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const getStatus = () => status;
function update(next: TelemetryStatus) { status = next; listeners.forEach(fn => fn()); }

export function useTelemetryStatus() {
  return useSyncExternalStore(subscribe, getStatus, getStatus);
}

/**
 * El aviso aparece una sola vez por perfil local y solo con Analytics configurado:
 * - Régimen de consentimiento: hasta que haya una decisión explícita (aceptar o rechazar).
 * - Régimen automático o mixto: hasta cerrar con «Continuar» el aviso informativo vigente; queda
 *   registrado en el backend (`telemetry-v1.sqlite3`, tabla `automatic`) como información recibida,
 *   nunca como consentimiento, y solo reaparece si cambia su revisión por un cambio material.
 * Escape o un fallo al guardar solo lo ocultan en esta sesión, sin recopilar nada.
 */
export function shouldShowTelemetryNotice(current: (Pick<TelemetryStatus, 'decision' | 'available'> & Partial<TelemetryStatus>) | null, dismissed: boolean): boolean {
  if (!current || !current.available || dismissed) return false;
  // Sin campos de régimen (backend anterior): régimen de consentimiento, pendiente solo sin decisión.
  return (current.notice ?? (current.decision === 'pending' ? 'pending' : 'shown')) === 'pending';
}
/** Informativo cuando la build tiene métricas automáticas; en otro caso es una solicitud de consentimiento. */
export function telemetryNoticeKind(current: TelemetryStatus | null): 'informative' | 'consent' {
  return current && current.mode !== 'consent' ? 'informative' : 'consent';
}
/** Algún régimen está registrando: consentimiento otorgado o régimen automático activo. */
export function telemetryCollecting(current: TelemetryStatus | null): boolean {
  return !!current && current.available && (current.decision === 'enabled' || current.automatic === 'active');
}
let noticeDismissed = false;
const getNoticeVisible = () => shouldShowTelemetryNotice(status, noticeDismissed);
export function useTelemetryNoticeVisible() {
  return useSyncExternalStore(subscribe, getNoticeVisible, getNoticeVisible);
}
/** Solo para pruebas. */
export const __statusForTest = () => status;
export function dismissTelemetryNoticeForSession() {
  if (noticeDismissed) return;
  noticeDismissed = true;
  listeners.forEach(fn => fn());
}

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): value is T => allowed.includes(value as T);
const metricList = (value: unknown): TelemetryMetric[] | null =>
  Array.isArray(value) && value.every(m => oneOf(m, TELEMETRY_METRICS)) ? value as TelemetryMetric[] : null;
/**
 * Valida y completa el estado del backend. Los campos del régimen son opcionales para admitir un
 * backend anterior: sin ellos se trata como régimen de consentimiento, en el que el aviso está
 * pendiente solo si no hay decisión. Un valor desconocido invalida todo el estado (no disponible).
 */
export function normalizeTelemetryStatus(v: unknown): TelemetryStatus | null {
  if (!v || typeof v !== 'object') return null;
  const s = v as Record<string, unknown>;
  if (typeof s.available !== 'boolean' || !oneOf(s.decision, ['pending', 'disabled', 'enabled', 'unavailable'] as const)) return null;
  const decision = s.decision, available = s.available;
  const mode = s.mode ?? 'consent';
  const service = s.service ?? (available ? 'configured' : 'unconfigured');
  const notice = s.notice ?? (available && decision === 'pending' ? 'pending' : available ? 'shown' : 'not_applicable');
  const automatic = s.automatic ?? 'inactive';
  const automaticMetrics = s.automaticMetrics === undefined ? [] : metricList(s.automaticMetrics);
  const consentMetrics = s.consentMetrics === undefined ? TELEMETRY_METRICS : metricList(s.consentMetrics);
  if (!oneOf(mode, ['consent', 'automatic', 'hybrid'] as const) || !oneOf(service, ['unconfigured', 'configured', 'unreachable'] as const)
    || !oneOf(notice, ['not_applicable', 'pending', 'shown'] as const) || !oneOf(automatic, ['inactive', 'active', 'objected'] as const)
    || !automaticMetrics || !consentMetrics) return null;
  return { decision, available, service, mode, notice, automatic, automaticMetrics, consentMetrics,
    noticeRevision: typeof s.noticeRevision === 'number' ? s.noticeRevision : 0 };
}

async function announceReady(current: TelemetryStatus, startupMs: number | null) {
  if (!allowedEnvironment || !telemetryCollecting(current) || readySent) return;
  try {
    const locale = getLocale();
    await invoke('telemetry_ready', { locale, startupMs });
    lastLocale = locale;
    readySent = true;
  } catch { readySent = false; }
}

// Se llama exclusivamente después de la hidratación del perfil principal.
export function initTelemetry(qaMode?: 'native' | 'fixture' | null): Promise<void> {
  if (initializing) return initializing;
  allowedEnvironment = !qaMode && !import.meta.env.DEV && import.meta.env.VITE_DUOVRA_QA !== '1'
    && '__TAURI_INTERNALS__' in window && !('__DUOVRA_ISOLATED_QA__' in window);
  if (!allowedEnvironment) { update(unavailable); return Promise.resolve(); }
  initializing = (async () => {
    try {
      const next = normalizeTelemetryStatus(await invoke<unknown>('telemetry_status')) ?? unavailable;
      // Reloj monotónico desde el inicio del documento WebView, no del proceso ni del SO.
      await announceReady(next, Math.min(600000, Math.round(performance.now())));
      update(next);
    } catch { update(unavailable); }
  })();
  return initializing;
}

/**
 * Cambia un régimen y vuelve a anunciar la sesión si sigue habiendo alguno activo. `retires` indica que
 * el cambio retira una participación (revocar u oponerse): las operaciones en curso no se atribuyen.
 */
async function change(command: string, args: Record<string, boolean>, retires: boolean): Promise<void> {
  if (!allowedEnvironment) return;
  consentEpoch++;
  if (retires) readySent = false;
  let raw: unknown;
  try { raw = await invoke<unknown>(command, args); }
  catch (error) {
    readySent = false;
    try { update(normalizeTelemetryStatus(await invoke<unknown>('telemetry_status')) ?? unavailable); }
    catch { update(unavailable); }
    throw error;
  }
  const next = normalizeTelemetryStatus(raw);
  if (!next) throw new Error('Invalid telemetry status');
  readySent = false;
  await announceReady(next, null);
  update(next);
}

export function setTelemetryConsent(enabled: boolean): Promise<void> {
  return change('telemetry_set_consent', { enabled }, !enabled);
}
/** «Continuar» del aviso informativo: registra que la información se ha mostrado. No es consentimiento. */
export function acknowledgeTelemetryNotice(): Promise<void> {
  return change('telemetry_acknowledge_notice', {}, false);
}
/** Oposición al régimen automático (RGPD art. 21) o su retirada. */
export function setTelemetryObjection(objected: boolean): Promise<void> {
  return change('telemetry_set_objection', { objected }, objected);
}

export function recordTelemetryFeature(feature: TelemetryFeature) {
  record({ kind: 'feature', feature });
}

type TelemetryOperation = 'send' | 'queue' | 'backup' | 'restore' | 'worktree' | 'preview' | 'update' | 'export' | 'other';
type UsageEvent = { kind: 'feature'; feature: TelemetryFeature } | { kind: 'language'; locale: 'es' | 'en' } | { kind: 'failed_operation'; operation: TelemetryOperation } | { kind: 'message' } | { kind: 'error'; error: 'internal' };
// El backend descarta las métricas que el régimen vigente no ampara; aquí solo se evita el IPC inútil.
function record(event: UsageEvent) {
  if (!allowedEnvironment || !readySent || !telemetryCollecting(status)) return;
  void invoke('telemetry_record', { event }).catch(() => {});
}
function participation(): number | null {
  return allowedEnvironment && readySent && telemetryCollecting(status) ? consentEpoch : null;
}
export function recordTelemetryLanguage(locale: 'es' | 'en') {
  if (!readySent || locale === lastLocale) return;
  lastLocale = locale;
  record({ kind: 'language', locale });
}
export function recordTelemetryInternalError() { record({ kind: 'error', error: 'internal' }); }
// Solo etiquetas predefinidas; ni argumentos ni resultados de la operación salen del equipo.
export async function trackOperation<T>(promise: Promise<T>, feature?: TelemetryFeature, operation?: TelemetryOperation, completed: (result: T) => boolean = result => result !== null): Promise<T> {
  const epoch=participation();
  try {
    const result = await promise;
    if (epoch!==null && epoch===participation() && feature && completed(result)) recordTelemetryFeature(feature);
    return result;
  } catch (error) {
    if (epoch!==null && epoch===participation() && operation) record({ kind: 'failed_operation', operation });
    throw error;
  }
}
export async function trackSteer<T extends 'confirmed' | 'uncertain'>(promise: Promise<T>): Promise<T> {
  const epoch=participation();
  const result = await trackOperation(promise, undefined, 'send');
  if (result === 'confirmed' && epoch!==null && epoch===participation()) record({ kind: 'message' });
  return result;
}
