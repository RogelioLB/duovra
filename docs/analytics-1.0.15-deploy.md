# Analytics compatible con 1.0.15 · despliegue de producción

Estado: **desplegado y comprobado el 02-12-2026**, antes de publicar 1.0.15. Ingestión `df32d97f-a33b-4b3b-a82b-af42b56da380` (antes `4a2e635a`) y panel `46397cdd-9918-4287-aca0-33a51e0709d7` (antes `5d0781e1`). Comprobación HTTP sin escribir datos: ingestión `GET` 405 y `POST {}` 400; panel `/` 302 y `/api/v1/stats` sin sesión 403. Admiten 1.0.12, 1.0.13, 1.0.14 y 1.0.15. Debajo se conserva la preparación.

## Cambio

Solo la lista cerrada de versiones de `services/analytics/contract.mjs`: `VERSION = "1.0.15"` y `VERSIONS = ["1.0.12", "1.0.13", "1.0.14", VERSION]`. 1.0.14 sigue admitida porque 1.0.15 conserva con su versión de origen los agregados que 1.0.14 deja pendientes de enviar. No cambian el esquema D1, las migraciones, la autenticación, las métricas ni los límites.

| Worker | Origen | Código respecto a lo desplegado | Pruebas | Simulación |
|---|---|---|---|---|
| Ingestión `duovra-analytics-ingest` | worktree `Duovra-1.0.15`, `services/analytics` con `wrangler.ingest.jsonc` (copiado de 1.0.14, ignorado por Git) | idéntico al de 1.0.14 publicado (`7ffd63f`) salvo la lista de versiones | contratos en la CI de `c5612f8` | `deploy --dry-run` correcto; bundle con 1.0.12–1.0.15; mismos bindings (D1, `INGEST_IP_LIMIT` 10, `INGEST_SERVICE_LIMIT` 120, `INGEST_ENABLED`, límites diarios) |
| Panel `duovra-analytics` | worktree `Duovra-Analytics-Worker-1.0.15`, rama local `prep/analytics-1.0.15` (`d998cec`, hija de `73da51a` = `5d0781e1`) con su `wrangler.jsonc` real | idéntico a `73da51a` salvo la lista de versiones y su prueba | **43/43** | `deploy --dry-run` correcto tras `dashboard/build.mjs` (10 recursos); D1, `STATS_LIMIT` 30, `ASSET_LIMIT` 60, autenticación Google |

La carpeta anterior `Duovra-Analytics-Worker` perdió su registro de worktree en la limpieza tras 1.0.14. Su contenido coincidía con `73da51a` (salvo finales de línea), así que no se tocó.

## Órdenes de despliegue (cuando se autorice)

Primero la **ingestión**, después el **panel**, y ambos antes de publicar la app.

```powershell
cd C:\Users\Javier\Desktop\Claude-Codex-Studio\Duovra-1.0.15\services\analytics
npx wrangler@4 deploy --config wrangler.ingest.jsonc
```

```powershell
cd C:\Users\Javier\Desktop\Claude-Codex-Studio\Duovra-Analytics-Worker-1.0.15
node services/analytics/dashboard/build.mjs
cd services\analytics
npx wrangler@4 deploy
```

Comprobaciones posteriores sin escribir datos: ingestión `GET` → 405 y `POST {}` → 400 (no 503); panel `/` → 302 y `/api/v1/stats` sin sesión → 403.

Vuelta atrás a las versiones activas hoy (compatibles con 1.0.14). Solo sirve mientras no se haya distribuido 1.0.15:

```powershell
npx wrangler@4 rollback 4a2e635a-edea-488b-819c-c1fe334366c5 --name duovra-analytics-ingest
```

```powershell
npx wrangler@4 rollback 5d0781e1-2396-41f5-974d-7f3273005eea --name duovra-analytics
```
