import { describe, expect, it } from 'vitest';
import {
  duoLimits, duoModality, isTerminal, phaseOfNote, preferredEffort, preferredModel, resolveRole, shortModel, stages,
  type DuoPhase, type DuoRun, type DuoView,
} from './duo';
import { centerRows } from './activityCenter';
import type { ModelInfo, RunView } from './types';

const m = (id: string, label: string, extra: Partial<ModelInfo> = {}): ModelInfo => ({ id, label, efforts: ['low', 'medium', 'high'], ...extra });

// Catálogos con la forma real que publican las CLIs instaladas (Claude Code 2.1.325 y codex-cli 0.172.0).
const CLAUDE = [m('default', 'Default (recommended)', { isDefault: true }), m('opus', 'Opus 5.5'), m('sonnet', 'Sonnet 5.5'), m('haiku', 'Haiku 5.5'), m('claude-opus-4-8', 'Opus 4.8')];
const CODEX = [
  m('gpt-6.2-sol', 'GPT-6.2-Sol', { isDefault: true, defaultEffort: 'medium', efforts: ['low', 'medium', 'high', 'xhigh'] }),
  m('gpt-6.2-astra', 'GPT-6.2-Astra'), m('gpt-6.1-sol', 'GPT-6.1-Sol'), m('gpt-6-luna', 'GPT-6-Luna'),
];

describe('modelos preferidos', () => {
  it('Opus para pensar y revisar, Sol para construir, sin fijar versiones', () => {
    expect(preferredModel('architect', CLAUDE)?.id).toBe('opus');
    expect(preferredModel('reviewer', CLAUDE)?.id).toBe('opus');
    expect(preferredModel('builder', CODEX)?.id).toBe('gpt-6.2-sol');
    // Si el predeterminado no es Sol, el primero de la familia en el orden del proveedor.
    const other = [m('gpt-7-terra', 'GPT-7 Terra', { isDefault: true }), m('gpt-7-sol', 'GPT-7-Sol'), m('gpt-6-sol', 'GPT-6-Sol')];
    expect(preferredModel('builder', other)?.id).toBe('gpt-7-sol');
    // «Solar» o «console» no cuentan como Sol.
    expect(preferredModel('builder', [m('solar-1', 'Solar'), m('console', 'Console')])).toBeNull();
  });

  it('esfuerzo alto si existe; si no, el predeterminado del modelo', () => {
    expect(preferredEffort('architect', CLAUDE[1])).toBe('high');
    expect(preferredEffort('builder', CODEX[0])).toBe('medium');
    expect(preferredEffort('architect', m('x', 'X', { efforts: [] }))).toBeNull();
  });

  it('sin el preferido no sustituye en silencio', () => {
    const r = resolveRole('builder', [m('gpt-6-luna', 'GPT-6-Luna')], {});
    expect(r.status).toBe('unavailable');
    if (r.status === 'unavailable') {
      expect(r.reason).toContain('Sol');
      expect(r.alternatives.map((x) => x.id)).toEqual(['gpt-6-luna']);
    }
    // Solo el alternativo que el usuario autorizó, y avisando.
    const ok = resolveRole('builder', [m('gpt-6-luna', 'GPT-6-Luna')], { 'duo.fallback': { builder: { model: 'gpt-6-luna', effort: null } } });
    expect(ok.status === 'ok' && ok.source === 'fallback' && ok.model.id === 'gpt-6-luna' && !!ok.note).toBe(true);
    // Un modelo elegido que desaparece del catálogo tampoco se cambia por otro.
    const gone = resolveRole('architect', CLAUDE, { 'duo.architect': { model: 'claude-opus-9', effort: 'high' } });
    expect(gone.status).toBe('unavailable');
    expect(resolveRole('architect', null, {}).status).toBe('loading');
  });

  it('respeta la elección y ajusta un esfuerzo que el modelo no admite', () => {
    const r = resolveRole('architect', CLAUDE, { 'duo.architect': { model: 'sonnet', effort: 'ultra' } });
    expect(r.status === 'ok' && r.model.id === 'sonnet' && r.effort === 'high' && r.source === 'setting').toBe(true);
  });

  it('nombres cortos para el compositor', () => {
    expect(shortModel(CLAUDE[1])).toBe('Opus');
    expect(shortModel(CODEX[0])).toBe('Sol');
    expect(shortModel(m('x-model-long-name-123', 'Modelo con un nombre larguísimo'))).toMatch(/…$/);
  });
});

describe('ajustes', () => {
  it('valores predeterminados y límites saneados', () => {
    expect(duoModality({})).toBe('verified');
    expect(duoModality({ 'duo.modality': 'otro' })).toBe('verified');
    expect(duoLimits({})).toEqual({ approval: 'manual', maxCycles: 3, maxMinutes: null, maxRetries: 1, tokenBudget: null });
    expect(duoLimits({ 'duo.maxCycles': 99, 'duo.maxMinutes': 2, 'duo.tokenBudget': 5, 'duo.approval': 'auto' }))
      .toEqual({ approval: 'auto', maxCycles: 3, maxMinutes: 60, maxRetries: 1, tokenBudget: null });
  });
});

function run(over: Partial<DuoRun> = {}): DuoRun {
  return {
    id: 'd1', conversationId: 'c1', projectId: 'p1', worktreeId: null, root: 'C:/p', modality: 'verified', state: 'building',
    config: { architect: { model: 'opus', effort: 'high' }, builder: { model: 'gpt-6.2-sol', effort: null }, reviewer: { model: 'opus', effort: 'high' }, approval: 'manual', maxCycles: 3, maxMinutes: 60, maxRetries: 1, tokenBudget: null },
    request: 'x', anchorMessageId: 'u1', plan: null, planVersion: 1, planWarnings: [], approval: null, instructions: [], cycles: 0, retries: 0,
    currentPhase: 'f2', resume: null, detail: null, pauseRequested: false, limitReached: null, baseline: null, summary: null, revision: 3,
    createdAt: 0, updatedAt: 0, deadline: null, finishedAt: null, ...over,
  };
}
const phase = (id: string, kind: DuoPhase['kind'], status: DuoPhase['status'], cycle = 0): DuoPhase => ({
  id, duoId: 'd1', seq: 1, kind, cycle, attempt: 0, agent: kind === 'build' || kind === 'fix' ? 'codex' : 'claude', model: 'm', effort: null,
  status, runId: null, userMessageId: null, messageId: null, contract: null, problems: [], warnings: [], evidence: null, instructions: [], error: null, startedAt: 0, finishedAt: null,
});

describe('progreso', () => {
  it('etapas reales sin porcentajes', () => {
    const view: DuoView = { run: run(), phases: [phase('f1', 'plan', 'done'), phase('f2', 'build', 'running')] };
    expect(stages(view).map((s) => [s.key, s.status])).toEqual([['plan', 'done'], ['build', 'active'], ['review', 'pending'], ['result', 'pending']]);
    const quick: DuoView = { run: run({ modality: 'quick', state: 'completed' }), phases: [phase('f1', 'plan', 'done'), phase('f2', 'build', 'done')] };
    expect(stages(quick).map((s) => s.key)).toEqual(['plan', 'build', 'result']);
    expect(stages(quick).at(-1)?.status).toBe('done');
    const auto: DuoView = { run: run({ modality: 'autonomous', state: 'completed' }), phases: [phase('f1', 'plan', 'done'), phase('f2', 'build', 'done'), phase('f3', 'review', 'done')] };
    expect(stages(auto).find((s) => s.key === 'fix')?.status).toBe('skipped');
  });

  it('estados finales', () => {
    expect(isTerminal('completedWithNotes')).toBe(true);
    expect(isTerminal('awaitingApproval')).toBe(false);
  });

  it('nota de contexto de una fase', () => {
    expect(phaseOfNote({ mode: 'shared', duo: { duoId: 'd', phaseId: 'p', kind: 'build', display: 'x' } })?.kind).toBe('build');
    expect(phaseOfNote({ mode: 'shared' })).toBeNull();
  });
});

describe('Activity Center con Duo', () => {
  const live = { runId: 'r', conversationId: 'c1', messageId: 'a', agent: 'codex', model: 'gpt-6.2-sol', items: [], usage: null, approvals: [], ready: true, startedAt: 0 } as unknown as RunView;

  it('una fila por conversación: la fase activa no se cuenta dos veces', () => {
    const rows = centerRows({ c1: live }, {}, [], [], [{ conversationId: 'c1', state: 'building' }]);
    expect(rows).toHaveLength(1);
    expect(rows[0].run).toBe(live);
  });

  it('una ejecución que espera al usuario entre fases sigue visible', () => {
    const rows = centerRows({}, {}, [], [], [{ conversationId: 'c2', state: 'awaitingApproval' }, { conversationId: 'c3', state: 'preparingHandoff' }]);
    expect(rows.map((r) => [r.conversationId, r.status])).toEqual([['c2', 'answer'], ['c3', 'working']]);
  });

  it('sin Duo no cambia nada', () => {
    expect(centerRows({ c1: live }, {}, [], [])).toHaveLength(1);
  });
});
