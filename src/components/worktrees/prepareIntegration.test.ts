import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../lib/ipc';
import type { Conversation } from '../../lib/types';
import type { Integration, Worktree } from '../../lib/worktrees';
import { useStore } from '../../state/store';
import { prepareIntegrationFlow } from './worktreeActions';

// DUO-AUD-0036: las instrucciones de integración nunca llegan a una conversación ajena al worktree.
const original = useStore.getState();
const worktree: Worktree = { id: 'w1', projectId: 'p1', path: 'C:/QA/w1', branch: 'feat', label: 'feat', managed: true, baseRef: 'main', retired: false, createdAt: 1, exists: true };
const conv = (id: string, projectId: string, worktreeId: string | null): Conversation => ({
  id, projectId, worktreeId, title: id, createdAt: 1, updatedAt: 1, lastAgent: null, lastModel: null, lastEffort: null, draft: '', started: true,
});
const info = { source: 'feat', target: 'main', ahead: 1, behind: 0, changed: 0, untracked: 0, files: [], conflicts: [] } as unknown as Integration;

afterEach(() => {
  useStore.setState(original);
  vi.restoreAllMocks();
});

describe('prepareIntegrationFlow', () => {
  it('no inyecta en otra conversación si el usuario navega durante la consulta', async () => {
    let resolve!: (v: Integration) => void;
    vi.spyOn(api, 'worktreeIntegration').mockImplementation(() => new Promise((r) => { resolve = r; }));
    const toast = vi.fn();
    const inject = vi.fn();
    useStore.setState({ conversations: [conv('A', 'p1', 'w1'), conv('B', 'p2', null)], activeConversationId: 'A', runs: {}, toast, injectDraft: inject });
    const flow = prepareIntegrationFlow(worktree);
    useStore.setState({ activeConversationId: 'B' });
    resolve(info);
    await flow;
    expect(inject).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.any(String), 'error');
  });

  it('usa la conversación activa del worktree si está libre', async () => {
    vi.spyOn(api, 'worktreeIntegration').mockResolvedValue(info);
    const inject = vi.fn();
    useStore.setState({ conversations: [conv('A', 'p1', 'w1')], activeConversationId: 'A', runs: {}, toast: vi.fn(), injectDraft: inject });
    await prepareIntegrationFlow(worktree);
    expect(inject).toHaveBeenCalledWith('A', expect.any(String));
  });

  it('no inyecta si la creación no deja activa una conversación del worktree', async () => {
    vi.spyOn(api, 'worktreeIntegration').mockResolvedValue(info);
    const inject = vi.fn();
    const toast = vi.fn();
    const newConversation = vi.fn(async () => { useStore.setState({ activeConversationId: 'B' }); });
    useStore.setState({ conversations: [conv('B', 'p2', null), conv('C', 'p2', null)], activeConversationId: 'C', runs: {}, toast, injectDraft: inject, newConversation });
    await prepareIntegrationFlow(worktree);
    expect(newConversation).toHaveBeenCalledWith('p1', 'w1');
    expect(inject).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.any(String), 'error');
  });
});
