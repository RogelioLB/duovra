# Duovra 1.0.14 · Experience & Efficiency

Estado: **PUBLICADA el 02-12-2026**. [Release v1.0.14](https://github.com/yagues1/duovra/releases/tag/v1.0.14), última estable. Tag y artefactos originales firmados del commit `7ffd63f755c0e0e244f90f85458868ceff8472f6`. Actualizador público activo y web ES/EN sincronizada. Los registros de bloqueos inferiores son históricos y quedan superados por la validación final de Actions.

## Cierre definitivo · 02-12-2026

- Actualización desde 1.0.13 y conservación de datos: [run 46846095958](https://github.com/yagues1/duovra/actions/runs/46846095958), satisfactorio. SQLite íntegro; proyectos, cuentas, conversaciones, mensajes, memoria, instrucciones y preferencias conservados. Telemetría esquema 3 con agregados históricos y lotes pendientes conservados. Portátil abierto y comparación correcta aceptando exclusivamente el marcador de empaquetado Tauri UNK→NSS. Procesos cerrados.
- Se reutilizaron los seis artefactos del [run firmado 46734745349](https://github.com/yagues1/duovra/actions/runs/46734745349), sin recompilar ni modificar el producto. Las seis descargas públicas coinciden con sus hashes. `latest.json` público anuncia 1.0.14, apunta al instalador completo y conserva la firma acreditada.
- Se conservan las validaciones anteriores: Rust 293, Vitest 373, Node QA 55, contratos Analytics 48, panel 43, CodeQL cuatro lenguajes y QA nativa 23/23. No se repitieron auditorías ni QA funcional. La ejecución obsoleta 46846041162 fue cancelada y no cuenta como éxito.
- Web fuente `f6685c33`, exportación previamente validada desplegada sin recompilar: Pages `30a385ff`, https://30a385ff.duovra.pages.dev. `qa:release` público correcto en español e inglés, versión y enlaces del instalador/ZIP 1.0.14.
- Analytics permanece desplegado: ingestión `4a2e635a`, panel `5d0781e1`, compatibles con 1.0.12/13/14. App iPhone intacta.
- No se ejecutó Sandbox local ni inferencia con cuentas reales. La comprobación de actualización definitiva se realizó en Windows aislado de GitHub Actions. El flujo temporal quedó deshabilitado.
## Seguimiento de cierre · 01-12-2026

- Estado recuperado de Claude Code: worktree limpio en `6417ac0`, PR #28 en borrador. Se conservaron todos sus commits y evidencias.
- QA nativa `46672506104`: 19 recorridos correctos, fallo al enviar el objetivo parcial de Duo. Limpieza acreditada: 0 procesos activos y puerto CDP liberado. No se contabiliza como ejecución satisfactoria.
- Diagnóstico `46676220962`/`46678798777`/`46680711211`: clic y estado React correctos, con rechazo «Conversación no encontrada». Causa localizada: `bootstrap` borraba las conversaciones provisionales vacías cada vez que se consultaba sin agentes activos. La comprobación de la preferencia de aprobación del arnés activaba ese efecto y dejaba el compositor apuntando a una fila eliminada. La corrección definitiva (`9c16660`) acota la limpieza al `setup` real de Tauri, antes de abrir la interfaz. Se conservan las consultas y se añade regresión de bootstrap repetido y limpieza solo al arranque. No es un fallo del coordinador ni de la aprobación automática.
- **QA nativa completa: 23/23**, run `46689536012`, fuente `b73a838`, Tauri + WebView2 y proveedores locales simulados. Acredita las preguntas asíncronas y síncronas de Codex en el mismo turno, aprobaciones agrupadas y de sesión, streaming, contexto en vivo, inicio automático de Duo, objetivo parcial → «Continuar» → completado (`plan/build/review/fix/review`), progreso de una línea, Workbench y Ajustes. Limpieza: 73 procesos contabilizados, **0 activos**, puerto CDP y scratch liberados. Los intentos fallidos y el run `46689050040` cancelado al quedar obsoleto no cuentan como éxito.
- La QA encontró además una aserción incorrecta: exigía «Hallazgos» en una revisión sin hallazgos. Ahora comprueba la correspondencia con los datos, mantiene el orden de las secciones existentes y espera una revisión de estado y fase nuevas tras «Continuar». La construcción parcial se retiene con el fixture hasta medir el progreso, sin relajar el supervisor.
- Aprobaciones: la clave anterior solo incluía sesión, herramienta y entrada; además instalaba las sugerencias amplias de la CLI. `85441ea` y `d65f2cd` acotan la memoria a conversación/proyecto, cuenta, perfil, sesión, permisos, modo y restricciones; no instalan `updatedPermissions`. La entrega y el registro se coordinan para evitar carreras, y un canal cerrado no conserva autorizaciones fallidas.
- **CI completa** en `b73a838`, run `46689551056`: **293 Rust superadas, 0 fallos, 4 ignoradas**; telemetría por separado **36 superadas, 2 ignoradas**; **373 Vitest en 65 archivos**, TypeScript y build correctos; **48 contratos Analytics/endpoints/régimen**. **CodeQL satisfactorio en los cuatro lenguajes**, run `46689541731`. La suite Node QA local volvió a superar **55/55**, incluida la regresión del cierre abrupto de CDP.
- Analytics de producción: ingestión `4a2e635a`, panel `5d0781e1`, desplegados en ese orden y verificados por HTTP sin insertar estadísticas. El panel superó 43/43; se mantuvieron sus mejoras anteriores. [Registro completo](analytics-1.0.14-deploy.md).
- Evidencia histórica de Sandbox recuperada de `output/qa/sandbox/out-run1`: instalación limpia, actualización privada desde 1.0.13, integridad SQLite, telemetría esquema 2 → 3 y agregados anteriores conservados. Capturas de identidad de notificaciones en `output/qa/evidencias-1.0.14`. El gancho NSIS ahora comprueba además el AUMID antes de borrar el acceso heredado: conserva accesos ajenos con el mismo nombre o que no se puedan leer. Compilación NSIS mínima correcta; pendiente validarlo en la distribución final y comprobar el canal público.
- No se han ejecutado nuevas pruebas de inferencia con cuentas reales ni se ha modificado la instalación personal.
- Web ES/EN preparada con Experience & Efficiency, modalidades actuales, capturas QA nativas 1.0.14 y compositor ilustrado sincronizado. Se conservan diseño, navegación, movimiento y privacidad; compilación y QA se realizan en Actions mediante una rama temporal separada, sin incorporarla a `main` de Desktop. El despliegue público espera a la release.

## Registro histórico de preparación y bloqueos (superados)

- PR #28 integrado en `7ffd63f755c0e0e244f90f85458868ceff8472f6`. CI del merge [46734712787](https://github.com/yagues1/duovra/actions/runs/46734712787) y CodeQL [46734711417](https://github.com/yagues1/duovra/actions/runs/46734711417) satisfactorios. El código de producto y el arnés nativo coinciden con `b73a838`, que superó 23/23 nativas; los commits posteriores solo completaron documentación y capturas.
- Build firmada [46734745349](https://github.com/yagues1/duovra/actions/runs/46734745349): correcta, `build.json` acredita el merge y árbol limpio. Seis archivos preparados: instalador x64, ZIP portátil, `.exe.sig`, `latest.json`, `SHA256SUMS.txt`, `build.json`.
- Firma Tauri Ed25519 del instalador y del comentario de versión **verificadas independientemente**. Clave pública idéntica a 1.0.13, versión firmada 1.0.14, URL coherente y hashes correctos. Authenticode: `NotSigned`, igual que la distribución anterior; la firma acreditada es la del actualizador Tauri.
- Instalador SHA256: `6083e260317a9f69c7d2744085731e14e833d32b61c16c89ce56ef08d6069a54`. Portátil SHA256: `0bb8081cc266e93d389b00a30385e8ff9bd9a45daa6b2700d446e88c1023be1c`.
- Contenido del ZIP inspeccionado: binario 1.0.14 x64, WebView2Loader y avisos/licencias/icono previstos; sin fixtures ni archivos del puente QA. La build de distribución no activa `qa-isolation` ni `qa-loopback`, fija `VITE_DUOVRA_QA=0` y mantiene los endpoints de producción.
- Cuatro intentos de Sandbox final **inconcluyentes**: el supervisor estándar detuvo el arranque por `severe-paging` (tres) o `sustained-paging` (uno). No llegó a ejecutarse el recorrido del instalador. Se conservaron preflight, muestras y motivo de cada intento; no se contabilizan como pruebas superadas. Se probó 2560 y 2048 MB de memoria del recinto. A petición del usuario se cerraron Claude y Edge, conservando ChatGPT y la infraestructura de esta sesión; aun así hubo interrupciones. No se modificaron umbrales ni se desactivaron protecciones. Los procesos de las ventanas se retiraron, pero quedó un contenedor residual de Sandbox (aprox. 461 MiB). `wsb list --raw` no enumera sesiones y `hcsdiag list` denegó el acceso por falta de privilegios administrativos. Se respetó la denegación: no se intentó elevar privilegios ni alterar grupos. Hace falta retirar el recinto mediante Windows o reiniciar el equipo antes de retomar. No se acredita limpieza completa de esos intentos de Sandbox; la limpieza completa 73/0 corresponde exclusivamente a la QA nativa de Actions.
- **Bloqueo vigente**: instalación limpia final, actualización directa 1.0.13 → distribución firmada, portátil, guardia AUMID homónimo y migraciones/datos en esos artefactos finales. La evidencia histórica sobre instalador privado se conserva, pero no sustituye esta comprobación. El canal público tampoco se ha probado ni activado para 1.0.14.
- Web fuente `f6685c33a7180ddb8da71829a3530e106f23dc74`, exportación preparada y [QA Actions 46735429329](https://github.com/yagues1/duovra/actions/runs/46735429329) **8/8** (ES/EN × 1440/390 × movimiento reducido/normal): teclado, demostraciones, versión y descargas, sin desbordamiento, cero incidencias axe y cero errores de consola/red. Revisión visual escritorio/móvil realizada. No desplegada para evitar anunciar archivos aún no publicados. Rama temporal de compilación retirada y workflow temporal deshabilitado.
- Alerta Dependabot #2, `cookie` 0.18.2 (Tauri/tauri-runtime/wry), revisada: [GHSA-8wcq-xq25-7fhm](https://github.com/advisories/GHSA-8wcq-xq25-7fhm) exige `fork()` Unix y cookies privadas cifradas; el aviso excluye expresamente Windows. No afecta al objetivo distribuido. La alerta no se ha descartado en GitHub.
- Memoria persistente actualizada. No se realizó inferencia con cuentas reales ni se modificó la instalación personal.

### Continuación exacta

1. Retomar la prueba final en un Windows Sandbox que pueda arrancar sin interrupción del supervisor; los scripts incluyen guardia de usuario WDAG y rutas de limpieza del recinto verificadas.
2. Verificar instalación limpia, actualización desde 1.0.13, datos/SQLite/telemetría, identidad/AUMID y portátil con los seis artefactos del run firmado anterior. No reconstruirlos si no cambia el código.
3. Solo si pasan: crear `v1.0.14` sobre `7ffd63f`, preparar borrador con los seis adjuntos, comprobarlos y publicar estable. El canal debe apuntar a archivos ya presentes.
4. Verificar descargas públicas, hashes, firma y actualización real desde 1.0.13 en un recinto nuevo con red. Bloquear en el recinto los hosts de ingestión y reportes antes de abrir la aplicación con semillas sintéticas; así nunca se envían estadísticas ficticias.
5. Desplegar la exportación web validada a Cloudflare Pages y comprobar ES/EN, privacidad, 404 de laboratorio y redirección antigua. Completar este registro y la memoria con los recibos definitivos.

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

El efecto se midió después con una ejecución por versión y los modelos de prueba; ver «Validación». No se realizarán más pruebas de inferencia con las cuentas reales durante este cierre.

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
| 2 | Preguntas de Codex con opciones | Corregida | Sonda codex-cli 0.172 con API simulada; `turn/steer` entrega la respuesta en el turno activo; recorrido nativo acreditado en las pasadas parciales | Sin inferencia adicional con cuentas reales |
| 3 | Respuestas bruscas | Corregida | A/B medido y pruebas de `smoothText` | Con movimiento reducido se muestra cada ráfaga tal cual |
| 4 | Notas de Codex en gris | Corregida | `--text-primary` (sigue el tema); arnés | — |
| 5 | Compositor recargado | Corregida | Arnés y QA visual (compositor estrecho) | — |
| 6 | Errores de comandos desplegados | Corregida | Insignia «código N» visible; el turno fallido sigue a la vista | — |
| 7 | Configuración de Duo | Corregida | Menú y Ajustes rehechos; QA visual ES/EN | Facilidad de uso: pendiente de tu prueba |
| 8 | Barra de progreso de Duo | Corregida | Una línea, sin líneas sobre el texto; QA visual | — |
| 9 | Límites de duración | Corregida | Sin límite por defecto; vigilancia de 20 min sin actividad; pruebas Rust | Vigilancia no provocada con un proveedor real |
| 10 | Continuar tras terminar | Corregida | Rust y aplicación compilada: parcial → Continuar → corrección y revisión → completado | Sin nueva inferencia con cuentas reales |
| 11 | Transferencias internas | Corregida | Ocultas por defecto, interruptor en Detalles; fases resumidas | — |
| 12 | Panel de detalles | Corregida | Requisitos → Fases → Evidencias → Hallazgos; filas de una línea | — |
| 13 | Modalidad automática y permisos | Corregida | Interruptor visible y permisos de Codex en el menú, con las confirmaciones de siempre | — |
| 14 | Consumo de Duo | Optimizada | Causas medidas en tus ejecuciones; A/B real (−41 % de entrada en esa muestra) | Una muestra por versión; sin reducción garantizada |
| 15 | Contexto de Claude | Corregida | Ventana conservada del mismo modelo y sesión (Rust) y cálculo en vivo (vitest) | No reproduje un caso real sin porcentaje |
| 16 | Contexto en vivo | Corregida | `message.usage` (Claude) y `thread/tokenUsage/updated` (Codex); arnés | Con Claude, solo si ya hubo una ventana del mismo modelo |
| 17 | Muchas autorizaciones | Mejorada | Sondas reales: una solicitud por comando, también en paralelo; Codex en Windows pide incluso `echo`. Barra «Aprobar las N / Rechazar todas», probada en el arnés | Las CLI siguen pidiendo una por comando |
| 18 | Solicitudes duplicadas | Corregida | Memoria de autorización exacta en Duovra; sin reglas amplias ni permanentes; repetición idéntica automática y comando distinto preguntado en regresión Rust | Limitada al mismo alcance; reiniciar elimina la memoria |
| 19 | Tareas dadas por completadas | Corregida | Caso real reproducido; aplicación compilada mantiene el parcial aunque no haya hallazgos y lo completa después de Continuar | — |
| 20 | Workbench | Corregida | Errores contraídos, error acotado, datos a 340 px | — |
| 21 | Datos y diagnóstico | Corregida | Controles primero, resumen y política enlazada | — |
| 22 | Procedencia técnica en cuotas | Corregida | Retirada; se conservan fiabilidad, plan y fecha | — |
| 23 | Estadísticas | Corregida | Tasa de éxito, tiempo legible, duración media; coste plegado | — |
| 24 | Textos de cuentas | Corregida | Cabecera de una frase | — |
| 25 | Notificaciones | Corregida y probada en Sandbox | Instalador privado: nombre/logotipo correctos tras instalación limpia y actualización; capturas antes/después conservadas | Distribución final acreditada en Actions, run 46846095958 |
| — | Analytics (`4a00524`) | Integrada y desplegada | Migración esquema 3 y conservación histórica; Workers de ingestión y panel compatibles con las tres versiones | Comprobación autenticada de producción no repetida |

## Estado definitivo

Release, actualizador y web publicados. Los bloqueos de entorno y arnés anteriores quedan documentados como históricos; no cuentan como validaciones satisfactorias. La prueba intensiva con proveedores reales corresponde al usuario.
