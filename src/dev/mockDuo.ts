// Escenas de Duo Mode para el arnés de desarrollo (vite dev, sin Tauri). Solo sirve para revisar la
// interfaz con datos con la forma real del backend: NO es una prueba de Claude Code ni de Codex, ni
// de la coordinación (esa se acredita con las pruebas de Rust y sus proveedores sintéticos).
import { emitFixture } from '../lib/tauriTransport';

const QS = new URLSearchParams(location.search);
export const DUO_SCENE = QS.get('duo');
const now = Date.now();
const CID = 'c1';

const PLAN = {
  contract: 'duovra.duo.plan/1',
  objective: 'Añadir validación de correo al formulario de registro con mensajes accesibles',
  scope: { in: ['Formulario de registro'], out: ['API de usuarios'] },
  functionalRequirements: [{ id: 'FR1', text: 'Rechazar correos sin dominio' }, { id: 'FR2', text: 'Mostrar el error junto al campo' }],
  technicalRequirements: [{ id: 'TR1', text: 'Sin dependencias nuevas' }],
  constraints: ['No modificar la API'],
  architectureDecisions: [{ decision: 'Validar en el cliente con una función pura', rationale: 'Respuesta inmediata y fácil de probar' }],
  relevantFiles: [{ path: 'src/forms/Register.tsx', reason: 'Formulario' }, { path: 'src/lib/validate.ts', reason: 'Nueva función' }, { path: 'src/lib/validate.test.ts', reason: 'Pruebas' }],
  phases: [
    { id: 'P1', title: 'Función de validación', tasks: [{ id: 'T1', title: 'validateEmail()', files: ['src/lib/validate.ts'] }, { id: 'T2', title: 'Pruebas unitarias', dependsOn: ['T1'] }] },
    { id: 'P2', title: 'Integración en el formulario', tasks: [{ id: 'T3', title: 'Mostrar el error con aria-describedby', dependsOn: ['T1'] }] },
  ],
  acceptanceCriteria: [{ id: 'AC1', text: 'Un correo sin @ muestra un error accesible' }, { id: 'AC2', text: 'Las pruebas pasan' }],
  tests: [{ id: 'X1', description: 'Pruebas unitarias', command: 'npm test' }],
  risks: [{ text: 'Rechazar direcciones válidas poco comunes', mitigation: 'Regla permisiva' }],
  edgeCases: ['Espacios al principio o al final'],
  forbiddenOperations: ['git push'],
  pendingDecisions: QS.has('bloqueo') ? [{ question: '¿Los mensajes de error van en español o en inglés?', blocking: true, options: ['Español', 'Inglés'] }] : [],
  completionConditions: ['Pruebas en verde'],
};

const REVIEW_FIX = {
  contract: 'duovra.duo.review/1', verdict: 'changes_required', scopeReviewed: ['src/lib', 'src/forms'],
  requirements: [{ id: 'AC1', status: 'partial', evidence: 'Register.tsx:41' }, { id: 'AC2', status: 'met', evidence: 'npm test' }],
  findings: [
    { id: 'F1', severity: 'major', file: 'src/forms/Register.tsx', line: 41, description: 'El mensaje de error no está enlazado con aria-describedby', impact: 'Los lectores de pantalla no lo anuncian', evidence: 'Register.tsx:41', fix: 'Añadir aria-describedby' },
    { id: 'F2', severity: 'suggestion', description: 'Renombrar la variable «ok»' },
  ],
  testsAssessment: 'Las pruebas cubren los casos básicos.', notReviewed: [],
};
const REVIEW_OK = { ...REVIEW_FIX, verdict: 'approved_with_notes', requirements: [{ id: 'AC1', status: 'met' }, { id: 'AC2', status: 'met' }], findings: [REVIEW_FIX.findings[1]] };

const EVIDENCE = {
  changes: { git: true, changed: [{ code: 'M', path: 'src/forms/Register.tsx' }, { code: '??', path: 'src/lib/validate.ts' }], stat: '', truncated: false, hidden: [] },
  commands: [{ command: 'npm test', exitCode: 0, status: 'completed' }],
  tests: [{ command: 'npm test', declared: 'passed', level: 'verified', exitCode: 0 }, { command: 'npm run lint', declared: 'passed', level: 'declared', exitCode: null }],
  files: [{ path: 'src/forms/Register.tsx', declared: 'modified', level: 'verified' }, { path: 'src/lib/validate.ts', declared: 'created', level: 'verified' }, { path: 'src/lib/validate.test.ts', declared: 'created', level: 'pending' }],
  reportValid: true, preExistingChanges: 0,
};

type Phase = Record<string, unknown> & { id: string; kind: string; status: string; messageId: string | null; userMessageId: string | null };
const phase = (id: string, kind: string, status: string, cycle = 0, extra: Record<string, unknown> = {}): Phase => ({
  id, duoId: 'duo1', seq: Number(id.slice(1)), kind, cycle, attempt: 0, agent: kind === 'build' || kind === 'fix' ? 'codex' : 'claude',
  model: kind === 'build' || kind === 'fix' ? 'gpt-6.1-sol' : 'opus', effort: kind === 'build' || kind === 'fix' ? 'medium' : 'high', status,
  runId: null, userMessageId: `du${id}`, messageId: `da${id}`, contract: null, problems: [], warnings: [], evidence: null, instructions: [], error: null,
  startedAt: now - 600_000 + Number(id.slice(1)) * 60_000, finishedAt: status === 'running' ? null : now - 600_000 + Number(id.slice(1)) * 60_000 + 48_000, ...extra,
});

function scene(name: string) {
  const plan = phase('p1', 'plan', 'done', 0, { contract: PLAN });
  const build = phase('p2', 'build', 'done', 0, { evidence: EVIDENCE });
  const review = phase('p3', 'review', 'done', 0, { contract: REVIEW_FIX });
  const fix = phase('p4', 'fix', 'done', 1, { evidence: EVIDENCE });
  const review2 = phase('p5', 'review', 'done', 1, { contract: REVIEW_OK });
  const S: Record<string, { state: string; phases: Phase[]; current?: string; detail?: string; resume?: string; modality?: string; cycles?: number }> = {
    planning: { state: 'planning', phases: [{ ...plan, status: 'running', contract: null, finishedAt: null }], current: 'p1' },
    approval: { state: 'awaitingApproval', phases: [plan] },
    building: { state: 'building', phases: [plan, { ...build, status: 'running', evidence: null, finishedAt: null }], current: 'p2' },
    reviewing: { state: 'reviewing', phases: [plan, build, { ...review, status: 'running', contract: null, finishedAt: null }], current: 'p3' },
    fixing: { state: 'fixing', modality: 'autonomous', cycles: 1, phases: [plan, build, review, { ...fix, status: 'running', evidence: null, finishedAt: null }], current: 'p4' },
    intervention: { state: 'awaitingIntervention', phases: [plan, { ...build, status: 'failed', error: 'You have reached your usage limit.' }], detail: 'La fase falló: You have reached your usage limit. Try again later.', resume: 'build' },
    paused: { state: 'paused', phases: [plan, build], detail: 'Pausada en un punto seguro. Reanuda cuando quieras.', resume: 'review' },
    completed: { state: 'completedWithNotes', modality: 'autonomous', cycles: 1, phases: [plan, build, review, fix, review2], detail: 'Revisión aprobada con observaciones no bloqueantes.' },
    incomplete: { state: 'incomplete', modality: 'autonomous', cycles: 3, phases: [plan, build, review, { ...fix, cycle: 3 }, { ...review2, cycle: 3, contract: REVIEW_FIX }], detail: 'Se alcanzó el máximo de ciclos de corrección. Quedan hallazgos pendientes.' },
    cancelled: { state: 'cancelled', phases: [plan, { ...build, status: 'cancelled' }], detail: 'Cancelada por el usuario. Se conservan los cambios realizados hasta ese momento.' },
    quick: { state: 'completed', modality: 'quick', phases: [plan, build], detail: 'Construcción terminada. Sin revisión independiente (modalidad Planificar y construir).' },
  };
  return S[name] ?? S.approval;
}

function summary(state: string, phases: Phase[], cycles: number, modality: string) {
  const last = [...phases].reverse().find((p) => p.kind === 'review' && p.status === 'done')?.contract as typeof REVIEW_FIX | undefined;
  return {
    outcome: state, objective: PLAN.objective, modality,
    phases: phases.map((p) => ({ kind: p.kind, agent: p.agent, model: p.model, status: p.status, cycle: p.cycle, durationMs: 48_000 })),
    changes: EVIDENCE.files, tests: EVIDENCE.tests, requirements: last?.requirements ?? [],
    detected: phases.filter((p) => p.kind === 'review').length > 1 ? 2 : last ? 1 : 0,
    fixed: phases.some((p) => p.kind === 'fix') && state !== 'incomplete' ? 1 : 0,
    pending: (last?.findings ?? []).filter((f) => f.severity === 'major' || f.severity === 'blocking'),
    cycles, durationMs: 9 * 60_000 + 12_000,
    usage: phases.map((p) => ({ phase: p.kind, agent: p.agent, model: p.model, cycle: p.cycle, inputTokens: 42_000, outputTokens: 3_100 })),
    verification: modality === 'quick' ? 'observed' : last?.verdict === 'approved' ? 'reviewed' : last?.verdict === 'approved_with_notes' ? 'reviewedWithNotes' : 'reviewedWithIssues',
  };
}

let current: Record<string, unknown> | null = null;

function build(name: string) {
  const s = scene(name);
  const modality = s.modality ?? 'verified';
  const terminal = ['completed', 'completedWithNotes', 'incomplete', 'cancelled', 'failed'].includes(s.state);
  const run = {
    id: 'duo1', conversationId: CID, projectId: 'p1', worktreeId: null, root: 'C:\\Users\\Demo\\Proyectos\\Demo', modality, state: s.state,
    config: { architect: { model: 'opus', effort: 'high' }, builder: { model: 'gpt-6.1-sol', effort: 'medium' }, reviewer: { model: 'opus', effort: 'high' }, approval: 'manual', maxCycles: 3, maxMinutes: null, maxRetries: 1, tokenBudget: null },
    request: 'Añade validación de correo al formulario de registro y asegúrate de que el error sea accesible.',
    anchorMessageId: 'dup1', plan: PLAN, planVersion: 1,
    planWarnings: QS.has('sensibles') ? ['El plan propone operaciones que no pediste: publicar commits en un remoto. Revisa antes de aprobar.'] : [],
    approval: { required: true, reasons: ['manual', ...(QS.has('bloqueo') ? ['blockingDecisions'] : [])], blocking: [], sensitive: [], decision: s.state === 'awaitingApproval' ? null : { by: 'user', at: now - 500_000, planVersion: 1 } },
    instructions: QS.has('instruccion') ? [{ id: 'i1', text: 'Usa mensajes de error en español', at: now - 30_000, deliveredTo: null }] : [],
    cycles: s.cycles ?? 0, retries: 0, currentPhase: s.current ?? null, resume: s.resume ?? null, detail: s.detail ?? null, pauseRequested: false,
    limitReached: name === 'incomplete' ? 'cycles' : null, baseline: null,
    summary: terminal ? summary(s.state, s.phases, s.cycles ?? 0, modality) : null,
    revision: 7, createdAt: now - 9 * 60_000, updatedAt: now, deadline: now + 3_000_000, finishedAt: terminal ? now - 10_000 : null,
  };
  return { run, phases: s.phases };
}

/** Mensajes de la conversación para la escena: transferencias y respuestas de cada fase. */
export function duoMessages(): unknown[] {
  if (!DUO_SCENE) return [];
  const v = (current ??= build(DUO_SCENE)) as { phases: Phase[]; run: { request: string } };
  const out: unknown[] = [];
  let seq = 1;
  const display: Record<string, string> = {
    plan: v.run.request, build: 'Duovra transfiere el plan a Codex', review: 'Duovra transfiere los cambios a Claude para revisarlos',
    fix: 'Duovra transfiere a Codex los hallazgos de la revisión (ciclo 1)',
  };
  const answer: Record<string, string> = {
    plan: 'He revisado el formulario y la estructura de `src/lib`. Propongo una función pura `validateEmail` con pruebas y su integración accesible en el formulario.\n\n```duo-plan\n{ … }\n```',
    build: 'Implementé `validateEmail`, la integré en el formulario y añadí 6 pruebas. `npm test` pasa.\n\n```duo-report\n{ … }\n```',
    review: 'Revisé los cambios efectivos. Hay un problema de accesibilidad en el formulario.\n\n```duo-review\n{ … }\n```',
    fix: 'Enlacé el mensaje de error con `aria-describedby` y añadí una prueba de regresión.\n\n```duo-report\n{ … }\n```',
  };
  for (const p of v.phases) {
    const agent = p.agent as string;
    out.push({ id: p.userMessageId, conversationId: CID, seq: seq++, role: 'user', agent, model: p.model, effort: p.effort, content: `[Duovra · Duo Mode] Fase de ${p.kind}\n\n<original_request>\n${v.run.request}\n</original_request>\n…`, items: null, status: 'done', error: null, usage: null,
      contextNote: { mode: 'shared', duo: { duoId: 'duo1', phaseId: p.id, kind: p.kind, display: p.kind === 'plan' && p.id !== 'p1' ? 'Duovra pide a Claude que corrija el formato del plan' : display[p.kind] } },
      attachments: null, createdAt: Number(p.startedAt), completedAt: null });
    const running = p.status === 'running';
    out.push({ id: p.messageId, conversationId: CID, seq: seq++, role: 'assistant', agent, model: agent === 'claude' ? 'claude-opus-5-5' : 'gpt-6.1-sol', effort: p.effort,
      content: running ? '' : answer[p.kind], items: running ? [] : [{ id: 't', kind: 'text', status: 'completed', text: answer[p.kind] }],
      status: running ? 'done' : p.status === 'failed' ? 'failed' : p.status === 'cancelled' ? 'cancelled' : 'done',
      error: p.status === 'failed' ? String(p.error) : null, usage: running ? null : { inputTokens: 42_000, outputTokens: 3_100 }, contextNote: null, attachments: null,
      createdAt: Number(p.startedAt) + 1000, completedAt: p.finishedAt });
  }
  return out;
}

/** Comandos de Duo del arnés. Devuelve `undefined` si no es un comando de Duo. */
export function duoCommand(cmd: string, a: Record<string, unknown>): unknown {
  switch (cmd) {
    case 'duo_list':
      if (a.conversationId !== CID || !DUO_SCENE) return [];
      return [(current ??= build(DUO_SCENE))];
    case 'duo_recent':
      return DUO_SCENE ? [(current ??= build(DUO_SCENE))] : [];
    case 'set_conversation_duo':
      return null;
    case 'duo_start':
      throw new Error('Arnés de desarrollo: abre una escena con ?duo=approval|building|reviewing|completed… para revisar Duo.');
    case 'duo_action': {
      if (!current) return null;
      const v = current as { run: Record<string, unknown>; phases: Phase[] };
      const action = (a.action as { kind: string }).kind;
      const next = action === 'approve' ? 'building' : action === 'cancel' ? 'cancelled' : action === 'pause' ? null : action === 'resume' ? 'reviewing' : action === 'finish' ? 'incomplete' : null;
      if (action === 'pause') v.run = { ...v.run, pauseRequested: true, revision: Number(v.run.revision) + 1 };
      if (action === 'instruct') v.run = { ...v.run, instructions: [...(v.run.instructions as unknown[]), { id: `i${Date.now()}`, text: (a.action as { text: string }).text, at: Date.now(), deliveredTo: null }], revision: Number(v.run.revision) + 1 };
      if (next) current = { ...build(next), run: { ...build(next).run, revision: Number(v.run.revision) + 1 } };
      emitFixture('duo-event', current);
      return current;
    }
    default:
      return undefined;
  }
}
