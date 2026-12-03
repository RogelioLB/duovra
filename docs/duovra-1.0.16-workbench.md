# Duovra 1.0.16 · Implementación de Workbench y visores

Documento auxiliar para integrar en el seguimiento central. Implementado, pendiente de revisión visual y validación técnica formal.

| Actuación | Solución aplicada | Archivos principales |
| --- | --- | --- |
| U13 | La cabecera `.ap-hero` conserva altura intrínseca (`flex: none`). `.ap-body` concentra el desplazamiento del contenido inferior con `min-height: 0`. Sin altura fija de cabecera. | `TurnInsights.tsx`, `panel.css` |
| U14 | El botón de localizar el turno permanece en la cabecera visible, sin eliminarlo de Tab ni cambiar el foco global. La región inferior desplazable conserva márgenes para los contornos existentes. Los controles de los `details` cerrados usan el comportamiento nativo. | `TurnInsights.tsx`, `panel.css` |
| U16 | Estado/identidad y datos de ejecución permanecen arriba; autorizaciones y errores preceden a archivos del turno. Desglose técnico de operaciones plegable, seguido de cronología y detalles. No hay bloques vacíos de cambios. | `TurnInsights.tsx` |
| U17 | El badge de Cambios se alimenta de las entradas Git reales; ya no usa los cambios del turno. La consulta Git se comparte entre badge y vistas, sin polling. La vista identifica explícitamente Git y archivos del turno; consulta ligada a espacio y sin datos transitorios de otro espacio. Las pestañas conservan su estructura. | `RightPanel.tsx`, `WorkbenchTabs.tsx`, `WorkspaceViews.tsx`, `TurnInsights.tsx` |
| U18 | `FileIdentity` prioriza basename y muestra la carpeta sin truncar segmentos que distinguen homónimos. Las barras de archivo/diff fluyen en una fila mientras caben y se reorganizan después. Se mantiene la ruta completa en título y acciones existentes; Terminal conserva su directorio. | `FileIdentity.tsx`, `DiffParts.tsx`, `WorkspaceViews.tsx`, `RightPanel.tsx`, `panel.css` |
| U19 | Direcciones locales anunciadas en el espacio o mencionadas en su conversación se deduplican y limitan a cinco. Una comprobación TCP acotada usa el IPC existente; el servidor disponible es principal, con dirección, selector si hay varios y apertura explícita. Distingue comprobación, puerto sin proceso y disponibilidad no comprobada; permite comprobar de nuevo sin polling. Dirección manual y recientes siguen accesibles. | `LivePreview.tsx`, `serverCandidates.ts`, `live-preview.css` |
| U20 | Navegación con URL efectiva y botones frecuentes; herramientas separadas en grupos de Inspección y Diagnóstico. Los grupos refluyen y los controles secundarios se compactan con los patrones existentes. Reorganizar CSS no ejecuta navegación ni recarga. | `LivePreview.tsx`, `live-preview.css` |
| U21 | Widgets y demás visores mantienen una raíz de diálogo estable; ampliar solo promueve ese mismo diálogo a modal, sin remontar el artefacto. Cabecera común compacta, icono de volver a vista normal, foco en cierre y restauración en botón de ampliar. Los widgets utilizan toda la región ampliada y conservan la sesión compartida existente. | `ExpandedVisual.tsx`, `VisualViewer.tsx`, `WidgetViewer.tsx`, `visual.css`, `widget-view.css` |
| U40 (parte de este bloque) | Alturas intrínsecas, controles sin shrink, texto/rutas que refluyen, barras adaptables al contenedor. No se modifican preferencias de zoom, lectura, código o DPI. | Hojas anteriores |

## Comprobaciones ligeras y pruebas

- Transpilación aislada mediante TypeScript de `RightPanel.tsx`, `TurnInsights.tsx`, `DiffParts.tsx`, `ExpandedVisual.tsx` y `LivePreview.tsx`: sin diagnósticos sintácticos. El chequeo integrado de tipos corresponde al proceso central.
- Añadidas `serverCandidates.test.ts`: deduplicación, prioridad de servidor anunciado, exclusión de URL externas, límite y ausencia de candidatos.
- Añadidas `FileIdentity.test.tsx`: basename y carpetas que distinguen homónimos, acceso a ruta completa y ausencia de contexto redundante para nombre sin carpeta.
- No se ejecutan modelos, compilación nativa, auditorías visuales, matrices o QA exhaustiva. Las pruebas nuevas quedan disponibles para la comprobación central y fase posterior.

## Límites y revisión posterior

- Escucha en puerto demuestra un proceso TCP, no salud HTTP, titularidad de ese proceso ni éxito de carga. La interfaz dice «Servidor detectado» y conserva el fallo real de navegación. Se usan fuentes ya asociadas al espacio; no hay escaneo de puertos ni nuevas capacidades IPC.
- Sin polling: si un servidor pasa de no disponible a disponible sin nuevos eventos, se usa «Comprobar servidores». Ningún servidor se abre automáticamente.
- El badge Git es la última lectura efectiva; se actualiza al finalizar actividad/refrescar. Una consulta limitada se explica en la vista Git como antes.
- Pendiente revisar geometría y Tab/Mayús+Tab en Windows/WebView2, preservación interactiva al ampliar, errores de servidor, longitudes extremas y escalado real. No se afirma validación DPI por reducir viewport.
- No se han aplicado U07, U15, U22, U37, U38 ni U39; tampoco se cambian autorizaciones de archivos, navegación, autenticación, backend o controles globales.
