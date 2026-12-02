# Duovra 1.0.15 · Security & Simplicity

Estado: **preparada, sin publicar**. Rama `feat/duovra-1.0.15` (sin PR ni fusión), versión 1.0.15 en los manifiestos. No se ha publicado, fusionado ni desplegado nada, y no se ha modificado ninguna instalación personal.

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

## Preparado para la publicación

- **Marcas**: se mantienen los logotipos de Claude y OpenAI en los orbes Halo. Fue una decisión explícita del responsable del proyecto, consciente del riesgo de uso de marca (las directrices de Anthropic y OpenAI piden permiso previo; la licencia CC0 de Simple Icons solo cubre los trazados). `THIRD_PARTY_NOTICES.md` y el aviso integrado conservan las atribuciones y la ausencia de afiliación.
- **Denominación**: *Rápido* se llama «Fast» en inglés en la app, el README y la web.
- **Analytics**: ingestión y panel compatibles con 1.0.15, preparados y simulados sin desplegar ([procedimiento](analytics-1.0.15-deploy.md)).
- **Web**: rama local `feat/web-1.0.15` de `duovra-web-prototype` (`1c2f2f0`), sin subir ni desplegar: versión 1.0.15, novedades y Duo ES/EN, capturas nativas de 1.0.15 y portada con el Dock global y los orbes Halo. Compila; revisada en escritorio (ES) y móvil (EN), sin desbordamiento.
- **Release**: notas generadas por la compilación preparada y descripción de la PR en `output/release-1.0.15/`. Después de `c5612f8` solo ha cambiado documentación (avisos, README y registros).

## Pasos de publicación (requieren autorización)

1. Abrir la PR `feat/duovra-1.0.15` → `main` e integrarla.
2. Desplegar Analytics: primero la ingestión, después el panel.
3. Ejecutar **Preparar release firmada de Windows** con `1.0.15`. Verificar los artefactos y la firma con la clave pública integrada, etiquetar `v1.0.15` y publicar la release.
4. Probar la actualización por el canal público desde 1.0.14 y desplegar la web (`docs/RELEASE-WEB-SYNC.md`).
