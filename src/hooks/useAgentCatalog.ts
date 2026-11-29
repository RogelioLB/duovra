import { useEffect, useState } from 'react';
import { normalizeCatalog } from '../lib/catalog';
import { api, errorText } from '../lib/ipc';
import type { ModelCatalog } from '../lib/types';
import type { AgentId } from '../lib/types';
import { ensureCatalog, useStore } from '../state/store';

type CatalogView = ModelCatalog | { error: string } | 'loading';

export function useAgentCatalog(agent: AgentId, enabled = true) {
  const catalog = useStore((s) => s.catalogs[agent]);
  useEffect(() => {
    if (enabled) ensureCatalog(agent);
  }, [agent, enabled]);
  return catalog;
}

/**
 * Catálogo de la cuenta de destino elegida (DUO-AUD-0073), no el de la cuenta activa: el editor de
 * cola puede dirigir un encargo a otra cuenta con modelos distintos. `null` es la cuenta
 * predeterminada del agente. Una respuesta de otra combinación agente/cuenta nunca se muestra.
 */
export function useTargetCatalog(agent: AgentId, accountId: string | null, enabled = true): CatalogView {
  const key = `${agent}\u0000${accountId ?? ''}`;
  const [loaded, setLoaded] = useState<{ key: string; catalog: CatalogView }>();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void api.agentModels(agent, false, accountId).then(
      (raw) => { if (alive) setLoaded({ key, catalog: normalizeCatalog(raw) }); },
      (error) => { if (alive) setLoaded({ key, catalog: { error: errorText(error) } }); },
    );
    return () => { alive = false; };
  }, [key, enabled]);
  return loaded?.key === key ? loaded.catalog : 'loading';
}
