import { create } from 'zustand';
import { api, errorText } from '../lib/ipc';

/**
 * Última lectura de la cuota de Codex compartida por el Dock y Ajustes (1.0.15). Las fuentes son las
 * que Duovra ya usaba: `codex_rate_limits` (account/rateLimits/read) y la notificación
 * `account/rateLimits/updated` que llega durante un turno. Sin sondeo: se lee al iniciar, al cambiar
 * de cuenta y cuando el usuario lo pide.
 */
interface CodexQuota {
  data: Record<string, unknown> | null;
  error: string | null;
  loading: boolean;
  /** Cuenta para la que se leyó (`null` = configuración predeterminada de Codex). */
  accountId: string | null;
  receivedAt: number | null;
  epoch: number;
}

interface QuotaStore {
  codex: CodexQuota;
  refreshCodex: (accountId: string | null) => Promise<void>;
  /** Publica una lectura hecha por otra vista (Ajustes) para no repetir la consulta. */
  publishCodex: (accountId: string | null, value: Record<string, unknown> | { error: string }) => void;
  applyCodexEvent: (accountId: string | null, data: unknown) => void;
  resetCodex: (accountId: string | null) => void;
}

const EMPTY: CodexQuota = { data: null, error: null, loading: false, accountId: null, receivedAt: null, epoch: 0 };

export const useQuota = create<QuotaStore>((set, get) => ({
  codex: EMPTY,
  async refreshCodex(accountId) {
    const epoch = get().codex.epoch + 1;
    set((s) => ({ codex: { ...s.codex, loading: true, error: null, accountId, epoch, ...(s.codex.accountId === accountId ? {} : { data: null, receivedAt: null }) } }));
    try {
      const data = await api.codexRateLimits(accountId);
      if (get().codex.epoch === epoch) set((s) => ({ codex: { ...s.codex, data, loading: false, receivedAt: Date.now() } }));
    } catch (e) {
      if (get().codex.epoch === epoch) set((s) => ({ codex: { ...s.codex, loading: false, error: errorText(e) } }));
    }
  },
  publishCodex(accountId, value) {
    const epoch = get().codex.epoch + 1;
    set({ codex: 'error' in value && typeof value.error === 'string'
      ? { ...get().codex, accountId, loading: false, error: value.error, epoch }
      : { data: value, error: null, loading: false, accountId, receivedAt: Date.now(), epoch } });
  },
  applyCodexEvent(accountId, data) {
    if (!data || typeof data !== 'object' || get().codex.accountId !== accountId) return;
    set((s) => ({ codex: { ...s.codex, data: data as Record<string, unknown>, error: null, loading: false, receivedAt: Date.now(), epoch: s.codex.epoch + 1 } }));
  },
  resetCodex(accountId) {
    set((s) => ({ codex: { ...EMPTY, accountId, epoch: s.codex.epoch + 1 } }));
  },
}));
