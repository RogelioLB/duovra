# Duovra 1.0.20 — Preparación y auditoría inicial

Estado: **borrador inicial.** Entorno limpio creado y auditoría de dependencias hecha; sin cambios de producto.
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
