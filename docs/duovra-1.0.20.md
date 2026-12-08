# Duovra 1.0.20 — Preparación y auditoría inicial

Estado: **implementación y verificación local completadas en `feat/duovra-1.0.20`** (pendiente de build/firma e integración).
Fecha: 8 de diciembre de 2026.

Convención: **[V]** = verificado en el código o en este equipo (con evidencia `ruta:línea` o comando ejecutado). **[D]** = documentación oficial externa leída, no comprobada localmente. **[H]** = hipótesis o inferencia pendiente de comprobar.

Las rutas son relativas a la raíz del worktree salvo que se indique otra cosa.

---

## 1. Git y procedencia

| Comprobación | Resultado |
|---|---|
| `git fetch public --prune --tags` | Correcto; se podaron las ramas remotas ya integradas (`feat/duovra-1.0.16` … `1.0.19`, `docs/duovra-1.0.19-publication`) [V] |
| `public/main` | `8be6cb6` — «docs(1.0.19): registro de la publicación oficial (#39)» [V] |
| Worktree | `C:\Users\Javier\Desktop\Claude-Codex-Studio\Duovra-1.0.20` [V] |
| Rama | `feat/duovra-1.0.20`, creada con `git worktree add --no-track -b` desde `public/main` (`8be6cb6`) [V] |
| Estado tras crear | limpio, 0 cambios [V] |
| `SCHEMA_VERSION` | `2` (`src-tauri/src/db.rs:378`); sin cambios [V] |

Retirada del worktree `Duovra-1.0.19`:

- Rama `docs/duovra-1.0.19-publication` en `24b70f5`, sin cambios rastreados ni archivos sin seguimiento. `24b70f5` no es ancestro de `public/main` porque se integró por squash, pero `git diff 24b70f5 8be6cb6` está vacío: el contenido está publicado [V].
- Ignorados: `output/` (candidato `duovra-1.0.19-candidato.exe` y caché de Vitest), `src-tauri/target/`, `src-tauri/gen/`, `services/analytics/dashboard/dist/` y `services/analytics/wrangler.ingest.jsonc`. Este último, sin secretos, existe idéntico en `Duovra-1.0.18` (`cmp`) [V].
- `git worktree remove --force` sin residuo. Espacio libre en C: de 19,06 GB a 23,15 GB: **~4,10 GB liberados** [V].
- La rama local `docs/duovra-1.0.19-publication` se conserva; no se ha tocado ningún otro worktree.

Observaciones:

- El remoto oficial es `public`. La rama `main` local (Duovra 0.2.0) no se usa como referencia.
- No se ha accedido a `%APPDATA%\dev.duovra.studio.beta` ni a `%LOCALAPPDATA%\Duovra`.

---

## 2. Pendientes heredados

- **Issues abiertas en `yagues1/duovra`:** ninguna (`gh issue list --state open`) [V].
- **PR abiertas:** solo la [#34](https://github.com/yagues1/duovra/pull/34) de Dependabot (`cookie` 0.18.2 → 0.18.3), ver §3.2 [V].
- **Limitaciones de `docs/duovra-1.0.19.md` (Fase 8):**
  - Sin firma Authenticode.
  - Ningún modelo de Google autorizado en la política de pruebas; sin prueba de extremo a extremo con una cuenta de Google.
  - Refresco automático de la cuota de Claude pendiente de validar con una cuenta autorizada en Windows.
  - La web solo actualizó versión y novedades; el resto de textos sigue presentando solo Claude Code y Codex.
  - 2 avisos de Dependabot sin revisar → diagnosticados en §3.

---

## 3. Auditoría de Dependabot (`main`)

Fuente: `gh api repos/yagues1/duovra/dependabot/alerts?state=open` → 2 alertas abiertas [V].

### 3.1 Alerta #3 — `dompurify` (npm) · **alta**

| Campo | Valor |
|---|---|
| Aviso | GHSA-hrxw-jjj6-2g2j / CVE-2026-144292 |
| Resumen | Bypass de `SAFE_FOR_TEMPLATES`: un `<form>` anidado hace que una expresión de plantilla se recomponga al volver a parsear la salida saneada |
| Rango vulnerable | `< 3.5.0`; corregida en `3.5.0` (última publicada: `3.5.1`) |
| Instalada | `3.4.18`, transitiva de runtime (`package-lock.json`) [V] |
| Cadena | `mermaid@12.3.0` (`package.json:27`, fijada) → `dompurify ^3.4.17` [V] |

Exposición real:

- Duovra no importa `dompurify` directamente (`src/` sin referencias) [V].
- En el paquete `mermaid@12.3.0` las únicas apariciones de `SAFE_FOR_TEMPLATES` son el código interno de DOMPurify; mermaid nunca activa esa opción en sus llamadas a `DOMPurify.sanitize` [V, inspección del tarball].
- Duovra inicializa mermaid con `securityLevel: 'sandbox'` (`src/lib/visual/mermaid.ts:14`) [V].
- Conclusión: el escenario del aviso no es alcanzable en el uso actual [H, sin prueba dinámica]. Aun así conviene corregirlo para cerrar la alerta.

Solución recomendada:

- `npm update dompurify` (o `npm install dompurify@^3.5.1 --package-lock-only` sin añadirla a `package.json`). `3.5.x` cumple `^3.4.17`, así que solo cambia `package-lock.json` y mermaid sigue en `12.3.0`.
- La entrada ESM que resuelve Vite (`mermaid/dist/mermaid.core.mjs`) importa `dompurify` como dependencia externa, de modo que la actualización del lockfile sí llega al bundle distribuido [V]. Los builds `mermaid.esm*` y `mermaid.js` llevan DOMPurify empaquetado, pero Duovra no los usa.
- Alternativa no necesaria: subir mermaid a `12.4.1`; es un cambio mayor de superficie y no aporta nada a la alerta.
- Verificación prevista: `npm audit`, typecheck, Vitest y una comprobación visual de diagramas Mermaid.

### 3.2 Alerta #2 — `cookie` (Rust) · **moderada**

| Campo | Valor |
|---|---|
| Aviso | GHSA-8wcq-xq25-7fhm / CVE-2026-140014 |
| Resumen | Los nonces de las cookies privadas pueden repetirse en procesos que hacen `fork` |
| Rango vulnerable | `>= 0.14.0, < 0.18.3`; corregida en `0.18.3` |
| Instalada | `0.18.2` (`src-tauri/Cargo.lock`) [V] |
| Cadena | `tauri 2.12.5`, `tauri-runtime 2.12.2` y `wry 0.57.1` → `cookie = "0.18"`, sin features [V] |

Exposición real:

- Ninguna de las tres crates activa features de `cookie`, así que el módulo de cookies privadas (feature `private`) no se compila [V, `Cargo.toml` de las crates en el registro local].
- Duovra solo se distribuye para Windows, donde no hay `fork` [V].
- Conclusión: no explotable en Duovra; corrección de higiene.

Solución recomendada:

- `cargo update -p cookie --precise 0.18.3` (con `source scripts/cargo-env.sh`). `0.18` admite `0.18.3`: solo cambia `Cargo.lock`.
- La PR [#34](https://github.com/yagues1/duovra/pull/34) hace exactamente ese cambio (una línea de versión y el checksum). Su CI pasó en su día (frontend, Rust y build Windows sin firma), pero se abrió el 3/12 sobre un `main` anterior a 1.0.19. Opciones: rebasarla e integrarla en `main` o incorporar el mismo cambio en esta rama y cerrarla.
- Verificación prevista: `cargo check` y `cargo test --lib`, de uno en uno (equipo de 8 GB).

---

## 4. Correcciones de Dependabot aplicadas en `feat/duovra-1.0.20`

| Alerta | Comando | Resultado |
|---|---|---|
| #3 `dompurify` (CVE-2026-144292) | `npm update dompurify` | `3.4.18` → `3.5.1` en `package-lock.json`; `npm` informa `found 0 vulnerabilities` [V] |
| #2 `cookie` (CVE-2026-140014, PR #34) | `cargo update --manifest-path src-tauri/Cargo.toml -p cookie --precise 0.18.3` | `0.18.2` → `0.18.3` en `src-tauri/Cargo.lock` [V] |

Solo cambian los dos lockfiles; `package.json`, `Cargo.toml` y mermaid (`12.3.0`) no se tocan. La PR #34 queda redundante con esta rama y puede cerrarse al integrar 1.0.20.

---

## 5. Bloques de 1.0.20 integrados previamente en `feat/duovra-1.0.20`

Antes de reanudar los parches de runtime ya constaban tres commits en la rama:

- `a26d182` (`chore(deps)`): resolución de alertas de Dependabot para `dompurify` y `cookie`.
- `0072c64` (`style(mascot)`): retirada del aura fija en la mascota de Google para coherencia visual.
- `1bb37f8` (`refactor(settings)`): retirada de Duo Mode, Estadísticas a pantalla completa (máximo 2 decimales), reorganización de Ajustes y corrección de desplegables de modelos.

---

## 6. Correcciones de runtime y acabados de interfaz (Fases 1–6)

Toda la implementación mantiene `SCHEMA_VERSION = 2` (`src-tauri/src/db.rs`) sin migraciones SQLite y conserva la sincronización bilingüe ES/EN (`src/i18n/en.ts`).

### 6.1 Blindaje ante valores `null` (`Cannot read properties of null (reading 'replaceAll')`)
- **`src/lib/sanitizeItems.ts`**: utilidades `safeStr`, `sanitizeTimelineItem`, `mergeTimelineItem` y `sanitizeMessage` para neutralizar campos `null` procedentes de eventos streaming o cargas de SQLite, preservando `input`, `command` y `changes` entre eventos `ACTIVE` y `DONE`.
- **Frontend endurecido**: conversión explícita previa a `.replaceAll`, `.replace`, `.trim` y `.split` en `FileIdentity.tsx`, `src/lib/changes.ts`, `src/lib/localLinks.ts`, `src/lib/report.ts`, `src/lib/format.ts`, `Markdown.tsx`, `RightPanel.tsx`, `Messages.tsx`, `TimelineItems.tsx` y `src/state/store.ts`.
- **Backend (`src-tauri/src/agents/mod.rs`)**: `RunState::upsert` evita sobrescribir rutas/argumentos ya capturados durante un paso con valores vacíos o nulos al cerrar.
- **Test añadido**: `src/components/chat/GoogleNullResilience.test.tsx`.

### 6.2 Detalle real de cada acción de Google
- **`src-tauri/src/agents/google.rs`**: normalización de herramientas (`run_command`, `shell`, `bash`, `execute_command`, `terminal`, `read_file`, `write_file`, `edit_file`, `replace`, `multi_edit`, `list_dir`, `find_by_name`, `grep_search`, `search_web`), lectura de variantes de claves (`command`, `CommandLine`, `cmd`, `file_path`, `TargetFile`, `path`, `AbsolutePath`, `DirectoryPath`, `SearchPath`, `query`, `Query`, `pattern`), caché por paso en `StreamParser` y omisión de `changes` con `path: null`.
- **`src/lib/turnActivity.ts`, `src/components/chat/TimelineItems.tsx`, `src/i18n/en.ts`**: mapeo de nombres de herramientas y claves de Google para mostrar la ruta o comando concreto en el chat.
- **Tests añadidos**: `src/components/chat/GoogleTools.test.tsx` y `normaliza_herramientas_y_argumentos_google_sin_campos_nulos` (`google.rs`).

### 6.3 Traspaso fiable de contexto entre agentes y aislamiento de sesiones
- **`src-tauri/src/agents/mod.rs`**: helper `isolated_provider_session` conectado en `start_run_with_resume_policy` para impedir que el `session_id` nativo de un proveedor (Claude, Codex o Google) se envíe al CLI de otro proveedor o de otra cuenta.
- **`src-tauri/src/agents/context.rs`**: ampliación de `actions_summary` (archivos leídos y modificados incluyendo `commandActions` y `tool.name`), `detect_handoff` y `build_handoff_block` para inyectar `<agent_handoff>` con `<initial_goal>`, `<decisions>` y `<files_context>` al cambiar de agente o al retomar tras otro proveedor, respetando el presupuesto del contexto y dejando intacto el mensaje visible en UI.
- **Tests añadidos**: `aislamiento_estricto_de_sesion_nativa_por_proveedor` (`mod.rs`), `relevo_entre_claude_codex_y_google_incluye_objetivo_decisiones_y_archivos` y `relevo_con_presupuesto_ajustado_conserva_objetivo_y_respeta_limite` (`context.rs`).

### 6.4 Precisión del medidor de ventana de contexto
- **`src-tauri/src/agents/insights.rs`**: `ClaudeUsage::context_tokens` suma las claves presentes entre `input_tokens`, `cache_read_input_tokens` y `cache_creation_input_tokens` sin descartar el total cuando falta alguna clave opcional de caché.
- **`src-tauri/src/agents/claude.rs` y `google.rs`**: seguimiento monótono de `context_tokens` en vivo (más cálculo aditivo de caché en Google cuando `input` solo refleja delta sin incluir caché, preservando el caso inclusivo ya verificado).
- **`src-tauri/src/agents/mod.rs` y `src/state/store.ts`**: `merge_live_usage` y `mergeRunUsage` impiden sobrescrituras a la baja (`0` o `null`) en streaming salvo compactación explícita.
- **`src-tauri/src/agents/shared_context.rs`**: `native_window` retrocede por los mensajes de la misma sesión al recargar desde SQLite si el último turno terminó sin lectura válida o con `0` tokens.
- **Tests añadidos**: `claude_context_tokens_suma_claves_parciales_con_y_sin_cache`, `medidor_de_contexto_google_es_monotono_y_suma_cache_aditivo`, `merge_live_usage_evita_sobrescrituras_a_la_baja_en_streaming`, `ventana_nativa_recupera_contexto_previo_si_ultimo_turno_fallo_con_cero` y `src/state/storeUsage.test.ts`.

### 6.5 Cuotas rápidas en paralelo, caché SWR y refresco automático
- **Backend (`src-tauri/src/agents/mod.rs`, `claude_quota.rs`, `codex.rs`, `google.rs`, `commands.rs`, `lib.rs`)**: `QUOTA_TIMEOUT` estricto de `5 s` por proveedor, `refresh_providers_parallel` con `tokio::join!` + `tokio::time::timeout`, caché `"quota.codex"` en SQLite y comando Tauri `quota_refresh_all` (*stale-while-revalidate*: devuelve al instante los datos cacheados y refresca los 3 proveedores en paralelo emitiendo eventos `rateLimits`).
- **Frontend (`src/lib/ipc.ts`, `src/dev/mockTauri.ts`, `src/state/quota.ts`, `src/state/store.ts`)**: `QUOTA_TIMEOUT_MS = 5000` (`withTimeout`), `refreshAll` con SWR + fallback `Promise.allSettled`, `refreshForAgent` con *throttle* de `10 s` (omitido con `force`/`manual`) y disparo automático en segundo plano al terminar cada turno (`finished`), al producirse errores de límite de cuota y al cambiar de proveedor o modelo (`setPrefs`).
- **Tests añadidos**: `cuotas_en_paralelo_no_bloquean_proveedores_rapidos` (`mod.rs`) y `src/state/quotaRefresh.test.ts`.

### 6.6 Acabados pendientes de 1.0.20 (Live Preview, Workbench y tablas)
- **`src/components/chat/Markdown.tsx`**: helper `openMarkdownExternalLink` para abrir enlaces `http(s)` dentro de Live Preview con clic normal cuando hay un espacio activo (conservando `Ctrl/Meta+clic` o ausencia de espacio en navegador externo), y envoltura de tablas Markdown en `<div className="md-table-wrap">`.
- **`src/components/panel/RightPanel.tsx`**: uso de `PROVIDERS[latest.agent]` en la cabecera de cambios del último turno para mostrar correctamente el proveedor activo (incluido Google/Antigravity).
- **`src/styles/markdown.css` y `src/styles/live-preview.css`**: estilos Liquid Glass para `.md-table-wrap` (`overflow-x: auto`, `tabular-nums`, contraste sutil en cabecera/filas) y barra minimalista de Live Preview.
- **`src/lib/smoothText.ts`**: retención de filas de tabla incompletas (`| ...`) durante el streaming en `safeCut` para evitar parpadeos antes de completarse la línea.
- **Tests añadidos**: `src/components/chat/Markdown.tablesAndLinks.test.tsx` y ampliación de `src/lib/smoothText.test.ts`.

---

## 7. Verificación local ejecutada

| Comprobación | Resultado | Alcance |
|---|---|---|
| `npm run typecheck` | **OK (`0` errores)** [V] | Todo el frontend TypeScript |
| `npx vitest run` | **97 archivos, 623 tests pasados, 0 fallos** [V] | Suite completa Vitest tras los cambios finales |
| `source scripts/cargo-env.sh && cargo test --manifest-path src-tauri/Cargo.toml --lib` | **324 tests pasados, 0 fallos, 2 ignorados** [V] | Tests unitarios Rust (`telemetry::e2e_tests` ignorados por requerir servicios externos) |

