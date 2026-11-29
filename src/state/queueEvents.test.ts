import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/ipc';
import type { AgentId, Conversation, Message, QueueView } from '../lib/types';
import type { Interaction } from '../lib/interactions';
import { useStore } from './store';

const cid = 'cola-a';
const another = 'cola-b';
const original = useStore.getState();
const conversation = (id: string): Conversation => ({
  id, projectId: 'p', title: id, createdAt: 1, updatedAt: 1, lastAgent: null, lastModel: null, lastEffort: null, draft: '', started: true,
});
const conversations = [conversation(cid), conversation(another)];

function message(id: string, seq: number, role: Message['role'], agent: AgentId, status: Message['status']): Message {
  return {
    id, conversationId: cid, seq, role, agent, status, model: agent === 'codex' ? 'gpt-6-luna' : 'haiku',
    effort: agent === 'codex' ? 'high' : 'medium', content: id, items: [], error: null, completedAt: null,
    contextNote: null, usage: null, attachments: [], createdAt: 1,
  };
}

afterEach(() => {
  useStore.setState(original);
  vi.restoreAllMocks();
});

describe('Eventos de la cola', () => {
  it('mantiene la autoría y el orden con un segundo turno activo y un final duplicado', () => {
    vi.spyOn(api, 'listMessages').mockResolvedValue({ messages: [], sessions: [] });
    useStore.setState({ conversations, activeConversationId: another, messages: {}, runs: {}, settings: { 'notify.taskAttention': false, 'notify.taskToast': false, 'notify.native': false } });
    const handle = useStore.getState().handleRunEvent;
    const first = {
      type: 'started' as const, conversationId: cid, runId: 'run-1', renamedTitle: null,
      userMessage: message('u1', 1, 'user', 'codex', 'done'),
      assistantMessage: message('a1', 2, 'assistant', 'codex', 'running'),
    };
    const second = {
      type: 'started' as const, conversationId: cid, runId: 'run-2', renamedTitle: null,
      userMessage: message('u2', 3, 'user', 'claude', 'done'),
      assistantMessage: message('a2', 4, 'assistant', 'claude', 'running'),
    };
    const finished = {
      type: 'finished' as const, conversationId: cid, runId: 'run-1', status: 'done',
      message: message('a1', 2, 'assistant', 'codex', 'done'),
    };
    handle(first);
    handle(first);
    handle(finished);
    handle(second);
    handle(finished);
    handle({ type: 'runReady', conversationId: cid, runId: 'run-1', steerable: true });
    expect(useStore.getState().runs[cid]).toMatchObject({ runId: 'run-2', agent: 'claude', ready: false });
    expect(useStore.getState().messages[cid].map(({ id, agent, status }) => [id, agent, status])).toEqual([
      ['u1', 'codex', 'done'], ['a1', 'codex', 'done'], ['u2', 'claude', 'done'], ['a2', 'claude', 'running'],
    ]);
    expect(useStore.getState().activeConversationId).toBe(another);
    expect(useStore.getState().activityFinish).toBeUndefined();
  });

  it('vincula la finalización al turno visible y la retira al arrancar el siguiente', () => {
    vi.spyOn(api, 'listMessages').mockResolvedValue({ messages: [], sessions: [] });
    useStore.setState({ conversations, view: 'projects', activeConversationId: cid, messages: {}, runs: {}, settings: { 'notify.taskAttention': false, 'notify.taskToast': false, 'notify.native': false } });
    const handle = useStore.getState().handleRunEvent;
    handle({
      type: 'started', conversationId: cid, runId: 'run-1', renamedTitle: null,
      userMessage: message('u1', 1, 'user', 'codex', 'done'),
      assistantMessage: message('a1', 2, 'assistant', 'codex', 'running'),
    });
    handle({ type: 'finished', conversationId: cid, runId: 'run-1', status: 'done', message: message('a1', 2, 'assistant', 'codex', 'done') });
    expect(useStore.getState().activityFinish).toMatchObject({ conversationId: cid, runId: 'run-1', agent: 'codex' });
    handle({
      type: 'started', conversationId: cid, runId: 'run-2', renamedTitle: null,
      userMessage: message('u2', 3, 'user', 'claude', 'done'),
      assistantMessage: message('a2', 4, 'assistant', 'claude', 'running'),
    });
    expect(useStore.getState().activityFinish).toBeUndefined();
    expect(useStore.getState().runs[cid].agent).toBe('claude');
  });

  it('ignora una lectura de cola anterior que termina después de la actual', async () => {
    useStore.setState({ conversations });
    let old!: (v: QueueView) => void;
    const recent: QueueView = { entries: [], pauseReason: 'cancelled', reviewMessageId: 'a1' };
    vi.spyOn(api, 'messageQueue').mockImplementationOnce(() => new Promise((resolve) => { old = resolve; }))
      .mockResolvedValueOnce(recent);
    const refresh = useStore.getState().refreshQueue;
    const first = refresh(cid);
    await refresh(cid);
    old({ entries: [], pauseReason: null, reviewMessageId: null });
    await first;
    expect(useStore.getState().queues[cid]).toEqual(recent);
  });

  it('descarta eventos y lecturas de una conversación que ya no existe', async () => {
    useStore.setState({ conversations: [conversation(another)], messages: {}, runs: {}, queues: {} });
    vi.spyOn(api, 'messageQueue').mockResolvedValue({ entries: [], pauseReason: null, reviewMessageId: null });
    useStore.getState().handleRunEvent({
      type: 'started', conversationId: cid, runId: 'run-x', renamedTitle: null,
      userMessage: message('u1', 1, 'user', 'codex', 'done'),
      assistantMessage: message('a1', 2, 'assistant', 'codex', 'running'),
    });
    await useStore.getState().refreshQueue(cid);
    expect(useStore.getState().runs[cid]).toBeUndefined();
    expect(useStore.getState().messages[cid]).toBeUndefined();
    expect(useStore.getState().queues[cid]).toBeUndefined();
  });
  it('una lectura del historial anterior a un evento no devuelve la pregunta a pendiente (DUO-AUD-0032)', async () => {
    useStore.setState({ conversations, interactions: {} });
    const question = (status: 'pending' | 'answered'): Interaction => ({
      id: 'q1', conversationId: cid, messageId: 'a1', runId: 'run-1', agent: 'claude', itemId: null, version: 1, native: true,
      createdAt: 1, resolvedAt: status === 'answered' ? 2 : null, kind: 'question', status,
      payload: { questions: [] }, answers: null,
    } as unknown as Interaction);
    let snapshot!: (v: Interaction[]) => void;
    vi.spyOn(api, 'listInteractions').mockImplementationOnce(() => new Promise((resolve) => { snapshot = resolve; }))
      .mockResolvedValueOnce([question('answered')]);
    const read = useStore.getState().loadInteractions(cid);
    useStore.getState().handleRunEvent({ type: 'interaction', conversationId: cid, interaction: question('answered') });
    snapshot([question('pending')]);
    await read;
    expect(useStore.getState().interactions[cid].map((i) => i.status)).toEqual(['answered']);
    // Una lectura posterior sin eventos intermedios sí se aplica.
    await useStore.getState().loadInteractions(cid);
    expect(useStore.getState().interactions[cid].map((i) => i.status)).toEqual(['answered']);
  });
});
