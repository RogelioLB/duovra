# Duovra 1.0.16 — Clarity & Refinement

**Estado actual:** Fase 3 implementada y comprobada de forma focalizada. Véase [Fase 3](#fase-3-corrección-de-los-hallazgos-de-dot). Las secciones de Fase 1 siguientes conservan su contexto histórico; sus pendientes y la exclusión original de U05 quedan actualizados por el cierre de Fase 3.

## Fase 1: implementación

Base efectiva: `40bbcdd7c21b2e9ef28dd4b2c2227cb435e4051f`, `public/main` actualizado el 2 de diciembre de 2026. Incluye la publicación de 1.0.15 y las PR #32 y #33. Rama: `feat/duovra-1.0.16`. Worktree independiente: `Duovra-1.0.16` dentro del repositorio de desarrollo.

El directorio original tiene cambios previos en `.claude/launch.json`, `.gitignore` y directorios no registrados; no se modifican. No se toca la instalación personal, sus datos, cuentas ni configuración. Esta fase no arranca proveedores, el actualizador ni el servicio de reportes. Las comprobaciones de código no necesitan un perfil de aplicación; cualquier arranque posterior requiere el perfil de desarrollo aislado existente. Se reutilizan las dependencias compatibles de desarrollo mediante junction, sin compartir datos de aplicación ni artefactos nativos.

## Alcance y criterio visual

La especificación expresa del usuario prevalece sobre prototipos. Se conserva Graphite Glass, Geist/Geist Mono, Lucide, los tokens existentes, las superficies ligeras, el acento configurable y los colores semánticos y de proveedor. Se conserva el Dock de 56 px, Halo, mascotas, fondos, compositor y preferencias. Se priorizan reflujo natural, regiones de scroll delimitadas y conservación de foco, sin un nuevo sistema de zoom.

No se han localizado las cuatro referencias de Dot en la búsqueda de Pages y Google Drive accesibles. Se implementa a partir de la especificación aprobada, que incorpora sus mediciones y decisiones. La documentación local de diseño y el código de 1.0.15 son las referencias de estilo.

## Inventario aprobado e implementación integrada

Las 23 actuaciones están **implementadas**. Todas tienen **comprobación parcial de integración** (tipos y compilación frontend); ninguna se declara validada visualmente, en accesibilidad completa o en Windows nativo. Las pruebas unitarias específicas se indican más abajo.

| Actuación | Solución aplicada y decisión visual | Componentes y archivos afectados | Estado |
| --- | --- | --- | --- |
| U01 | Se conserva la bienvenida y su CTA con acento «Añadir carpeta». La misma acción de la barra lateral queda secundaria y usa la misma terminología y selector. El estado vacío central admite scroll si falta altura. | `chat/ChatView.tsx`, `sidebar/Sidebar.tsx`, `shell.css` | Implementado; comprobado parcialmente |
| U08 | Objetivo efectivo desde plan/resumen/petición. Un observador de intersección añade un resumen junto a decisiones/editores solo cuando el objetivo original queda fuera de vista. Sin cabecera fija ni scroll automático. | `duo/DuoCard.tsx`, `duo.css` | Implementado; comprobado parcialmente |
| U09 | Ejecución y verificación adyacentes. La construcción terminada no implica revisión: se muestra pendiente, parcial, incompleta o sin revisión independiente según datos reales. «Objetivo verificado» exige revisión posterior a los últimos cambios, contrato y requisitos compatibles. | `duo/DuoCard.tsx`, `lib/duo.ts` | Implementado; comprobado parcialmente |
| U10 | Identidad, único tiempo total, objetivo, pista de fases con indicadores/subrayados discretos y agente/acción real. Se retiran Resultado como fase, barra duplicada y contador redundante. Corrección solo si existe; Rápido no anticipa revisión. | `duo/DuoCard.tsx`, `lib/duo.ts`, `duo.css` | Implementado; comprobado parcialmente |
| U11 | Abrir continuación retira su acceso de apertura y deja una única confirmación junto al editor. «Cancelar edición» vuelve al control de origen; terminar/detener siguen disponibles y separados. | `duo/DuoCard.tsx`, `duo.css` | Implementado; comprobado parcialmente |
| U13 | Causa flex corregida: cabecera con altura intrínseca y `flex: none`; contenido inferior en `.ap-body` con `min-height: 0` y scroll. No se fija una altura arbitraria. | `panel/TurnInsights.tsx`, `panel.css` | Implementado; comprobado parcialmente |
| U14 | Control de localizar turno permanece dentro de la cabecera que no se encoge; se conserva Tab y el foco existente. Detalles plegados usan comportamiento nativo. No se cambia el sistema global de contornos. | `panel/TurnInsights.tsx`, `panel.css` | Implementado; comprobado parcialmente |
| U16 | Identidad/resultado y resumen de ejecución arriba; incidencias/autorizaciones antes de archivos del turno. Desglose técnico plegable antes de cronología y detalles conservados. Sin sección vacía de archivos. | `panel/TurnInsights.tsx` | Implementado; comprobado parcialmente |
| U17 | El badge Git se alimenta de las entradas reales del árbol Git, compartiendo su consulta con la vista. Los archivos atribuibles al turno se nombran explícitamente. Se conserva la estructura de pestañas. | `panel/RightPanel.tsx`, `WorkbenchTabs.tsx`, `WorkspaceViews.tsx`, `TurnInsights.tsx` | Implementado; comprobado parcialmente |
| U18 | `FileIdentity` destaca basename y carpeta secundaria visible para homónimos; refluye cuando no cabe. Cabeceras de archivo/diff conservan ruta completa y acciones. Terminal mantiene su directorio efectivo. | `panel/FileIdentity.tsx`, `DiffParts.tsx`, `WorkspaceViews.tsx`, `RightPanel.tsx`, `panel.css` | Implementado; comprobado parcialmente |
| U19 | Candidatos locales observados en el espacio, deduplicados y limitados. Comprobación TCP con IPC existente; servidor disponible como apertura principal explícita, selector si hay varios, dirección manual accesible. Comprobación pendiente/fallida o sin proceso se expresa sin inventar salud HTTP. | `livepreview/LivePreview.tsx`, `serverCandidates.ts`, `live-preview.css` | Implementado; comprobado parcialmente |
| U20 | Navegación, inspección y diagnóstico agrupados; dirección refluye en ancho pequeño. Herramientas secundarias compactas con iconos y nombres accesibles existentes. La distribución no recrea la vista ni cambia navegación/inspección. | `livepreview/LivePreview.tsx`, `live-preview.css` | Implementado; comprobado parcialmente |
| U21 | Widgets y visuales comparten cabecera/acciones y acción de volver a vista normal. Una raíz estable de diálogo permite ampliar sin desmontar contenido ni separar estados. Se conserva foco de regreso y se aprovecha casi todo el espacio. | `visual/ExpandedVisual.tsx`, `VisualViewer.tsx`, `widgets/WidgetViewer.tsx`, `widget-view.css`, `visual.css` | Implementado; comprobado parcialmente |
| U23 | Ajustes reutiliza transformación de `lib/quota` y store `useQuota`, como Halo. Cifra y barra son restantes, usado queda secundario; colores semánticos coherentes, antiguo neutro y sin datos distinto de agotado. Halo conserva diseño y dimensiones. | `settings/SettingsView.tsx`, `QuotaBar.tsx`, `settings.css` | Implementado; comprobado parcialmente |
| U24 | Contadores de conversaciones separados: ejecución, atención y cola. Cinco mensajes pendientes en una conversación siguen siendo una conversación en cola, con número de mensajes propio. Filas priorizan título y permiten reflujo. | `activity/ActivityCenter.tsx`, `lib/activityCenter.ts`, `activity-center.css` | Implementado; comprobado parcialmente |
| U25 | Proyecto prioritario en cápsula; rama conocida del worktree secundaria y contexto completo conservado. Menú distingue cambiar proyecto/añadir carpeta/gestionar. Paleta ofrece incorporación y gestión. Proyectos distingue abrir espacio de trabajo de mostrar en Explorador. | `shell/TitleBar.tsx`, `sidebar/Sidebar.tsx`, `ui/CommandPalette.tsx`, `projects/ProjectsView.tsx`, `lib/actions.ts`, `shell.css` | Implementado; comprobado parcialmente |
| U26 | Galería original con «En uso» y «Vista previa» diferenciados por icono/texto. Cambios pendientes y acciones «Aplicar fondo»/«Cancelar vista previa» explícitas. Se conserva cancelación exclusiva del borrador de fondo y ajustes instantáneos. | `settings/BackgroundSettings.tsx`, `background-settings.css` | Implementado; comprobado parcialmente |
| U27 | Filas de Ajustes conservan horizontal cuando cabe y refluyen según dimensiones efectivas del texto/control, sin reglas por idioma. Controles, botones y cabeceras admiten envoltura manteniendo orden DOM/foco. | `settings.css`, `background-settings.css` | Implementado; comprobado parcialmente |
| U30 | Claude y Codex en orden del Dock. Cada proveedor agrupa cuenta activa, conexión/plan reales y cuota/renovación. Cuentas secundarias tras expansión compacta. Mismos controles y lógica de autenticación/selección. | `settings/SettingsView.tsx`, `settings.css` | Implementado; comprobado parcialmente |
| U32 | Versión/canal juntos, oferta/acción y consecuencias de cierre/reapertura próximas. Se diferencian error, comprobación y descarga verificada. Antes del primer evento de transferencia se dice «Preparando la descarga». Notas y confirmación conservadas. | `distribution/Distribution.tsx`, `UpdateScreen.tsx` | Implementado; comprobado parcialmente |
| U34 | Diálogo identifica worktree, rama comprobada y ruta. Retirar conserva archivos; borrado físico solo mediante opción explícita, texto destructivo y confirmación inequívoca. Bloqueos reales visibles. Destino de creación nombrado claramente. | `worktrees/WorktreeDialogs.tsx`, `shell.css` | Implementado; comprobado parcialmente |
| U36 | Región final contigua: resumen de datos, detalles, captura opcional, autorización y envío. Enviar exige validez original y normalizada más consentimiento. Cambiar texto, categoría, captura o datos técnicos invalida autorización. Borrador/reintentos conservados. | `distribution/ReportDialog.tsx`, `distribution.css` | Implementado; comprobado parcialmente |
| U40 | Reflujo natural y container queries locales en Duo, Workbench, Live Preview, visores, Ajustes y diálogos afectados. Cabeceras sin shrink, áreas de scroll explícitas y nodos estables. No nuevo escalado ni cambios de límites/preferencias. | Estilos y componentes anteriores | Implementado; comprobado parcialmente |

Textos añadidos o sustituidos usan `tr` y `src/i18n/en.ts`; se retiraron las traducciones que quedaron sin uso. Los manifiestos `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `Cargo.lock` y `tauri.conf.json` identifican **1.0.16**; solo cambia el número de versión, sin dependencias, permisos, firma o configuración de canal nuevos.

## Límites de la fase

Implementación y comprobaciones ligeras de tipos, contratos y regresiones específicas. Pendientes para una fase autorizada posterior: revisión visual, matrices de ventanas/temas/escalados, DPI nativo de Windows/WebView2, accesibilidad completa y QA nativa. Un viewport reducido no acredita DPI nativo. No publicación, fusión, release, firma, web ni Analytics.

Las 17 propuestas descartadas permanecen fuera del alcance: U02, U03, U04, U05, U06, U07, U12, U15, U22, U28, U29, U31, U33, U35, U37, U38 y U39. En particular, no se corrige el solapamiento Agente/Modelo de U05 ni se cambia el orden respuesta/operaciones del chat.

## Comprobaciones ligeras ejecutadas

- `node node_modules/typescript/bin/tsc --noEmit`: correcto tras corregir una incompatibilidad del tono de `Badge` (`danger` frente a `error`).
- Ejecución focal integrada con `node node_modules/vitest/vitest.mjs run ... --maxWorkers=1`: **9 archivos, 54 pruebas superadas**. Sin proveedores reales ni reportes reales. Se utiliza un único worker simultáneo, sin lanzar la aplicación ni herramientas de QA nativa.
- `node node_modules/vite/bin/vite.js build`: correcto, una sola compilación frontend (12,02 s). Advertencias: chunks mayores de 900 kB e importación simultáneamente estática/dinámica de `@tauri-apps/api/webview`; no son errores de compilación ni mediciones de rendimiento nativo.
- `git diff --check`: correcto.
- Lectura focal de contratos y regiones modificadas: no cambios de lógica backend, permisos, rutas autorizadas, colas, datos almacenados, cuentas, autenticación ni protocolo de actualización. El único cambio bajo `src-tauri` es la versión y su lock.

Las primeras pasadas detectaron y permitieron corregir traducciones nuevas ausentes y traducciones antiguas sin uso; la pasada integrada final de i18n supera todos sus casos. No se presentan esas primeras pasadas como correctas.

### Pruebas añadidas o adaptadas

| Archivo | Cobertura y estado |
| --- | --- |
| `src/lib/activityCenter.test.ts` | Adaptado: una conversación con cinco mensajes en cola da cero ejecuciones y una conversación en cola; ejecución/permisos/cola mantienen unidades independientes. Superado. |
| `src/lib/duo.test.ts` | Adaptado: pista de fases reales, modo Rápido, revisión pendiente/parcial/interrumpida, corrección posterior y responsables invertidos. Superado. |
| `src/components/settings/QuotaBar.test.tsx` | Nuevo: Claude/Codex con 46 % restante en cifra, medidor y llenado; 5 % restante, estado antiguo y textos en inglés. Superado. |
| `src/components/distribution/UpdateScreen.test.tsx` | Nuevo: preparación antes del primer evento, transferencia efectiva e instalación con cierre/reapertura. Render estático, sin actualizador real. Superado. |
| `src/components/livepreview/serverCandidates.test.ts` | Nuevo: fuentes locales/deduplicación/prioridad, exclusión de externos, límite de trabajo y vacío. Superado. |
| `src/components/panel/FileIdentity.test.tsx` | Nuevo: nombres homónimos y carpetas diferenciadas, ruta completa, nombre sin carpeta no duplicado. Superado. |
| `src/lib/quota.test.ts` | Regresión existente de normalización y estados de cuota. Superado. |
| `src/lib/report.test.ts` | Regresión existente de validez, consentimiento, saneamiento y reintentos, con servicios simulados. Superado; no acredita el nuevo recorrido visual del formulario. |
| `src/i18n/i18n.test.ts` | Cobertura de español/inglés, parámetros, nombres accesibles y ausencia de traducciones huérfanas. Superado. |

Comando focal reproducible:

```powershell
node node_modules/vitest/vitest.mjs run src/lib/activityCenter.test.ts src/lib/report.test.ts src/lib/duo.test.ts src/lib/quota.test.ts src/components/settings/QuotaBar.test.tsx src/components/distribution/UpdateScreen.test.tsx src/components/livepreview/serverCandidates.test.ts src/components/panel/FileIdentity.test.tsx src/i18n/i18n.test.ts --maxWorkers=1
```

## Limitaciones y revisión posterior

- U08: el resumen compacto admite tres líneas y conserva el objetivo completo en el original y en `title`. Pendiente comprobar proximidad real de decisiones y objetivos extensos en historial.
- U13/U14: la solución corrige la causa flex sin altura fija. Las medidas a 1366 × 768, 1024 × 640 y 760 × 520 son referencias de Dot, **no mediciones repetidas en esta fase**. Pendiente teclado real, zoom y geometría nativa.
- U17/U25: Git representa la última lectura efectiva, con refresco al finalizar actividad o manual. La cápsula muestra la rama conocida del worktree; la rama del directorio principal sigue accesible en la vista Git, sin añadir otra consulta desde la cápsula. No se atribuye al turno todo el árbol Git.
- U19: un puerto TCP abierto no acredita salud HTTP ni titularidad del proceso. Solo se comprueban direcciones locales observadas en el espacio, con IPC existente, sin escanear ni navegar automáticamente. Sin eventos nuevos, el usuario puede volver a comprobar. Error de carga se conserva como error real.
- U21: la raíz React se conserva al ampliar. Pendiente verificar interacción de widgets, posición/zoom de diagramas, foco y WebView2 real al ampliar/regresar.
- U23/U30: se mantienen las fuentes y notificaciones existentes. Sin datos no hay barra de agotamiento. No se verificaron proveedores reales ni nuevas cuentas.
- U26/U27/U40: reflujo implementado; pendiente revisión de longitudes, fondos, temas, contrastes y escalados. Tamaño de ventana, zoom WebView2, escala de contenido, lectura, código y DPI Windows siguen siendo dimensiones distintas del sistema actual; no se ha agregado zoom 200 %.
- U32: solo presentación; no se ejecutó ni validó una actualización real, firma o distribución.
- U34/U36: se conservaron comprobaciones/contratos y persistencia de borrador. Pendiente probar recorridos interactivos de confirmación, cancelación, autorización, adjuntos y errores recuperables. No se borraron worktrees ni se enviaron reportes durante el desarrollo.

Detalles auxiliares de implementación: [Duo](duovra-1.0.16-duo.md), [Workbench y visores](duovra-1.0.16-workbench.md), [Ajustes y cuotas](duovra-1.0.16-settings.md). El inventario y los resultados de integración anteriores son el seguimiento central.

## Cierre de Fase 1

Las 23 actuaciones están implementadas e integradas en el código del worktree, con comprobación ligera parcial. Las 17 descartadas siguen expresamente fuera del alcance. No hay publicación, fusión, etiqueta, firma, despliegue, cambios de web/Analytics ni modificación de la instalación personal. No se inicia automáticamente revisión visual ni campaña de validación técnica. Los cambios quedan locales, sin commit ni push, para la siguiente fase que autorice el usuario.


## Fase 3: corrección de los hallazgos de Dot

### Alcance efectivo y procedencia

Correcciones locales sobre `40bbcdd`, rama `feat/duovra-1.0.16`, exclusivamente en el worktree de desarrollo `Duovra-1.0.16`. Se conservaron las modificaciones de Fase 1 y las 23 actuaciones aprobadas. No se preparó commit, PR, publicación, fusión, despliegue ni instalador.

La referencia de auditoría es el inventario detallado que el usuario trasladó en su petición de Fase 3. El usuario confirmó después que no facilitaría el informe completo por su extensión. **No se dispuso del adjunto, los fixtures ni las capturas originales de Dot**: no se afirma haberlos consultado. Se contrastaron los hallazgos descritos con el código efectivo y con `40bbcdd`; se construyeron escenarios equivalentes con el transporte de desarrollo y fixtures en memoria. Las cifras atribuidas a Dot proceden de esa petición, y se distinguen de las mediciones de esta fase.

### Correspondencia, causa y solución

Las rutas de componentes de la tabla son relativas a `src/components/`; estilos y librerías se indican expresamente.

| Hallazgo | Procedencia y causa efectiva | Corrección y archivos |
| --- | --- | --- |
| U36 / X02: pie fuera del diálogo | **Regresión 1.0.16.** El bloque de acciones se había trasladado dentro de `.report-scroll`; recorría el formulario y quedaba fuera del área visible. | `.report-footer` vuelve a ser hermano del cuerpo desplazable y no se comprime. Cabecera y acciones visibles; resumen, detalles, captura y autorización permanecen dentro del contenido. `ResizeObserver` y scroll detectan la casilla fuera del área y ofrecen «Ir a autorización» solo cuando está pendiente y fuera de vista; la acción desplaza y enfoca la casilla. `distribution/ReportDialog.tsx`, `src/styles/distribution.css`. |
| U36 / X05: validación silenciosa | **Limitación de U36 en 1.0.16.** Enviar comprobaba entrada y saneamiento, pero solo el submit, imposible con el botón deshabilitado, podía activar el mensaje. | `validateReportDraft` comparte entrada saneada e incidencias para bloqueo, mensajes y envío. Conserva todos los límites y saneamiento. Error identifica campo, longitud efectiva y máximo; `aria-invalid`, descripción vinculada y acción «Revisar…». El pie explica campos pendientes, consentimiento, preparación, envío y servicio no disponible. `src/lib/report.ts`, `distribution/ReportDialog.tsx`, `src/lib/report.test.ts`, `src/i18n/en.ts`. |
| U25 / X04: proyecto recortado | **Regresión 1.0.16.** El proyecto tenía shrink junto a la rama; una rama y un título extensos consumían el ancho del nombre corto. En 1.0.15 el proyecto no se comprimía así. | Proyecto `flex: 0 0 auto`, máximo razonable `min(240px, 52%)`; rama e hilo ceden primero. Cápsula, menú, acciones, rama y nombre completo accesible conservados. `src/styles/shell.css`; se conserva `shell/TitleBar.tsx` de Fase 1. |
| U08 / X01: restricciones ocultas | **Limitación de la implementación 1.0.16.** El resumen se limitaba a tres líneas sin acceso contextual al resto. | Comparación real `scrollHeight/clientHeight` y observación del tamaño. «Leer objetivo completo» solo cuando hay recorte; despliegue desplazable junto a la decisión, foco en el texto y regreso al control al contraer o pulsar Escape. Sin confirmación obligatoria ni cabecera permanente. `duo/DuoCard.tsx`, `src/styles/duo.css`. |
| U20 / X03: Tab al fondo oculto | **Defecto heredado.** Mover el host a `body` conservaba el contenido, pero no aislaba el foco; RightPanel podía reenfocar su botón al abandonar la capa modal. | Fondo `inert` con restauración de sus valores previos; foco al control visible de ampliación, límites de Tab y Mayús+Tab, y regreso al disparador al reducir. RightPanel evita robar el foco. No se promueve Preview a un diálogo nativo ni se deshabilita la WebView. `livepreview/previewFocus.ts`, `livepreview/LivePreview.tsx`, `panel/RightPanel.tsx`. |
| U23: 26 % + 75 % | **Limitación 1.0.16 sobre el redondeo de presentación existente.** Restante y consumido se redondeaban por separado a enteros. | Presentación común de hasta una decimal; Ajustes redondea una vez en décimas y deriva el complemento. Halo usa la misma precisión de presentación. Porcentajes originales, medidor y transform conservan precisión. `src/lib/quota.ts`, `settings/QuotaBar.tsx`, `shell/HaloQuota.tsx` y sus pruebas. |
| U24: singular/plural | **Limitación de los nuevos contadores 1.0.16 y expresiones relacionadas existentes.** Se interpolaba 1 en frases plurales fijas. | `activityCountLabel` usa el patrón existente de `tr` con frases singulares/plurales: actividad, atención, cola, mensajes y subagentes; ejecución sigue siendo una expresión invariable correcta. Conserva conversaciones y mensajes como unidades distintas. `activity/ActivityCenter.tsx`, `src/lib/activityCenter.ts`, su test y `src/i18n/en.ts`. |
| U30: radios incompletos y foco | **Limitación 1.0.16 y comportamiento de radio heredado.** La cuenta activa salió del grupo, pero las alternativas conservaron `role=radio` y carecían de navegación adecuada. | Alternativas como botones «Activar cuenta…», nombre accesible propio y estado ocupado. Tras éxito se enfoca el resumen visible de la nueva cuenta; tras error, el botón de origen. Ajustes y Halo no presentan datos de Codex cuyo `accountId` no sea el activo o durante el cambio. Sin modificar autenticación, selección persistida ni consultas. `settings/SettingsView.tsx`, `shell/HaloQuota.tsx`, pruebas `AccountOption`, `HaloQuota` y escenarios de navegador. |
| U18: pestañas homónimas | **Carencia heredada no cubierta completamente por U18.** Las pestañas seguían recibiendo el basename sin el conjunto de rutas para desambiguar. | `fileIdentity` calcula el sufijo mínimo de carpeta solo entre homónimos; amplía segmentos cuando es necesario. Compartido por pestañas, menú, nombres accesibles de selección/cierre y listas de archivos/diffs. Ruta efectiva consultable, Delete y navegación conservados. `panel/FileIdentity.tsx`, su test, `WorkbenchTabs.tsx`, `WorkspaceViews.tsx`, `DiffParts.tsx`, `RightPanel.tsx`. |
| U34: aviso duplicado | **Defecto heredado**, ya presente en `40bbcdd`: una nota contextual de base/rama y otra condicionada a `mainDirty` repetían que no se trasladan los cambios sin commit. | Se conserva una nota contextual; adquiere tono de advertencia e icono cuando hay cambios. Se retira solo la repetición. Comprobaciones, bloqueos y borrado/retirada conservados. `worktrees/WorktreeDialogs.tsx`, limpieza de traducción huérfana. |
| U19: servidor frente a página | **Limitación de claridad 1.0.16.** La disponibilidad TCP convivía con un error bruto de apertura, sin explicar qué acreditaba cada estado. | Texto explícito de puerto disponible y carga todavía por comprobar; el fallo de apertura se identifica como tal. El error real de navegación continúa independiente y conserva código y acciones. Sin nuevas consultas ni permisos. `livepreview/LivePreview.tsx`, `src/i18n/en.ts`. |
| U11: Terminar / Detener | **Reserva de separación en 1.0.16.** Dos acciones próximas con estilos secundarios muy parecidos y gap de 6px. | Mayor separación en la misma fila y estilo semántico de peligro para Detener. Conserva continuación única, foco y toda la lógica de ejecución/cancelación. `duo/DuoCard.tsx`, `src/styles/duo.css`. |
| X10: turno fallido sin operaciones | **Defecto heredado.** La descripción «solo respondió» se aplicaba a cualquier turno terminal sin operaciones; el contador no aclaraba que solo contaba incidencias de operaciones. | Mensajes específicos para fallo/interrupción y etiqueta «Incidencias de operaciones». El error de turno no se suma de nuevo. `panel/TurnInsights.tsx`, `TurnInsights.test.tsx`, `src/i18n/en.ts`. |
| X07 / X09: Agente y Modelo | **Defecto heredado**, excepción geométrica expresamente autorizada de U05. Margen de Modelo de −4px junto a un gap de 1px: solapamiento de 3px. | Margen negativo sustituido por 0; resto de apariencia, altura, orden, iconos, mascota, colores y comportamiento intactos. Solo `src/styles/composer.css`. |
| X06: prueba de centrado | **Incompatibilidad de prueba con U21 en 1.0.16**, sin regresión visual demostrada. La expresión regular saltaba una clase condicional y podía capturar la clase de un descendiente. | Extracción por AST TypeScript; exige colocación en **todas** las variantes, rechaza diálogos sin clase propia y añade caso condicional. No excepciones ni pruebas ignoradas. Regresión de navegador con componentes reales para posición, centrado, identidad del nodo/artefacto y foco normal/ampliado. `ui/dialogClasses.ts`, `ui/dialogPlacement.test.ts`, `scripts/qa/clarity-focus-scenarios.mjs`. `ExpandedVisual` y la estabilidad de U21 se conservan. |

### Evidencias antes y después

Resultados reproducibles de frontend en `output/qa/clarity-refinement/results.json` (artefacto local ignorado por Git):

| Escenario | Antes | Después medido en esta fase |
| --- | --- | --- |
| Reporte a 760 × 520 | Dot, según petición: botón alrededor de y=783 con diálogo terminando en y=508. | Diálogo y=12..508; cabecera y=13..87,91; cuerpo desplazable de 311,59px en estado vacío con ayudas; Enviar y=437,75..467,75. Las acciones permanecen dentro del pie, también con error de validación. |
| Título de reporte | 120 caracteres de entrada que se saneaban a 129 bloqueaban sin identificar el campo. | Fixture `113 × x + " a@b.co"`: 120→129. Error visible en Título del problema, máximo 120; atributo y descripción accesibles, botón de localización enfoca el campo y Enviar continúa bloqueado. |
| Proyecto Demo con rama/hilo extensos | Recreación temporal y reversible del reparto anterior en el mismo DOM: 24,34px a 1366; 20,42px a 1024; 20,52px a 760. Recortado en los tres. | 34,56px completos en los tres tamaños, ES/EN. Cápsula mantiene 560/366/352px respectivamente; no invade marca ni controles de ventana. Proyecto excepcionalmente largo limitado a 240px y nombre completo accesible. |
| Objetivo Duo | Resumen de tres líneas sin acceso al final. | Caso largo: 56px visibles frente a 94px de contenido. Se lee íntegramente la restricción final; Escape restaura foco. Objetivo corto sin acción innecesaria; ancho 240→700 comprueba que la acción desaparece al dejar de recortar. |
| Terminar / Detener | Separación de 6px indicada por Dot. | 20px entre rectángulos en la fila comprobada, y Detener con semántica visual de peligro. |
| Agente / Modelo | Margen −4px + gap 1px = −3px. | Separación efectiva de 1px en 1366 × 768, 1024 × 640 y 760 × 520, ES/EN y modelo largo. Los clics en los bordes abren solo el selector correspondiente. |
| Cuotas | 26 % restante + 75 % usado = 101 %. | 25,5 % + 74,5 % = 100 %; inglés 25.5 % / 74.5 %. Halo y Ajustes coinciden; medidor mantiene 25.5. |
| Visor ampliado | Dot observó centrado, pero Vitest no interpretaba las clases condicionales. | Centro exacto (error horizontal/vertical 0px) y márgenes 12px en 760 × 520, 1366 × 860 y 1920 × 1080. Mismos nodos dialog/imagen al ampliar y volver; caja normal restaurada y foco al control de ampliación mediante botón de vuelta y Escape. |
| Preview | Tab podía alcanzar controles ocultos de Workbench. | Tres ciclos directos y tres en cada modo de RightPanel (inline/overlay). Tab/Mayús+Tab permanecen dentro, Escape reduce, modalidad original y foco restaurados. Identidad DOM, URL, seq=9, selección node=7 y diagnósticos 2/1/1 conservados. |
| Servidor y carga | Detección TCP junto a fallo sin separación explicativa. | Con puerto simulado disponible se conserva Abrir vista previa tras rechazo de navegación, y se identifica el fallo. Con `ERR_CONNECTION_RESET`, aparece «No se pudo cargar la página» junto a «Hay un proceso escuchando…». Son estados independientes; no se hizo tráfico al servidor ni al proveedor. |
| Cuentas | Alternativas radio sin cuenta activa dentro del grupo. | Tab/Mayús+Tab, Enter y Espacio activan botones. Ocultación de cuota durante cambio, nueva cuenta con cuota propia, foco al resumen y fallo de persistencia recuperable. ES/EN. |

Capturas locales: `report-760x520.png`, `report-validation.png`, `preview-port-and-load-error.png`, dentro de ese mismo directorio. Las cifras anteriores son geometría de Chromium; no DPI ni WebView2 nativos.

### Pruebas ejecutadas

- TypeScript: `node node_modules/typescript/bin/tsc --noEmit`, correcto.
- Suite completa: `node node_modules/vitest/vitest.mjs run --maxWorkers=1 --reporter=json --outputFile=output/qa/clarity-refinement/vitest.json`: **413/413 pruebas, 74 archivos, cero fallos**. Incluye la prueba de centrado recuperada, i18n y pruebas preventivas de efectos React.
- Nuevas/ampliadas regresiones focalizadas: `src/lib/report.test.ts` (120→129, saneamiento vacío, límites y consentimiento); `src/lib/quota.test.ts` y `QuotaBar.test.tsx` (enteros, fracciones, extremos, agotamiento, precisión original, obsoleto y sin datos); `src/lib/activityCenter.test.ts` (0/1/varios, ES/EN y unidades); `AccountOption.test.tsx`; `HaloQuota.test.tsx` (identidad de cuota durante cambio); `TurnInsights.test.tsx` (normal/fallo sin operaciones y operaciones fallidas); `FileIdentity.test.tsx` (sufijos mínimos y colisiones con más segmentos); `dialogPlacement.test.ts` (todas las ramas y clases propias).
- Navegador: `node scripts/qa/clarity-refinement.mjs`: **36 comprobaciones focalizadas superadas**. Playwright Core con Chrome headless temporal, red bloqueada fuera del servidor Vite en loopback, transporte en memoria y sin perfil personal. Formulario sin reportes reales; la llamada simulada devuelve un error controlado para comprobar conservación/reapertura del borrador.
- Arnés reproducible añadido: `scripts/qa/clarity-refinement.mjs`, `clarity-refinement.fixture.tsx`, `clarity-focus-scenarios.mjs`, `clarity-identity-scenarios.mjs`, `clarity-settings-scenarios.mjs`. La rama de estados nativos de Preview se activa con una marca simulada y todos sus IPC tienen respuestas en memoria; esto no acredita una WebView real.
- Compilación frontend: `node node_modules/vite/bin/vite.js build`, correcta. Persisten advertencias de chunks mayores de 900kB y de importación estática/dinámica de `@tauri-apps/api/webview`; no se confunden con fallos ni con resultados de rendimiento.
- Detector mecánico de Impeccable sobre las superficies modificadas: salida `[]`, sin hallazgos. Revisión focal de campos, nombres/estados ARIA, teclado, aislamiento modal y foco sin defectos bloqueantes pendientes en el alcance examinado; no equivale a auditoría completa WCAG ni a lector de pantalla.
- `git diff --check`, correcto. Revisión del diff: no cambios de protocolo/backend, permisos, autenticación, ejecución/cancelación, consultas a proveedores ni restricciones de worktrees. Los cambios de versión de Fase 1 se conservan.

La primera pasada completa obtuvo 412/413: la prueba preventiva `effectCleanup` detectó un nuevo callback de efecto con cuerpo de expresión en DecisionContext. Se cambió a bloque explícito manteniendo su comportamiento; la pasada completa final supera 413/413. Los primeros ajustes del arnés corrigieron selectores ambiguos y escenarios donde el objetivo original aún cabía visible; no se presentan esos intentos como pruebas superadas ni como defectos del producto.

### Cierre y límites pendientes

Todas las correcciones solicitadas de Fase 3 están implementadas y comprobadas de forma focalizada. Se conserva U27 sin cambios artificiales para justificar una ventaja; su comportamiento nativo queda pendiente. U40 continúa pendiente de DPI real de Windows y WebView2: ningún viewport de Chromium acredita esa validación. X08 y las distribuciones/identidad existentes se conservan. U05 solo recibe la reparación geométrica autorizada; el resto de propuestas descartadas permanece excluido.

No se repitió la auditoría integral de Dot ni se inició la matriz exhaustiva de QA nativa. No se consumió cuota real, enviaron reportes reales, crearon/eliminaron worktrees reales, modificaron credenciales o instalación personal, ni se cambió el repositorio privado del snapshot auditado. Las pruebas de cuenta, puerto, navegación y persistencia son simulaciones locales expresas.

Los cambios permanecen locales en el worktree de desarrollo, sin commit ni push. **La ejecución se detiene aquí.** La validación técnica integral, la QA nativa y cualquier publicación requieren autorización posterior expresa.
