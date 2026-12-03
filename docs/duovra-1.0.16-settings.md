# Duovra 1.0.16 — implementación de Ajustes y cuotas

Estado: **implementado, con comprobación parcial**. Pendiente de revisión visual y validación técnica posterior; no se ha ejecutado QA nativa ni se han invocado proveedores.

| Actuación | Solución aplicada | Componentes y archivos |
| --- | --- | --- |
| U23 | Ajustes reutiliza `claudeWindows`, `codexWindows`, `summarize` y `quotaTone` de `lib/quota`, exactamente como Halo. Cifra y barra representan restante, con usado secundario. Verde/ámbar/rojo semánticos y neutro para lecturas antiguas. Los datos ausentes no generan una barra agotada. Codex consume `useQuota`, incluidas notificaciones, sin añadir sondeo ni duplicar la consulta de apertura de Ajustes. Actualización manual y estados de carga/error conservados. | `SettingsView.tsx`, nuevo `QuotaBar.tsx`, `settings.css` |
| U26 | Galería conservada. El fondo aplicado muestra «En uso» y la selección distinta muestra «Vista previa» con iconos distintos. Si coinciden no se añade una segunda etiqueta. Se indica que existen cambios pendientes junto a «Cancelar vista previa» / «Aplicar fondo». Cancelar sigue descartando exclusivamente el borrador de fondo. Las categorías de la galería también se localizan al usarlas como nombre accesible. | `BackgroundSettings.tsx`, `background-settings.css`, `i18n/en.ts` |
| U27 | Filas existentes con reflujo flex natural según el tamaño efectivo del texto y el control, no por idioma ni resolución de ventana. Texto conserva ancho legible; controles pueden bajar, envolver y ajustarse al componente. Cabeceras de grupos y controles de fondos admiten reflujo. | `settings.css`, `background-settings.css` |
| U30 | Claude primero, Codex después, como Dock. Cada bloque integra cuenta activa, conexión/plan reales y sus cuotas. Cuentas secundarias quedan en expansión «Cambiar o gestionar cuentas» después de las cuotas. Se mantienen los mismos controles de selección, alta, autenticación, comprobación y retirada; sin tocar IPC, almacenamiento ni lógica de aislamiento. | `SettingsView.tsx`, `settings.css`, `i18n/en.ts` |
| U32 | Versión instalada y canal juntos; actualización ofrecida y acción «Ver novedades y actualizar» con consecuencia del cierre/reapertura junto a la acción. La confirmación previa y notas se conservan. Se distingue descarga verificada y error. La pantalla de transferencia muestra «Preparando la descarga» hasta recibir el primer evento con bytes reales. | `distribution/Distribution.tsx`, `distribution/UpdateScreen.tsx`, `i18n/en.ts` |
| U40 (área Ajustes) | Reflujo mediante las dimensiones CSS reales del contenido; no se cambia `usePreferences`, zoom WebView2, preferencias de lectura/código ni DPI Windows. Mantiene orden DOM y foco al reorganizar: no desmonta controles al cruzar el ancho disponible. | `settings.css`, `background-settings.css` |

## Decisiones de implementación

Se conserva Graphite Glass, los tokens, los controles y la galería. Las cuotas se integran mediante separación discreta dentro del proveedor, sin tarjetas anidadas. Halo no cambia de dimensiones ni diseño. No se modifican las secciones de Estadísticas, Contexto y memoria, Privacidad o agentes predeterminados.

La cuota Codex se lee del mismo store que Halo y se mantiene asociada al identificador de cuenta. Durante el cambio de cuenta no se representa una lectura de otra identidad. Se eliminó la transformación duplicada de Ajustes que antes llenaba la barra con el porcentaje usado. El nuevo componente `QuotaBar` está separado para reutilización y prueba.

## Comprobaciones ligeras ejecutadas

`node node_modules/vitest/vitest.mjs run src/components/settings/QuotaBar.test.tsx src/lib/quota.test.ts src/components/distribution/UpdateScreen.test.tsx` → **3 archivos, 9 tests correctos**.

Pruebas añadidas:

- `QuotaBar.test.tsx`: 46 % restante en ambos proveedores; cifra accesible y llenado del 46 %; 5 % restante con llenado del 5 % y semántica de agotamiento; lectura antigua neutra; traducción al inglés.
- `UpdateScreen.test.tsx`: sin anuncio de descarga iniciada antes del primer evento; porcentaje calculado exclusivamente a partir de bytes informados.

Comprobación de tipos e integración global: a cargo del agente principal al terminar los bloques.

## Pendiente de fase posterior

Revisión estética y geometría real de Ajustes/galería, navegación de teclado con expansión de cuentas, estados de cuenta/carga/error en WebView2 y verificación nativa de DPI Windows. Ninguna de estas comprobaciones se presenta como realizada. Las 17 actuaciones descartadas permanecen fuera del alcance.
