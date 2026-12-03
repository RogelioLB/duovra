// Fixture aislado para las correcciones focalizadas de Fase 3. No se incluye en producción.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import '../../src/styles/globals.css';
import { ReportDialog } from '../../src/components/distribution/ReportDialog';
import VisualViewer from '../../src/components/visual/VisualViewer';
import LivePreview from '../../src/components/livepreview/LivePreview';
import { DuoCard } from '../../src/components/duo/DuoCard';
import { RightPanel } from '../../src/components/panel/RightPanel';
import { useStore } from '../../src/state/store';
import { useLivePreview } from '../../src/state/livePreview';
import { useDuo } from '../../src/state/duo';
import { distribution } from '../../src/lib/distribution';
import { installFixtureTransport } from '../../src/lib/tauriTransport';
import { setLocale } from '../../src/i18n';
import { duoCommand } from '../../src/dev/mockDuo';

let pendingReject: (error: Error) => void;
const calls: unknown[] = [];
installFixtureTransport((command, args) => {
  calls.push({ command, args });
  if (command === 'set_setting') return null;
  if (command === 'workspace_git_status') return { entries: [], branch: 'main' };
  if (command === 'live_preview_state') return useLivePreview.getState().live[String(args?.space)] ?? { space: args?.space, alive: false };
  if (command === 'live_preview_port_open') return true;
  if (command === 'live_preview_bounds') return null;
  if (command === 'live_preview_open') throw new Error('Fallo de navegación simulado');
  throw new Error('IPC no autorizado en fixture Fase 3: ' + command);
});
distribution.submitReport = async (report) => {
  calls.push({ command: 'submit_report_mock', report });
  return new Promise((_resolve, reject) => { pendingReject = reject; });
};
const root = createRoot(document.getElementById('root')!);
let generation = 0;
function ReportFixture({ unavailable = false }: { unavailable?: boolean }) {
  const [open, setOpen] = useState(true);
  return <><button id="report-origin" data-report-trigger onClick={() => setOpen(true)}>Report fixture</button>{open && <ReportDialog info={{ version: '1.0.16', platform: 'Windows (x86_64)', reportingEnabled: !unavailable, updaterEnabled: false }} onClose={() => setOpen(false)} />}</>;
}
const components = { report: ReportFixture, visual: VisualViewer, preview: LivePreview, duo: DuoCard, panel: RightPanel };
window.phase3 = {
  calls, store: useStore, lp: useLivePreview, useLP: useLivePreview, duo: useDuo, setLocale,
  duoFixture: () => (duoCommand('duo_list', {}) as unknown[])?.[0],
  rejectReport: () => pendingReject(new Error('Fallo de red simulado')),
  mount(name: keyof typeof components, props = {}) {
    const Component = components[name] as React.ComponentType<any>;
    flushSync(() => root.render(<React.Fragment key={++generation}><button id="background-before">Background before</button><main style={{ height: '85vh', overflow: 'auto', padding: 20 }}><Component {...props} /></main><button id="background-after">Background after</button></React.Fragment>));
  },
};
window.phase3.mount('report');
