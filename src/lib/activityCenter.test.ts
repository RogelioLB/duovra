import { afterEach, describe, expect, it } from 'vitest';
import { activityCountLabel, centerRows, centerSummary, isActive, taskProgress, workerOutcome } from './activityCenter';
import { setLocale } from '../i18n';
import type { RunView } from './types';

const run = (conversationId: string, patch: Partial<RunView> = {}): RunView => ({
  runId: `r-${conversationId}`, conversationId, messageId: `m-${conversationId}`, agent: 'codex', model: 'gpt-6-luna',
  items: [], usage: null, approvals: [], startedAt: 1, ...patch,
});

afterEach(() => setLocale('es'));

describe('contadores de Actividad traducidos', () => {
  it('distingue conversación y mensaje para 0, 1 y varios en español e inglés', () => {
    const expected = {
      es: { queued: ['0 conversaciones en cola', '1 conversación en cola', '3 conversaciones en cola'], messages: ['0 mensajes pendientes', '1 mensaje pendiente', '3 mensajes pendientes'], attention: ['0 requieren atención', '1 requiere atención', '3 requieren atención'] },
      en: { queued: ['0 queued conversations', '1 queued conversation', '3 queued conversations'], messages: ['0 pending messages', '1 pending message', '3 pending messages'], attention: ['0 need attention', '1 needs attention', '3 need attention'] },
    };
    for (const locale of ['es', 'en'] as const) {
      setLocale(locale);
      for (const kind of ['queued', 'messages', 'attention'] as const) {
        expect([0, 1, 3].map((n) => activityCountLabel(kind, n))).toEqual(expected[locale][kind]);
      }
      expect(activityCountLabel('activity', 1)).toBe(locale === 'es' ? 'Actividad · 1 conversación con actividad' : 'Activity · 1 conversation with activity');
      expect(activityCountLabel('workers', 1)).toBe(locale === 'es' ? '1 subagente' : '1 subagent');
      expect(activityCountLabel('runningWorkers', 1)).toBe(locale === 'es' ? '1 subagente activo' : '1 active subagent');
      expect([0, 3].map((n) => activityCountLabel('activity', n))).toEqual(locale === 'es' ? ['Actividad · 0 conversaciones con actividad', 'Actividad · 3 conversaciones con actividad'] : ['Activity · 0 conversations with activity', 'Activity · 3 conversations with activity']);
      expect([0, 3].map((n) => activityCountLabel('workers', n))).toEqual(locale === 'es' ? ['0 subagentes', '3 subagentes'] : ['0 subagents', '3 subagents']);
      expect([0, 3].map((n) => activityCountLabel('runningWorkers', n))).toEqual(locale === 'es' ? ['0 subagentes activos', '3 subagentes activos'] : ['0 active subagents', '3 active subagents']);
      expect([0, 1, 3].map((n) => activityCountLabel('running', n))).toEqual(locale === 'es' ? ['0 en ejecución', '1 en ejecución', '3 en ejecución'] : ['0 running', '1 running', '3 running']);
    }
  });
});

describe('Activity Center', () => {
  it('una conversación con cinco mensajes en cola no cuenta como ejecución activa', () => {
    const rows = centerRows({}, {}, [{ conversationId: 'q', pending: 5, pauseReason: null }], []);
    expect(centerSummary(rows)).toEqual({ running: 0, attention: 0, queued: 1 });
    expect(rows[0].queued).toBe(5);
    expect(isActive(rows[0].status)).toBe(false);
  });

  it('cuenta permisos, ejecución y cola en conversaciones independientes', () => {
    const rows = centerRows({ a: run('a'), b: run('b', { approvals: [{ approvalId: 'p', info: {} as never }] }) },
      { c: 2 }, [{ conversationId: 'a', pending: 3, pauseReason: null }, { conversationId: 'd', pending: 5, pauseReason: null }], []);
    expect(centerSummary(rows)).toEqual({ running: 1, attention: 2, queued: 1 });
  });
  it('ordena lo que espera al usuario primero y distingue cada estado', () => {
    const rows = centerRows(
      {
        a: run('a'),
        b: run('b', { approvals: [{ approvalId: 'x', info: {} as never }] }),
        c: run('c', { stopping: true, agent: 'claude', resolvedModel: 'claude-haiku-5-5' }),
      },
      { d: 1 },
      [{ conversationId: 'e', pending: 2, pauseReason: 'cancelled' }, { conversationId: 'a', pending: 1, pauseReason: null }],
      [{ conversationId: 'f', messageId: 'mf', agent: 'claude', model: 'm', status: 'failed', endedAt: 5 },
        { conversationId: 'a', messageId: 'old', agent: 'codex', model: 'm', status: 'done', endedAt: 4 }],
    );
    expect(rows.map((r) => [r.conversationId, r.status])).toEqual([
      ['b', 'approval'], ['d', 'answer'], ['c', 'stopping'], ['a', 'working'], ['e', 'queued'], ['f', 'error'],
    ]);
    expect(rows.find((r) => r.conversationId === 'c')!.model).toBe('claude-haiku-5-5');
    expect(rows.find((r) => r.conversationId === 'a')!.queued).toBe(1);
    expect(rows.find((r) => r.conversationId === 'e')!.queuePaused).toBe(true);
    expect(rows.filter((r) => isActive(r.status)).length).toBe(4);
  });

  it('solo calcula progreso con una lista completa comunicada', () => {
    expect(taskProgress(undefined)).toBeNull();
    // TaskCreate/TaskUpdate no comunican el total: actividad indeterminada.
    expect(taskProgress([{ source: 'Claude Code · Task tools', tasks: [{ title: 'A', status: 'completed' }] }])).toBeNull();
    const p = taskProgress([
      { source: 'Codex · turn/plan/updated', tasks: [{ title: 'A', status: 'pending' }] },
      { source: 'Claude Code · TodoWrite', tasks: [
        { title: 'A', status: 'completed' }, { title: 'B', status: 'running', activeForm: 'Haciendo B' },
        { title: 'C', status: 'pending' }, { title: 'D', status: 'removed' },
      ] },
    ]);
    expect(p).toEqual({ done: 1, total: 3, running: 'Haciendo B', source: 'Claude Code · TodoWrite' });
    expect(taskProgress([{ source: 'Codex · turn/plan/updated', tasks: [] }])).toBeNull();
  });

  it('no da por terminado un subagente sin cierre comunicado', () => {
    expect(workerOutcome('running', true)).toBe('running');
    expect(workerOutcome('running', false)).toBe('unknown');
    expect(workerOutcome(undefined, false)).toBe('unknown');
    expect(workerOutcome('completed', false)).toBe('completed');
    expect(workerOutcome('cancelled', false)).toBe('cancelled');
    expect(workerOutcome('interrupted', true)).toBe('cancelled');
    expect(workerOutcome('failed', false)).toBe('failed');
  });
});
