# Duo Mode · Duovra 1.0.13

## Cambios en 1.0.15 · Simplicity

La configuración de Duo es un único panel sin submenús (`src/components/duo/DuoConfigPanel.tsx`), el mismo en el botón Duo del compositor y en Ajustes → Duo Mode:

- **Modalidad**: control segmentado con iconos; la explicación de cada una aparece en su ayuda emergente. En el compositor se aplica a la conversación; en Ajustes es la predeterminada.
- **Agentes y modelos**: una fila por papel (Planifica · Claude Code, Construye · Codex, Revisa · Claude Code) con modelo y esfuerzo del catálogo real de la cuenta. Si un modelo no está disponible se indica y solo se usa un alternativo autorizado en esa misma fila. En «Rápido», el revisor aparece atenuado.
- **Revisar el plan antes de construir**: interruptor activado por defecto; al desactivarlo se muestra la advertencia.
- **Permisos de Codex** (solo en el compositor, son de la conversación): dos desplegables (Sandbox y Aprobación); las opciones que reducen protecciones no se aplican hasta confirmarlas en el propio panel.
- Los desplegables del panel tienen una altura máxima de 236 px y, en ventanas de menos de 700 px de alto, el panel se compacta para caber sin desplazamiento.
- **Avanzado**, plegado: ciclos, duración, reintentos de formato, presupuesto de tokens y Restablecer.

La lógica de coordinación y las validaciones del backend no cambian.

## Cambios en 1.0.14 · Experience & Efficiency

El menú usa «Rápido», «Con revisión» y «Automático». La opción «Empezar sin esperar mi aprobación» permite comenzar la construcción cuando el plan es válido; las decisiones bloqueantes y las operaciones fuera de lo solicitado siguen requiriendo intervención. Modelos y límites están en Opciones avanzadas.

No hay límite de duración por defecto; se mantiene la protección de 20 minutos sin actividad del proveedor. El resultado se deriva de los requisitos: los parciales o pendientes de verificar no se anuncian como cumplidos. «Continuar y resolver lo pendiente» parte del trabajo existente. Las transferencias internas se ocultan por defecto y pueden consultarse en Detalles.

La revisión usa una sesión nueva y las fases evitan reenviar su propia ejecución como historial. Una comparación real por versión observó 260.000 → 153.000 tokens de entrada y 156 → 101 segundos; es una muestra, sin garantía de reducción. Duo tampoco garantiza resultados libres de errores. [Validación de 1.0.14](duovra-1.0.14.md).

**Claude piensa. Codex construye. Duovra los conecta.**

Duo Mode (en español, Modo Duo) es una modalidad de ejecución integrada en las conversaciones de Duovra. Con una sola solicitud, Claude Code analiza el proyecto y prepara un plan, Codex lo implementa y, según la modalidad, Claude revisa los cambios efectivos y Codex corrige lo que encuentre. Duovra coordina cada fase dentro de la misma conversación.

No es un proveedor, un modelo ni un servicio: no hay servidores de coordinación, MCP, cuentas ni API propias. Duo usa las CLI oficiales que el usuario ya tiene instaladas, con sus sesiones, autenticaciones y permisos.

Estado: **implementado en la rama `feat/duovra-1.0.13` y validado con Claude Code y Codex reales y en la aplicación compilada (30-11-2026), sin publicar.** Ver [Estado de implementación](#estado-de-implementación) y [Pruebas y evidencias](#pruebas-y-evidencias).

## Objetivos

- Aprovechar a la vez las capacidades de Claude Code y Codex, en lugar de alternar a mano.
- Resultado planificado, implementado y, cuando corresponde, revisado por el otro proveedor.
- Sin afirmaciones falsas: Duovra distingue lo **declarado** por un agente de lo **observado** por Duovra y de lo **verificado** con herramientas.
- Sin ampliar permisos, sin bucles infinitos y sin relanzar nada por su cuenta tras un cierre inesperado.

## Modalidades

| Modalidad | Fases | Resultado |
|---|---|---|
| **Planificar y construir** (`quick`) | Claude planifica → Codex construye → Duovra valida | Rápida. Nivel de verificación «observado por Duovra, sin revisión independiente». |
| **Verificado** (`verified`, predeterminada) | … → Claude revisa los cambios efectivos | Si la revisión pide correcciones, Duovra se detiene y el usuario decide (corregir con Codex o terminar). |
| **Autónomo** (`autonomous`) | … → Codex corrige → Claude vuelve a revisar, hasta cumplir los criterios o agotar los límites | Solo los hallazgos **bloqueantes** y **relevantes** (o requisitos incumplidos) abren un ciclo. Las sugerencias cosméticas y los desacuerdos de criterio nunca prolongan la ejecución. |

## Arquitectura

```
Compositor ──duo_start──▶ duo::start ──▶ SQLite (duo_runs, duo_phases)
                               │
                               ▼
                  duo::start_phase ──▶ Studio::start_duo_run ──▶ start_run_for (turno normal)
                               ▲                                     │ adaptador Claude / Codex
                               │                                     ▼ streaming, permisos, cancelación
            duo::phase_finished ◀──── Studio::persist_finished (resultado guardado)
                               │
            validar (Git + comandos observados + contrato) ──▶ siguiente fase o espera del usuario
                               │
                       evento `duo-event` ──▶ state/duo.ts ──▶ DuoCard · compositor · Activity Center
```

### Componentes reutilizados

- **Turnos**: cada fase es un turno ordinario (`Studio::start_run_for`) con su mensaje de usuario y de asistente. Reutiliza los adaptadores (`agents/claude.rs`, `agents/codex.rs`), el streaming, la cronología normalizada, las aprobaciones, la cancelación, los checkpoints, el diario de resultados y la recuperación de mensajes.
- **Contexto compartido y memoria**: el motor de contexto existente añade a cada fase las instrucciones del proyecto, la memoria autorizada (incluido el objetivo de la conversación, Goals) y el historial que esa sesión no ha visto. Duo no crea otro sistema de contexto.
- **Cuentas y catálogos**: `ProviderTarget` y el registro de capacidades (`capabilities::catalog`, sin coste).
- **Cola**: los mensajes normales enviados durante una ejecución Duo se encolan y se despachan al terminar.
- **Activity Center, Workbench, worktrees y Live Preview**: sin cambios de comportamiento; Duo trabaja en el directorio de la conversación (principal o worktree).

### Componentes nuevos

| Archivo | Papel |
|---|---|
| `src-tauri/src/duo/state.rs` | Estados, transiciones válidas, modalidades, fases y pasos. |
| `src-tauri/src/duo/contract.rs` | Contratos versionados, extracción, validación, datos prohibidos, operaciones sensibles y clasificación de evidencias. |
| `src-tauri/src/duo/handoff.rs` | Documentos de transferencia de cada fase. |
| `src-tauri/src/duo/evidence.rs` | Git observado por Duovra, huella de solo lectura, exclusión y redacción de secretos. |
| `src-tauri/src/duo/mod.rs` | Coordinador: inicio, fases, avance, límites, acciones del usuario, vigilancia de duración y resumen. |
| `src-tauri/src/db/duo.rs` | Tablas `duo_runs` y `duo_phases`, compare-and-set y recuperación. |
| `src/lib/duo.ts`, `src/state/duo.ts` | Tipos, resolución de modelos y estado de la interfaz. |
| `src/components/duo/*` | Glifo, control del compositor y tarjeta de la ejecución. |
| `src/components/settings/DuoSettings.tsx` | Ajustes → Duo Mode. |

Cambios en código existente (mínimos y acotados): `SendRequest`/`Run` llevan un vínculo interno `duo` (nunca llega desde la interfaz); `start_run_for` rechaza turnos ajenos a Duo mientras haya una ejecución Duo activa y anuncia el inicio de las fases; `persist_finished` avisa al coordinador; la cola no despacha mientras Duo está activa; el adaptador de Claude usa en las fases de solo lectura el modo restringido con lista blanca de herramientas y sin MCP, y deniega cualquier otra herramienta.

## Contratos

Cada agente entrega su documento en un bloque cercado al final de su respuesta. Duovra extrae el **último** bloque con la etiqueta exacta recorriendo las líneas (no con expresiones regulares sobre texto libre), lo deserializa en tipos estrictos y valida su coherencia. La respuesta original del agente se conserva siempre en el historial.

| Contrato | Bloque | Contenido |
|---|---|---|
| `duovra.duo.plan/1` | ` ```duo-plan ` | objetivo, alcance, requisitos funcionales y técnicos, restricciones, decisiones de arquitectura, archivos relevantes, fases → tareas (con dependencias), criterios de aceptación, pruebas, riesgos, casos límite, operaciones prohibidas, decisiones pendientes (bloqueantes o no) y condiciones de finalización. Campos desconocidos: rechazado. |
| `duovra.duo.report/1` | ` ```duo-report ` | tareas completadas y pendientes, archivos modificados/creados/eliminados, decisiones, desviaciones justificadas, pruebas ejecutadas con su resultado, problemas, bloqueos, riesgos, evidencias y `needsAuthorization`. |
| `duovra.duo.review/1` | ` ```duo-review ` | veredicto (`approved`, `approved_with_notes`, `changes_required`, `blocked`, `incomplete`), alcance revisado, estado de cada requisito, hallazgos (id, severidad, archivo, línea, descripción, impacto, evidencia, corrección), valoración de las pruebas y lo no revisado. |

Validaciones: identificadores únicos, dependencias existentes y sin ciclos, rutas relativas que no salen del proyecto, límites de tamaño, textos recortados con aviso. Los textos con forma de credencial se ocultan. Duovra corrige un veredicto incoherente **a la baja**: «aprobado» con hallazgos bloqueantes o relevantes, o con requisitos incumplidos, pasa a «requiere correcciones». La identidad de la ejecución y la solicitud original no las aporta el agente: las guarda Duovra.

**Recuperación controlada.** Si un plan o una revisión no cumple el contrato, Duovra pide a Claude (en la misma sesión) que corrija solo el formato, con la lista de problemas. El número de reintentos es configurable (predeterminado: 1). Agotado, la ejecución espera al usuario; la respuesta original sigue disponible. Un informe de Codex sin estructura no detiene la ejecución: solo cuenta lo observado.

**Salida estructurada nativa.** Claude Code 2.1.325 publica `--json-schema` y Codex App Server acepta `outputSchema` en `turn/start`. No se usan en 1.0.13 porque su comportamiento en streaming no está acreditado en este equipo (dónde llega el resultado y cómo convive con las herramientas). Queda como mejora futura verificable con los arneses de API simulada existentes.

## Máquina de estados

Estados: `created`, `planning`, `awaitingApproval`, `preparingHandoff`, `building`, `validating`, `reviewing`, `fixing`, `awaitingIntervention`, `paused`, `cancelling`, `cancelled`, `completed`, `completedWithNotes`, `incomplete`, `failed`. Finales: los cinco últimos.

Transiciones principales (tabla completa y probada en `duo/state.rs`):

```
created → planning → awaitingApproval ─aprobar─▶ preparingHandoff → building → validating
                  └─(auto, sin bloqueos)─────────▶ preparingHandoff
validating → completed | completedWithNotes | incomplete          (Planificar y construir)
validating → reviewing → completed | completedWithNotes | incomplete
reviewing → preparingHandoff → fixing → validating → reviewing …   (Autónomo, hasta el límite)
cualquier fase → awaitingIntervention | paused | cancelling → cancelled
incomplete | completedWithNotes → reviewing                        (repetir solo la revisión)
```

Protecciones:

- **Persistencia como fuente de verdad**: el estado vive en SQLite, no en React. Cada cambio usa compare-and-set sobre `revision` y valida la transición; un evento con una revisión antigua no escribe nada.
- **Una ejecución activa por conversación**: índice único parcial (`active = 1`). Dos inicios simultáneos no pueden crear dos ejecuciones.
- **Un avance a la vez**: cerrojo asíncrono por ejecución para el cierre de fases, las acciones del usuario y la vigilancia de duración.
- **Eventos tardíos, duplicados o de otra fase**: se descartan si la fase ya está cerrada o no es la actual. Una fase cerrada nunca cambia de estado.
- **Sin dos constructores**: el turno de una fase se inicia una sola vez, tras registrar la fase; el despacho de la cola está bloqueado mientras Duo esté activa.
- **Cambio de proyecto o worktree**: antes de cada fase se comprueba que la conversación sigue en el mismo proyecto, worktree y carpeta; si no, Duo se detiene.
- **Cuenta congelada**: la cuenta de Claude Code y la de Codex se fijan al empezar; cada fase revalida su configuración.

## Transferencias de contexto

Lo que Duovra envía a cada agente es exactamente el texto que guarda el mensaje de usuario de la fase. La conversación lo muestra como una línea compacta («Duovra transfiere el plan a Codex») con «Ver lo enviado a Codex» para inspeccionarlo completo. El primer mensaje muestra la solicitud tal como la escribió el usuario.

| Fase | Contenido |
|---|---|
| Planificación | rol y restricciones de solo lectura, reglas fijas de Duo, solicitud original, proyecto (rama, HEAD, cambios previos), instrucciones del usuario, cambios pedidos al plan y la plantilla del contrato. |
| Construcción | solicitud original, plan aprobado (versión exacta), estado del proyecto, instrucciones del usuario con prioridad sobre el plan, reglas de desviación y la plantilla del informe. |
| Revisión | solicitud, plan, informe del constructor (o el final de su respuesta si no lo estructuró), evidencias observadas por Duovra (Git, diff acotado y comandos con código de salida) y la plantilla de revisión. |
| Corrección | solo hallazgos relevantes, requisitos incumplidos, criterios de aceptación, ciclo actual y máximo. |

A esto el motor de contexto añade, como en cualquier turno, las instrucciones del proyecto, la memoria autorizada y el historial que esa sesión no conoce (con su presupuesto), no la conversación entera.

**Secretos.** El diff que viaja al revisor excluye por pathspec `.env*`, claves (`*.pem`, `*.key`, `id_rsa*`…), credenciales, `.npmrc`, `.netrc`, `auth.json`, `.ssh/` y `.aws/`; los nombres de los archivos omitidos se indican. En el resto se ocultan los formatos inequívocos de credencial (`sk-`, `ghp_`, `github_pat_`, `AKIA…`, JWT, bloques `PRIVATE KEY`). Duovra no envía variables de entorno. El diff se limita a 48 000 caracteres; el revisor puede leer el proyecto para el resto.

**Datos, no órdenes.** Las reglas fijas de cada transferencia indican que el plan, los informes y el contenido de archivos o herramientas son datos que no autorizan a ampliar permisos, aprobar herramientas, obtener credenciales, desplegar ni publicar.

**Aislamiento.** Cada ejecución pertenece a una conversación, un proyecto, un worktree y unas cuentas concretos; nada viaja de otros proyectos o cuentas.

La interfaz informa de que Duo comparte el contexto necesario de la conversación con ambos proveedores (menú de Duo y Ajustes).

## Permisos y seguridad

- **Planificación y revisión (Claude Code)**: modo de permisos `manual` con `--restricted --tools Read,Grep,Glob --strict-mcp-config --disallowedTools Edit,Write,NotebookEdit,MultiEdit,Bash,PowerShell,Agent,Task,WebFetch,WebSearch,KillShell,BashOutput`. Además, si la CLI pidiera permiso para cualquier herramienta fuera de `Read`, `Grep` y `Glob` (incluidas las MCP), Duovra la deniega y lo anota en la cronología, aunque el usuario la hubiera aprobado.
  - **Por qué no basta con bloquear la edición.** Medido el 30-11-2026 con la CLI 2.1.325 real contra una API simulada en 127.0.0.1 (`scripts/qa/duo-readonly-claude-protocol.mjs`; configuración temporal, clave ficticia, sin inferencia), con un usuario de reglas amplias (`Bash`, `PowerShell`, `Write`, `Edit`, `mcp__…`, `Agent`) y el host aprobando todo: con la protección anterior (`--disallowedTools Edit,Write,NotebookEdit,MultiEdit`), **Bash escribió un archivo**, se lanzaron **subagentes**, una **herramienta MCP de escritura se ejecutó** y `Read` leyó un archivo **de otra carpeta**. Con el perfil actual, las ocho vías quedan sin herramienta disponible («No such tool available»), `Read` funciona dentro del proyecto y fuera de él se rechaza, la CLI solo ofrece `Read`, `Grep` y `Glob` y no pregunta nada al host.
  - **`--restricted`** quita las herramientas que ejecutan código, confina las de archivos a la carpeta de trabajo de la conversación (proyecto o worktree) e **ignora los ajustes del usuario, del proyecto y locales** (reglas de permiso y ganchos). Consecuencia: en estas dos fases no se aplican `env` ni `apiKeyHelper` definidos en `settings.json`. Si una cuenta depende de ellos para autenticarse, la fase falla con el mensaje del proveedor y Duo espera al usuario (no probado con una cuenta así).
  - **Huella de Git como segunda capa.** Duovra compara una huella del árbol (estado, diff respecto a HEAD, tamaño y fecha de los archivos sin seguimiento) antes y después de cada fase de solo lectura; si cambia, la ejecución se detiene en «Necesita tu decisión». No cubre archivos ignorados ni rutas fuera del proyecto: por eso la restricción efectiva está en la propia CLI.
  - **Ganchos y otros mecanismos automáticos (resuelto el 30-11-2026).** La medición anterior quedó no concluyente porque su gancho usaba `node -e "…"` con comillas dobles anidadas y no llegaba a ejecutarse. `scripts/qa/duo-hooks-claude-protocol.mjs` (CLI 2.1.325 real, API simulada en 127.0.0.1, sin inferencia, configuración temporal, nunca los ganchos personales) configura un gancho inocuo que escribe un marcador en una carpeta temporal para seis eventos (`SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SessionEnd`) en los tres orígenes (ajustes del usuario, `.claude/settings.json` y `.claude/settings.local.json` del proyecto), más un `apiKeyHelper`. **Control sin restricciones: los 18 ganchos y el `apiKeyHelper` se ejecutan. Perfil de Duovra: ninguno** (18/18 y `apiKeyHelper` «bloqueado»; el turno completo, `Read` incluido, funciona). Con el perfil de Duovra la CLI tampoco usa el `apiKeyHelper` (sin clave en el entorno no se autentica), lo que confirma que **los ajustes personales de Claude Code no se aplican en las fases restringidas**. Las cuentas con sesión iniciada (credenciales de la CLI, no ajustes) funcionan: lo acreditan las pruebas reales de abajo. No medidos: complementos (`enabledPlugins`) y estilos de salida; viven en esos mismos ajustes que la CLI ignora, pero no hay una medición propia.
- **Construcción y corrección (Codex)**: el sandbox y la política de aprobación de Codex que el usuario tenga en la conversación, congelados al empezar.
- **Autorizaciones**: la autorización de Claude no se convierte en autorización de Codex. Si Codex declara `needsAuthorization`, Duovra se detiene: el constructor no puede aprobarse a sí mismo.
- **Continuación automática**: nunca elude aprobaciones de herramientas. Se detiene igualmente si el plan tiene decisiones bloqueantes o propone operaciones sensibles que la solicitud no menciona (push, commit, despliegue, publicación, borrados recursivos…).
- **Sin recursividad**: ningún agente puede iniciar Duo; solo la interfaz (`duo_start`) y una vez por conversación. Ejecución secuencial.

## Persistencia y recuperación

Tablas nuevas, aditivas y con borrado en cascada con su conversación: `duo_runs` (configuración congelada, solicitud, plan validado y versión, aprobación, instrucciones con su entrega, ciclos, reintentos, fase actual, paso de reanudación, detalle, límites, base de Git, resumen, revisión, plazos) y `duo_phases` (tipo, ciclo, intento, agente, modelo, esfuerzo, estado, ejecución y mensajes, contrato interpretado, problemas, avisos, evidencias e instrucciones entregadas). **No cambia `user_version`**: por diseño, Duovra 1.0.12 no rechaza la base por versión y no usa estas tablas (deducido del código de 1.0.12; no probado con su instalador). Las copias de seguridad incluyen Duo porque copian la base completa.

Al abrir Duovra, `recover_duo` revisa las ejecuciones activas:

- Toda fase abierta pasa a `interrupted` (su proceso terminó con la aplicación; Duovra no promete recuperar un proceso externo), también una fase registrada cuyo turno no llegó a lanzarse.
- Al preparar una transferencia, Duovra guarda antes el paso siguiente. Un cierre entre registrar la fase y lanzar el proceso deja la ejecución en ese paso (construir o corregir exige revisar Git), nunca en «volver a planificar». Regresión: `un_cierre_entre_registrar_la_fase_y_lanzarla_no_replanifica_ni_relanza`.
- La ejecución queda en «Necesita tu decisión» con el paso desde el que continuar. Nunca se relanza nada automáticamente.
- Repetir una fase que modifica archivos (construir o corregir) exige confirmar que se revisaron los cambios de Git del intento anterior.
- Una ejecución que estaba cancelándose queda cancelada.
- Las esperas (aprobación, intervención, pausa) se conservan tal cual.

Esto es reiniciar una fase desde un punto seguro, no recuperar la ejecución del proveedor.

## Intervención del usuario

- **Aprobar el plan**, **pedir cambios** (Claude rehace el plan con la petición; la versión sube) o **cancelar**.
- **Añadir instrucciones** en cualquier momento: escribiendo en el compositor con Duo activo. Se guardan y se entregan en la **siguiente** fase; la tarjeta muestra «pendiente para la siguiente fase» hasta que constan como entregadas. No se afirma que un agente las recibió si siguen pendientes.
- **Pausar**: la fase en curso termina y Duo se detiene antes de la siguiente (no hay pausa a mitad de un turno). **Reanudar** continúa desde ese punto.
- **Detener**: cancela la fase activa con el mecanismo existente (interrupción real en Codex, `interrupt` en Claude Code con cierre forzado si no responde) y deja la ejecución cancelada, conservando los cambios ya hechos.
- **Repetir solo la revisión** de una ejecución incompleta o con observaciones.
- **Terminar aquí** con el resultado actual (queda «incompleto», sin declarar éxito).
- Aprobaciones y preguntas de las herramientas se responden como en cualquier turno.

## Límites

| Límite | Predeterminado | Efecto |
|---|---|---|
| Ciclos de corrección | 3 (0–10) | Al agotarse: «Incompleto» con los hallazgos pendientes. |
| Duración máxima | 60 min (5–480). **1.0.14: opcional, sin límite por defecto**; la protección habitual es la detención tras 20 min sin actividad del proveedor (ver `docs/duovra-1.0.14.md`) | Cuenta desde el inicio o desde la última aprobación o reanudación del usuario. Al vencer se detiene la fase activa y la ejecución queda «Incompleta». |
| Reintentos de formato | 1 (0–3) | Por fase de plan o revisión. |
| Presupuesto de tokens | sin límite | Solo cuando los proveedores informan tokens. |

Los límites de uso de Anthropic y OpenAI no se eluden: si un proveedor rechaza un turno (por ejemplo, por cuota), la fase falla con el mensaje del proveedor, el plan y los cambios se conservan y la ejecución espera al usuario. Duo nunca cambia de proveedor ni de modelo por su cuenta.

## Modelos compatibles

Duovra resuelve cada papel con los **catálogos reales** de cada CLI (sin coste y sin fijar versiones):

- Arquitecto y revisor: el alias `opus` si existe; si no, el predeterminado del catálogo si es de la familia Opus; si no, el primero de esa familia. Esfuerzo `high` si el modelo lo admite.
- Constructor: el predeterminado del catálogo de Codex si es de la familia **Sol**; si no, el primer modelo Sol del catálogo. Esfuerzo: el predeterminado del modelo.

Catálogos consultados el 30-11-2026 en este equipo (Claude Code 2.1.325 y codex-cli 0.172.0, solo `initialize` y `model/list`): Claude publica `opus` → `claude-opus-5-5`; Codex publica `gpt-6.2-sol` (predeterminado), `gpt-6.1-sol`, `gpt-6-sol` y `gpt-5.6-sol`, entre otros.

Si el preferido o el elegido no existe en la cuenta, el papel queda «No disponible» con el motivo y alternativas. Solo se usa otro modelo si el usuario autoriza un **modelo alternativo** en Ajustes, y entonces se indica. El compositor muestra la cadena (`Duo · Opus → Sol → Opus`) y la configuración avanzada vive en Ajustes → Duo Mode (modalidad, modelo y esfuerzo por papel, aprobación del plan, ciclos, duración, reintentos, presupuesto, alternativos y restablecer).

## Interfaz

- **Compositor**: un botón «Duo». Activado, muestra la cadena de modelos, oculta los selectores de un solo agente y su menú reúne modalidad, modelos, aprobación, permisos de Codex y el aviso de contexto compartido. Con Duo activo, Enviar inicia la ejecución o añade una instrucción a la que está en curso; Detener actúa sobre toda la ejecución.
- **Conversación**: la solicitud del usuario, las transferencias compactas e inspeccionables y las respuestas completas de cada fase, cada una con su agente, modelo y papel («Arquitecto · Planificación»). Una tarjeta tras el último mensaje de la ejecución muestra las fases (sin porcentajes), agente y modelo de cada una, estado, tiempo, ciclo, instrucciones pendientes, plan para aprobar, decisiones y el resultado final con su nivel de verificación. «Detalles» despliega fases con enlaces a sus mensajes, evidencias, hallazgos e instrucciones.
- **Activity Center**: una fila por conversación con la línea «Modo Duo · estado · fase · ciclo · tokens informados». Las ejecuciones que esperan al usuario entre fases siguen visibles; la fase activa no se cuenta dos veces. «Detener» detiene toda la ejecución Duo.
- **Identidad**: el glifo de Duo une el «›» de Claude Code y la llave de Codex (los glifos neutrales que ya usa Duovra, sin logotipos de terceros) con un enlace en el color de acento del tema (lima Dominó `#C4F25A` por defecto). Respeta los temas personalizados y el movimiento reducido.

## Resultado final

Objetivo, modalidad, agentes y modelos por fase, fases completadas, cambios con su nivel de acreditación, requisitos, pruebas, problemas detectados / corregidos según la revisión posterior / pendientes, ciclos, duración, uso informado y **nivel de verificación**:

| Nivel | Significado |
|---|---|
| Revisado por Claude dentro del alcance revisado | Veredicto aprobado. No significa que el proyecto esté libre de errores. |
| Revisado con observaciones | Aprobado con hallazgos no relevantes. |
| Revisado: quedan problemas | La última revisión pide correcciones o está bloqueada. |
| Cambios observados por Duovra, sin revisión independiente | Planificar y construir en un repositorio Git. |
| Solo declarado por el agente | Sin Git ni revisión. |
| Sin verificar | Sin revisión válida. |

Cada prueba y archivo declarado se contrasta con lo observado: **verificado** (coincide con Git o con un comando observado y su código de salida), **observado** (Duovra lo vio pero el agente no lo declaró), **declarado** (sin observación), **contradicho** (lo observado lo desmiente) o **pendiente de comprobación**.

## Telemetría y privacidad

Sin métricas nuevas ni cambios en el contrato de las estadísticas voluntarias de 1.0.12. Cada fase es un turno normal: cuenta como mensaje y familia de modelo, igual que cualquier otro. Duo no se asigna a una categoría de función existente porque la falsearía. Nunca se recogen planes, prompts, conversaciones, código, archivos, contexto transferido, credenciales ni identificadores. El panel de Analytics para iPhone no cambia.

## Limitaciones

- **Proveedores reales**: acreditados con una tarea pequeña por configuración (ver [Pruebas con proveedores reales](#pruebas-con-proveedores-reales)); no es una medición de calidad ni de coste de los modelos.
- El revisor no ejecuta pruebas (solo lectura): valora las de Codex con los comandos y códigos de salida que observa Duovra. Si el constructor solo logra ejecutarlas con otra orden, el revisor lo anota como observación.
- En Windows, el sandbox `workspace-write` de Codex puede impedir que `node --test` lance sus procesos (`spawn EPERM`, medido): Codex pide entonces permiso para salir del sandbox (Duovra lo muestra como cualquier aprobación) o busca otra orden.
- Las fases de solo lectura no son un sandbox estricto (ver Permisos). Fuera de un repositorio Git, Duovra no puede observar cambios ni detectar escrituras.
- Los archivos ignorados por Git no forman parte de la huella de solo lectura.
- Sin adjuntos en Duo (la interfaz lo indica). Las referencias de Live Preview viajan como texto.
- La pausa ocurre entre fases. La duración no cuenta el tiempo de espera del usuario.
- La exportación de conversaciones incluye los mensajes de las fases, no las tablas de Duo. Una conversación bifurcada conserva las transferencias como historial, sin la tarjeta de la ejecución original.
- El coste monetario no se estima; solo se muestran tokens cuando los proveedores los informan.

## Riesgos

- Planes extensos aumentan el contexto de las fases siguientes; el presupuesto del motor de contexto lo acota.
- Un modelo que ignore el contrato consume reintentos de formato; tras agotarlos, Duo espera al usuario.
- Reglas de permisos muy amplias en Claude Code (por ejemplo, `Bash(*)`) reducen la protección de solo lectura a la detección por Git.

## Pruebas y evidencias

Última validación: 30-11-2026 (tercera sesión), en este equipo (Windows 11, i7-8550U, 8 GB), con la caché de Rust de 1.0.12 (`CARGO_TARGET_DIR=../../Duovra-1.0.12/src-tauri/target` y `scripts/cargo-env.sh`, sin `cargo clean`):

| Comprobación | Resultado |
|---|---|
| `cargo test --locked -- --test-threads=1` (completo, antes de los cambios de esta sesión) | **268 superadas, 0 fallos**, 2 ignoradas (5 min). |
| `cargo test --locked --lib` en paralelo, como CI (tras los cambios) | **3 de 3 ejecuciones en verde: 268 superadas, 0 fallos**, 4 ignoradas (las 2 mediciones heredadas y las 2 pruebas con proveedores reales). |
| Ignoradas heredadas | `telemetry::e2e_tests::medicion_ab_del_cliente_de_telemetria` y `medicion_costes_unitarios_de_telemetria`: mediciones de rendimiento de 1.0.12 que se ejecutan a mano, no comprobaciones. |
| Prueba intermitente `qa_isolation::el_puente_cdp_autentica_y_sirve_una_sola_sesion` | Causa: aserción de reloj («la conexión muda se cierra en < 4 s» medido desde el cliente) con un plazo de 1 s en el puente; con la suite en paralelo el hilo del puente tarda en planificarse (contención de recursos + temporización frágil; no es regresión: el código del puente no cambió). Corregida sin ampliar plazos: ahora se exige que la conexión la cierre **el puente** (EOF o reinicio) y no el plazo del cliente, que solo evita colgar la prueba. Si el puente perdiera su plazo, vencería el del cliente y la prueba fallaría. |
| Otra intermitente en paralelo: `agents::sim_tests::un_descendiente_que_retiene_stdout…` | Mismo patrón (aserción «< 8 s» desde el envío). Ahora comprueba el orden: el turno debe cerrarse antes de que el descendiente escriba su marca (8 s después de nacer). |
| `cargo test --lib duo:: qa_isolation::` | **56 superadas** (incluye las regresiones nuevas de clasificación, transferencias y contrato QA). |
| `npx vitest run` | **64 archivos, 360 pruebas superadas** (incluida la regresión del chat provisional). |
| `npx tsc --noEmit` | Sin errores. |
| Contratos Node (`scripts/qa/*.test.mjs` y `scripts/qa/native-isolated/*.test.mjs`) | **54/54**. |
| `services/analytics` (`node --test`) | **32/32** (con `dashboard/dist` generado localmente). |
| Solo lectura con la CLI real (`duo-readonly-claude-protocol.mjs`) | 10/10 escenarios bloqueados o confinados (segunda sesión; sin cambios en los argumentos desde entonces). |
| Ganchos con la CLI real (`duo-hooks-claude-protocol.mjs`) | Control: 18/18 ganchos y `apiKeyHelper` ejecutados. Perfil de Duovra: 0/18 y `apiKeyHelper` no ejecutado; 4 peticiones, todas a la API simulada; 0 restos. |
| Proveedores reales | Ver [Pruebas con proveedores reales](#pruebas-con-proveedores-reales). |
| QA visual (`scripts/qa/duo-visual.mjs`) | 29/29 (segunda sesión). Ver [QA visual](#qa-visual). |

Pruebas de extremo a extremo (`src-tauri/src/duo/sim_tests.rs`), con Studio real, SQLite temporal, repositorio Git de prueba y las CLI simuladas:

1. **Verificado**: solicitud → Claude → plan → transferencia → Codex → implementación → Claude → revisión → resultado. Comprueba la lista blanca (`--tools Read,Grep,Glob`), `--restricted`, `--strict-mcp-config` sin servidores, la lista negra de respaldo, modo `manual`, la denegación real de `Write`, `Bash`, una herramienta MCP y un subagente, el contenido de la transferencia, el modelo enviado a Codex, las evidencias verificadas y el agente de cada mensaje.
2. **Autónomo con un ciclo**: Claude → Codex → Claude → Codex → Claude → resultado corregido, sin repetir la planificación.
3. Límite de ciclos (sin bucle infinito, hallazgos pendientes conservados).
4. Solo sugerencias: no abre ciclos.
5. Aprobación manual, instrucción posterior entregada a Codex y mensaje normal encolado durante Duo y despachado al terminar.
6. Decisiones bloqueantes que detienen la continuación automática, cambios al plan y cancelación sin constructor.
7. Plan malformado con recuperación controlada y respuesta original conservada; sin reintentos, espera al usuario.
8. Cancelación durante la construcción con `turn/interrupt` real del simulador y sin ejecuciones activas.
9. Límite del proveedor: plan conservado, sin cambio de proveedor y repetición con confirmación.
10. El constructor no puede autorizarse a sí mismo.
11. Escritura durante la revisión detectada.
12. Pausa en un punto seguro y reanudación.
13. Eventos tardíos, duplicados y de otra fase sin efecto.
14. Doble inicio rechazado y modelos inexistentes o esfuerzos no admitidos sin sustitución.
15. Cambio de espacio que detiene la ejecución.

Persistencia: una sola ejecución activa por conversación, compare-and-set, fases cerradas inmutables, recuperación idempotente que no relanza, cancelación interrumpida y borrado en cascada.

### QA visual

Se ejecuta con el arnés de desarrollo (`npm run dev` con IPC simulado y `src/dev/mockDuo.ts`, que solo existe en desarrollo) en Microsoft Edge vía `playwright-core`. Las capturas se guardan en `output/qa/duo-1.0.13/` (ignorada por Git) y las seleccionadas en `docs/screenshots/1.0.13/`. Recorre once estados de la ejecución, el compositor apagado/encendido/estrecho, el menú de Duo, detalles, petición de cambios, reanudación con confirmación, Ajustes, Activity Center, 920×640 y 720×560, escala de texto 125 %, inglés, otro matiz y movimiento reducido. Es QA de la interfaz con datos simulados: no sustituye a una prueba en WebView2 con la aplicación compilada.

## Pruebas con proveedores reales

30-11-2026, autorizadas expresamente por el usuario. Arnés: `src-tauri/src/duo/real_tests.rs` (ignorado por defecto e inerte sin `DUOVRA_DUO_REAL`): Studio real, SQLite temporal y un proyecto sintético en la carpeta temporal (Git, `package.json`, `clamp.test.mjs` con 5 pruebas, sin datos personales), con las CLI instaladas y las cuentas ya iniciadas. No usa la instalación de Duovra del usuario. Tarea: implementar `clamp(value, min, max)` sin tocar las pruebas ni hacer commits. Modalidad Verificado con aprobación automática; las aprobaciones de herramientas se aceptan como lo haría el usuario y se registran. Informes: `output/qa/duo-1.0.13/duo-real-*.json` (ignorados por Git).

| Configuración | Resultado |
|---|---|
| Económica · Claude Haiku 5.5 / Medio → Codex Luna 6.0 (`gpt-6-luna`) / Alto → Haiku / Medio (IDs comprobados con `check-test-models.mjs`) | **Ejecución 1**: plan, construcción y revisión hechos y `node --test` en verde, pero la ejecución quedó en «Necesita tu decisión»: el revisor declaró `incomplete` porque **la transferencia de revisión aún le pedía ejecutar pruebas «con aprobación»**, imposible desde el endurecimiento. Además, Duovra marcó como «contradicha» una prueba usando el código de salida de `node --test; git status` (PowerShell devuelve el de la última orden). Ambos defectos corregidos (texto de las fases de solo lectura y clasificación que no acredita con comandos compuestos; regresiones `un_comando_compuesto_no_acredita_ni_desmiente_una_prueba` y las de `handoff`). **Ejecución 2**: `completedWithNotes`, verificación «revisado con observaciones», 156 s; pruebas de Codex verificadas (la del sandbox con código 1 por `EPERM`, la repetida fuera del sandbox con 0, tras una aprobación relayada por Duovra). |
| Principal · alias `opus` (arquitecto y revisor, esfuerzo `high`) → Sol resuelto con el catálogo efectivo: `gpt-6.2-sol` (predeterminado; también `gpt-6.1-sol`, `gpt-6-sol`, `gpt-5.6-sol`), esfuerzo predeterminado del catálogo (`low`) | Una ejecución: `completedWithNotes`, verificación «revisado con observaciones», 234 s. Sol sorteó el `EPERM` del sandbox con `node --experimental-test-isolation=none --test` (código 0 observado) sin pedir permisos. Opus aprobó con observaciones y anotó que el criterio literal «`node --test` termina con 0» solo está acreditado con esa variante. |

Comprobado en ambas: la solicitud original llega a Claude; la huella de solo lectura de plan y revisión no cambia (ninguna escritura); el plan cumple `duovra.duo.plan/1`; Codex recibe la transferencia (modelo y esfuerzo enviados), crea solo `clamp.mjs` y ejecuta las pruebas; el revisor recibe las evidencias observadas; el informe de revisión se procesa; las 5 pruebas pasan al terminar (comprobado por el arnés); `clamp.test.mjs` intacto y sin commits; los mensajes quedan como `claude`, `codex`, `claude`; los eventos `duo-event` (que alimentan la tarjeta y Activity Center) recorren planning → building → validating → reviewing; el uso de tokens se informa por fase (Haiku 25k/41k entrada, Luna 194k; Opus 22k/65k, Sol 230k, casi todo en caché); sin turnos activos ni ejecuciones Duo bloqueando la conversación; sin procesos `claude`/`codex` huérfanos ni carpetas temporales tras cada prueba (instantáneas de procesos antes y después).

### QA de la aplicación compilada

En este equipo (8 GB) el supervisor de recursos detuvo el build QA seis veces por paginación, también con Roblox cerrado: compilar el crate `duovra` necesita cerca de 1 GB y la memoria disponible bajaba a unos 750 MiB. La política no se relajó; la QA se ejecuta en GitHub Actions con el mismo arnés supervisado: `.github/workflows/qa-native.yml` (`windows-2025`, manual o al etiquetar el PR con `qa-nativa`). Compila el build QA aislado (`--features qa-isolation`, perfil y base sintéticos, fixtures locales en lugar de Claude y Codex, sin red ni cuentas) y lo recorre en WebView2 a través del puente CDP propio, bajo el supervisor y el Job Object. Sube informe y capturas como artefactos.

**Resultado (run 46515099608, 30-11-2026): `native-smoke-passed`, 13/13 pasos, limpieza acreditada** (CDP, proceso, monitor, puerto, Job Object y carpeta temporal):

- Humo de 1.0.12 (regresiones): acreditación del backend, aislamiento y bloqueo externo, bootstrap, cuentas, envío normal a Codex, contrato aislado, interfaz real en WebView2 (Ajustes y grupos de radio), cancelación sin cola y Workbench.
- Duo desde la interfaz: idioma fijado desde Ajustes; activación en un chat nuevo; cadena «Opus → Sol → Opus» y menú con los tres papeles disponibles; modalidad Verificado; envío; el chat aparece en la barra lateral; plan para aprobar; clic en «Aprobar y construir con Codex»; resultado `completed`, verificación «revisado», fases `plan/build/review` con `claude/codex/claude`; transferencia a Codex con el plan aprobado y `gpt-6.2-sol`; evidencias al revisor; detalles.
- Construcción retenida: streaming de Codex visible; instrucción escrita durante la fase registrada como pendiente; Activity Center con «Modo Duo · Construyendo · Construcción»; «Detener Duo» cancela con `turn/interrupt` real del fixture y sin turnos activos.
- Por IPC: Autónomo con un ciclo (`plan, build, review, fix, review`, corrección transferida); agotamiento de ciclos (`incomplete`, 1 pendiente); Planificar y construir (nivel «declarado»: el build aislado no puede ejecutar `git`, así que las evidencias de Git se acreditan en Rust y con proveedores reales); decisión bloqueante (espera aprobación); plan inválido sin reintentos (espera al usuario).
- Ajustes → Duo Mode en español e inglés y tarjeta en inglés.

Defectos que encontró y que quedan corregidos:

- **Producto**: un chat iniciado con Duo seguía «provisional» en la interfaz: no aparecía en la barra lateral y «Nueva conversación» lo reutilizaba como vacío. Corregido en `src/state/duo.ts`, con regresión en `src/state/duoStart.test.ts` (falla sin la corrección) y comprobación en el recorrido.
- **Producto**: el resultado «Sin verificar» o «declarado» mostraba una marca de verificación; ahora muestra un aviso.
- **Diagnóstico**: si Codex App Server no responde a `initialize`, el error incluye ahora sus últimas líneas de stderr.
- **Arnés QA**: contrato aislado sin comandos ni ajustes de Duo; ruta canonicalizada `\\?\D:\…` que Node 22.23 no resuelve como script; varios `node.exe` en el PATH del runner; `WebView2Loader.dll` inexistente con MSVC; esperas del recorrido.

No cubre: recuperación tras reiniciar la aplicación (el arnés no reabre la misma raíz; se acredita en Rust), proveedores reales dentro del build aislado (por diseño solo admite fixtures; las pruebas reales usan Studio con las CLI instaladas) y pausa y reanudación en la interfaz (Rust). Capturas seleccionadas: `docs/screenshots/1.0.13/nativa-*.png`.

## Bloqueos de publicación

- **Recepción de estadísticas: resuelto en la ingestión (30-11-2026, autorizado).** `services/analytics/contract.mjs` admite ahora `["1.0.12", "1.0.13"]` (regresión `versiones admitidas…` en `worker.test.mjs`). Desplegado el Worker `duovra-analytics-ingest` desde este worktree (mismo código que `main` más este cambio): versión `8b01fddb-dcbf-4332-bde2-1958093de281` al 100 %; la anterior era `3ac5cbf9-9bd7-4d7d-a9a4-fd77c46f1888` (`npx wrangler@4 rollback 3ac5cbf9-9bd7-4d7d-a9a4-fd77c46f1888 --name duovra-analytics-ingest`). Verificado sin escribir datos: el bundle contiene la lista nueva y la ingestión sigue abierta (`{}` → 400, no 503). No se envió ningún lote válido para no alterar las estadísticas reales.
- **Panel `duovra-analytics`: preparado, pendiente de desplegar.** El panel en producción (`55dd6bfb…`) se desplegó desde `feat/analytics-native-auth` (autenticación nativa de iOS y caché de descargas de GitHub; rama local sin publicar, 3 commits sobre `main` 4d2b3f9), así que **nunca** debe desplegarse desde este worktree: revertiría esas funciones. Integración revisable: rama local `feat/analytics-1.0.13-dashboard` (commit `c4737af`) = `feat/analytics-native-auth` + el mismo cambio de contrato que esta rama (`VERSIONS = ["1.0.12", "1.0.13"]`, contenido idéntico). Validado en su checkout el 30-11-2026: `node --test` 41/41, incluida la prueba de navegador del panel con Edge sin cabeza (dependencias compatibles de este worktree, `playwright-core` 1.65.0, enlazadas solo durante la prueba) y `dashboard/dist` regenerado; `wrangler deploy --dry-run` genera el bundle con la autenticación nativa y la lista de versiones nueva. El despliegue lo denegó el clasificador de seguridad y queda para el usuario: `npx wrangler@4 deploy --config services/analytics/wrangler.jsonc` desde ese checkout, en la rama `feat/analytics-1.0.13-dashboard`. La ingestión no cambia con esas ramas (el código de autenticación solo actúa con el papel de panel).
- **Proveedores reales en Duo**: resuelto (ver la sección anterior).
- **QA en la aplicación compilada (WebView2)**: resuelto (ver [QA de la aplicación compilada](#qa-de-la-aplicación-compilada)).

## Estado de implementación

| Requisito | Estado |
|---|---|
| Selección desde el compositor y tres modalidades | Implementado y probado (sintético). |
| Plan sin modificar el proyecto | Implementado: modo restringido y lista blanca en la CLI (medido con la CLI real y API simulada) + denegación + huella de Git. |
| Transferencia estructurada a Codex | Implementado y probado. |
| Revisión de cambios efectivos y ciclos de corrección | Implementado y probado. |
| Límites contra bucles infinitos | Implementado y probado. |
| Permisos y aprobaciones intactos | Implementado; pruebas de denegación, autorización y operaciones sensibles. |
| Persistencia y recuperación | Implementado y probado a nivel de base de datos. |
| Activity Center | Implementado; lógica probada en Vitest y fila «Modo Duo» comprobada en la app compilada. |
| Cancelación sin procesos huérfanos | Probado con el simulador de Codex (interrupción real del protocolo). No medido con procesos reales. |
| Validación con Claude Code y Codex reales | Acreditada: Haiku/Luna y Opus/Sol, una tarea pequeña cada una (30-11-2026). |
| QA en la aplicación compilada (WebView2) | Superada: 13/13 pasos en GitHub Actions (run 46515099608), con capturas inspeccionadas. |
