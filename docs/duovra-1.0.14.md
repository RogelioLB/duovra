# Duovra 1.0.14 · Experience & Efficiency

Estado: **implementada y validada en local** en el worktree `Duovra-1.0.14`, rama `feat/duovra-1.0.14` (sin publicar ni subir). Pendiente: QA de la aplicación compilada en GitHub Actions y prueba del instalador en Sandbox, que requieren autorización.

## Procedencia

- `public/main` = `39cf633` = tag `v1.0.13` (merge de yagues1/duovra#26). La rama parte de ese commit.
- Incorpora por avance rápido `public/maint/analytics-reliability-1.0.13` (`ed907cc`, `b277538`, `4a00524`): tres commits directamente sobre `39cf633`, sin conflictos.

## Diagnóstico con evidencias

Fuentes: código de 1.0.13, CLI instaladas (Claude Code 2.1.325, codex-cli 0.172.0) y una **copia de solo lectura** de la base de datos de la instalación personal (no se modificó). De la base solo se extrajeron tamaños y contadores, nunca contenido.

### Consumo de Duo (incidencia 14)

Dos ejecuciones reales (modalidad Verificado, Opus para planificar y revisar, `gpt-6.2-sol` para construir):

| Fase | Transferencia enviada | Respuesta | Turnos | Tokens procesados | Contexto al final |
|---|---|---|---|---|---|
| Plan (Claude) | 3,7–3,9 k caracteres | 28,4–28,6 k caracteres | 5–24 | 0,60–0,96 M | 114–198 k |
| Construcción (Codex) | 31,5–31,7 k caracteres | 10–11 k | — | 18,2–24,7 M (98–99 % en caché) | 205–346 k |
| Revisión (Claude) | 57,4–57,5 k caracteres | 9,8–10,3 k | 11–15 | 2,1–2,6 M | 186–265 k |

Causas identificadas en el código:

1. **Plan muy extenso**: el contrato pide 16 secciones sin límite de extensión. Los planes reales ocupan 24 k caracteres en JSON compacto (27,9 k tal como se transfiere, con sangría) y viajan íntegros a cada fase posterior.
2. **La revisión reanuda la sesión de planificación**: Claude revisa en la misma sesión en la que exploró el proyecto, así que cada turno de revisión arrastra todo ese contexto (la revisión empezó con 114–198 k tokens ya ocupados y los procesó en cada uno de sus 11–15 turnos).
3. **Duplicación con el motor de contexto**: las transferencias y respuestas de la propia ejecución Duo (que ya contienen el plan) se añaden además como «historial no visto» de cada fase (hasta 6 k caracteres por mensaje).
4. **Reexploración del constructor**: la transferencia pide a Codex «comprobar primero el estado real del proyecto» sin aprovechar los archivos que el arquitecto ya identificó.

No se ha medido aún el efecto de las correcciones con proveedores reales; ver «Validación».

### Objetivos no cumplidos (incidencia 19)

En las dos ejecuciones reales la revisión devolvió `approved_with_notes` con criterios de aceptación `partial` (2) y `unverified` (1), y Duovra las cerró como «Completada con observaciones», con 0 problemas pendientes. Causa: el resultado se deriva del veredicto del revisor y solo los requisitos `unmet` cuentan como incumplidos.

### Contexto de Claude (incidencias 15 y 16)

- Los mensajes de Claude sí guardan `contextTokens` y `contextWindow` (resultado de la CLI, `modelUsage`). El indicador no se refresca mientras hay una ejecución (`if (busy) return`) y solo lee lo persistido al terminar.
- Codex publica `thread/tokenUsage/updated` durante el turno; Claude Code publica el uso de cada petición en los mensajes `assistant` del flujo (`message.usage`), pero no la ventana hasta el `result`.

### Notificaciones (incidencia 25)

En este equipo hay dos accesos directos del menú Inicio con el mismo AUMID `dev.duovra.studio.beta`: `Duovra.lnk` (actual) y `Duovra Studio Beta.lnk`, de la instalación beta anterior, que sigue instalada en `%LOCALAPPDATA%\Duovra Studio Beta` con el ejecutable y el logotipo antiguos. El plugin de notificaciones usa el identificador como AUMID, y Windows resuelve nombre e icono a partir de esos accesos directos.

### Preguntas de Codex (incidencia 2)

Duovra ya muestra `item/tool/requestUserInput`, pero Codex 0.172 solo ofrece esa herramienta en el modo plan (`default_mode_request_user_input` está «under development» y desactivada). En el modo normal Codex escribe la pregunta y sus opciones como texto.

## Plan por bloques

1. **Chat**: pasos contraídos por defecto (también los fallidos, con insignia visible), notas de actividad en color principal, revelado progresivo del texto en streaming, compositor más limpio y opciones de respuesta para preguntas de Codex.
2. **Duo**: configuración simplificada (modalidad clara, aprobación automática visible, avanzado plegado), progreso compacto, sin límite de duración en el uso normal (vigilancia de bloqueo conservada), continuar tras un resultado incompleto, transferencias ocultas por defecto, panel de detalles con jerarquía.
3. **Eficiencia**: plan conciso con límites por sección, transferencia compacta, revisión en sesión nueva, exclusión de la propia ejecución del historial compartido y constructor que parte de los archivos ya identificados. Medición antes/después de las transferencias con datos reproducibles.
4. **Permisos**: reproducción con API simulada de las solicitudes de Claude y Codex, deduplicación y agrupación segura.
5. **Objetivos**: estado por requisito (cumplido, parcial, bloqueado, pendiente) y resultado derivado de los requisitos, no solo del veredicto.
6. **Workbench, Ajustes y estadísticas**: errores contraídos, rejilla equilibrada, privacidad resumida con enlace a la política, cuotas sin procedencia técnica.
7. **Notificaciones**: identidad registrada para el AUMID y limpieza segura del acceso directo heredado.
8. **Analytics**: corrección de `maint/analytics-reliability-1.0.13` integrada; compatibilidad con 1.0.14.

## Validación (01-12-2026, este equipo: Windows 11, 8 GB)

| Comprobación | Resultado |
|---|---|
| `cargo test --locked --lib` (paralelo, como CI; caché de Rust de 1.0.12) | **289 superadas, 0 fallos**, 4 ignoradas (las mismas de 1.0.13). Después se añadió una regresión más: `duo::` 58/58. |
| `npx vitest run` | **65 archivos, 370 pruebas superadas** |
| `npx tsc --noEmit` | sin errores |
| Contratos Node de QA (`scripts/qa/*.test.mjs`, `native-isolated`) | 54/54 |
| `services/analytics` (`node --test`, con `dashboard/dist` generado en local) | 32/32 |
| QA visual de Duo (`scripts/qa/duo-visual.mjs`, arnés simulado) | 29/29: escenas, ventanas 920×640 y 720×560, escala 125 %, inglés, matiz alternativo y movimiento reducido |
| Sondas con CLI reales y API simulada, sin modelos (`codex-questions-probe`, `codex-approvals-probe`, `claude-approvals-probe`) | ver incidencias 2, 17 y 18 |
| Duo con proveedores reales, **una ejecución** «economy» (Claude Haiku 5.5 / Medio y Codex `gpt-6-luna` / Alto; IDs comprobados con `check-test-models.mjs`) | superada; ver abajo |

### Ejecución real de Duo: 1.0.13 frente a 1.0.14

Mismo arnés (`src-tauri/src/duo/real_tests.rs`), misma tarea (`clamp.mjs`), modalidad Verificado. Una ejecución por versión: es una muestra, no una medición estadística.

| | 1.0.13 (30-11-2026) | 1.0.14 |
|---|---|---|
| Transferencia de construcción / revisión | 8 018 / 10 123 caracteres | 5 635 / 8 137 |
| Respuesta del arquitecto (plan) | 5 598 caracteres | 3 538 |
| Entrada procesada: plan / construcción / revisión | 25,0 k / 194,3 k / 40,8 k tokens | 16,9 k / 115,8 k / 20,2 k |
| Contexto de la revisión | 21,2 k (sesión de la planificación) | 10,6 k (sesión nueva, comprobado por su `sessionId`) |
| Total de entrada / salida | 260,0 k / 6,8 k | 152,9 k / 6,0 k |
| Duración | 156 s | 101 s |
| Resultado | completada con observaciones, 4/4 criterios cumplidos | completada con observaciones; objetivo **pendiente de verificar**: el revisor añadió `REQ1` desde la solicitud original y dejó 2 criterios sin verificar (no puede usar Git) |

A raíz de esta ejecución, la transferencia de revisión indica ahora si el HEAD cambió desde el inicio (dato que Duovra ya observaba), con la regresión `el_revisor_sabe_si_hubo_commits_por_lo_que_observo_duovra`. No se repitió con proveedores reales para no consumir más.

### Estimación sobre tus ejecuciones reales (copia de solo lectura)

Un script local (fuera del repositorio) reconstruye con los tamaños de las dos ejecuciones con Opus/Sol: plan transferido un 13-14 % menor por ir en JSON compacto (en dos fases), 9,7-12 k caracteres de historial duplicado que ya no se envían por fase, y hasta 1,7-2,2 M tokens de contexto heredado que la revisión ya no reprocesa (114-198 k por turno × 11-15 turnos; cota superior, en su mayor parte en caché). No es una medición de 1.0.14 con esos modelos.

### Streaming (incidencia 3)

Arnés simulado, mismo guion (257 caracteres en 3 ráfagas), medido en el DOM por fotograma con Playwright: 1.0.13 pinta **3 saltos** (80, 144 y 33 caracteres); 1.0.14, **46 incrementos** (mediana 4, máximo 26) a lo largo de ~3,5 s.

## Relación de incidencias

| # | Incidencia | Estado | Validación | Limitaciones |
|---|---|---|---|---|
| 1 | Vista detallada desplegada sola | Corregida | `Step` sin apertura automática; arnés | — |
| 2 | Preguntas de Codex con opciones | Corregida | Sonda con codex-cli 0.172 real (API simulada): en modo normal publica `agentMessage` con `delivery: async` y `questions`; regresiones Rust y vitest; tarjeta probada en el arnés | No acreditado con un modelo real que decida preguntar |
| 3 | Respuestas bruscas | Corregida | A/B medido y pruebas de `smoothText` | Con movimiento reducido se muestra cada ráfaga tal cual |
| 4 | Notas de Codex en gris | Corregida | `--text-primary` (sigue el tema); arnés | — |
| 5 | Compositor recargado | Corregida | Arnés y QA visual (compositor estrecho) | — |
| 6 | Errores de comandos desplegados | Corregida | Insignia «código N» visible; el turno fallido sigue a la vista | — |
| 7 | Configuración de Duo | Corregida | Menú y Ajustes rehechos; QA visual ES/EN | Facilidad de uso: pendiente de tu prueba |
| 8 | Barra de progreso de Duo | Corregida | Una línea, sin líneas sobre el texto; QA visual | — |
| 9 | Límites de duración | Corregida | Sin límite por defecto; vigilancia de 20 min sin actividad; pruebas Rust | Vigilancia no provocada con un proveedor real |
| 10 | Continuar tras terminar | Corregida | Simulación de extremo a extremo | Sin ejecución real de «Continuar» |
| 11 | Transferencias internas | Corregida | Ocultas por defecto, interruptor en Detalles; fases resumidas | — |
| 12 | Panel de detalles | Corregida | Requisitos → Fases → Evidencias → Hallazgos; filas de una línea | — |
| 13 | Modalidad automática y permisos | Corregida | Interruptor visible y permisos de Codex en el menú, con las confirmaciones de siempre | — |
| 14 | Consumo de Duo | Optimizada | Causas medidas en tus ejecuciones; A/B real (−41 % de entrada en esa muestra) | Una muestra por versión; sin reducción garantizada |
| 15 | Contexto de Claude | Corregida | Ventana conservada del mismo modelo y sesión (Rust) y cálculo en vivo (vitest) | No reproduje un caso real sin porcentaje |
| 16 | Contexto en vivo | Corregida | `message.usage` (Claude) y `thread/tokenUsage/updated` (Codex); arnés | Con Claude, solo si ya hubo una ventana del mismo modelo |
| 17 | Muchas autorizaciones | Mejorada | Sondas reales: una solicitud por comando, también en paralelo; Codex en Windows pide incluso `echo`. Barra «Aprobar las N / Rechazar todas», probada en el arnés | Las CLI siguen pidiendo una por comando |
| 18 | Solicitudes duplicadas | Corregida (causa) | Ningún `tool_use` se pide dos veces; «Aprobar en esta sesión» de 1.0.13 guardaba reglas en `.claude/settings.local.json`; ahora queda en la sesión (medido) | Con redirecciones, Claude Code puede volver a preguntar |
| 19 | Tareas dadas por completadas | Corregida | Caso real reproducido en simulación; ejecución real con objetivo «pendiente de verificar» | — |
| 20 | Workbench | Corregida | Errores contraídos, error acotado, datos a 340 px | — |
| 21 | Datos y diagnóstico | Corregida | Controles primero, resumen y política enlazada | — |
| 22 | Procedencia técnica en cuotas | Corregida | Retirada; se conservan fiabilidad, plan y fecha | — |
| 23 | Estadísticas | Corregida | Tasa de éxito, tiempo legible, duración media; coste plegado | — |
| 24 | Textos de cuentas | Corregida | Cabecera de una frase | — |
| 25 | Notificaciones | Corregida en el instalador | Causa comprobada aquí; ganchos verificados contra la plantilla de la CLI | **Sin probar con un instalador real ni actualizando desde 1.0.13** |
| — | Analytics (`4a00524`) | Integrada | 289 pruebas Rust (con regresión de conservación de 1.0.13); contrato 1.0.14: 32/32 | Ingestión **no desplegada** |

## Qué no se ha hecho

- QA de la aplicación compilada: en este equipo la compilación nativa se detuvo por memoria en 1.0.13; se hace con `.github/workflows/qa-native.yml`, que requiere subir la rama.
- Instalador y actualización 1.0.13 → 1.0.14 en Sandbox (incidencia 25).
- Despliegue del contrato de ingestión de Analytics en Cloudflare.
- Publicación, etiqueta y web.
