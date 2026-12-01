# Analytics compatible con 1.0.14 · despliegue de producción

Estado: **desplegado y comprobado el 01-12-2026**, con autorización para el cierre de 1.0.14. La preparación histórica queda documentada debajo.

| Worker | Versión anterior comprobada | Versión activa tras el despliegue |
|---|---|---|
| `duovra-analytics-ingest` | `8b01fddb-dcbf-4332-bde2-1958093de281` | `4a2e635a-edea-488b-819c-c1fe334366c5` |
| `duovra-analytics` | `520a6854-4a45-4810-a074-9267ab073bac` | `5d0781e1-2396-41f5-974d-7f3273005eea` |

Se desplegó primero la ingestión desde el worktree 1.0.14, después el panel desde `prep/analytics-1.0.14` (`73da51a`). Ambos dry-run se repitieron correctamente y se conservaron los bindings. El panel volvió a superar sus **43 pruebas**; la selección de pruebas local de ingestión/Google/modelo superó **31** (la cifra histórica 32 corresponde a otra selección). La CI completa de `d65f2cd` superó **48 contratos de Analytics/endpoints/régimen**.

Verificación HTTP posterior, sin insertar estadísticas: ingestión `GET /api/v1/ingest` → **405**, `POST {}` → **400**; panel `/` → **302** a `/auth/login`, `/api/v1/stats` sin sesión → **403**. El contrato de ambos bundles admite `1.0.12`, `1.0.13` y `1.0.14`. Se conserva contrato v2, D1, autenticación Google y nativa, caché GitHub, 15 métricas, privacidad, consentimiento, retención y límite de consultas de producción **30/min**. La aplicación de iPhone no se modificó. No se generaron estadísticas de prueba en producción.

La configuración sigue usando los recursos existentes del plan gratuito; no se añadieron recursos ni servicios de pago.

## Por qué hacen falta dos despliegues

Los dos Workers comparten `services/analytics/contract.mjs`, que fija las versiones admitidas:

- **Ingestión** (`duovra-analytics-ingest`): antes del despliegue, `8b01fddb` solo admitía `1.0.12` y `1.0.13`; los lotes de 1.0.14 se habrían rechazado.
- **Panel** (`duovra-analytics`): antes del despliegue, `parseRange` rechazaba `version=1.0.14` de `/api/v1/stats`.

1.0.14 conserva además los agregados pendientes de 1.0.12 y 1.0.13 con su versión de origen (esquema local 3), así que las tres versiones deben seguir admitidas.

## Cambio

Solo la lista de versiones: `VERSION = "1.0.14"` y `VERSIONS = ["1.0.12", "1.0.13", VERSION]`, con la regresión `versiones admitidas…` actualizada (1.0.15 y 1.0.14-beta siguen rechazadas). Ni el esquema D1, ni las migraciones, ni la autenticación cambian.

| Worker | Origen | Código respecto a lo desplegado | Pruebas | Simulación |
|---|---|---|---|---|
| Ingestión | worktree `Duovra-1.0.14`, `services/analytics` con `wrangler.ingest.jsonc` (copiado de 1.0.13, ignorado por Git) | idéntico a `8b01fddb` salvo la lista de versiones | contrato 32/32 | `deploy --dry-run` correcto; el bundle contiene `1.0.14`; mismos bindings (D1, `INGEST_IP_LIMIT` 10, `INGEST_SERVICE_LIMIT` 120, `INGEST_ENABLED`, límites diarios) |
| Panel | worktree `Duovra-Analytics-Worker`, rama local `prep/analytics-1.0.14` (`73da51a`, hija de `9058fee` = `520a6854`) con su `wrangler.jsonc` real | idéntico a `520a6854` salvo la lista de versiones | 43/43 (worker, Google, nativa y modelo) | `deploy --dry-run` correcto: 10 recursos, D1, `STATS_LIMIT` 30, `ASSET_LIMIT` 60 |

## Orden y órdenes utilizados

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

Referencias históricas de vuelta atrás: **no utilizarlas después de distribuir 1.0.14 sin conservar la compatibilidad con sus lotes**. Una corrección posterior debe mantener las tres versiones admitidas.

```powershell
npx wrangler@4 rollback 8b01fddb-dcbf-4332-bde2-1958093de281 --name duovra-analytics-ingest
```

```powershell
npx wrangler@4 rollback 520a6854-4a45-4810-a074-9267ab073bac --name duovra-analytics
```

## Fuera de alcance

La app de Analytics para iPhone no se ha tocado ni necesita cambios: toma las versiones de la respuesta de la API (`Domain/Stats.swift`, `API/AnalyticsAPI.swift`); solo los datos sintéticos de depuración y las pruebas fijan versiones.
