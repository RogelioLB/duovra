import { useEffect, useRef } from 'react';
import { useStore } from '../../state/store';
import { spaceOf } from '../../lib/worktrees';
import { operationKind } from '../../lib/turnActivity';
import { lpApi } from '../../lib/livePreview';

const SETTLE_MS = 700;

/** Ediciones completadas por ejecuciones en curso del espacio: `{conversación: número}`. */
function editSignature(space: string) {
  const s = useStore.getState();
  const out: Record<string, number> = {};
  for (const conversation of s.conversations) {
    if (spaceOf(conversation) !== space) continue;
    const run = s.runs[conversation.id];
    if (!run) continue;
    out[conversation.id + ':' + run.messageId] = run.items.filter((item) => item.status === 'completed' && operationKind(item) === 'edit').length;
  }
  return out;
}

/**
 * Auto-recarga (1.0.22): cuando un agente de este espacio completa una edición de archivos, la
 * página se recarga una vez tras una breve pausa (varias ediciones seguidas cuentan como una).
 */
export function useAutoReload(space: string, enabled: boolean) {
  const previous = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!enabled) return;
    previous.current = editSignature(space);
    let timer: number | undefined;
    const unsubscribe = useStore.subscribe(() => {
      const next = editSignature(space);
      const grew = Object.entries(next).some(([key, n]) => n > (previous.current[key] ?? 0));
      previous.current = next;
      if (!grew) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void lpApi.action(space, 'reload').catch(() => undefined), SETTLE_MS);
    });
    return () => { unsubscribe(); window.clearTimeout(timer); };
  }, [space, enabled]);
}
