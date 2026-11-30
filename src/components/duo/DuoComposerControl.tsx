/**
 * Duo Mode en el compositor (1.0.13): un único botón. Apagado, muestra «Duo»; encendido, la cadena
 * de modelos («Duo · Opus → Sol → Opus») y abre un desplegable compacto con la modalidad, los
 * modelos de cada papel y la aprobación del plan. Los ajustes completos viven en Ajustes → Duo Mode.
 */
import { useId, useRef, useState } from 'react';
import { ChevronDown, Settings2, TriangleAlert } from 'lucide-react';
import { Popover, MenuItem, MenuLabel, MenuSeparator } from '../ui/Popover';
import { DuoGlyph } from './DuoGlyph';
import { tr, useTr } from '../../i18n';
import { useStore } from '../../state/store';
import { api } from '../../lib/ipc';
import { duoRoles, useDuo } from '../../state/duo';
import { useAgentCatalog } from '../../hooks/useAgentCatalog';
import { permissionSummary, permissionsFor } from '../../lib/permissions';
import { effortLabel } from '../../lib/format';
import {
  DUO_KEYS, DUO_MODALITIES, duoLimits, duoModality, modalityHint, modalityLabel, roleLabel, shortModel,
  type DuoModality, type DuoRole, type RoleResolution,
} from '../../lib/duo';
import type { Conversation } from '../../lib/types';

export function useDuoEnabled(conv: Conversation): boolean {
  return conv.workModes?.duo === 'on';
}

export function setDuoEnabled(conv: Conversation, enabled: boolean) {
  const store = useStore.getState();
  useStore.setState({ conversations: store.conversations.map((c) => c.id === conv.id ? { ...c, workModes: { ...c.workModes, duo: enabled ? 'on' : 'off' } } : c) });
  void api.setConversationDuo(conv.id, enabled).catch((err) => store.toast(String(err), 'error'));
}

/** Cadena compacta de modelos según la modalidad. */
export function duoChain(roles: Record<DuoRole, RoleResolution>, modality: DuoModality): string {
  const name = (r: RoleResolution) => (r.status === 'ok' ? shortModel(r.model) : r.status === 'loading' ? '…' : '?');
  const parts = [name(roles.architect), name(roles.builder)];
  if (modality !== 'quick') parts.push(name(roles.reviewer));
  return parts.join(' → ');
}

export function DuoComposerControl({ conv, onFocus }: { conv: Conversation; onFocus: () => void }) {
  useTr();
  const enabled = useDuoEnabled(conv);
  const settings = useStore((s) => s.settings);
  // Los catálogos se cargan solo cuando Duo está activo o se abre el menú.
  const [open, setOpen] = useState(false);
  useAgentCatalog('claude', enabled || open);
  useAgentCatalog('codex', enabled || open);
  useStore((s) => s.catalogs);
  const roles = duoRoles(settings);
  const chosen = useDuo((s) => s.modality[conv.id]);
  const modality = chosen ?? duoModality(settings);
  const setModality = useDuo((s) => s.setModality);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const unavailable = (Object.values(roles) as RoleResolution[]).some((r) => r.status === 'unavailable');
  const chain = duoChain(roles, modality);
  const limits = duoLimits(settings);
  const codexPerms = permissionsFor(conv, 'codex', settings);

  const roleRow = (role: DuoRole) => {
    if (modality === 'quick' && role === 'reviewer') return null;
    const r = roles[role];
    const kind = role === 'architect' ? 'plan' : role === 'builder' ? 'build' : 'review';
    return (
      <div key={role} className="duo-role-row" data-status={r.status}>
        <span className="duo-role-name">{roleLabel(kind)}</span>
        <span className="duo-role-agent">{role === 'builder' ? 'Codex' : 'Claude Code'}</span>
        <span className="duo-role-model" data-tip={r.status === 'unavailable' ? r.reason : r.status === 'ok' && r.note ? r.note : undefined}>
          {r.status === 'ok' ? <>{r.model.label || r.model.id}{r.effort && <span className="faint"> · {effortLabel(r.effort).toLowerCase()}</span>}</>
            : r.status === 'loading' ? tr('Consultando…') : <><TriangleAlert size={12} aria-hidden /> {tr('No disponible')}</>}
        </span>
      </div>
    );
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="duo-btn composer-picker"
        data-on={enabled || undefined}
        data-warn={(enabled && unavailable) || undefined}
        onClick={() => (enabled ? setOpen(!open) : (setDuoEnabled(conv, true), onFocus()))}
        aria-haspopup={enabled ? 'menu' : undefined}
        aria-expanded={enabled ? open : undefined}
        aria-controls={enabled && open ? menuId : undefined}
        aria-pressed={enabled ? undefined : false}
        aria-label={enabled ? tr('Duo Mode activo: {chain}. Modalidad {modality}', { chain, modality: modalityLabel(modality) }) : tr('Activar Duo Mode')}
        data-tip={enabled ? `${modalityLabel(modality)} · ${chain}` : tr('Duo Mode: Claude planifica, Codex construye y Duovra los coordina')}
      >
        <DuoGlyph size={15} active={enabled} />
        <span className="duo-btn-label">Duo</span>
        {enabled && <span className="duo-btn-chain">{chain}</span>}
        {enabled && <ChevronDown size={11} aria-hidden className="picker-chevron" />}
      </button>
      <Popover composerMotion open={enabled && open} onClose={() => setOpen(false)} anchor={button.current} placement="top-start" width={340}
        menuId={menuId} ariaLabel={tr('Duo Mode')} className="composer-popup duo-menu">
        <MenuLabel>{tr('Modalidad')}</MenuLabel>
        {DUO_MODALITIES.map((m) => (
          <MenuItem key={m} selected={m === modality} label={<span className="send-option"><span>{modalityLabel(m)}{m === 'verified' ? ` · ${tr('recomendada')}` : ''}</span><small>{modalityHint(m)}</small></span>}
            onSelect={() => { setModality(conv.id, m); }} />
        ))}
        <MenuSeparator />
        <MenuLabel>{tr('Modelos')}</MenuLabel>
        <div className="duo-roles" role="presentation">
          {(['architect', 'builder', 'reviewer'] as DuoRole[]).map(roleRow)}
        </div>
        <div className="perm-foot" role="note">
          {limits.approval === 'manual' ? tr('Revisarás el plan antes de que Codex empiece.') : tr('Codex empieza si el plan es válido y no hay decisiones pendientes.')}
          {' '}{tr('Permisos de Codex: {summary}.', { summary: permissionSummary('codex', codexPerms) })}
          {modality === 'autonomous' && ` ${tr('Máximo {n} ciclos de corrección.', { n: limits.maxCycles })}`}
          {' '}{tr('Duo comparte con ambos proveedores el contexto necesario de esta conversación.')}
        </div>
        <MenuSeparator />
        <MenuItem icon={<Settings2 size={14} strokeWidth={1.7} />} label={tr('Ajustes de Duo Mode…')} onSelect={() => { setOpen(false); useStore.getState().setView('settings', 'duo'); }} />
        <MenuItem icon={<DuoGlyph size={14} />} label={tr('Desactivar Duo Mode')} onSelect={() => { setOpen(false); setDuoEnabled(conv, false); onFocus(); }} />
      </Popover>
    </>
  );
}

/** Clave de ajustes de un papel (para Ajustes). */
export const roleKey = (role: DuoRole) => DUO_KEYS[role];
