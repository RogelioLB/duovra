import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { setLocale } from '../../i18n';
import type { Message, TimelineItem } from '../../lib/types';
import { useStore } from '../../state/store';
import { ActivityPanel } from './TurnInsights';

// SSR usa el snapshot inicial de Zustand; el fixture debe ser el snapshot leído por la vista.
vi.mock('../../state/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../state/store')>();
  const useStore = Object.assign((selector: (state: ReturnType<typeof actual.useStore.getState>) => unknown) => selector(actual.useStore.getState()), actual.useStore);
  return { ...actual, useStore };
});

const original = useStore.getState();
afterEach(() => { useStore.setState(original, true); setLocale('es'); });

function renderTurn(status: Message['status'], items: TimelineItem[] = []) {
  const turn = { id: 'm', conversationId: 'c', role: 'assistant', agent: 'codex', model: 'gpt-6-luna', status, items, createdAt: 1000, completedAt: 2000, seq: 1, content: '', error: status === 'failed' ? 'Fallo de prueba' : null } as Message;
  useStore.setState({ activeConversationId: 'c', messages: { c: [turn] }, runs: {} });
  return renderToStaticMarkup(<ActivityPanel />);
}

describe('información de turnos sin operaciones y fallos', () => {
  it('distingue respuesta normal y fallo sin atribuir una respuesta al turno fallido', () => {
    for (const locale of ['es', 'en'] as const) {
      setLocale(locale);
      const normal = renderTurn('done');
      expect(normal).toContain(locale === 'es' ? 'el agente solo respondió' : 'the agent only replied');
      const failed = renderTurn('failed');
      expect(failed).toContain(locale === 'es' ? 'No se registraron operaciones antes del fallo.' : 'No operations were recorded before the failure.');
      expect(failed).not.toContain(locale === 'es' ? 'el agente solo respondió' : 'the agent only replied');
      expect(failed).toContain(locale === 'es' ? 'Incidencias de operaciones' : 'Operation issues');
      expect(failed).toContain('Fallo de prueba');
      expect(failed).toContain('<dd>0</dd>');
    }
  });

  it('mantiene una incidencia de operación aunque el turno también haya fallado', () => {
    const html = renderTurn('failed', [{ id: 'op', kind: 'command', command: 'check', status: 'failed', exitCode: 1 }]);
    expect(html).toContain('Incidencias de operaciones</dt><dd>1</dd>');
    expect(html).not.toContain('No se registraron operaciones');
  });
});
