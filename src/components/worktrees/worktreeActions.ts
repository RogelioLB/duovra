import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { api, errorText } from '../../lib/ipc';
import type { Integration, Worktree } from '../../lib/worktrees';
import { useStore } from '../../state/store';
import { promptDialog } from '../ui/Dialog';
import { tr } from '../../i18n';

export async function renameWorktreeFlow(worktree: Worktree) {
  const label = await promptDialog({ title: tr('Renombrar worktree'), body: tr('Solo cambia el nombre que ves en Duovra; la carpeta y la rama no cambian.'), confirmLabel: tr('Renombrar'), initial: worktree.label });
  if (!label) return;
  const state = useStore.getState();
  try {
    await api.worktreeRename(worktree.id, label);
    state.upsertWorktree({ ...worktree, label });
  } catch (err) {
    state.toast(errorText(err), 'error');
  }
}

export async function copyWorktreePath(worktree: Worktree) {
  await navigator.clipboard.writeText(worktree.path);
  useStore.getState().toast(tr('Ruta copiada'));
}

/** Vuelve a enlazar un worktree movido fuera de Duovra (`git worktree repair`). */
export async function repairWorktreeFlow(worktree: Worktree) {
  const picked = await openDialog({ directory: true, multiple: false, title: tr('Nueva ubicación de «{name}»', { name: worktree.label }) });
  if (!picked || Array.isArray(picked)) return;
  const state = useStore.getState();
  try {
    state.upsertWorktree(await api.worktreeRepair(worktree.id, picked));
    state.toast(tr('Worktree reparado'));
  } catch (err) {
    state.toast(errorText(err), 'error');
  }
}

export function integrationPrompt(worktree: Worktree, info: Integration): string {
  const source = info.source ?? worktree.branch ?? tr('(sin rama)');
  const target = info.target ?? tr('(la rama del directorio principal)');
  const files = info.files.length ? `\n  ${info.files.slice(0, 15).map((f) => `- ${f}`).join('\n  ')}` : '';
  const conflicts = !info.conflictsChecked ? tr('no se pudieron comprobar')
    : info.conflicts.length ? info.conflicts.slice(0, 15).join(', ') : tr('ninguno previsto');
  return [
    tr('Prepara la integración de los cambios del worktree «{label}» ({path}).', { label: worktree.label, path: worktree.path }),
    '',
    `- ${tr('Rama de origen')}: ${source}`,
    `- ${tr('Rama de destino')}: ${target}`,
    `- ${tr('Estado')}: ${tr('{ahead} commit(s) por delante y {behind} por detrás de la rama de destino.', { ahead: info.ahead, behind: info.behind })}`,
    `- ${tr('Cambios sin commit')}: ${tr('{changed} archivo(s) modificados y {untracked} sin seguimiento.', { changed: info.changed, untracked: info.untracked })}${files}`,
    `- ${tr('Conflictos conocidos')}: ${conflicts}`,
    '',
    tr('Revisa el estado y propón los pasos (commits pendientes, rebase o merge). Espera mi confirmación antes de ejecutar cualquier comando que cambie ramas o el historial, y no hagas push.'),
  ].join('\n');
}

/**
 * Prepara la instrucción de integración en una conversación del worktree. No ejecuta nada: el
 * usuario la revisa, elige el agente y la envía.
 */
export async function prepareIntegrationFlow(worktree: Worktree) {
  const startedIn = useStore.getState().activeConversationId;
  let info: Integration;
  try {
    info = await api.worktreeIntegration(worktree.id);
  } catch (err) {
    useStore.getState().toast(errorText(err), 'error');
    return;
  }
  // DUO-AUD-0036: el destino se decide con el estado posterior a cada espera y nunca se inyecta en
  // una conversación ajena al worktree. Si el usuario cambió de conversación entretanto, se respeta.
  const state = useStore.getState();
  if (state.activeConversationId !== startedIn) {
    state.toast(tr('Se canceló la preparación de la integración porque cambiaste de conversación.'), 'error');
    return;
  }
  const belongs = (id: string | null) => {
    const s = useStore.getState();
    const conv = s.conversations.find((c) => c.id === id);
    return !!conv && conv.projectId === worktree.projectId && conv.worktreeId === worktree.id ? conv : null;
  };
  const active = belongs(state.activeConversationId);
  let target = active && !state.runs[active.id] ? active.id : null;
  if (!target) {
    await state.newConversation(worktree.projectId, worktree.id);
    const created = useStore.getState().activeConversationId;
    target = created && created !== startedIn && belongs(created) && !useStore.getState().runs[created] ? created : null;
  }
  if (!target) {
    useStore.getState().toast(tr('No se pudo preparar la integración en una conversación de este worktree.'), 'error');
    return;
  }
  useStore.getState().injectDraft(target, integrationPrompt(worktree, info));
}
