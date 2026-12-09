import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/ipc';
import { resetQuotaThrottleForTests, useQuota, withTimeout } from './quota';
import { useStore } from './store';

const initialQuota = useQuota.getState();
const initialStore = useStore.getState();

afterEach(() => {
  resetQuotaThrottleForTests();
  useQuota.setState(initialQuota);
  useStore.setState(initialStore);
  vi.restoreAllMocks();
});

describe('cuotas en paralelo, SWR, timeout y refresco automático', () => {
  it('withTimeout aborta una promesa lenta en el tiempo indicado sin afectar a las rápidas', async () => {
    const never = new Promise<string>(() => {});
    const t0 = Date.now();
    await expect(withTimeout(never, 40, 'Timeout prueba')).rejects.toThrow('Timeout prueba');
    expect(Date.now() - t0).toBeLessThan(200);
  });

  it('refreshAll ejecuta en paralelo e hidrata caché SWR al instante', async () => {
    vi.spyOn(api, 'quotaRefreshAll').mockResolvedValue({
      cached: {
        google: { groups: [{ name: 'Gemini Models', general: true, windows: [{ id: 'g5', windowDurationMins: 300, remainingPercent: 88, resetsAt: null }] }], receivedAt: Date.now() },
        claude: { a1: { windows: { five_hour: { usedPercent: 12, resetsAt: 1_900_000_000 } }, receivedAt: Date.now() } },
      },
      refreshing: true,
    });
    await useQuota.getState().refreshAll(false);
    expect(useQuota.getState().google.data).toMatchObject({ groups: expect.any(Array) });
    expect(useStore.getState().settings['quota.claude']).toMatchObject({ a1: expect.any(Object) });
  });

  it('refreshAll con fallback paralelo no bloquea proveedores rápidos si uno supera el timeout', async () => {
    vi.spyOn(api, 'quotaRefreshAll').mockResolvedValue({ refreshing: false });
    vi.spyOn(api, 'claudeQuotaRefresh').mockResolvedValue({ status: 'fresh' });
    vi.spyOn(api, 'codexRateLimits').mockImplementation(() => new Promise(() => {}));
    vi.spyOn(api, 'googleQuotaRefresh').mockResolvedValue({ groups: [] });

    const t0 = Date.now();
    await useQuota.getState().refreshAll(false, 50);
    expect(Date.now() - t0).toBeLessThan(250);
    expect(useQuota.getState().claude.status).toBe('fresh');
    expect(useQuota.getState().google.data).toEqual({ groups: [] });
  });

  it('respeta throttle automático salvo con force o al detectar error de cuota', async () => {
    const codexSpy = vi.spyOn(api, 'codexRateLimits').mockResolvedValue({ rateLimits: {} });
    await useQuota.getState().refreshForAgent('codex', { force: false });
    await useQuota.getState().refreshForAgent('codex', { force: false });
    expect(codexSpy).toHaveBeenCalledTimes(1);

    await useQuota.getState().refreshForAgent('codex', { force: true });
    expect(codexSpy).toHaveBeenCalledTimes(2);
  });

  it('lanza refresco automático al terminar un turno o al cambiar de proveedor/modelo', async () => {
    const googleSpy = vi.spyOn(api, 'googleQuotaRefresh').mockResolvedValue({ groups: [] });
    const claudeSpy = vi.spyOn(api, 'claudeQuotaRefresh').mockResolvedValue({ status: 'fresh' });

    useStore.setState({
      conversations: [
        {
          id: 'c1',
          projectId: 'p1',
          title: 'c1',
          createdAt: 1,
          updatedAt: 1,
          lastAgent: 'claude',
          lastModel: 'haiku',
          lastEffort: null,
          draft: '',
          started: true,
        },
      ],
      catalogs: {
        google: { source: 'cli', models: [{ id: 'gemini-4-neon', label: 'Gemini 4 Neon', efforts: ['medium'], isDefault: true }] },
        claude: { source: 'cli', models: [{ id: 'haiku', label: 'Haiku', efforts: ['medium'], isDefault: true }] },
      },
      runs: {
        c1: {
          runId: 'r1',
          agent: 'google',
          model: 'gemini-4-neon',
          messageId: 'm1',
          conversationId: 'c1',
          approvals: [],
          items: [],
          startedAt: 1,
          usage: null,
        },
      },
    });

    vi.spyOn(api, 'setConversationPrefs').mockResolvedValue(undefined);
    useStore.getState().setPrefs('c1', { agent: 'claude', model: 'haiku' });
    await vi.waitFor(() => expect(claudeSpy).toHaveBeenCalledTimes(1));

    useStore.getState().handleRunEvent({
      type: 'finished',
      runId: 'r1',
      conversationId: 'c1',
      status: 'failed',
      message: {
        id: 'm1',
        conversationId: 'c1',
        seq: 2,
        role: 'assistant',
        agent: 'google',
        model: 'gemini-4-neon',
        effort: null,
        content: '',
        items: [],
        status: 'failed',
        error: 'HTTP 429: usage limit exceeded',
        usage: null,
        contextNote: null,
        attachments: [],
        createdAt: 1,
        completedAt: 2,
      },
    });
    await vi.waitFor(() => expect(googleSpy).toHaveBeenCalledTimes(1));
  });
});
