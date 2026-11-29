import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/ipc';
import type { Conversation, Message, ModelCatalog, QueueView } from '../lib/types';
import { accountSelectionPending, useStore } from './store';

const key = 'accounts.active.codex';
const original = useStore.getState();
const state = useStore.getState;
const catalog: ModelCatalog = { source: 'fixture', models: [{ id: 'luna', label: 'luna', efforts: ['high'], defaultEffort: 'high', isDefault: true }] };
const queue: QueueView = { entries: [], pauseReason: null, reviewMessageId: null };
const conversation: Conversation = {
  id: 'chat', projectId: 'project', title: 'Chat', createdAt: 0, updatedAt: 0,
  lastAgent: 'codex', lastModel: 'luna', lastEffort: 'high', draft: '',
};
const message = (id: string, role: Message['role']): Message => ({
  id, conversationId: 'chat', seq: role === 'user' ? 1 : 2, role, agent: 'codex',
  status: role === 'user' ? 'done' : 'running', model: 'luna', effort: 'high',
  content: id, items: [], error: null, completedAt: null, contextNote: null,
  usage: null, attachments: [], createdAt: 1,
});
const started = {
  runId: 'run', renamedTitle: null, userMessage: message('user', 'user'), assistantMessage: message('assistant', 'assistant'),
};

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  useStore.setState({
    accounts: ['A', 'B'].map((id) => ({ id, agent: 'codex', label: id, configDir: null, createdAt: 0 })),
    conversations: [conversation], settings: { [key]: 'A' },
    prefs: { chat: { agent: 'codex', model: 'luna', effort: 'high' } },
    catalogs: { codex: catalog }, runs: {}, messages: {}, queues: {},
    toast: vi.fn(),
  });
  vi.spyOn(api, 'agentModels').mockResolvedValue(catalog);
  vi.spyOn(api, 'messageQueue').mockResolvedValue(queue);
  vi.spyOn(api, 'listMessages').mockResolvedValue({ messages: [], sessions: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
  useStore.setState(original);
});

describe('Identidad persistida del perfil para los envíos', () => {
  it('mantiene A y bloquea enviar, encolar y otro cambio mientras B no está guardada', async () => {
    const pending = deferred();
    vi.spyOn(api, 'setSetting').mockReturnValue(pending.promise);
    const submit = vi.spyOn(api, 'submitMessage').mockResolvedValue({ mode: 'queued', queue });
    const enqueue = vi.spyOn(api, 'enqueueMessage').mockResolvedValue(queue);
    const switching = state().setSetting(key, 'B');
    expect(state().settings[key]).toBe('A');
    expect(accountSelectionPending('codex')).toBe(true);
    expect(state().accountChanges.codex).toBe(true);
    expect(await state().send('chat', 'no enviar', [])).toBe(false);
    expect(await state().enqueue('chat', 'no encolar', [], false)).toBe(false);
    await expect(state().setSetting(key, null)).rejects.toThrow();
    expect(submit).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
    const failure = expect(switching).rejects.toThrow('SQLite');
    pending.reject(new Error('SQLite'));
    await failure;
    expect(state().settings[key]).toBe('A');
    expect(accountSelectionPending('codex')).toBe(false);
    expect(state().accountChanges.codex).toBe(false);
    expect(await state().send('chat', 'A sigue visible', [])).toBe(true);
    expect(submit.mock.calls[0][2]).toBe('A');
  });

  it('despacha B en directo, en cola y al interrumpir después del guardado confirmado', async () => {
    vi.spyOn(api, 'setSetting').mockResolvedValue();
    const submit = vi.spyOn(api, 'submitMessage').mockResolvedValueOnce({ mode: 'started', started }).mockResolvedValueOnce({ mode: 'queued', queue });
    const enqueue = vi.spyOn(api, 'enqueueMessage').mockResolvedValue(queue);
    const interrupt = vi.spyOn(api, 'interruptAndSubmit').mockResolvedValue({ mode: 'started', started: { ...started, runId: 'next' } });
    await state().setSetting(key, 'B');
    expect(state().settings[key]).toBe('B');
    expect(accountSelectionPending('codex')).toBe(false);
    expect(await state().send('chat', 'directo', [])).toBe(true);
    expect(await state().send('chat', 'cola', [])).toBe(true);
    expect(await state().enqueue('chat', 'encargo', [], true)).toBe(true);
    expect(await state().send('chat', 'continuar', [], { interrupt: true })).toBe(true);
    expect(submit.mock.calls.map((call) => call[2])).toEqual(['B', 'B']);
    expect(enqueue.mock.calls[0][2]).toBe('B');
    expect(interrupt.mock.calls[0][2]).toBe('B');
    expect(interrupt.mock.calls[0][0]).toBe('run');
  });

  it('transmite null al elegir explícitamente la cuenta predeterminada', async () => {
    vi.spyOn(api, 'setSetting').mockResolvedValue();
    const submit = vi.spyOn(api, 'submitMessage').mockResolvedValue({ mode: 'queued', queue });
    await state().setSetting(key, null);
    expect(await state().send('chat', 'por defecto', [])).toBe(true);
    expect(submit.mock.calls[0][2]).toBeNull();
  });

  it('rechaza una selección dañada sin despachar al perfil por defecto', async () => {
    useStore.setState({ settings: { [key]: 42 as unknown as string } });
    const submit = vi.spyOn(api, 'submitMessage').mockResolvedValue({ mode: 'queued', queue });
    const enqueue = vi.spyOn(api, 'enqueueMessage').mockResolvedValue(queue);
    expect(await state().send('chat', 'no enviar', [])).toBe(false);
    expect(await state().enqueue('chat', 'no encolar', [], false)).toBe(false);
    expect(submit).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('correlaciona catálogos con la cuenta capturada aunque A llegue después de B', async () => {
    let resolveA!: (value: ModelCatalog) => void;
    const lateA = new Promise<ModelCatalog>(resolve => { resolveA = resolve; });
    const b = { ...catalog, models: [{ ...catalog.models[0], id: 'model-b', label: 'B' }] };
    const models = vi.mocked(api.agentModels);
    models.mockReturnValueOnce(lateA).mockResolvedValueOnce(b);
    vi.spyOn(api, 'setSetting').mockResolvedValue();
    const old = state().refreshCatalog('codex', true);
    await state().setSetting(key, 'B');
    resolveA(catalog);
    await old;
    await vi.waitFor(() => expect(state().catalogs.codex).toMatchObject({ models: [{ id: 'model-b' }] }));
    expect(models.mock.calls[0][2]).toBe('A');
    expect(models.mock.calls[1][2]).toBe('B');
  });
});
