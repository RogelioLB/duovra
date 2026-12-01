# Duovra 1.0.14 · Experience & Efficiency

Estado: **en desarrollo** en el worktree `Duovra-1.0.14`, rama `feat/duovra-1.0.14`. Sin publicar.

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

## Validación

Pendiente. Se completará con los resultados reales de cada comprobación.
