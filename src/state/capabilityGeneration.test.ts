import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/ipc';
import { useStore } from './store';

const original = useStore.getState();
afterEach(() => {
  useStore.setState(original);
  vi.restoreAllMocks();
});

// DUO-AUD-0067: un informe anterior a la generación anunciada durante la carga no queda vigente.
describe('capacidades y generación del catálogo', () => {
  it('descarta el informe atrasado y conserva uno al día', async () => {
    useStore.setState({ settings: {}, capabilities: {}, catalogs: {} });
    let resolve!: (v: unknown) => void;
    vi.spyOn(api, 'agentCapabilities')
      .mockImplementationOnce(() => new Promise((r) => { resolve = r; }) as never)
      .mockResolvedValueOnce({ agent: 'codex', checkedAt: 300, capabilities: [] } as never);
    const read = useStore.getState().refreshCapabilities('codex');
    useStore.getState().handleRunEvent({ type: 'capabilitiesChanged', agent: 'codex', checkedAt: 200 } as never);
    resolve({ agent: 'codex', checkedAt: 100, capabilities: [] });
    await read;
    expect(useStore.getState().capabilities.codex).toBeUndefined();
    await useStore.getState().refreshCapabilities('codex');
    expect(useStore.getState().capabilities.codex).toMatchObject({ checkedAt: 300 });
  });
});
