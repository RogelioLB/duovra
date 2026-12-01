import { describe, expect, it } from 'vitest';
import { answerComplete, answerText, asyncAnswerRoute, asyncAnswerText, asyncQuestions, planBody, type Question } from './interactions';

const q = (over: Partial<Question> = {}): Question => ({
  id: '0', question: '¿Qué base?', header: 'Base', multiSelect: false, custom: true, secret: false,
  options: [{ label: 'SQLite', description: null }, { label: 'Postgres', description: 'Servidor' }], ...over,
});

describe('preguntas', () => {
  it('una sola respuesta salvo selección múltiple', () => {
    expect(answerComplete(q(), { selected: ['SQLite'] })).toBe(true);
    expect(answerComplete(q(), { selected: ['SQLite', 'Postgres'] })).toBe(false);
    expect(answerComplete(q({ multiSelect: true }), { selected: ['SQLite', 'Postgres'], custom: 'Otra' })).toBe(true);
    expect(answerComplete(q(), { selected: [] })).toBe(false);
  });

  it('respuesta personalizada solo si se admite y opciones solo de la lista', () => {
    expect(answerComplete(q(), { selected: [], custom: 'MySQL' })).toBe(true);
    expect(answerComplete(q({ custom: false }), { selected: [], custom: 'MySQL' })).toBe(false);
    expect(answerComplete(q(), { selected: ['MySQL'] })).toBe(false);
    expect(answerText({ selected: ['Tests', 'Lint'], custom: 'Manual' })).toBe('Tests, Lint, Manual');
  });
});

describe('planes', () => {
  it('no repite el encabezado que ya es el título', () => {
    expect(planBody('# Migrar\n\n1. Paso', 'Migrar')).toBe('1. Paso');
    expect(planBody('# Otro\n1. Paso', 'Migrar')).toBe('# Otro\n1. Paso');
    expect(planBody('1. Paso', null)).toBe('1. Paso');
  });
});

describe('preguntas asíncronas de Codex (1.0.14)', () => {
  const list = [{ title: '¿Qué base de datos uso?', options: ['SQLite (Recomendado)', 'PostgreSQL'] }];
  it('se adaptan a la tarjeta común con texto libre', () => {
    const qs = asyncQuestions(list);
    expect(qs[0]).toMatchObject({ question: '¿Qué base de datos uso?', multiSelect: false, custom: true });
    expect(qs[0].options.map((o) => o.label)).toEqual(['SQLite (Recomendado)', 'PostgreSQL']);
    expect(answerComplete(qs[0], { selected: ['PostgreSQL'], custom: '' })).toBe(true);
    expect(answerComplete(qs[0], { selected: [], custom: 'MySQL' })).toBe(true);
    expect(answerComplete(qs[0], { selected: ['Otra'], custom: '' })).toBe(false);
  });
  it('responde con la opción elegida o asocia cada pregunta con su respuesta', () => {
    const one = asyncQuestions(list);
    expect(asyncAnswerText(one, [{ selected: ['PostgreSQL'], custom: '' }])).toBe('PostgreSQL');
    const two = asyncQuestions([...list, { title: '¿Con pruebas?', options: ['Sí', 'No'] }]);
    expect(asyncAnswerText(two, [{ selected: ['SQLite (Recomendado)'], custom: '' }, { selected: [], custom: 'Solo unitarias' }]))
      .toBe('¿Qué base de datos uso?\n→ SQLite (Recomendado)\n\n¿Con pruebas?\n→ Solo unitarias');
  });
});

describe('asyncAnswerRoute · respuesta a request_user_input_async (1.0.14, incidencia 2)', () => {
  const run = { runId: 'r1', messageId: 'm1', steerable: true, stopping: false, approvals: [] as unknown[] };
  it('entrega la respuesta al turno activo que preguntó con turn/steer, no a la cola', () => {
    expect(asyncAnswerRoute(run, 'm1')).toBe('steer');
  });
  it('espera si ese turno no admite intervenciones en este momento', () => {
    expect(asyncAnswerRoute({ ...run, approvals: [{}] }, 'm1')).toBe('wait');
    expect(asyncAnswerRoute({ ...run, steerable: false }, 'm1')).toBe('wait');
    expect(asyncAnswerRoute({ ...run, stopping: true }, 'm1')).toBe('wait');
  });
  it('abre un turno nuevo si el turno que preguntó ya terminó', () => {
    expect(asyncAnswerRoute(null, 'm1')).toBe('send');
    expect(asyncAnswerRoute({ ...run, messageId: 'otro' }, 'm1')).toBe('send');
  });
});
