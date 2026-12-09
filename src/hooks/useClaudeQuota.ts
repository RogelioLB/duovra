import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import { useQuota } from '../state/quota';
import { claudeWindows, summarize, type ClaudeSnapshot } from '../lib/quota';
import { tr } from '../i18n';

export function claudeProbeNote(status: string | null): string | null {
  // `validationRequired` (sistemas sin la sonda) y `busy` no son avisos: la lectura de los turnos se conserva.
  if (status === 'incompatible') return tr('Esta cuenta, plan o versión de Claude Code no admite la consulta de cuota.');
  if (status === 'unknown') return tr('Claude Code no devolvió ventanas de cuota. El uso restante es desconocido.');
  if (status === 'failed') return tr('La consulta falló. La última cuota válida puede estar desactualizada.');
  return null;
}

/**
 * Estado compartido de la cuota de Claude. Las lecturas las programa `state/quotaAuto.ts` (inicio,
 * fin de turno, foco y sondeo visible); `clock` solo mantiene al día el envejecimiento de la lectura.
 */
export function useClaudeQuota(clock = false) {
  const stored = useStore((s) => s.settings['quota.claude']) as Record<string, ClaudeSnapshot> | undefined;
  const active = useStore((s) => (s.settings['accounts.active.claude'] as string | null) || null);
  const switching = useStore((s) => !!s.accountChanges.claude);
  const query = useQuota((s) => s.claude);
  const refresh = useQuota((s) => s.refreshClaude);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!clock) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [clock]);
  const snapshot = switching ? undefined : stored?.[active ?? 'default'];
  const status = query.accountId === active ? query.status : null;
  const windows = claudeWindows(snapshot);
  return { snapshot, stored, active, windows, summary: summarize(windows, { now: Math.max(now, Date.now()), error: status === 'failed' || status === 'incompatible' || status === 'unknown', loading: query.accountId === active && query.loading }),
    refresh, loading: query.accountId === active && query.loading, note: claudeProbeNote(status) };
}
