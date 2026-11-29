// Recinto visual del aviso de consentimiento (QA, no forma parte del paquete). Monta la vista real
// con los estilos reales, sin backend: no hay Tauri, red, SQLite ni telemetría. Parámetros:
// ?lang=es|en&hue=<HueId>&contrast=high&failed=1&policy=1&kind=informative
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/styles/globals.css';
import { setLocale } from '../../../src/i18n';
import { asHue, hueVars } from '../../../src/lib/hues';
import { TelemetryNoticeView } from '../../../src/components/settings/TelemetryPrivacy';
import type { TelemetryStatus } from '../../../src/lib/telemetry';

const q = new URLSearchParams(location.search);
setLocale(q.get('lang') === 'en' ? 'en' : 'es');
const root = document.documentElement;
root.lang = q.get('lang') === 'en' ? 'en' : 'es';
for (const [k, v] of Object.entries(hueVars(asHue(q.get('hue'))))) root.style.setProperty(k, v);
if (q.get('contrast') === 'high') root.dataset.contrast = 'high';
const kind = q.get('kind') === 'informative' ? 'informative' : 'consent';
// Estado sintético del régimen mixto: métricas elegibles automáticas y el resto con consentimiento.
const status: TelemetryStatus = { decision: 'pending', available: true, service: 'configured', mode: kind === 'informative' ? 'hybrid' : 'consent',
  notice: 'pending', automatic: 'inactive', noticeRevision: 1,
  automaticMetrics: kind === 'informative' ? ['opens', 'new_installations', 'messages', 'session_seconds', 'startup_ms', 'models', 'features'] : [],
  consentMetrics: kind === 'informative' ? ['unexpected_closes', 'language', 'errors', 'failed_operations', 'ram_mib', 'cpu_percent']
    : ['opens', 'new_installations', 'messages', 'session_seconds', 'startup_ms', 'unexpected_closes', 'models', 'features', 'language', 'errors', 'failed_operations', 'ram_mib', 'cpu_percent'] };
const log: string[] = [];
(window as unknown as { __noticeLog: string[] }).__noticeLog = log;

function Stage() {
  const [open, setOpen] = useState(true);
  return <div style={{ height: '100vh', background: 'var(--bg-window)', color: 'var(--text-secondary)', padding: 24 }}>
    <p>Duovra</p>
    {open && <TelemetryNoticeView kind={kind} status={status} failed={q.get('failed') === '1'}
      onContinue={() => { log.push('continue'); setOpen(false); }}
      onAccept={() => { log.push('accept'); setOpen(false); }}
      onDismiss={() => { log.push('dismiss'); setOpen(false); }} />}
  </div>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><Stage /></StrictMode>);
