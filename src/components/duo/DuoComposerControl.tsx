/**
 * Duo Mode en el compositor (1.0.13; panel unificado en 1.0.15). Un único botón: apagado muestra «Duo»
 * y lo activa; encendido muestra la cadena de modelos y abre un panel sin submenús con toda la
 * configuración (modalidad, agentes, modelos, esfuerzo, aprobación, permisos de Codex y límites).
 * Ajustes → Duo Mode usa el mismo panel para los valores predeterminados.
 */
import { useId, useRef, useState } from 'react';
import { ChevronDown, TriangleAlert } from 'lucide-react';
import { Popover } from '../ui/Popover';
import { Switch } from '../ui/Controls';
import { DuoGlyph } from './DuoGlyph';
import { DuoConfigPanel } from './DuoConfigPanel';
import { tr, useTr } from '../../i18n';
import { useStore } from '../../state/store';
import { api } from '../../lib/ipc';
import { duoRoles, useDuo } from '../../state/duo';
import { useAgentCatalog } from '../../hooks/useAgentCatalog';
import {
  duoModality, modalityLabel, shortModel,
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
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const unavailable = (Object.values(roles) as RoleResolution[]).some((r) => r.status === 'unavailable');
  const chain = duoChain(roles, modality);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="duo-btn composer-picker"
        data-on={enabled || undefined}
        data-warn={(enabled && unavailable) || undefined}
        onClick={() => (enabled ? setOpen(!open) : (setDuoEnabled(conv, true), onFocus()))}
        aria-haspopup={enabled ? 'dialog' : undefined}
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
      <Popover composerMotion open={enabled && open} onClose={() => setOpen(false)} anchor={button.current} placement="top-start" width={392}
        menuId={menuId} role="dialog" ariaLabel={tr('Duo Mode')} className="composer-popup duo-menu">
        <header className="duo-config-head">
          <DuoGlyph size={16} active />
          <span className="duo-config-name">Duo Mode</span>
          {unavailable && <span className="duo-warn" role="status"><TriangleAlert size={12} aria-hidden /> {tr('Hay un modelo no disponible')}</span>}
          <Switch checked label={tr('Desactivar Duo Mode')} onChange={() => { setOpen(false); setDuoEnabled(conv, false); onFocus(); }} />
        </header>
        <DuoConfigPanel conv={conv} />
      </Popover>
    </>
  );
}
