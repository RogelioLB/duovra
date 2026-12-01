# Analytics compatible con 1.0.14 · despliegue preparado (no realizado)

Estado: **preparado y verificado en seco**. No se ha desplegado nada; requiere autorización expresa.

## Por qué hacen falta dos despliegues

Los dos Workers comparten `services/analytics/contract.mjs`, que fija las versiones admitidas:

- **Ingestión** (`duovra-analytics-ingest`): `batchProblem` rechaza con `version` cualquier lote cuya versión no esté en la lista. Hoy (`8b01fddb`) admite `1.0.12` y `1.0.13`, así que los lotes de 1.0.14 se perderían.
- **Panel** (`duovra-analytics`): `parseRange` rechaza el filtro `version=1.0.14` de `/api/v1/stats`. Sin actualizarlo, el panel (y la app de iPhone, que consulta la misma API) no podría filtrar por 1.0.14.

1.0.14 conserva además los agregados pendientes de 1.0.12 y 1.0.13 con su versión de origen (esquema local 3), así que las tres versiones deben seguir admitidas.

## Cambio

Solo la lista de versiones: `VERSION = "1.0.14"` y `VERSIONS = ["1.0.12", "1.0.13", VERSION]`, con la regresión `versiones admitidas…` actualizada (1.0.15 y 1.0.14-beta siguen rechazadas). Ni el esquema D1, ni las migraciones, ni la autenticación cambian.

| Worker | Origen | Código respecto a lo desplegado | Pruebas | Simulación |
|---|---|---|---|---|
| Ingestión | worktree `Duovra-1.0.14`, `services/analytics` con `wrangler.ingest.jsonc` (copiado de 1.0.13, ignorado por Git) | idéntico a `8b01fddb` salvo la lista de versiones | contrato 32/32 | `deploy --dry-run` correcto; el bundle contiene `1.0.14`; mismos bindings (D1, `INGEST_IP_LIMIT` 10, `INGEST_SERVICE_LIMIT` 120, `INGEST_ENABLED`, límites diarios) |
| Panel | worktree `Duovra-Analytics-Worker`, rama local `prep/analytics-1.0.14` (`73da51a`, hija de `9058fee` = `520a6854`) con su `wrangler.jsonc` real | idéntico a `520a6854` salvo la lista de versiones | 43/43 (worker, Google, nativa y modelo) | `deploy --dry-run` correcto: 10 recursos, D1, `STATS_LIMIT` 30, `ASSET_LIMIT` 60 |

## Orden y órdenes (cuando se autorice)

Desplegar la **ingestión primero** (antes de que exista ninguna instalación 1.0.14 que envíe), después el panel.

```powershell
cd C:\Users\Javier\Desktop\Claude-Codex-Studio\Duovra-1.0.14\services\analytics
npx wrangler@4 deploy --config wrangler.ingest.jsonc
```

```powershell
cd C:\Users\Javier\Desktop\Claude-Codex-Studio\Duovra-Analytics-Worker\services\analytics
npx wrangler@4 deploy
```

Comprobaciones sin escribir datos: ingestión `GET` → 405 y `POST {}` → 400 (no 503); panel `/` → 302, `/api/v1/stats` sin sesión → 403.

Vuelta atrás:

```powershell
npx wrangler@4 rollback 8b01fddb-dcbf-4332-bde2-1958093de281 --name duovra-analytics-ingest
```

```powershell
npx wrangler@4 rollback 520a6854-4a45-4810-a074-9267ab073bac --name duovra-analytics
```

## Fuera de alcance

La app de Analytics para iPhone no se ha tocado ni necesita cambios: toma las versiones de la respuesta de la API (`Domain/Stats.swift`, `API/AnalyticsAPI.swift`); solo los datos sintéticos de depuración y las pruebas fijan versiones.
