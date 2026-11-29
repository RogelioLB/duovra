import { useEffect, useId, useRef, useState } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { ChartColumn, ChevronLeft, ExternalLink, EyeOff, ShieldCheck } from 'lucide-react';
import { tr } from '../../i18n';
import {
  acknowledgeTelemetryNotice, dismissTelemetryNoticeForSession, setTelemetryConsent, setTelemetryObjection,
  telemetryNoticeKind, useTelemetryNoticeVisible, useTelemetryStatus, type TelemetryMetric, type TelemetryStatus,
} from '../../lib/telemetry';
import { Card } from '../ui/Controls';

/** Copia pública de la política completa. La versión resumida va dentro de la aplicación. */
export const PRIVACY_POLICY_URL = 'https://github.com/yagues1/duovra/blob/main/docs/privacy.md';
const openPolicy = () => void openUrl(PRIVACY_POLICY_URL).catch(() => {});

export type TelemetryNoticeKind = 'consent' | 'informative';

const metricLabel = (metric: TelemetryMetric) => ({
  opens: tr('Aperturas'),
  new_installations: tr('Instalaciones nuevas'),
  messages: tr('Mensajes'),
  session_seconds: tr('Duración de las sesiones'),
  startup_ms: tr('Tiempo de arranque'),
  unexpected_closes: tr('Cierres inesperados'),
  models: tr('Familias de modelos'),
  features: tr('Funciones utilizadas'),
  language: tr('Idioma'),
  errors: tr('Errores internos'),
  failed_operations: tr('Operaciones fallidas'),
  ram_mib: tr('Memoria RAM'),
  cpu_percent: tr('Uso de CPU'),
})[metric];
const metricList = (metrics: TelemetryMetric[]) => metrics.map(metricLabel).join(', ');

/** Resumen de la política. En el régimen informativo distingue lo automático de lo que requiere consentimiento. */
function PolicyDetails({ kind, status }: { kind: TelemetryNoticeKind; status?: TelemetryStatus | null }) {
  if (kind === 'consent') return <>
    <p>{tr('Duovra envía estadísticas de uso, rendimiento y estabilidad para mejorar la aplicación. Aceptarlas es necesario para usar Duovra. No utiliza publicidad ni vende datos.')}</p>
    <p>{tr('Se incluyen contadores de aperturas, instalaciones, mensajes y funciones, familias de modelos, idioma, tiempos, consumo aproximado y códigos de fallos controlados. Las descargas públicas proceden de GitHub.')}</p>
    <p>{tr('Nunca se envían conversaciones, prompts, respuestas, código, archivos, rutas, proyectos, credenciales, identidad, ubicación ni comandos. Un identificador aleatorio de instalación permite contar instalaciones; es seudónimo, no anónimo.')}</p>
    <p>{tr('Los datos se reciben en Cloudflare (Workers y D1). Tu dirección IP interviene en la conexión, pero Duovra no la guarda en sus estadísticas.')}</p>
    <p>{tr('Los datos se conservan durante un máximo de 90 días, incluidas las copias de recuperación. Puedes retirar el consentimiento en cualquier momento desde Ajustes.')}</p>
  </>;
  const automatic = status?.automaticMetrics ?? [];
  const consent = status?.consentMetrics ?? [];
  return <>
    <p>{tr('Duovra recopila estadísticas agregadas de uso y rendimiento para mejorar la estabilidad, optimizar la aplicación y desarrollar nuevas funcionalidades. No utiliza publicidad ni vende datos.')}</p>
    {automatic.length > 0 && <p>{tr('Automáticas, tras este aviso: {list}.', { list: metricList(automatic) })}</p>}
    {consent.length > 0 && <p>{tr('Solo con tu consentimiento, desde Ajustes: {list}.', { list: metricList(consent) })}</p>}
    <p>{tr('Nunca se envían conversaciones, prompts, respuestas, código, archivos, rutas, proyectos, credenciales, identidad, ubicación ni comandos. Un identificador aleatorio de instalación permite contar instalaciones; es seudónimo, no anónimo.')}</p>
    <p>{tr('Los datos se reciben en Cloudflare (Workers y D1). Tu dirección IP interviene en la conexión, pero Duovra no la guarda en sus estadísticas.')}</p>
    <p>{tr('Los datos se conservan durante un máximo de 90 días y el identificador se renueva al menos cada 13 meses. Puedes oponerte en cualquier momento desde Ajustes, sin que se limite ninguna función.')}</p>
  </>;
}

const consentPoints = () => [
  { icon: ChartColumn, title: tr('Estadísticas de uso y rendimiento'), detail: tr('Recuentos agregados y un identificador aleatorio de instalación.') },
  { icon: EyeOff, title: tr('Sin acceder a tus conversaciones ni archivos'), detail: tr('Ni prompts, código, rutas, proyectos ni credenciales.') },
  { icon: ShieldCheck, title: tr('Solo para mejorar Duovra'), detail: tr('Sin publicidad ni venta de datos. Puedes retirar el consentimiento en Ajustes.') },
];
const informativePoints = () => [
  { icon: ChartColumn, title: tr('Estadísticas de uso y rendimiento'), detail: tr('Recuentos agregados con un identificador seudónimo de instalación, no anónimo.') },
  { icon: EyeOff, title: tr('Sin recopilar tus conversaciones ni archivos'), detail: tr('Ni prompts, código, rutas, proyectos ni credenciales.') },
  { icon: ShieldCheck, title: tr('Datos protegidos y utilizados para mejorar Duovra'), detail: tr('Solo para Duovra y durante 90 días como máximo. Puedes oponerte en Ajustes.') },
];

export interface TelemetryNoticeViewProps {
  /** `consent`: aceptación obligatoria con un único «Aceptar y continuar». `informative`: aviso con un único «Continuar». */
  kind?: TelemetryNoticeKind;
  status?: TelemetryStatus | null;
  busy?: boolean;
  failed?: boolean;
  onAccept: () => void;
  /** Aviso informativo: registra que la información se ha mostrado. No es consentimiento. */
  onContinue?: () => void;
  /** Solo en el aviso informativo: Escape o «Continuar» tras un fallo lo ocultan en esta sesión sin registrarlo. */
  onDismiss: () => void;
}

/**
 * Aviso de Analytics (presentación). Reglas que no dependen del estilo:
 * - Ninguna opción está preseleccionada: el foco inicial va al propio panel, no a un botón, así que
 *   pulsar Intro al aparecer no acepta nada ni da el aviso por leído.
 * - Aceptación obligatoria (decisión del responsable para 1.0.12): un único «Aceptar y continuar» de ancho
 *   completo; no hay opción de rechazo y Escape no cierra el aviso. Nada se envía antes de aceptar.
 * - Aviso informativo: un único «Continuar», que nunca se registra como consentimiento; Escape solo lo
 *   oculta en esta sesión.
 * - La política resumida se consulta dentro del aviso, sin conexión.
 */
export function TelemetryNoticeView({ kind = 'consent', status, busy = false, failed = false, onAccept, onContinue, onDismiss }: TelemetryNoticeViewProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const title = useId();
  const description = useId();
  const [policy, setPolicy] = useState(false);
  const informative = kind === 'informative';
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (!el.open) el.showModal();
    panel.current?.focus({ preventScroll: true });
    return () => { if (el.open) el.close(); };
  }, []);
  useEffect(() => { panel.current?.focus({ preventScroll: true }); }, [policy]);
  const points = informative ? informativePoints() : consentPoints();
  return <dialog ref={dialog} className="telemetry-notice" data-kind={kind} aria-labelledby={title} aria-describedby={description}
    onCancel={e => { e.preventDefault(); if (informative && !busy) onDismiss(); }}>
    <div ref={panel} tabIndex={-1} className="telemetry-notice-panel" data-view={policy ? 'policy' : 'summary'}>
      {policy ? <>
        <header className="telemetry-notice-policy-head">
          <button type="button" className="btn-icon" onClick={() => setPolicy(false)} aria-label={tr('Volver')}><ChevronLeft size={17} aria-hidden /></button>
          <h1 id={title}>{tr('Política de privacidad')}</h1>
        </header>
        <div id={description} className="telemetry-notice-policy"><PolicyDetails kind={kind} status={status} /></div>
        <button type="button" className="telemetry-notice-link" onClick={openPolicy}>
          {tr('Política de privacidad completa')}<ExternalLink size={12} aria-hidden />
        </button>
      </> : <>
        <div className="telemetry-notice-mark" aria-hidden><ChartColumn size={22} strokeWidth={1.9} /></div>
        <h1 id={title}>{tr('Ayúdanos a mejorar Duovra')}</h1>
        <p id={description} className="telemetry-notice-lead">{informative
          ? tr('Duovra recopila estadísticas de uso y rendimiento para mejorar la estabilidad, optimizar la aplicación y desarrollar nuevas funcionalidades.')
          : tr('Para usar Duovra es necesario aceptar el envío de estadísticas de uso y rendimiento, que nos ayudan a mejorar la aplicación.')}</p>
        <ul className="telemetry-notice-points">
          {points.map(({ icon: Icon, title: point, detail }) => <li key={point}>
            <span className="telemetry-notice-point-icon" aria-hidden><Icon size={15} strokeWidth={2} /></span>
            <span><strong>{point}</strong><span>{detail}</span></span>
          </li>)}
        </ul>
      </>}
      {failed && <p className="telemetry-notice-error" role="alert">{informative
        ? tr('No se pudo registrar el aviso. Puedes continuar; se mostrará de nuevo en el próximo inicio.')
        : tr('No se pudo guardar la aceptación. Vuelve a intentarlo.')}</p>}
      {informative
        ? <div className="telemetry-notice-actions" data-kind="informative">
          <button type="button" className="btn btn-primary telemetry-notice-accept telemetry-notice-continue" disabled={busy} onClick={failed ? onDismiss : onContinue}>{tr('Continuar')}</button>
        </div>
        : <div className="telemetry-notice-actions" data-kind="consent">
          <button type="button" className="btn btn-primary telemetry-notice-accept" disabled={busy} onClick={onAccept}>{tr('Aceptar y continuar')}</button>
        </div>}
      {!policy && <button type="button" className="telemetry-notice-link" onClick={() => setPolicy(true)}>{tr('Política de privacidad')}</button>}
    </div>
  </dialog>;
}

export function TelemetryNotice() {
  const visible = useTelemetryNoticeVisible();
  const status = useTelemetryStatus();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!visible) return null;
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try { await action(); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  };
  return <TelemetryNoticeView kind={telemetryNoticeKind(status)} status={status} busy={busy} failed={failed}
    onAccept={() => void run(() => setTelemetryConsent(true))}
    onContinue={() => void run(acknowledgeTelemetryNotice)} onDismiss={dismissTelemetryNoticeForSession} />;
}

function serviceLabel(status: TelemetryStatus | null) {
  if (!status?.available) return tr('Esta compilación no tiene el servicio de estadísticas activado.');
  if (status.service === 'unreachable') return tr('El servicio de estadísticas no responde ahora. Los datos esperan en el equipo y Duovra funciona con normalidad.');
  return tr('Servicio de estadísticas configurado.');
}

/** Ajustes → Privacidad: información completa y solo los controles que corresponden a cada régimen. */
export function TelemetryPrivacyCard() {
  const status = useTelemetryStatus();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setFailed(false);
    try { await action(); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  };
  const kind = telemetryNoticeKind(status);
  const consentEnabled = status?.decision === 'enabled' && status.available;
  // Sin servicio solo se puede retirar una participación anterior; no se registra un «no» ficticio.
  const canWithdraw = !!status && (status.decision === 'enabled' || (status.available && status.decision === 'pending'));
  const automatic = status?.automaticMetrics ?? [];
  const consent = status?.consentMetrics ?? [];
  const rows: [string, string][] = [
    [tr('Estado del servicio'), serviceLabel(status)],
    ...(kind === 'informative' ? [
      [tr('Estadísticas automáticas'), automatic.length ? metricList(automatic) : '—'] as [string, string],
      [tr('Con tu consentimiento'), consent.length ? metricList(consent) : '—'] as [string, string],
    ] : [[tr('Estadísticas recopiladas'), tr('Tras la aceptación inicial: {list}.', { list: metricList(consent) })] as [string, string]]),
    [tr('En el servidor'), tr('Instalaciones activas, a partir del identificador, y descargas públicas de GitHub, sin datos adicionales.')],
    [tr('Finalidad'), tr('Mejorar la estabilidad, optimizar la aplicación y desarrollar nuevas funcionalidades. Sin publicidad ni venta de datos.')],
    [tr('Conservación'), tr('90 días como máximo, incluidas las copias de recuperación.')],
    [tr('Identificadores'), tr('Un UUID aleatorio de instalación, seudónimo y no anónimo, sin datos del equipo ni huella digital. El de las estadísticas automáticas se renueva al menos cada 13 meses.')],
    [tr('Derechos'), tr('Acceso, rectificación, supresión, limitación, oposición y portabilidad, y reclamación ante la AEPD. Oponerte o retirar el consentimiento borra la cola y el identificador locales; no retira lo ya recibido.')],
    [tr('Contacto'), tr('El procedimiento de contacto y ejercicio de derechos figura en la política de privacidad.')],
  ];
  return <Card title={tr('Privacidad y estadísticas')}>
    <dl className="telemetry-privacy-facts">
      {rows.map(([term, detail]) => <div key={term}><dt>{term}</dt><dd>{detail}</dd></div>)}
    </dl>
    <button className="btn mt-3" type="button" onClick={openPolicy}>{tr('Política de privacidad completa')}</button>
    {kind === 'informative' && status?.available && <>
      <p className="mt-3 text-[13px]" role="status">{status.automatic === 'active' ? tr('Estadísticas automáticas activas')
        : status.automatic === 'objected' ? tr('Te has opuesto a las estadísticas automáticas')
        : tr('Las estadísticas automáticas empiezan cuando se muestra el aviso informativo')}</p>
      <div className="flex flex-wrap gap-2">
        {status.automatic === 'objected'
          ? <button className="btn" type="button" disabled={busy} onClick={() => void run(() => setTelemetryObjection(false))}>{tr('Retirar la oposición')}</button>
          : <button className="btn" type="button" disabled={busy} onClick={() => void run(() => setTelemetryObjection(true))}>{tr('Oponerme a las estadísticas automáticas')}</button>}
      </div>
    </>}
    {consent.length > 0 && <>
      <p className="mt-3 text-[13px]" role="status">{kind === 'informative'
        ? (consentEnabled ? tr('Estadísticas opcionales activadas') : tr('Estadísticas opcionales desactivadas'))
        : (consentEnabled ? tr('Estadísticas activadas') : tr('Estadísticas desactivadas'))}</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn" type="button" disabled={busy || !canWithdraw} onClick={() => void run(() => setTelemetryConsent(false))}>{tr('Retirar consentimiento')}</button>
        <button className="btn" type="button" disabled={busy || !status?.available || consentEnabled} onClick={() => void run(() => setTelemetryConsent(true))}>
          {kind === 'informative' ? tr('Permitir estadísticas opcionales') : tr('Permitir estadísticas')}
        </button>
      </div>
    </>}
    {failed && <p role="alert">{tr('No se pudo guardar la decisión. Vuelve a intentarlo.')}</p>}
  </Card>;
}
