/**
 * Estadísticas a pantalla completa (1.0.20). Vista principal propia (no una sección de Ajustes):
 * filtros de rango, proyecto y proveedor; cuatro KPI con variación respecto al periodo anterior;
 * evolución diaria apilada por proveedor; tabla ordenable de modelos; ranking de proyectos (pulsable
 * para filtrar) y herramientas más ejecutadas. Todos los números pasan por `statsFormat` (máx. 2 decimales).
 */
import { ArrowDown, ArrowUp, ChartNoAxesCombined, RefreshCw, RotateCcw } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fmt, tr, useTr } from '../../i18n';
import { api, errorText } from '../../lib/ipc';
import { AGENT_NAME } from '../../lib/format';
import { PROVIDER_IDS } from '../../lib/providers';
import { localOffset } from '../../lib/stats';
import { fmtDelta, fmtNum, fmtPct, fmtSeconds, fmtUsd } from '../../lib/statsFormat';
import {
  DEFAULT_FILTER, dailySeries, kpiCards, modelRows, projectRanking,
  type KpiCard, type ModelSort, type StatsFilter, type StatsOverview, type StatsRange, type ToolCategory,
} from '../../lib/statsOverview';
import type { AgentId } from '../../lib/types';
import { useStore } from '../../state/store';
import { Segmented, Select } from '../ui/Controls';

const RANGES: { value: StatsRange; label: () => string }[] = [
  { value: 'today', label: () => tr('Hoy') },
  { value: '7d', label: () => tr('7 días') },
  { value: '30d', label: () => tr('30 días') },
  { value: 'all', label: () => tr('Todo') },
];

const TOOL_LABEL: Record<ToolCategory, () => string> = {
  terminal: () => tr('Terminal'),
  edit: () => tr('Edición de archivos'),
  read: () => tr('Lectura'),
  search: () => tr('Búsqueda'),
  web: () => tr('Web'),
  plan: () => tr('Plan y tareas'),
  subagent: () => tr('Subagentes'),
  orchestrator: () => tr('Orchestrator'),
  other: () => tr('Otras herramientas'),
};

export function StatsView() {
  useTr();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  const projects = useStore((s) => s.projects);
  const activeRuns = useStore((s) => Object.keys(s.runs).length);
  const [filter, setFilter] = useState<StatsFilter>(DEFAULT_FILTER);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ key: string; data?: StatsOverview; error?: string }>();
  const key = JSON.stringify(filter) + revision;

  useEffect(() => {
    let alive = true;
    const now = Date.now();
    void api.statsOverview({
      range: filter.range, provider: filter.provider, projectId: filter.projectId, now, offsetMs: localOffset(now),
    }).then(
      (data) => { if (alive) setState({ key, data }); },
      (error) => { if (alive) setState({ key, error: errorText(error) }); },
    );
    return () => { alive = false; };
    // Al terminar una ejecución cambian los datos: se vuelve a leer.
  }, [key, activeRuns, filter]);

  const dirty = filter.range !== DEFAULT_FILTER.range || filter.provider !== DEFAULT_FILTER.provider || filter.projectId !== DEFAULT_FILTER.projectId;
  const data = state?.data;
  const loading = state?.key !== key;

  return (
    <section className="sv" aria-labelledby="sv-title">
      <header className="sv-head">
        <div className="sv-title">
          <ChartNoAxesCombined size={20} strokeWidth={1.6} aria-hidden />
          <h1 id="sv-title" ref={heading} tabIndex={-1}>{tr('Estadísticas')}</h1>
        </div>
        <div className="sv-filters" role="group" aria-label={tr('Filtros de estadísticas')}>
          <Segmented id="sv-range" label={tr('Periodo')} value={filter.range}
            onChange={(range) => setFilter((f) => ({ ...f, range }))}
            options={RANGES.map((r) => ({ value: r.value, label: r.label() }))} />
          <Select label={tr('Proyecto')} value={filter.projectId ?? ''} align="start"
            onChange={(v) => setFilter((f) => ({ ...f, projectId: v || null }))}
            options={[{ value: '', label: tr('Todos los proyectos') }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} />
          <Select label={tr('Proveedor')} value={filter.provider} align="start"
            onChange={(v) => setFilter((f) => ({ ...f, provider: v as StatsFilter['provider'] }))}
            options={[{ value: 'all', label: tr('Todos los proveedores') }, ...PROVIDER_IDS.map((id) => ({ value: id, label: AGENT_NAME[id] }))]} />
          <button type="button" className="btn btn-ghost sv-reset" disabled={!dirty} onClick={() => setFilter(DEFAULT_FILTER)}>
            <RotateCcw size={14} aria-hidden /> {tr('Restablecer filtros')}
          </button>
          <button type="button" className="btn-icon" aria-label={tr('Actualizar estadísticas')} data-tip={tr('Actualizar')} onClick={() => setRevision((n) => n + 1)}>
            <RefreshCw size={15} aria-hidden className={loading ? 'sv-spin' : undefined} />
          </button>
        </div>
      </header>

      <div className="sv-body" aria-busy={loading || undefined}>
        {state?.error && !loading ? (
          <p className="sv-note" role="alert">{state.error}</p>
        ) : !data ? (
          <p className="sv-note" role="status">{tr('Cargando estadísticas…')}</p>
        ) : data.kpis.turns === 0 ? (
          <div className="sv-empty" role="status">
            <strong>{tr('Sin actividad con estos filtros')}</strong>
            <p>{tr('Cambia el periodo, el proyecto o el proveedor para ver datos.')}</p>
          </div>
        ) : (
          <Dashboard data={data} filter={filter} onProject={(projectId) => setFilter((f) => ({ ...f, projectId }))} />
        )}
      </div>
    </section>
  );
}

function Dashboard({ data, filter, onProject }: { data: StatsOverview; filter: StatsFilter; onProject: (id: string) => void }) {
  const cards = useMemo(() => kpiCards(data), [data]);
  const days = useMemo(() => dailySeries(data, localOffset(Date.now())), [data]);
  const projects = useMemo(() => projectRanking(data), [data]);
  const top = data.kpis.top;
  return (
    <>
      <div className="sv-kpis">
        {cards.map((c) => <Kpi key={c.id} card={c} compare={filter.range !== 'all'} />)}
      </div>
      <p className="sv-meta">
        {tr('{sessions} sesiones · {avg} turnos por sesión', { sessions: fmtNum(data.kpis.sessions, 0), avg: fmtNum(data.kpis.turnsPerSession) })}
        {top && <> · {tr('Principal: {agent} · {model}', { agent: AGENT_NAME[top.agent] ?? top.agent, model: top.model || '—' })}</>}
        {data.kpis.quota > 0 && <> · {tr('{n} con cuota agotada', { n: fmtNum(data.kpis.quota, 0) })}</>}
        <span className="sv-meta-note"> · {tr('Valor equivalente a tarifa API: orientativo, no es un cargo.')}</span>
      </p>
      <div className="sv-grid">
        <section className="sv-panel" aria-labelledby="sv-daily">
          <h2 id="sv-daily">{tr('Evolución diaria por proveedor')}</h2>
          <DailyChart days={days} />
        </section>
        <section className="sv-panel" aria-labelledby="sv-models">
          <h2 id="sv-models">{tr('Comparativa por modelo')}</h2>
          <ModelTable data={data} />
        </section>
      </div>
      <div className="sv-grid">
        <section className="sv-panel" aria-labelledby="sv-projects">
          <h2 id="sv-projects">{tr('Consumo por proyecto')}</h2>
          <ol className="sv-rank">
            {projects.map((p) => (
              <li key={p.projectId}>
                <button type="button" className="sv-rank-row" data-on={filter.projectId === p.projectId || undefined}
                  aria-label={tr('Filtrar por {project}', { project: p.project })} onClick={() => onProject(p.projectId)}>
                  <span className="sv-rank-name" data-tip={p.path} data-tip-truncated>{p.project}</span>
                  <span className="sv-num">{tr('{n} turnos', { n: fmtNum(p.turns, 0) })}</span>
                  <span className="sv-num">{tr('{n} sesiones', { n: fmtNum(p.sessions, 0) })}</span>
                  <span className="sv-num sv-strong">{fmtUsd(p.value)}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
        <section className="sv-panel" aria-labelledby="sv-tools">
          <h2 id="sv-tools">{tr('Herramientas más ejecutadas')}</h2>
          {data.tools.length === 0 ? <p className="sv-note">{tr('Sin herramientas registradas en este periodo.')}</p> : (
            <ul className="sv-tools">
              {data.tools.slice(0, 8).map((t) => (
                <li key={t.category}>
                  <span>{TOOL_LABEL[t.category]?.() ?? t.category}</span>
                  <span className="sv-bar" aria-hidden><span style={{ width: `${(t.count / data.tools[0].count) * 100}%` }} /></span>
                  <span className="sv-num">{fmtNum(t.count, 0)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

const KPI_LABEL: Record<KpiCard['id'], () => string> = {
  value: () => tr('Valor equivalente API sin caché'),
  saved: () => tr('Ahorro estimado por caché'),
  turns: () => tr('Turnos completados'),
  reliability: () => tr('Fiabilidad'),
};

function Kpi({ card, compare }: { card: KpiCard; compare: boolean }) {
  const text = card.id === 'value' || card.id === 'saved' ? fmtUsd(card.value)
    : card.id === 'reliability' ? fmtPct(card.value) : fmtNum(card.value, 0);
  // En fiabilidad la variación se expresa en puntos: un descenso de 90 % a 80 % no es «−11 %».
  const deltaText = card.id === 'reliability'
    ? (card.value != null && card.previous != null ? `${card.value >= card.previous ? '+' : '−'}${fmtNum(Math.abs(card.value - card.previous))} ${tr('pts')}` : '—')
    : fmtDelta(card.delta);
  const up = card.id === 'reliability' ? (card.value ?? 0) - (card.previous ?? 0) : card.delta ?? 0;
  return (
    <div className="sv-kpi">
      <span className="sv-kpi-label">{KPI_LABEL[card.id]()}</span>
      <strong className="sv-kpi-value">{text}</strong>
      {compare && (
        <span className="sv-kpi-delta" data-trend={up > 0 ? 'up' : up < 0 ? 'down' : 'flat'} data-tip={tr('Respecto al periodo anterior equivalente')}>
          {up > 0 ? <ArrowUp size={12} aria-hidden /> : up < 0 ? <ArrowDown size={12} aria-hidden /> : null}
          {deltaText} <span className="sv-kpi-vs">{tr('vs. periodo anterior')}</span>
        </span>
      )}
    </div>
  );
}

function DailyChart({ days }: { days: ReturnType<typeof dailySeries> }) {
  const totals = days.map((d) => PROVIDER_IDS.reduce((n, a) => n + d.values[a], 0));
  const turns = days.map((d) => PROVIDER_IDS.reduce((n, a) => n + d.turns[a], 0));
  // Sin valor tarifado (modelos sin tarifa), la serie se dibuja por turnos para no quedar vacía.
  const byValue = totals.some((v) => v > 0);
  const series = (d: (typeof days)[number], a: AgentId) => (byValue ? d.values[a] : d.turns[a]);
  const max = Math.max(...(byValue ? totals : turns), byValue ? 0.01 : 1);
  const W = 100 / Math.max(days.length, 1);
  return (
    <figure className="sv-chart">
      <ul className="sv-legend">
        {PROVIDER_IDS.map((a) => <li key={a}><i data-agent={a} />{AGENT_NAME[a]}</li>)}
        <li className="sv-legend-unit">{byValue ? tr('Valor sin caché (USD)') : tr('Turnos')}</li>
      </ul>
      <div className="sv-bars" role="img" aria-label={tr('Evolución diaria por proveedor')}>
        {days.map((d, i) => {
          const label = `${fmt.date(d.day, { day: 'numeric', month: 'short' })}: ${byValue ? fmtUsd(totals[i]) : tr('{n} turnos', { n: fmtNum(turns[i], 0) })}`;
          return (
            <div key={d.day} className="sv-col" style={{ width: `${W}%` }} data-tip={label}>
              {PROVIDER_IDS.map((a) => {
                const v = series(d, a);
                return v > 0 ? <span key={a} data-agent={a} style={{ height: `${(v / max) * 100}%` }} /> : null;
              })}
            </div>
          );
        })}
      </div>
      <figcaption className="sv-axis">
        <span>{days.length ? fmt.date(days[0].day, { day: 'numeric', month: 'short' }) : ''}</span>
        <span>{byValue ? fmtUsd(max) : fmtNum(max, 0)}</span>
        <span>{days.length ? fmt.date(days[days.length - 1].day, { day: 'numeric', month: 'short' }) : ''}</span>
      </figcaption>
    </figure>
  );
}

const SORTS: { id: ModelSort; label: () => string }[] = [
  { id: 'turns', label: () => tr('Turnos') },
  { id: 'value', label: () => tr('Valor sin caché') },
  { id: 'success', label: () => tr('Éxito') },
  { id: 'duration', label: () => tr('Duración media') },
];

function ModelTable({ data }: { data: StatsOverview }) {
  const [sort, setSort] = useState<{ by: ModelSort; dir: 'asc' | 'desc' }>({ by: 'turns', dir: 'desc' });
  const rows = useMemo(() => modelRows(data, sort.by, sort.dir), [data, sort]);
  const toggle = (by: ModelSort) => setSort((s) => ({ by, dir: s.by === by && s.dir === 'desc' ? 'asc' : 'desc' }));
  return (
    <div className="sv-table-wrap">
      <table className="sv-table">
        <thead>
          <tr>
            <th scope="col">{tr('Modelo')}</th>
            {SORTS.map((s) => (
              <th key={s.id} scope="col" aria-sort={sort.by === s.id ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                <button type="button" onClick={() => toggle(s.id)}>
                  {s.label()}
                  {sort.by === s.id && (sort.dir === 'asc' ? <ArrowUp size={11} aria-hidden /> : <ArrowDown size={11} aria-hidden />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.agent + r.model}>
              <th scope="row"><i className="sv-dot" data-agent={r.agent} aria-hidden /><span className="sv-model">{r.model || '—'}</span></th>
              <td>{fmtNum(r.turns, 0)}</td>
              <td>{r.value == null ? <span className="faint" data-tip={tr('Modelo sin tarifa API publicada o sin desglose de tokens')}>—</span> : fmtUsd(r.value)}</td>
              <td>{fmtPct(r.successRate)}</td>
              <td>{fmtSeconds(r.avgSeconds)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
