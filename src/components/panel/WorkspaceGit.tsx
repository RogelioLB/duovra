import { ArrowLeft, AtSign, Bot, ChevronRight, Folder, GitBranch, Minus, PanelRightOpen, Plus, Trash2, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CopyButton } from '../chat/Markdown';
import { openDiffTab } from '../chat/TimelineItems';
import { api, errorText, type GitAction, type GitEntry, type GitScope } from '../../lib/ipc';
import { parseUnified, TURN_DIFF_PATH } from '../../lib/diff';
import { basename } from '../../lib/format';
import { changeInfo, changeLines, unifiedInfo } from '../../lib/changes';
import type { AgentId, FileChange } from '../../lib/types';
import { PROVIDERS } from '../../lib/providers';
import { useStore } from '../../state/store';
import { confirmDialog } from '../ui/Dialog';
import { tr } from '../../i18n';
import { ChangeStats, DiffNotice, turnDiffTitle } from './ChangeStats';
import { ChangeRows } from './DiffParts';
import { DiffViewer } from './DiffViewer';
import { FileIdentity } from './FileIdentity';
import { fileKind, gitLetter } from './fileKinds';
import { WindowedList } from './WindowedList';
import { gitGroups, RefreshButton, useWorkspaceQuery, type GitViewResult } from './WorkspaceViews';
import { mentionInChat } from './WorkspaceFiles';

export interface LatestTurnChanges { changes: FileChange[]; agent?: AgentId | null; live: boolean }
type Selection = { kind: 'git'; path: string; scope: GitScope } | { kind: 'turn'; change: FileChange };
const EMPTY: GitEntry[] = [];

/**
 * Workbench · Cambios (1.0.22): rama actual, selector entre los cambios del último turno y el
 * estado de Git, acciones reales (preparar, quitar y descartar) y visor de diffs integrado.
 */
export function WorkspaceGit({ projectId, result, refresh, latest, root }: {
  projectId: string; result: GitViewResult; refresh: () => void; latest?: LatestTurnChanges; root?: string;
}) {
  const status = result.data;
  const entries = status?.entries ?? EMPTY;
  const groups = useMemo(() => gitGroups(entries), [entries]);
  const turnCount = latest?.changes.filter((c) => c.path !== TURN_DIFF_PATH).length ?? 0;
  const [mode, setMode] = useState<'turn' | 'git'>(() => latest?.live && latest.changes.length ? 'turn' : 'git');
  const [selected, setSelected] = useState<Selection | null>(null);
  const [busy, setBusy] = useState(false);
  // Plegado por defecto (1.0.18): miles de archivos nuevos no construyen filas hasta desplegarlos.
  const [showUntracked, setShowUntracked] = useState(false);
  const trackedLimited = status?.limited || !!result.reconciliationError;

  const apply = async (action: GitAction, paths: string[], scope?: GitScope) => {
    if (!paths.length || busy) return;
    if (action === 'discard') {
      const untracked = scope === 'untracked';
      const ok = await confirmDialog({
        title: paths.length === 1
          ? (untracked ? tr('¿Eliminar {name}?', { name: basename(paths[0]) }) : tr('¿Descartar los cambios de {name}?', { name: basename(paths[0]) }))
          : (untracked ? tr('¿Eliminar {n} archivos sin seguimiento?', { n: paths.length }) : tr('¿Descartar los cambios de {n} archivos?', { n: paths.length })),
        body: untracked
          ? tr('Los archivos se borrarán del disco. Git no los conoce, así que no se pueden recuperar desde Git.')
          : tr('Se perderán los cambios sin preparar de estos archivos. Los cambios ya preparados se conservan. No se puede deshacer desde Duovra.'),
        confirmLabel: untracked ? tr('Eliminar') : tr('Descartar'),
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      await api.gitApply(projectId, action, paths);
      if (selected?.kind === 'git' && paths.includes(selected.path)) setSelected(null);
    } catch (error) {
      useStore.getState().toast(errorText(error), 'error');
    } finally {
      setBusy(false);
      refresh();
      window.dispatchEvent(new Event('duovra:git-refresh'));
    }
  };

  if (selected) {
    return selected.kind === 'git'
      ? <GitDiffPane projectId={projectId} path={selected.path} scope={selected.scope} back={() => setSelected(null)} busy={busy} apply={apply} />
      : <TurnDiffPane change={selected.change} root={root} back={() => setSelected(null)} />;
  }

  const atLeast = (n: number, limited?: boolean) => limited ? tr('Al menos {n}', { n }) : String(n);
  const row = (scope: GitScope) => (entry: GitEntry) => <GitRow key={entry.path + scope} entry={entry} scope={scope} busy={busy}
    open={() => setSelected({ kind: 'git', path: entry.path, scope })} apply={apply} />;
  return <div className="workspace-view wg">
    <div className="wf-toolbar">
      <GitBranch size={14} aria-hidden className="wf-root-ic" />
      <span className="wg-branch" data-tip={status?.repository ? status.branch : undefined}>{status?.repository ? status.branch : tr('Repositorio Git')}</span>
      {status?.initial && <span className="wf-meta">{tr('Rama sin commits')}</span>}
      <RefreshButton label={tr('Actualizar Git')} onClick={refresh} />
    </div>
    <div className="wg-switch" role="tablist" aria-label={tr('Origen de los cambios')}>
      <button type="button" role="tab" aria-selected={mode === 'turn'} onClick={() => setMode('turn')} disabled={!latest?.changes.length}>
        <Bot size={13} aria-hidden />{tr('Último turno')}<span className="atl-pill-n">{turnCount}</span>
      </button>
      <button type="button" role="tab" aria-selected={mode === 'git'} onClick={() => setMode('git')}>
        <GitBranch size={13} aria-hidden />{tr('Estado de Git')}<span className="atl-pill-n">{status?.repository ? atLeast(groups.tracked, trackedLimited) : '—'}</span>
      </button>
    </div>
    <div className="workspace-scroll" aria-busy={result.pending || busy || undefined}>
      {mode === 'turn' ? <TurnList latest={latest} root={root} select={(change) => setSelected({ kind: 'turn', change })} /> : <>
        {result.pending && !status && <p className="workspace-note" role="status">{tr('Consultando Git…')}</p>}
        {result.error && <p className="workspace-note" role="status">{result.error} {result.retryTracked && <RefreshButton label={tr('Reintentar seguidos')} onClick={result.retryTracked} />}</p>}
        {status && !status.repository && <p className="workspace-note">{tr('La carpeta no pertenece a un repositorio Git.')}</p>}
        {status?.repository && <>
          <dl className="wg-counts">
            <div data-tone="staged"><dt>{tr('Preparados')}</dt><dd>{groups.staged.length}</dd></div>
            <div data-tone="unstaged"><dt>{tr('Sin preparar')}</dt><dd>{groups.unstaged.length}</dd></div>
            <div data-tone="untracked"><dt>{tr('Sin seguimiento')}</dt><dd>{result.untrackedPending ? '…' : result.untrackedError ? '—' : atLeast(groups.untrackedCount, result.untrackedLimited)}</dd></div>
          </dl>
          {result.reconciling && <p className="workspace-note" role="status">{tr('Comprobando rutas con cambios de ámbito…')}</p>}
          {result.reconciliationError && <p className="workspace-note" role="status">{tr('No se pudo confirmar el estado de algunas rutas.')}</p>}
          {status.limited && <p className="workspace-note">{tr('La lista está limitada.')}</p>}
          {!result.pending && !result.error && !groups.tracked && !groups.untrackedCount && <p className="workspace-note">{tr('Árbol de trabajo limpio: no hay cambios.')}</p>}
          {groups.staged.length > 0 && <GitGroup title={tr('Preparados (staged)')} count={groups.staged.length} actions={<>
            <GroupButton icon={<Minus size={12} />} label={tr('Quitar todo')} disabled={busy} onClick={() => void apply('unstage', groups.staged.map((e) => e.path))} />
          </>}><WindowedList items={groups.staged} rowHeight={30} label={tr('Preparados (staged)')} render={row('staged')} /></GitGroup>}
          {groups.unstaged.length > 0 && <GitGroup title={tr('Sin preparar (unstaged)')} count={groups.unstaged.length} actions={<>
            <GroupButton icon={<Undo2 size={12} />} label={tr('Descartar todo')} tone="danger" disabled={busy}
              onClick={() => void apply('discard', groups.unstaged.map((e) => e.path), 'unstaged')} />
            <GroupButton icon={<Plus size={12} />} label={tr('Preparar todo')} disabled={busy} onClick={() => void apply('stage', groups.unstaged.map((e) => e.path))} />
          </>}><WindowedList items={groups.unstaged} rowHeight={30} label={tr('Sin preparar (unstaged)')} render={row('unstaged')} /></GitGroup>}
          {(result.untrackedPending || result.untrackedError || groups.untrackedCount > 0) && <GitGroup title={tr('Sin seguimiento')} count={groups.untrackedCount}
            open={showUntracked} toggle={() => setShowUntracked((v) => !v)} actions={groups.untrackedCount > 0 ? <>
              <GroupButton icon={<Plus size={12} />} label={tr('Preparar todo')} disabled={busy}
                onClick={() => void apply('stage', groups.untracked.filter((e) => !e.path.endsWith('/')).map((e) => e.path))} />
            </> : result.untrackedError && result.retryUntracked ? <RefreshButton label={tr('Reintentar sin seguimiento')} onClick={result.retryUntracked} /> : null}>
            {result.untrackedLimited && <p className="workspace-note">{tr('La enumeración de archivos nuevos es incompleta.')}</p>}
            <WindowedList items={groups.untracked} rowHeight={30} label={tr('Sin seguimiento')} render={row('untracked')} />
          </GitGroup>}
        </>}
      </>}
    </div>
  </div>;
}

function GitGroup({ title, count, actions, open = true, toggle, children }: {
  title: string; count: number; actions?: React.ReactNode; open?: boolean; toggle?: () => void; children: React.ReactNode;
}) {
  return <section className="wg-group" role="group" aria-label={title}>
    <header className="wg-group-head">
      {toggle ? <button type="button" className="wg-group-toggle" aria-expanded={open} onClick={toggle}>
        <ChevronRight size={12} className="workspace-chevron" aria-hidden /><h4>{title}</h4>
      </button> : <h4>{title}</h4>}
      <span className="atl-pill-n">{count}</span>
      <span className="wg-group-actions">{actions}</span>
    </header>
    {open && children}
  </section>;
}

function GroupButton({ icon, label, onClick, disabled, tone }: { icon: React.ReactNode; label: string; onClick: () => void; disabled?: boolean; tone?: 'danger' }) {
  return <button type="button" className="wg-action" data-tone={tone} disabled={disabled} onClick={onClick}>{icon}<span>{label}</span></button>;
}

function GitRow({ entry, scope, busy, open, apply }: {
  entry: GitEntry; scope: GitScope; busy: boolean; open: () => void; apply: (action: GitAction, paths: string[], scope?: GitScope) => Promise<void>;
}) {
  const nested = entry.path.endsWith('/');
  const status = gitLetter(scope === 'staged' ? { ...entry, worktree: '.' } : entry);
  const name = basename(entry.path.replace(/\/$/, ''));
  const { Icon, tone } = fileKind(name);
  const folder = entry.path.replace(/\/$/, '').includes('/') ? entry.path.slice(0, entry.path.replace(/\/$/, '').lastIndexOf('/')) : '';
  if (nested) return <div className="workspace-row wf-row" data-nested title={tr('Carpeta con su propio repositorio Git; su contenido no se enumera.')}>
    <span className="git-nested"><Folder size={14} aria-hidden /><span className="workspace-name">{entry.path}</span></span>
    <CopyButton text={entry.path} label={tr('Copiar ruta de {name}', { name: entry.path })} />
  </div>;
  return <div className="workspace-row wf-row wg-row">
    <button type="button" title={entry.path} onClick={open}>
      <Icon size={14} aria-hidden className="wf-ic" data-tone={tone} />
      <span className="workspace-name">{name}</span>
      {folder && <span className="wf-detail">{folder}</span>}
      {status && <span className="wf-git" data-tone={status.tone} title={status.label} aria-label={status.label}>{status.letter}</span>}
    </button>
    <span className="wf-actions">
      {scope !== 'staged' && <button type="button" className="btn-icon" disabled={busy} aria-label={scope === 'untracked' ? tr('Eliminar {name}', { name }) : tr('Descartar cambios de {name}', { name })}
        data-tip={scope === 'untracked' ? tr('Eliminar archivo') : tr('Descartar cambios')} onClick={() => void apply('discard', [entry.path], scope)}>
        {scope === 'untracked' ? <Trash2 size={13} aria-hidden /> : <Undo2 size={13} aria-hidden />}
      </button>}
      {scope === 'staged'
        ? <button type="button" className="btn-icon" disabled={busy} aria-label={tr('Quitar {name} del índice', { name })} data-tip={tr('Quitar del índice (unstage)')}
          onClick={() => void apply('unstage', [entry.path])}><Minus size={14} aria-hidden /></button>
        : <button type="button" className="btn-icon" disabled={busy} aria-label={tr('Preparar {name}', { name })} data-tip={tr('Preparar (stage)')}
          onClick={() => void apply('stage', [entry.path])}><Plus size={14} aria-hidden /></button>}
    </span>
  </div>;
}

function TurnList({ latest, root, select }: { latest?: LatestTurnChanges; root?: string; select: (change: FileChange) => void }) {
  if (!latest?.changes.length) return <p className="workspace-note">{tr('El último turno del agente no cambió archivos.')}</p>;
  return <section className="wg-group" aria-label={tr('Cambios del agente')}>
    <header className="wg-group-head">
      <h4>{latest.live ? tr('Cambios del turno en curso') : tr('Cambios del último turno')}</h4>
      {latest.agent && <span className="wf-meta">{PROVIDERS[latest.agent]?.name ?? latest.agent}</span>}
    </header>
    <ChangeRows changes={latest.changes} root={root} onSelect={select} />
  </section>;
}

const scopeName = (scope: GitScope) => ({ staged: tr('Preparado (staged)'), unstaged: tr('Sin preparar (unstaged)'), untracked: tr('Sin seguimiento') })[scope];

function PaneHead({ back, path, sub, children }: { back: () => void; path: string; sub: string; children?: React.ReactNode }) {
  const { Icon, tone } = fileKind(basename(path));
  return <div className="wf-toolbar">
    <button type="button" className="btn-icon" aria-label={tr('Volver a la lista')} data-tip={tr('Volver a la lista (Esc)')} onClick={back} autoFocus>
      <ArrowLeft size={14} aria-hidden />
    </button>
    <Icon size={14} aria-hidden className="wf-ic" data-tone={tone} />
    <span className="wf-peek-title" data-tip={path}><strong>{basename(path)}</strong><small>{sub}</small></span>
    {children}
  </div>;
}

function GitDiffPane({ projectId, path, scope, back, busy, apply }: {
  projectId: string; path: string; scope: GitScope; back: () => void; busy: boolean;
  apply: (action: GitAction, paths: string[], scope?: GitScope) => Promise<void>;
}) {
  const [revision, setRevision] = useState(0);
  const read = useMemo(() => () => api.gitDiff(projectId, path, scope), [projectId, path, scope]);
  const result = useWorkspaceQuery(read, revision);
  const patch = result.data;
  const lines = useMemo(() => parseUnified(patch?.diff ?? ''), [patch]);
  const info = patch ? unifiedInfo(patch.diff) : { state: 'unavailable' as const };
  return <div className="workspace-view wf-peek" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); } }}>
    <PaneHead back={back} path={path} sub={`${scopeName(scope)} · ${path}`}>
      <span className="wg-stats"><ChangeStats info={patch?.limited ? { ...info, state: 'partial' } : info} /></span>
    </PaneHead>
    <div className="min-h-0 flex-1 overflow-auto" aria-busy={result.pending || undefined}>
      {result.pending && !patch && <p className="workspace-note" role="status">{tr('Cargando diff…')}</p>}
      {result.error && <p className="workspace-note" role="status">{result.error}</p>}
      {patch?.limited && <p className="workspace-note">{tr('El diff supera el límite de vista.')}</p>}
      {patch && !patch.diff && !patch.limited && <p className="workspace-note" role="status">{tr('El archivo ya no presenta cambios en este ámbito.')}</p>}
      {patch && <><DiffNotice info={info} />
        {lines.length > 0 && <DiffViewer lines={lines} toolbar={<span className="dv-actions">
          {scope === 'staged'
            ? <button type="button" className="wg-action" disabled={busy} onClick={() => void apply('unstage', [path])}><Minus size={12} aria-hidden /><span>{tr('Quitar del índice')}</span></button>
            : <>
              <button type="button" className="wg-action" data-tone="danger" disabled={busy} onClick={() => void apply('discard', [path], scope)}>
                {scope === 'untracked' ? <Trash2 size={12} aria-hidden /> : <Undo2 size={12} aria-hidden />}<span>{scope === 'untracked' ? tr('Eliminar') : tr('Descartar')}</span>
              </button>
              <button type="button" className="wg-action" disabled={busy} onClick={() => void apply('stage', [path])}><Plus size={12} aria-hidden /><span>{tr('Preparar')}</span></button>
            </>}
          <CopyButton text={patch.diff} label={tr('Copiar diff Git')} />
          <button type="button" className="btn-icon" aria-label={tr('Mencionar {name} en el chat', { name: basename(path) })} data-tip={tr('Insertar @ruta en el chat')}
            onClick={() => mentionInChat(path)}><AtSign size={13} aria-hidden /></button>
          <RefreshButton label={tr('Recargar diff Git')} onClick={() => setRevision((n) => n + 1)} />
        </span>} />}</>}
    </div>
  </div>;
}

function TurnDiffPane({ change, root, back }: { change: FileChange; root?: string; back: () => void }) {
  const lines = useMemo(() => changeLines(change), [change]);
  const info = changeInfo(change);
  const isFile = change.path !== TURN_DIFF_PATH;
  return <div className="workspace-view wf-peek" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); } }}>
    <PaneHead back={back} path={isFile ? change.path : turnDiffTitle(info)} sub={tr('Cambio del agente')}>
      <span className="wg-stats"><ChangeStats info={info} /></span>
    </PaneHead>
    {isFile && <p className="wg-path"><FileIdentity path={change.path} root={root} paths={[change.path]} /></p>}
    <div className="min-h-0 flex-1 overflow-auto">
      <DiffNotice info={info} />
      {lines.length > 0 && <DiffViewer lines={lines} toolbar={<span className="dv-actions">
        <button type="button" className="btn-icon" aria-label={tr('Abrir en una pestaña')} data-tip={tr('Abrir en una pestaña')} onClick={() => openDiffTab(change)}>
          <PanelRightOpen size={13} aria-hidden />
        </button>
      </span>} />}
    </div>
  </div>;
}
