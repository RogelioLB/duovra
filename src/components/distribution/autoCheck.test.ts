import { describe, expect, it } from 'vitest';
import { automaticCheckAllowed } from './Distribution';

// DUO-AUD-0040: sin ajustes hidratados no hay comprobación automática.
describe('automaticCheckAllowed', () => {
  it('bloquea antes de hidratar y tras un error de arranque', () => {
    expect(automaticCheckAllowed({ ready: false, bootError: null, settings: {} })).toBe(false);
    expect(automaticCheckAllowed({ ready: true, bootError: 'SQLite', settings: {} })).toBe(false);
  });
  it('respeta la preferencia hidratada', () => {
    expect(automaticCheckAllowed({ ready: true, bootError: null, settings: { 'updates.autoCheck': false } })).toBe(false);
    expect(automaticCheckAllowed({ ready: true, bootError: null, settings: {} })).toBe(true);
    expect(automaticCheckAllowed({ ready: true, bootError: null, settings: { 'updates.autoCheck': true } })).toBe(true);
  });
});
