# Duovra 1.0.15 · Security & Simplicity

Estado: **PUBLICADA el 02-12-2026**. [Release v1.0.15](https://github.com/yagues1/duovra/releases/tag/v1.0.15), última estable, con el actualizador público activo, Analytics compatible y la web ES/EN sincronizada. No se modificó ninguna instalación personal.

## Publicación · 02-12-2026

- **Integración**: [PR #32](https://github.com/yagues1/duovra/pull/32) en `main` con el merge `f86ac6c4894c6441d15d5cc9fe0359d707676a2d`. La CI de la PR (frontend y Rust/Windows) y CodeQL en los cuatro lenguajes salieron correctos.
- **Analytics**, desplegado antes de publicar la app y comprobado por HTTP sin escribir datos (ingestión 405/400, panel 302/403). Admite 1.0.12, 1.0.13, 1.0.14 y 1.0.15 ([procedimiento](analytics-1.0.15-deploy.md)):
  - ingestión `duovra-analytics-ingest`: `df32d97f-a33b-4b3b-a82b-af42b56da380`, antes `4a2e635a`;
  - panel `duovra-analytics`: `46397cdd-9918-4287-aca0-33a51e0709d7`, antes `5d0781e1`.
- **Artefactos firmados**: [run 46964406800](https://github.com/yagues1/duovra/actions/runs/46964406800). `build` sin clave y `sign` en el entorno `release`, aprobado por el responsable del proyecto. `build.json` acredita `f86ac6c` con el árbol limpio, y `SHA256SUMS.txt` se verificó. La firma Tauri se verificó por separado con la clave pública integrada en 1.0.14 (la misma de 1.0.15), con la versión firmada 1.0.15. `latest.json` lleva esa misma firma y la URL HTTPS de la release. Authenticode: `NotSigned`, como en las versiones anteriores.
  - Instalador SHA256: `5bcc67b55b66651ef90e73541b55c1cb949abae13970e3b6779e103ce0f0cdca`
  - Portátil SHA256: `e5f7abb6a9f84467c3902950189b2a3934fafc0e4c897ec4adecdc1b15a9bcdf`
- **Canal público**: `releases/latest` es v1.0.15. El `latest.json` público es idéntico al firmado y las descargas públicas coinciden con los hashes del workflow.
- **Actualización desde 1.0.14 por el canal público**: [run 46968956516](https://github.com/yagues1/duovra/actions/runs/46968956516), en un runner limpio de GitHub Actions con telemetría y reportes bloqueados. El 1.0.14 oficial, con datos sembrados, ofreció «Actualización disponible · 1.0.15». Desde su propia interfaz descargó, verificó, instaló y se reabrió como 1.0.15 en 8 s. Resultado: **0 filas modificadas o perdidas** y 0 archivos cambiados; solo se añadió un ajuste nuevo. 1.0.15 muestra el proyecto, las conversaciones y los mensajes conservados.
- **Web**: Cloudflare Pages `da7f8cc9` (https://da7f8cc9.duovra.pages.dev), fuente `1c2f2f0`. `qa:release` es correcto en `/` y `/en` (v1.0.15, instalador y ZIP). `/privacidad` y `/en/privacy` dan 200, `/lab` da 404 y `duovra.vercel.app` responde 308 hacia `duovra.pages.dev` conservando la ruta.
- **Marcas**: los orbes Halo mantienen los logotipos de Claude y OpenAI por decisión del responsable del proyecto, con atribuciones y aviso de no afiliación.

## Validación final · 02-12-2026

Todas las ejecuciones son de GitHub Actions sobre la rama, con fixtures locales y sin llamadas a modelos.

| Comprobación | Resultado | Evidencia |
|---|---|---|
| CI completa | Correcta en `c5612f8`: Vitest, TypeScript y build; contratos de Analytics, endpoints, régimen, firma y workflows; `cargo test --lib` **306 / 0 / 4 ignoradas**; build sin firmar | [46943330396](https://github.com/yagues1/duovra/actions/runs/46943330396) |
| QA nativa (Tauri + WebView2) | **25/25** `native-smoke-passed`: regresión 1.0.12–1.0.14, panel único de Duo (compositor y Ajustes, ES/EN), Dock con orbes y accesos sin duplicar, arrastre OLE real | [46941174310](https://github.com/yagues1/duovra/actions/runs/46941174310) |
| Arrastre y autorizaciones de adjuntos (DUO-SEC-0003) | El archivo arrastrado aparece en el compositor y el backend lo acepta y revela sus metadatos. Uno no arrastrado sigue `unavailable` y un borrador con esa ruta se rechaza («Adjunto no autorizado») | misma ejecución |
| pnpm sin debilitar DUO-SEC-0008 | Estructura real de pnpm (hardlinks desde un almacén externo y junctions): código, manifiestos, listado, catálogo y menciones funcionan. El archivo del almacén no se lee ni se referencia, tampoco a través de la junction | `proyecto_pnpm_funciona_sin_debilitar_los_hardlinks` en la CI |
| Compilación y firma separadas | `build:windows -- --stage` sin clave y firma en otro trabajo, con una clave de prueba efímera: **12/12**. Se rechaza otro commit, un SHA256SUMS ajeno, un archivo manipulado, archivos de más y un destino no vacío. `.sig` y `latest.json` son verificables con la clave de prueba y no con la integrada. `sign-windows.mjs` se niega a emitir una distribución firmada con otra clave | [46945040414](https://github.com/yagues1/duovra/actions/runs/46945040414) |
| Actualización 1.0.14 → 1.0.15 | Instalador oficial 1.0.14 (huella comprobada) con proyecto, conversaciones, mensajes, adjuntos, sesión de proveedor, cuenta con carpeta, ajustes y uso. Después, instalador 1.0.15 encima. **0 filas modificadas o perdidas** en todas las tablas, 0 archivos cambiados (perfil, carpeta de cuenta y proyecto), esquema 2 → 2. La interfaz de 1.0.15 muestra proyecto, conversaciones y mensajes (UI Automation y captura) | misma ejecución |
| Orbes con cuota real | Claude: instantánea real guardada por el backend a partir de `rate_limit_event`. Codex: una lectura real de `account/rateLimits/read`. Ninguna llamada a modelos. Estado, tono, porcentajes, ventanas y plan correctos en ES/EN (`scripts/qa/quota-real.mjs`) | local |

## Regresiones corregidas

- `abe963a`: las etiquetas de las ventanas de cuota de Claude no se traducían al cambiar de idioma (memoización sin el idioma).
- `999122f`: al arrancar, 1.0.15 habría borrado los agregados de estadísticas que 1.0.14 deja pendientes de enviar. Ahora se conservan con su versión, con una prueba de regresión. El contrato del Worker de Analytics admite 1.0.15 (**sin desplegar**).

Los ajustes del arnés (selectores del panel Duo, arrastre en el build aislado y siembra con el formato real) no cambian el producto.
