/**
 * Ajustes → Duo Mode (1.0.13). Valores por defecto razonables y controles avanzados agrupados. Los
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
      <Card title={<span className="flex items-center gap-2"><DuoGlyph size={16} active />{tr('Cómo trabaja Duo')}</span>}
        description={tr('Claude piensa, Codex construye y Duovra los conecta. Duo usa las sesiones y permisos de las CLIs que ya tienes; no hay servidores ni cuentas nuevas. Duo comparte con ambos proveedores el contexto necesario de la conversación.')}>
        <Field label={tr('Modalidad predeterminada')} hint={modalityHint(modality)}>
          <Select label={tr('Modalidad predeterminada')} value={modality} onChange={(v) => void setSetting(DUO_KEYS.modality, v as DuoModality)}
            options={DUO_MODALITIES.map((m) => ({ value: m, label: m === 'verified' ? `${modalityLabel(m)} · ${tr('recomendada')}` : modalityLabel(m) }))} />
        </Field>
        <Field label={tr('Aprobación del plan')} hint={limits.approval === 'manual'
          ? tr('Codex no empieza hasta que apruebes el plan de Claude.')
          : tr('Si el plan es válido y no tiene decisiones pendientes ni operaciones que no pediste, Codex empieza solo. Los permisos de las herramientas se siguen pidiendo.')}>
          <Segmented id="duo-approval" value={limits.approval} onChange={(v) => void setSetting(DUO_KEYS.approval, v)}
            options={[{ value: 'manual', label: tr('Revisar antes') }, { value: 'auto', label: tr('Continuar solo') }]} />
        </Field>
      </Card>
      <Card title={tr('Modelos')} description={tr('Cada fase usa su propio modelo y esfuerzo. Duovra no cambia a otro modelo en silencio.')}>
        <RoleField role="architect" title={tr('Arquitecto · planificación')} />
        <RoleField role="builder" title={tr('Constructor · implementación')} />
        <RoleField role="reviewer" title={tr('Revisor · revisión')} />
      </Card>
      <Card title={tr('Límites')} description={tr('Evitan ciclos sin fin. Al alcanzar un límite, Duo conserva todos los avances y muestra lo pendiente.')}>
        <Field label={tr('Máximo de ciclos de corrección')} hint={tr('Solo en la modalidad Autónomo. Las sugerencias cosméticas nunca abren un ciclo.')}>
          <Select label={tr('Máximo de ciclos de corrección')} value={String(limits.maxCycles)} onChange={num(DUO_KEYS.maxCycles)}
            options={[1, 2, 3, 5, 10].map((n) => ({ value: String(n), label: String(n) }))} />
        </Field>
        <Field label={tr('Duración máxima')} hint={tr('Cuenta desde el inicio o desde tu última aprobación o reanudación.')}>
          <Select label={tr('Duración máxima')} value={String(limits.maxMinutes)} onChange={num(DUO_KEYS.maxMinutes)}
            options={[15, 30, 60, 120, 240].map((n) => ({ value: String(n), label: tr('{n} min', { n }) }))} />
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
      <div className="flex justify-end">
        <button type="button" className="btn" onClick={reset}><RotateCcw size={13} aria-hidden /> {tr('Restablecer los valores de Duo')}</button>
      </div>
      <p className="duo-note">{tr('Valores predeterminados: {modality}, aprobación manual, {cycles} ciclos y {minutes} min.', {
        modality: modalityLabel(DUO_DEFAULTS.modality), cycles: DUO_DEFAULTS.maxCycles, minutes: DUO_DEFAULTS.maxMinutes,
      })}</p>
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
