import { expect, it } from 'vitest';
import { asSection, SETTINGS_SECTIONS } from './store';

it('Ajustes tiene nueve bloques y se conservan', () => {
  expect(SETTINGS_SECTIONS).toEqual(['general', 'providers', 'models', 'agents', 'permissions', 'preview', 'usage', 'shortcuts', 'data']);
  for (const s of SETTINGS_SECTIONS) expect(asSection(s)).toBe(s);
});

it('las secciones anteriores llevan a su nuevo bloque', () => {
  expect(asSection('appearance')).toBe('general');
  expect(asSection('background')).toBe('general');
  expect(asSection('updates')).toBe('data');
  expect(asSection('accounts')).toBe('providers');
  expect(asSection('workflow')).toBe('agents');
  expect(asSection('conversations')).toBe('agents');
  expect(asSection('context')).toBe('models');
  expect(asSection('duo')).toBe('agents');
  expect(asSection('xyz')).toBe('general');
  expect(asSection(undefined)).toBe('general');
});
