/**
 * Duo Mode en el compositor (1.0.13, simplificado en 1.0.14): un único botón. Apagado, muestra «Duo»;
 * encendido, la cadena de modelos y abre un menú con lo esencial: cómo trabaja (tres modalidades en
 * lenguaje llano), si Codex empieza sin esperar tu aprobación del plan y los permisos de Codex, que se
 * cambian aquí mismo con las mismas confirmaciones que en el compositor. Modelos y límites, en Ajustes.
 */
import { useId, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, Settings2, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Popover, MenuItem, MenuLabel, MenuSeparator } from '../ui/Popover';
import { DuoGlyph } from './DuoGlyph';
import { tr, useTr } from '../../i18n';
import { useStore } from '../../state/store';
import { api } from '../../lib/ipc';
import { duoRoles, useDuo } from '../../state/duo';
import { useAgentCatalog } from '../../hooks/useAgentCatalog';
import { permissionSummary, permissionsFor, samePermissions } from '../../lib/permissions';
import { PermissionMenu } from '../composer/PermissionMenu';
import {
  DUO_KEYS, DUO_MODALITIES, duoLimits, duoModality, modalityHint, modalityLabel, shortModel,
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
  const [view, setView] = useState<'main' | 'perm'>('main');
  const setSetting = useStore((s) => s.setSetting);
  const setPermissions = useStore((s) => s.setPermissions);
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

  return (
    <>
      <button
        ref={button}
        type="button"
        className="duo-btn composer-picker"
        data-on={enabled || undefined}
        data-warn={(enabled && unavailable) || undefined}
        onClick={() => (enabled ? (setView('main'), setOpen(!open)) : (setDuoEnabled(conv, true), onFocus()))}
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
        {view === 'perm' ? (
          <>
            <MenuItem icon={<ChevronLeft size={14} strokeWidth={1.7} />} label={tr('Permisos de Codex en Duo')} onSelect={() => setView('main')} />
            <MenuSeparator />
            <PermissionMenu agent="codex" value={codexPerms} busy={false} open={view === 'perm'} onChange={(next) => {
              if (!samePermissions(next, codexPerms)) setPermissions(conv.id, 'codex', next);
              setView('main');
            }} />
          </>
        ) : (<>
        <MenuLabel>{tr('Cómo trabaja Duo')}</MenuLabel>
        {DUO_MODALITIES.map((m) => (
          <MenuItem key={m} selected={m === modality} label={<span className="send-option"><span>{modalityLabel(m)}{m === 'verified' ? ` · ${tr('recomendada')}` : ''}</span><small>{modalityHint(m)}</small></span>}
            onSelect={() => { setModality(conv.id, m); }} />
        ))}
        <MenuSeparator />
        <MenuItem selected={limits.approval === 'auto'}
          label={<span className="send-option"><span>{tr('Empezar sin esperar mi aprobación')}</span><small>{limits.approval === 'auto'
            ? tr('Codex empieza en cuanto el plan es válido. Se detiene si hay decisiones pendientes u operaciones que no pediste.')
            : tr('Ahora revisas el plan antes de que Codex empiece.')}</small></span>}
          onSelect={() => void setSetting(DUO_KEYS.approval, limits.approval === 'auto' ? 'manual' : 'auto')} />
        <MenuItem icon={<ShieldCheck size={14} strokeWidth={1.7} />}
          label={<span className="send-option"><span>{tr('Permisos de Codex')}</span><small>{permissionSummary('codex', codexPerms)}{tr(' · las autorizaciones se siguen pidiendo')}</small></span>}
          onSelect={() => setView('perm')} />
        <MenuSeparator />
        <div className="duo-roles duo-roles-compact" role="note">
          <span className="duo-chain-line">{chain}</span>
          {unavailable && <span className="duo-warn"><TriangleAlert size={12} aria-hidden /> {tr('Hay un modelo no disponible')}</span>}
          <span className="faint">{modality === 'autonomous' ? tr('Hasta {n} ciclos de corrección.', { n: limits.maxCycles }) + ' ' : ''}{tr('Duo comparte el contexto necesario con ambos agentes.')}</span>
        </div>
        <MenuSeparator />
        <MenuItem icon={<Settings2 size={14} strokeWidth={1.7} />} label={tr('Ajustes de Duo Mode…')} onSelect={() => { setOpen(false); useStore.getState().setView('settings', 'duo'); }} />
        <MenuItem icon={<DuoGlyph size={14} />} label={tr('Desactivar Duo Mode')} onSelect={() => { setOpen(false); setDuoEnabled(conv, false); onFocus(); }} />
        </>)}
      </Popover>
    </>
  );
}

/** Clave de ajustes de un papel (para Ajustes). */
export const roleKey = (role: DuoRole) => DUO_KEYS[role];
