/**
 * Ajustes → Duo Mode (1.0.13, simplificado en 1.0.14). Arriba, lo que cualquiera necesita: modalidad y
 * si Codex espera a que apruebes el plan. Modelos y límites, plegados en Opciones avanzadas. Los
 * modelos se eligen entre los catálogos reales de cada CLI; si el preferido no existe en la cuenta, se
 * indica el motivo y solo se usa un modelo alternativo si el usuario lo autoriza aquí.
 */
import { useMemo, type ReactNode } from 'react';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { Card, Field, Segmented, Select } from '../ui/Controls';
import { tr, useTr } from '../../i18n';
import { catalogModels, useStore } from '../../state/store';
import { useAgentCatalog } from '../../hooks/useAgentCatalog';
import { normalizeCatalog } from '../../lib/catalog';
import { effortLabel } from '../../lib/format';
import { DuoGlyph } from '../duo/DuoGlyph';
import {
  DUO_DEFAULTS, DUO_KEYS, DUO_MODALITIES, FAMILY_LABEL, ROLE_AGENT, duoLimits, duoModality, modalityHint, modalityLabel, resolveRole,
  type DuoModality, type DuoRole, type RoleConfig,
} from '../../lib/duo';

export function DuoSettings({ header }: { header: ReactNode }) {
  useTr();
  const settings = useStore((s) => s.settings);
  const setSetting = useStore((s) => s.setSetting);
  const modality = duoModality(settings);
  const limits = duoLimits(settings);
  const reset = () => {
    for (const key of Object.values(DUO_KEYS)) void setSetting(key, null);
  };
  const num = (key: string) => (v: string) => void setSetting(key, v === '' ? null : Number(v));
  return (
    <>
      {header}
      {/* 1.0.14: lo esencial arriba y en lenguaje llano; modelos y límites, en Opciones avanzadas. */}
      <Card title={<span className="flex items-center gap-2"><DuoGlyph size={16} active />{tr('Cómo trabaja Duo')}</span>}
        description={tr('Claude planifica, Codex construye y Duovra los coordina con las CLIs que ya usas, sin servidores ni cuentas nuevas.')}>
        <Field label={tr('Modalidad')} hint={modalityHint(modality)}>
          <Segmented id="duo-modality" value={modality} onChange={(v) => void setSetting(DUO_KEYS.modality, v as DuoModality)}
            options={DUO_MODALITIES.map((m) => ({ value: m, label: modalityLabel(m) }))} />
        </Field>
        <Field label={tr('Inicio de la construcción')} hint={limits.approval === 'manual'
          ? tr('Revisas y apruebas el plan de Claude antes de que Codex empiece.')
          : tr('Codex empieza en cuanto el plan es válido. Duo se detiene igualmente si el plan tiene decisiones pendientes u operaciones que no pediste. Las autorizaciones de las herramientas se siguen pidiendo.')}>
          <Segmented id="duo-approval" value={limits.approval} onChange={(v) => void setSetting(DUO_KEYS.approval, v)}
            options={[{ value: 'manual', label: tr('Revisar el plan antes') }, { value: 'auto', label: tr('Empezar sin esperar') }]} />
        </Field>
        <p className="duo-note">{tr('Los permisos de Codex en Duo son los de la conversación: se cambian desde el menú Duo del compositor. Duo comparte con ambos agentes el contexto necesario de la conversación.')}</p>
      </Card>
      <details className="settings-advanced">
        <summary>{tr('Opciones avanzadas')}</summary>
        <Card title={tr('Modelos')} description={tr('Cada fase usa su propio modelo y esfuerzo. Duovra no cambia a otro modelo en silencio.')}>
          <RoleField role="architect" title={tr('Arquitecto · planificación')} />
          <RoleField role="builder" title={tr('Constructor · implementación')} />
          <RoleField role="reviewer" title={tr('Revisor · revisión')} />
        </Card>
        <Card title={tr('Límites')} description={tr('Duo no corta una tarea por su duración: si una fase pasa 20 minutos sin ninguna actividad del proveedor, se detiene y te pregunta. Al alcanzar un límite se conservan todos los avances.')}>
          <Field label={tr('Máximo de ciclos de corrección')} hint={tr('Solo en la modalidad Automático. Las sugerencias cosméticas nunca abren un ciclo; «Continuar» autoriza uno más.')}>
            <Select label={tr('Máximo de ciclos de corrección')} value={String(limits.maxCycles)} onChange={num(DUO_KEYS.maxCycles)}
              options={[1, 2, 3, 5, 10].map((n) => ({ value: String(n), label: String(n) }))} />
          </Field>
          <Field label={tr('Duración máxima')} hint={tr('Opcional. Cuenta desde el inicio o desde tu última aprobación o reanudación.')}>
            <Select label={tr('Duración máxima')} value={limits.maxMinutes == null ? '' : String(limits.maxMinutes)} onChange={num(DUO_KEYS.maxMinutes)}
              options={[{ value: '', label: tr('Sin límite') }, ...[30, 60, 120, 240, 480].map((n) => ({ value: String(n), label: tr('{n} min', { n }) }))]} />
          </Field>
          <Field label={tr('Reintentos de formato')} hint={tr('Si un plan o una revisión no cumple el contrato, Duovra pide corregir solo el formato.')}>
            <Select label={tr('Reintentos de formato')} value={String(limits.maxRetries)} onChange={num(DUO_KEYS.maxRetries)}
              options={[0, 1, 2, 3].map((n) => ({ value: String(n), label: String(n) }))} />
          </Field>
          <Field label={tr('Presupuesto de tokens')} hint={tr('Se aplica cuando los proveedores informan el consumo. No es un coste monetario.')}>
            <Select label={tr('Presupuesto de tokens')} value={String(limits.tokenBudget ?? '')} onChange={num(DUO_KEYS.tokenBudget)}
              options={[{ value: '', label: tr('Sin límite') }, ...[200_000, 500_000, 1_000_000, 2_000_000].map((n) => ({ value: String(n), label: n >= 1_000_000 ? `${n / 1_000_000} M` : `${n / 1000} k` }))]} />
          </Field>
        </Card>
        <div className="flex items-center justify-between gap-3">
          <p className="duo-note">{tr('Valores predeterminados: {modality}, revisar el plan antes, {cycles} ciclos y sin límite de duración.', {
            modality: modalityLabel(DUO_DEFAULTS.modality), cycles: DUO_DEFAULTS.maxCycles,
          })}</p>
          <button type="button" className="btn" onClick={reset}><RotateCcw size={13} aria-hidden /> {tr('Restablecer')}</button>
        </div>
      </details>
    </>
  );
}

function RoleField({ role, title }: { role: DuoRole; title: string }) {
  const agent = ROLE_AGENT[role];
  const catalog = useAgentCatalog(agent);
  const settings = useStore((s) => s.settings);
  const setSetting = useStore((s) => s.setSetting);
  const models = useMemo(() => (catalog && catalog !== 'loading' ? catalogModels(normalizeCatalog(catalog)) : null), [catalog]);
  const chosen = settings[DUO_KEYS[role]] as RoleConfig | null | undefined;
  const fallbacks = (settings[DUO_KEYS.fallback] ?? {}) as Partial<Record<DuoRole, RoleConfig>>;
  const resolved = resolveRole(role, models, settings);
  const current = resolved.status === 'ok' ? resolved.model : null;
  const options = models ?? [];
  const setRole = (patch: Partial<RoleConfig>) => {
    const next = { model: chosen?.model ?? '', effort: chosen?.effort ?? null, ...patch };
    void setSetting(DUO_KEYS[role], next.model ? next : null);
  };
  const setFallback = (model: string) => {
    const next = { ...fallbacks };
    if (model) next[role] = { model, effort: null };
    else delete next[role];
    void setSetting(DUO_KEYS.fallback, Object.keys(next).length ? next : null);
  };
  return (
    <Field label={<span>{title} <span className="faint">· {agent === 'claude' ? 'Claude Code' : 'Codex'}</span></span>}
      hint={resolved.status === 'unavailable'
        ? <span className="duo-warn"><TriangleAlert size={12} aria-hidden /> {resolved.reason} {tr('Elige otro modelo o autoriza uno alternativo.')}</span>
        : resolved.status === 'ok' && resolved.note ? resolved.note
        : tr('Preferido: {family}. Por defecto, el modelo de esa familia que publica el catálogo de tu cuenta.', { family: FAMILY_LABEL[role] })}>
      <Select label={tr('Modelo del {role}', { role: title })} value={chosen?.model ?? ''} onChange={(v) => setRole({ model: v, effort: null })}
        invalid={resolved.status === 'unavailable'}
        options={[{
          value: '',
          label: resolved.status === 'ok' && resolved.source === 'preferred'
            ? `${tr('Preferido ({family})', { family: FAMILY_LABEL[role] })} · ${resolved.model.label || resolved.model.id}`
            : tr('Preferido ({family})', { family: FAMILY_LABEL[role] }),
        }, ...options.map((m) => ({ value: m.id, label: m.label || m.id }))]} />
      {current && current.efforts.length > 0 && (
        <Select label={tr('Esfuerzo del {role}', { role: title })} value={chosen?.effort ?? (resolved.status === 'ok' ? resolved.effort ?? '' : '')}
          onChange={(v) => setRole({ model: chosen?.model || current.id, effort: v || null })}
          options={[{ value: '', label: tr('Predeterminado') }, ...current.efforts.map((e) => ({ value: e, label: effortLabel(e) }))]} />
      )}
      {(resolved.status === 'unavailable' || fallbacks[role]) && (
        <Select label={tr('Modelo alternativo autorizado para el {role}', { role: title })} value={fallbacks[role]?.model ?? ''} onChange={setFallback}
          options={[{ value: '', label: tr('Sin alternativo (no sustituir)') }, ...options.map((m) => ({ value: m.id, label: tr('Alternativo: {model}', { model: m.label || m.id }) }))]} />
      )}
    </Field>
  );
}
