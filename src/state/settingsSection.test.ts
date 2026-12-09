import { expect, it } from 'vitest';
import { asSection, SETTINGS_SECTIONS } from './store';

it('Ajustes tiene cuatro secciones y se conservan', () => {
  expect(SETTINGS_SECTIONS).toEqual(['general', 'providers', 'workflow', 'data']);
  for (const s of SETTINGS_SECTIONS) expect(asSection(s)).toBe(s);
});

it('las secciones anteriores llevan a su nueva sección', () => {
  expect(asSection('appearance')).toBe('general');
  expect(asSection('updates')).toBe('general');
  expect(asSection('agents')).toBe('providers');
  expect(asSection('accounts')).toBe('providers');
  expect(asSection('usage')).toBe('providers');
  expect(asSection('conversations')).toBe('workflow');
  expect(asSection('context')).toBe('workflow');
  expect(asSection('duo')).toBe('providers');
  expect(asSection('xyz')).toBe('general');
  expect(asSection(undefined)).toBe('general');
});
