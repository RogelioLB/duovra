import { getCurrentWindow } from '@tauri-apps/api/window';
import { tr } from '../i18n';
import { errorText } from '../lib/ipc';
import { createWindowCloseGuard } from '../lib/windowClose';
import { confirmBackgroundNavigation } from './backgroundNavigation';
import { useStore } from './store';

export const reportCloseError = (error: unknown) => useStore.getState().toast(errorText(error), 'error');
export const handleWindowClose = createWindowCloseGuard({
  confirm: () => confirmBackgroundNavigation(tr('Cerrar Duovra')) ?? true,
  flush: () => useStore.getState().flushDrafts(),
  report: reportCloseError,
});

// El botón propio sigue protegido aunque falle el registro del listener nativo.
export async function requestWindowClose() {
  let prevented = false;
  await handleWindowClose({ preventDefault: () => { prevented = true; } });
  if (!prevented) await getCurrentWindow().destroy().catch(reportCloseError);
}
