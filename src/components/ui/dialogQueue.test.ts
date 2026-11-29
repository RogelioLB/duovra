import { describe, expect, it } from 'vitest';
import { confirmDialog, promptDialog, useDialog } from './Dialog';

// DUO-AUD-0046: dos solicitudes seguidas no dejan la primera pendiente para siempre.
describe('gestor de diálogos', () => {
  it('resuelve como cancelada la solicitud sustituida', async () => {
    const first = confirmDialog({ title: 'A', confirmLabel: 'Sí' });
    const second = promptDialog({ title: 'B', confirmLabel: 'Ok' });
    await expect(first).resolves.toBe(false);
    expect(useDialog.getState().req?.title).toBe('B');
    useDialog.getState().req?.resolve('valor');
    useDialog.getState().set(null);
    await expect(second).resolves.toBe('valor');
  });
});
