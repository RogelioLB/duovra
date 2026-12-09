/**
 * Estadísticas a pantalla completa (1.0.20): tipos del comando `stats_overview` y cálculos de
 * presentación. El backend filtra y agrupa (SQLite v2, solo lectura); aquí se aplica la tarifa API
 * de `pricing.ts` para obtener el valor equivalente sin caché y el ahorro estimado por caché.
 */
import type { AgentId } from './types';
import { rateFor } from './pricing';
import { isProviderId } from './providers';
import { delta } from './statsFormat';

export type StatsRange = 'today' | '7d' | '30d' | 'all';
export type StatsProvider = 'all' | AgentId;

export interface StatsFilter {
  range: StatsRange;
  provider: StatsProvider;
  projectId: string | null;
}

export const DEFAULT_FILTER: StatsFilter = { range: '7d', provider: 'all', projectId: null };

/** Tokens por tipo y turnos con dato, tal como los devuelve el backend. */
export interface TokenRow {
  agent: AgentId;
  model: string;
  turns: number;
  fresh: number; freshCount: number;
  cacheRead: number; cacheWrite: number;
  output: number; outputCount: number;
  partial: number; legacy: number;
}

export interface ModelRow extends TokenRow {
  completed: number;
  finished: number;
  durationMs: number;
  durationCount: number;
  successRate: number | null;
  avgSeconds: number | null;
}

export interface Kpis {
  turns: number;
  completed: number;
  finished: number;
  failed: number;
  quota: number;
  sessions: number;
  turnsPerSession: number | null;
  reliability: number | null;
  top: { agent: AgentId; model: string; turns: number } | null;
}

export interface StatsOverview {
  range: { since: number; until: number; previousSince: number | null; previousUntil: number | null };
  kpis: Kpis;
  previousKpis: Kpis | null;
  models: ModelRow[];
  previousModels: ModelRow[] | null;
  daily: (TokenRow & { day: number })[];
  projects: { projectId: string; project: string; path: string; turns: number; sessions: number }[];
  projectModels: (TokenRow & { projectId: string })[];
  tools: { category: ToolCategory; count: number }[];
}

export type ToolCategory = 'terminal' | 'edit' | 'read' | 'search' | 'web' | 'plan' | 'subagent' | 'orchestrator' | 'other';

export interface Value {
  /** Valor equivalente a tarifa API facturando toda la entrada como fresca (sin caché). */
  noCache: number;
  /** Valor con las tarifas de caché. */
  withCache: number;
  /** Ahorro estimado por caché (`noCache − withCache`, nunca negativo). */
  saved: number;
  /** Turnos con tarifa y desglose conocidos. */
  priced: number;
}

const zero = (): Value => ({ noCache: 0, withCache: 0, saved: 0, priced: 0 });

/** Valor equivalente de un conjunto de filas. Las filas sin tarifa o sin desglose no se estiman. */
export function valueOf(rows: readonly TokenRow[]): Value {
  const out = zero();
  for (const row of rows) {
    if (!isProviderId(row.agent)) continue;
    const rate = rateFor(row.agent, row.model);
    if (!rate || (row.freshCount === 0 && row.outputCount === 0)) continue;
    const input = row.fresh + row.cacheRead + row.cacheWrite;
    out.noCache += (input * rate.input + row.output * rate.output) / 1_000_000;
    out.withCache += (row.fresh * rate.input + row.cacheRead * rate.cachedInput + row.cacheWrite * rate.cacheWrite + row.output * rate.output) / 1_000_000;
    out.priced += row.turns;
  }
  out.saved = Math.max(0, out.noCache - out.withCache);
  return out;
}

export interface KpiCard {
  id: 'value' | 'saved' | 'turns' | 'reliability';
  value: number | null;
  previous: number | null;
  delta: number | null;
}

/** Las cuatro tarjetas superiores con su variación respecto al periodo anterior. */
export function kpiCards(o: StatsOverview): KpiCard[] {
  const now = valueOf(o.models);
  const before = o.previousModels ? valueOf(o.previousModels) : null;
  const card = (id: KpiCard['id'], value: number | null, previous: number | null): KpiCard =>
    ({ id, value, previous, delta: o.previousKpis ? delta(value, previous) : null });
  return [
    card('value', now.noCache, before?.noCache ?? null),
    card('saved', now.saved, before?.saved ?? null),
    card('turns', o.kpis.completed, o.previousKpis?.completed ?? null),
    card('reliability', o.kpis.reliability, o.previousKpis?.reliability ?? null),
  ];
}

export interface DayPoint {
  day: number;
  values: Record<AgentId, number>;
  turns: Record<AgentId, number>;
}

/**
 * Serie diaria continua (días sin actividad a cero) con el valor sin caché apilado por proveedor.
 * El historial completo se limita a sus últimos 90 días para que la gráfica siga siendo legible.
 */
export function dailySeries(o: StatsOverview, offsetMs: number, maxDays = 90): DayPoint[] {
  const DAY = 86_400_000;
  const dayOf = (t: number) => Math.floor((t + offsetMs) / DAY) * DAY - offsetMs;
  const end = dayOf(o.range.until - 1);
  const firstData = o.daily.reduce<number | null>((min, d) => (min == null || d.day < min ? d.day : min), null);
  let start = o.range.since > 0 ? dayOf(o.range.since) : firstData ?? end;
  start = Math.max(start, end - (maxDays - 1) * DAY);
  const points: DayPoint[] = [];
  const index = new Map<number, DayPoint>();
  for (let t = start; t <= end; t += DAY) {
    const p: DayPoint = { day: t, values: { claude: 0, codex: 0, google: 0 }, turns: { claude: 0, codex: 0, google: 0 } };
    points.push(p);
    index.set(t, p);
  }
  for (const row of o.daily) {
    const p = index.get(row.day);
    if (!p || !isProviderId(row.agent)) continue;
    p.values[row.agent] += valueOf([row]).noCache;
    p.turns[row.agent] += row.turns;
  }
  return points;
}

export interface ProjectStat { projectId: string; project: string; path: string; turns: number; sessions: number; value: number }

export function projectRanking(o: StatsOverview): ProjectStat[] {
  return o.projects.map((p) => ({ ...p, value: valueOf(o.projectModels.filter((m) => m.projectId === p.projectId)).noCache }))
    .sort((a, b) => b.turns - a.turns || b.value - a.value || a.project.localeCompare(b.project));
}

export type ModelSort = 'turns' | 'value' | 'success' | 'duration';

export interface ModelStatRow { agent: AgentId; model: string; turns: number; value: number | null; successRate: number | null; avgSeconds: number | null }

export function modelRows(o: StatsOverview, sort: ModelSort, dir: 'asc' | 'desc'): ModelStatRow[] {
  const rows = o.models.map((m) => {
    const v = valueOf([m]);
    return { agent: m.agent, model: m.model, turns: m.turns, value: v.priced > 0 ? v.noCache : null, successRate: m.successRate, avgSeconds: m.avgSeconds };
  });
  const key = (r: ModelStatRow) => sort === 'turns' ? r.turns : sort === 'value' ? r.value ?? -1 : sort === 'success' ? r.successRate ?? -1 : r.avgSeconds ?? -1;
  const sign = dir === 'asc' ? 1 : -1;
  return rows.sort((a, b) => sign * (key(a) - key(b)) || b.turns - a.turns || a.model.localeCompare(b.model));
}

