/**
 * Ejecución Duo dentro de la conversación (1.0.13). Una tarjeta compacta tras la solicitud del
 * usuario: fases con su agente, modelo y estado, sin porcentajes inventados; las decisiones que
 * esperan al usuario; y el resultado técnico al terminar. Los detalles se despliegan bajo demanda y
 * cada fase enlaza con su respuesta completa en el historial.
 */
import { memo, useEffect, useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, CircleAlert, CirclePause, CirclePlay, CornerDownRight, Flag, PenLine, RotateCcw, Square, X } from 'lucide-react';
import { DuoGlyph } from './DuoGlyph';
import { tr, useTr } from '../../i18n';
import { trBackend } from '../../i18n/backend';
import { effortLabel, fmtDuration, fmtTokens } from '../../lib/format';
import { useDuo } from '../../state/duo';
import {
  isRunning, isTerminal, levelLabel, modalityLabel, phaseLabel, roleLabel, severityLabel, stages, stateLabel, stateTone, testResultLabel, verificationLabel,
  type DuoPhase, type DuoReview, type DuoView,
} from '../../lib/duo';

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

function jumpTo(messageId: string | null | undefined) {
  if (!messageId) return;
  const el = document.getElementById(`turn-${messageId}`) ?? document.querySelector<HTMLElement>(`[data-find-id="${CSS.escape(messageId)}"]`);
  el?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  if (el instanceof HTMLElement && el.tabIndex >= -1) el.focus({ preventScroll: true });
}

export const DuoCard = memo(function DuoCard({ view }: { view: DuoView }) {
  useTr();
  const { run, phases } = view;
  const act = useDuo((s) => s.act);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(false);
  const [changes, setChanges] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const detailsId = useId();
  const active = !isTerminal(run.state);
  const now = useNow(active);
  const elapsed = (run.finishedAt ?? now) - run.createdAt;
  const tone = stateTone(run.state);
  const track = stages(view);
  const current = phases.find((p) => p.id === run.currentPhase);
  const lastOf = (kind: DuoPhase['kind']) => [...phases].reverse().find((p) => p.kind === kind);
  const needsConfirm = (run.resume === 'build' || run.resume === 'fix')
    && ['interrupted', 'failed', 'cancelled'].includes(lastOf(run.resume)?.status ?? '');
  const pending = run.instructions.filter((i) => !i.deliveredTo);
  const run_ = async (action: Parameters<typeof act>[1]) => {
    if (busy) return;
    setBusy(true);
    try {
      if (await act(run.id, action)) { setChanges(null); setConfirmed(false); }
    } finally {
      setBusy(false);
    }
  };
  const canRereview = (run.state === 'incomplete' || run.state === 'completedWithNotes' || run.state === 'awaitingIntervention' || run.state === 'paused')
    && phases.some((p) => (p.kind === 'build' || p.kind === 'fix') && p.status === 'done');

  return (
    <motion.section className="duo-card" data-tone={tone} aria-label={tr('Ejecución Duo')}
      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', bounce: 0, duration: 0.4 }}>
      <header className="duo-head">
        <DuoGlyph size={16} active={active} />
        <span className="duo-title">{tr('Modo Duo')} <span className="duo-modality">· {modalityLabel(run.modality)}</span></span>
        <span className="duo-state" data-tone={tone} role="status" aria-live="polite">{stateLabel(run.state)}{run.pauseRequested && active ? ` · ${tr('pausa al terminar la fase')}` : ''}</span>
        <span className="duo-time" aria-label={tr('Tiempo transcurrido')}>{fmtDuration(Math.max(0, elapsed))}</span>
      </header>

      <ol className="duo-track" aria-label={tr('Fases')}>
        {track.map((st) => (
          <li key={st.key} className="duo-stage" data-status={st.status} data-kind={st.kind}
            aria-current={st.phase && st.phase.id === run.currentPhase ? 'step' : undefined}>
            <span className="duo-dot" aria-hidden />
            <span className="duo-stage-text">
              <span className="duo-stage-label">{st.label}</span>
              {st.phase && <span className="duo-stage-model">{st.phase.agent === 'claude' ? 'Claude' : 'Codex'} · {st.phase.model}</span>}
            </span>
            <span className="sr-only">{st.status === 'done' ? tr('terminada') : st.status === 'active' ? tr('en curso') : st.status === 'failed' ? tr('detenida') : st.status === 'skipped' ? tr('no fue necesaria') : tr('pendiente')}</span>
          </li>
        ))}
      </ol>

      {(run.modality === 'autonomous' && run.cycles > 0) && (
        <p className="duo-meta">{tr('Ciclo de corrección {n} de {max}', { n: run.cycles, max: run.config.maxCycles })}</p>
      )}
      {current && isRunning(run.state) && (
        <p className="duo-meta">
          <CornerDownRight size={12} aria-hidden />
          {tr('{role} · {agent} · {model}', { role: roleLabel(current.kind), agent: current.agent === 'claude' ? 'Claude Code' : 'Codex', model: current.model })}
          {current.messageId && <button type="button" className="duo-link" onClick={() => jumpTo(current.messageId)}>{tr('Ver en la conversación')}</button>}
        </p>
      )}
      {run.detail && !isRunning(run.state) && (
        <p className="duo-detail" data-tone={tone}>{tone === 'warn' || tone === 'error' || tone === 'wait' ? <CircleAlert size={13} aria-hidden /> : <Check size={13} aria-hidden />}{trBackend(run.detail)}</p>
      )}
      {pending.length > 0 && active && (
        <ul className="duo-instructions" aria-label={tr('Instrucciones pendientes')}>
          {pending.map((i) => <li key={i.id}><PenLine size={11} aria-hidden /> <span>{i.text}</span> <em>{tr('pendiente para la siguiente fase')}</em></li>)}
        </ul>
      )}

      {run.state === 'awaitingApproval' && run.plan && <PlanReview view={view} />}

      <div className="duo-actions">
        {run.state === 'awaitingApproval' && (
          <>
            <button type="button" className="btn approval-primary" disabled={busy} onClick={() => void run_({ kind: 'approve' })}>
              <Check size={14} aria-hidden /> {tr('Aprobar y construir con Codex')}
            </button>
            <button type="button" className="btn" disabled={busy} aria-pressed={changes !== null} onClick={() => setChanges(changes === null ? '' : null)}>
              <PenLine size={13} aria-hidden /> {tr('Pedir cambios')}
            </button>
          </>
        )}
        {(run.state === 'awaitingIntervention' || run.state === 'paused') && run.resume && (
          <button type="button" className="btn approval-primary" disabled={busy || (needsConfirm && !confirmed)}
            onClick={() => void run_({ kind: 'resume', confirmEffects: needsConfirm && confirmed })}>
            <CirclePlay size={14} aria-hidden /> {resumeLabel(run.resume)}
          </button>
        )}
        {canRereview && run.resume !== 'review' && (
          <button type="button" className="btn" disabled={busy} onClick={() => void run_({ kind: 'rerunReview' })}>
            <RotateCcw size={13} aria-hidden /> {tr('Repetir la revisión')}
          </button>
        )}
        {isRunning(run.state) && !run.pauseRequested && (
          <button type="button" className="btn" disabled={busy} onClick={() => void run_({ kind: 'pause' })}
            data-tip={tr('La fase en curso termina y Duo se detiene antes de la siguiente')}>
            <CirclePause size={13} aria-hidden /> {tr('Pausar')}
          </button>
        )}
        {(run.state === 'awaitingIntervention' || run.state === 'paused' || run.state === 'awaitingApproval') && (
          <button type="button" className="btn" disabled={busy} onClick={() => void run_({ kind: 'finish' })}
            data-tip={tr('Termina con el resultado actual, sin más fases')}>
            <Flag size={13} aria-hidden /> {tr('Terminar aquí')}
          </button>
        )}
        {active && run.state !== 'cancelling' && (
          <button type="button" className="btn duo-stop" disabled={busy} onClick={() => void run_({ kind: 'cancel' })}>
            <Square size={11} fill="currentColor" strokeWidth={0} aria-hidden /> {tr('Detener Duo')}
          </button>
        )}
        <button type="button" className="duo-expand" aria-expanded={details} aria-controls={detailsId} onClick={() => setDetails(!details)}>
          {details ? tr('Ocultar detalles') : tr('Detalles')} <ChevronDown size={12} aria-hidden />
        </button>
      </div>

      {needsConfirm && (run.state === 'awaitingIntervention' || run.state === 'paused') && (
        <label className="duo-confirm">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          {tr('He revisado los cambios de Git del intento anterior y quiero repetir la fase.')}
        </label>
      )}

      <AnimatePresence initial={false}>
        {changes !== null && (
          <motion.form className="duo-changes" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            onSubmit={(e) => { e.preventDefault(); if (changes.trim()) void run_({ kind: 'requestChanges', feedback: changes }); }}>
            <label className="sr-only" htmlFor={`${detailsId}-changes`}>{tr('Cambios para el plan')}</label>
            <textarea id={`${detailsId}-changes`} className="duo-textarea selectable" value={changes} rows={3} autoFocus
              placeholder={tr('Qué debe cambiar Claude en el plan…')} onChange={(e) => setChanges(e.target.value)} />
            <div className="duo-actions">
              <button type="submit" className="btn approval-primary" disabled={busy || !changes.trim()}>{tr('Enviar cambios a Claude')}</button>
              <button type="button" className="btn" onClick={() => setChanges(null)}><X size={13} aria-hidden /> {tr('Cancelar')}</button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {isTerminal(run.state) && run.summary && <ResultSummary view={view} />}

      <AnimatePresence initial={false}>
        {details && (
          <motion.div id={detailsId} className="duo-details" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.32 }}>
            <Details view={view} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
});

function resumeLabel(step: string): string {
  switch (step) {
    case 'plan': return tr('Repetir la planificación');
    case 'build': return tr('Construir con Codex');
    case 'fix': return tr('Corregir con Codex');
    case 'review': return tr('Revisar con Claude');
    case 'approval': return tr('Revisar el plan');
    case 'finish': return tr('Cerrar con el resultado observado');
    default: return tr('Continuar');
  }
}

function PlanReview({ view }: { view: DuoView }) {
  const { run } = view;
  const plan = run.plan!;
  const tasks = plan.phases.reduce((n, p) => n + p.tasks.length, 0);
  const reasons = run.approval?.reasons ?? [];
  return (
    <div className="duo-plan">
      <p className="duo-objective"><strong>{tr('Objetivo')}</strong> {plan.objective}</p>
      <p className="duo-meta">{tr('Plan v{v} · {phases} fases · {tasks} tareas', { v: run.planVersion, phases: plan.phases.length, tasks })}</p>
      {(run.planWarnings ?? []).map((w, i) => <p key={i} className="duo-detail" data-tone="warn"><CircleAlert size={13} aria-hidden />{trBackend(w)}</p>)}
      {reasons.includes('blockingDecisions') && (
        <div className="duo-block">
          <h4>{tr('Decisiones que necesitan tu respuesta')}</h4>
          <ul>{(plan.pendingDecisions ?? []).filter((d) => d.blocking).map((d, i) => <li key={i}>{d.question}{d.options?.length ? ` (${d.options.join(' / ')})` : ''}</li>)}</ul>
          <p className="duo-note">{tr('Responde con «Pedir cambios» o añádelo como instrucción antes de aprobar.')}</p>
        </div>
      )}
      <div className="duo-columns">
        <div className="duo-block">
          <h4>{tr('Fases')}</h4>
          <ol>{plan.phases.map((p) => <li key={p.id}>{p.title} <span className="faint">· {p.tasks.length === 1 ? tr('{n} tarea', { n: 1 }) : tr('{n} tareas', { n: p.tasks.length })}</span></li>)}</ol>
        </div>
        <div className="duo-block">
          <h4>{tr('Criterios de aceptación')}</h4>
          <ul>{plan.acceptanceCriteria.map((c) => <li key={c.id}><code>{c.id}</code> {c.text}</li>)}</ul>
        </div>
        {!!plan.relevantFiles?.length && (
          <div className="duo-block">
            <h4>{tr('Archivos relevantes')}</h4>
            <ul className="duo-files">{plan.relevantFiles.slice(0, 8).map((f) => <li key={f.path}><code>{f.path}</code></li>)}</ul>
            {plan.relevantFiles.length > 8 && <p className="duo-note">{tr('y {n} más', { n: plan.relevantFiles.length - 8 })}</p>}
          </div>
        )}
        {!!plan.risks?.length && (
          <div className="duo-block">
            <h4>{tr('Riesgos')}</h4>
            <ul>{plan.risks.map((r, i) => <li key={i}>{r.text}</li>)}</ul>
          </div>
        )}
      </div>
    </div>
  );
}

function ResultSummary({ view }: { view: DuoView }) {
  const s = view.run.summary!;
  const met = s.requirements.filter((r) => r.status === 'met').length;
  const tokens = s.usage.reduce((n, u) => n + (u.inputTokens ?? 0) + (u.outputTokens ?? 0), 0);
  const measured = s.usage.some((u) => u.inputTokens != null || u.outputTokens != null);
  return (
    <div className="duo-result">
      <p className="duo-verification" data-level={s.verification}>
        {/* La marca solo acompaña a un resultado acreditado; los demás llevan el aviso (QA nativa). */}
        {['reviewed', 'reviewedWithNotes', 'observed'].includes(s.verification) ? <Check size={13} aria-hidden /> : <CircleAlert size={13} aria-hidden />}
        {verificationLabel(s.verification)}
      </p>
      <dl className="duo-facts">
        <div><dt>{tr('Requisitos')}</dt><dd>{s.requirements.length ? tr('{met} de {n} cumplidos', { met, n: s.requirements.length }) : '—'}</dd></div>
        <div><dt>{tr('Problemas')}</dt><dd>{tr('Detectados: {d} · corregidos: {f} · pendientes: {p}', { d: s.detected, f: s.fixed, p: s.pending.length })}</dd></div>
        <div><dt>{tr('Ciclos')}</dt><dd>{s.cycles}</dd></div>
        <div><dt>{tr('Duración')}</dt><dd>{fmtDuration(s.durationMs)}</dd></div>
        <div><dt>{tr('Uso')}</dt><dd>{measured ? tr('{tokens} tokens informados', { tokens: fmtTokens(tokens) }) : tr('No informado por los proveedores')}</dd></div>
      </dl>
      {s.pending.length > 0 && (
        <div className="duo-block">
          <h4>{tr('Pendiente')}</h4>
          <ul>{s.pending.map((f) => <li key={f.id}><span className="duo-sev" data-sev={f.severity}>{severityLabel(f.severity as never)}</span> {f.description}{f.file ? <code> {f.file}{f.line ? `:${f.line}` : ''}</code> : null}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function Details({ view }: { view: DuoView }) {
  const { run, phases } = view;
  const reviews = phases.filter((p) => p.kind === 'review' && p.status === 'done' && p.contract);
  const lastReview = reviews.at(-1)?.contract as DuoReview | undefined;
  const lastBuild = [...phases].reverse().find((p) => (p.kind === 'build' || p.kind === 'fix') && p.status === 'done');
  return (
    <>
      <div className="duo-block">
        <h4>{tr('Fases')}</h4>
        <ul className="duo-phase-list">
          {phases.map((p) => (
            <li key={p.id} data-status={p.status}>
              <span className="duo-phase-name">{phaseLabel(p.kind, p.cycle)}{p.attempt > 0 ? ` · ${tr('reintento de formato')}` : ''}</span>
              <span className="faint">{p.agent === 'claude' ? 'Claude Code' : 'Codex'} · {p.model}{p.effort ? ` · ${effortLabel(p.effort).toLowerCase()}` : ''}</span>
              <span className="duo-phase-status">{phaseStatus(p.status)}{p.finishedAt ? ` · ${fmtDuration(p.finishedAt - p.startedAt)}` : ''}</span>
              <span className="duo-phase-links">
                {p.userMessageId && <button type="button" className="duo-link" onClick={() => jumpTo(p.userMessageId)}>{tr('Contexto transferido')}</button>}
                {p.messageId && <button type="button" className="duo-link" onClick={() => jumpTo(p.messageId)}>{tr('Respuesta')}</button>}
              </span>
              {!!p.problems?.length && <span className="duo-note">{tr('No cumplió el contrato: {list}', { list: p.problems.map((x) => x.message).join('; ') })}</span>}
              {p.evidence?.readOnlyViolation && <span className="duo-note" data-tone="warn">{tr('El proyecto cambió durante esta fase de solo lectura.')}</span>}
            </li>
          ))}
        </ul>
      </div>
      {lastBuild?.evidence && (
        <div className="duo-block">
          <h4>{tr('Evidencias de la última construcción')}</h4>
          {lastBuild.evidence.changes?.git === false && <p className="duo-note">{tr('No es un repositorio Git: Duovra no pudo observar los cambios.')}</p>}
          {!!lastBuild.evidence.preExistingChanges && <p className="duo-note">{tr('El árbol ya tenía {n} archivo(s) con cambios antes de empezar.', { n: lastBuild.evidence.preExistingChanges })}</p>}
          <ul className="duo-evidence">
            {(lastBuild.evidence.files ?? []).slice(0, 20).map((f) => <li key={f.path} data-level={f.level}><code>{f.path}</code> <span>{levelLabel(f.level)}</span></li>)}
            {(lastBuild.evidence.tests ?? []).map((t, i) => <li key={`t${i}`} data-level={t.level}><code>{t.command}</code> <span>{testResultLabel(t.declared)} · {levelLabel(t.level)}</span></li>)}
          </ul>
          {lastBuild.evidence.reportValid === false && <p className="duo-note">{tr('Codex no entregó el informe estructurado: solo cuenta lo observado.')}</p>}
        </div>
      )}
      {lastReview?.findings && lastReview.findings.length > 0 && (
        <div className="duo-block">
          <h4>{tr('Hallazgos de la última revisión')}</h4>
          <ul>{lastReview.findings.map((f) => <li key={f.id}><span className="duo-sev" data-sev={f.severity}>{severityLabel(f.severity)}</span> {f.description}{f.file ? <code> {f.file}{f.line ? `:${f.line}` : ''}</code> : null}</li>)}</ul>
        </div>
      )}
      {run.instructions.length > 0 && (
        <div className="duo-block">
          <h4>{tr('Tus instrucciones')}</h4>
          <ul>{run.instructions.map((i) => {
            const to = phases.find((p) => p.id === i.deliveredTo);
            return <li key={i.id}>{i.text} <em className="faint">{to ? tr('entregada en {phase}', { phase: phaseLabel(to.kind, to.cycle) }) : tr('pendiente')}</em></li>;
          })}</ul>
        </div>
      )}
      <p className="duo-note">{tr('Configuración: {approval} · máximo {cycles} ciclos · {minutes} min.', {
        approval: run.config.approval === 'auto' ? tr('continuación automática') : tr('aprobación manual del plan'),
        cycles: run.config.maxCycles, minutes: run.config.maxMinutes,
      })}</p>
    </>
  );
}

function phaseStatus(s: DuoPhase['status']): string {
  switch (s) {
    case 'starting': return tr('Iniciando');
    case 'running': return tr('En curso');
    case 'done': return tr('Terminada');
    case 'failed': return tr('Falló');
    case 'cancelled': return tr('Cancelada');
    case 'interrupted': return tr('Interrumpida');
  }
}
