# Duovra Telemetry & Analytics — 1.0.12

Estado (29/11/2026): **Analytics forma parte del lanzamiento público de 1.0.12**; no se aplaza a otra versión. Cliente, Worker, D1, dashboard y política están preparados en local; la infraestructura de producción (fase C de [release-1.0.12-plan.md](release-1.0.12-plan.md)) aún no se ha desplegado y requiere autorización. La build firmada no puede generarse sin el endpoint de producción (`scripts/release/production-endpoints.mjs`) ni con un régimen jurídico incoherente o no acreditado (`scripts/release/telemetry-regime.mjs`). La [política pública](privacy.md) debe completarse con los datos del responsable antes de abrir la recepción.

**Cambio de requisitos (29/11/2026).** El objetivo pasa a ser la recopilación **automática y obligatoria** de las 15 métricas, con un aviso informativo mostrado una vez, *en la medida en que exista una base jurídica válida*. El cliente, el frontend, Ajustes, la política y la release quedan preparados para un **régimen por métrica** (automático o con consentimiento). Tras la revisión de fuentes oficiales (apartado «Régimen jurídico por métrica»), ninguna métrica del cliente tiene hoy acreditada una base que permita recopilarla sin consentimiento, así que la activación automática en producción **permanece bloqueada** y 1.0.12 funciona, si se publica así, con el régimen de consentimiento: Analytics operativo desde el lanzamiento, todas las métricas conservadas y ninguna automática hasta acreditarla. Ver «Modelo de recopilación por régimen».

## Arquitectura y límites

React comunica exclusivamente eventos tipados a Rust mediante IPC. El motor Rust registra contadores y sumas/muestras por categoría y periodo UTC; las mediciones de rendimiento emplean histogramas de intervalos cerrados. La cola SQLite independiente del workspace conserva un lote inmutable pendiente con UUID v4; se reintenta con el mismo UUID para deduplicar. Cada 15 minutos se intenta enviar por HTTPS, con backoff hasta dos horas tras fallos. Cierre: intento acotado y no se da por entregado un lote sin HTTP 202. La aplicación no depende del servidor. Se excluyen QA, debug, desarrollo y perfiles no productivos. Sin endpoint y decisión afirmativa no se generan identificadores ni eventos.

El Worker recibe exclusivamente POST /api/v1/ingest, valida campos, versiones, categorías, fechas, tamaños y valores, aplica limitadores de IP y servicio y escribe el lote con sus filas de forma transaccional. D1 compara hash canónico para aceptar el reenvío exacto y rechaza un UUID reutilizado con contenido diferente. GET /api/v1/stats solo acepta JWT de Access con firma RS256, audiencia, emisor, caducidad y correo autorizado; no acepta cabeceras de identidad no verificadas. El panel PWA usa exclusivamente la API del mismo origen, sin almacenar datos privados en cachés o service worker. El dashboard agrega consultas de las métricas, no expone UUIDs ni filas individuales.

## Catálogo y decisión jurídica

Definiciones técnicas de las métricas. El régimen jurídico de cada una (automático o con consentimiento) y su fundamentación están en «Régimen jurídico por métrica»; la columna «Base / limitación» describe el régimen vigente mientras no se acredite el automático. Las comunicaciones técnicas indispensables (operaciones solicitadas con proveedores, actualizador, reportes explícitos, transporte de red) son separadas y no justifican Analytics.

| Métrica | Definición y cálculo | Base / limitación |
| --- | --- | --- |
| Descargas GitHub | Suma de download_count de assets de releases públicas mediante API GitHub; sin serie histórica local | Datos agregados públicos; no corresponde a terminales ni personas únicas. Incluye descargas repetidas, actualizaciones y assets auxiliares. No se filtra por fecha o versión de telemetría. |
| Aperturas | Una sesión de UI lista por proceso principal participante | Consentimiento; no equivale a actividad sostenida; excluye auxiliares. La primera aceptación puede contar como apertura. |
| Instalaciones activas únicas | COUNT DISTINCT de UUID de participación con eventos en el intervalo | Consentimiento; aproximación a instalaciones activas, no usuarios únicos. Ausencia de lote no demuestra inactividad. |
| Nuevas instalaciones | Creación de UUID al empezar participación | Consentimiento; no es fecha real de instalación. Actualizaciones y reinstalaciones que preservan perfil no generan un ID nuevo; revocación, borrado de perfil o reinstalación limpia pueden generar otro. |
| Modelos | Familias cerradas de modelo seleccionado/resuelto al iniciar turno | Consentimiento; no identifica modelo exacto utilizado o alias arbitrario; desconocidos se agrupan en other. |
| Mensajes | Contador al iniciar turno y steering confirmado, sin acceder al texto | Consentimiento; cola aún no iniciada no cuenta; reenvío confirmado cuenta como nuevo mensaje. |
| Sesiones | Segundos monotónicos transcurridos desde UI lista/consentimiento hasta cierre; checkpoint periódico para cierres no limpios | Consentimiento; incluye tiempo abierto/inactivo; pérdida máxima aproximada de un intervalo en un cierre no limpio; se atribuye al periodo de comienzo. No es tiempo frente a la pantalla. |
| Funciones | Recuentos de acciones y aperturas seleccionadas mediante identificadores estáticos | Consentimiento; uso observado de puntos instrumentados, no inventario exhaustivo de cada interacción. |
| Idioma | Idioma ES/EN al comenzar y al cambiar | Consentimiento; distribución de observaciones, no nacionalidad ni localización. |
| Arranque | Tiempo monotónico desde inicio del documento WebView hasta hidratación de interfaz con consentimiento anterior | Consentimiento; no incluye arranque del SO o creación previa del proceso. No se toma retrospectivamente al aceptar por primera vez. |
| RAM | Working set aproximado en MiB del proceso backend propio, muestreo periódico; media ponderada por muestras | Consentimiento; WebView y agentes quedan sin muestra si no hay medición aislada acreditada. No sumar ceros ficticios ni identificar procesos personales. |
| CPU | Delta de tiempo CPU del backend propio dividido por tiempo de pared y capacidad lógica | Consentimiento; porcentaje aproximado agregado, no monitor global. No representa toda la aplicación si faltan componentes. |
| Cierres inesperados | Marcador de sesión previa sin cierre limpio detectado en apertura siguiente | Consentimiento; incluye cierres forzados, pérdida de energía y posibles fallos, no crashes confirmados. |
| Errores internos | Recuentos por categorías cerradas de error instrumentadas | Consentimiento; jamás textos, excepciones o trazas. No exhaustivo. |
| Operaciones fallidas | Recuentos de fallos de operaciones instrumentadas, por familia cerrada | Consentimiento; cancelación normal no equivale a fallo; cobertura según operación. |

La fecha UTC y versión pública son dimensiones, no métricas adicionales. Las medias son suma / número de observaciones, no media de medias. Las medianas y P95 aproximadas emplean histogramas de 9 cubetas, con umbral mínimo de muestra; los intervalos no deben presentarse como valores exactos. La resolución temporal se limita a cubetas UTC, nunca marcas precisas de cada interacción. Un filtro puede incluir periodos parciales; no implica cobertura continua. No se obtiene crecimiento cuando no hay referencia válida o la referencia es cero.

Referencias jurídicas consultadas el 28/11/2026:

- RGPD: https://eur-lex.europa.eu/eli/reg/2016/679/oj
- LSSI: https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758
- AEPD, herramientas de medición de audiencia: https://www.aepd.es/guias/guia-cookies-analiticas-externas.pdf
- CEPD, directrices finales 2/2023: https://www.edpb.europa.eu/documents/guideline/guidelines-22023-on-technical-scope-of-art-53-of-eprivacy-directive_en

La decisión es conservadora, no una certificación jurídica. Antes del despliegue deben resolverse identidad/contacto del responsable, derechos, información del art. 13, DPA/transferencias, evaluación de riesgos y configuración real de Cloudflare.

## Esquema y seguridad

Fuentes normativas del contrato: src-tauri/src/telemetry.rs y services/analytics/contract.mjs. Lote máximo 100 filas, 32 KiB de JSON, UUID aleatorio v4 de lote e instalación, versión en allowlist pública, fecha/hora UTC y métrica/categoría cerradas. Los contadores y muestras son enteros limitados; no hay atributos adicionales, texto libre ni nombres de modelo. Las cubetas de rendimiento permiten distribuir valores sin enviar muestras individuales. Las categorías de errores/operaciones no incorporan sus mensajes. La versión debe ampliarse explícitamente al preparar una release nueva. La recepción pública no autentica instalaciones: cualquiera que reproduzca el contrato puede fabricar eventos, generar UUIDs o rotar IP; los límites, validación, deduplicación y cierre por defecto reducen abuso, no constituyen prueba de autenticidad. No se distribuye ningún secreto administrativo.

## Conservación

La retención máxima objetivo es 90 días. Se limita el almacenamiento vivo a 82 días UTC y se ejecuta purga cada 15 minutos para dejar margen a los siete días de recuperación D1 Free. Se eliminan filas y lotes/identificadores antiguos; las consultas excluyen datos expirados aun antes del cron. No se conservan agregados históricos separados. La cola local usa la misma ventana. Revocar borra datos pendientes y el UUID de participación local; no puede retirar peticiones que ya hayan llegado al servidor. La recuperación de un backup antiguo requiere purgar de nuevo antes de reabrir la recepción. No activar exportaciones, backups adicionales, logs de peticiones ni trazas. Un equipo apagado no puede purgar su disco hasta el siguiente inicio; una interrupción prolongada de infraestructura puede impedir cumplir el objetivo, y debe tratarse como incidente.

## Despliegue inicial previsto (histórico; sustituido por el procedimiento definitivo)

1. Crear una cuenta/proyecto Free y una D1 dedicada, distintos de reportes y actualizaciones. Usar entornos y bases separados para pruebas/producción; no copiar datos reales a desarrollo.
2. Generar dashboard con node services/analytics/dashboard/build.mjs. Copiar wrangler.example.jsonc a wrangler.jsonc local ignorado, configurar ID de D1 y dominio administrado. Mantener workers_dev y preview_urls desactivados y run_worker_first activado; servir solo dashboard/dist. No publicar assets por separado.
3. Configurar Google como IdP de Cloudflare Zero Trust. Crear aplicación Access para todo el dominio con Allow exclusivamente al correo autorizado y sesión de duración limitada. Excluir únicamente /api/v1/ingest mediante política específica de bypass; Worker acepta solo POST en esa ruta. No usar comodines que excluyan endpoints privados.
4. Configurar ACCESS_ISSUER, ACCESS_AUDIENCE y ACCESS_EMAIL_ALLOWLIST (un único correo). No incluir credenciales en Git. Si se necesita token GitHub, configurarlo como secreto de lectura exclusivamente; la API pública funciona sin token dentro de su cuota.
5. Aplicar migraciones mediante Wrangler a base local primero. Verificar JWT correcto e incorrecto, acceso sin login a todos los assets/API, dominio alternativo, logout, cachés no-store, tamaño de solicitud, cron y cuota real. Configurar observabilidad sin IP ni payloads; revisar registros de Access, WAF, Workers y contratos. No exportar registros personales.
6. Completar y publicar la política de privacidad; documentar el procedimiento de derechos y transferencias. Mantener INGEST_ENABLED=false hasta resolver esos requisitos. Después, solo mediante autorización expresa, habilitar recepción y fijar STUDIO_TELEMETRY_ENDPOINT en la compilación de distribución revisada. El empaquetador actual elimina esta variable heredada, por lo que incluso un entorno con una configuración antigua no activará accidentalmente Analytics. La activación requerirá cambio explícito y revisión del proceso de release.
7. Probar extremo a extremo con identidad sintética y navegador aislado; verificar que la instalación personal no se toca. No habilitar en producción ni publicar artefactos desde esta misión.

## Capacidad Free

Límites consultados el 28/11/2026: Workers 100.000 solicitudes/día y 10 ms CPU por HTTP; D1 5 millones de filas leídas y 100.000 escritas/día, 500 MB por base, recuperación de 7 días. Access Free hasta 50 usuarios (aquí solo uno). El dominio puede tener coste si no existe ya uno adecuado; no se contrata ninguno. Los límites son compartidos por cuenta/plan y pueden cambiar.

Estimación ilustrativa, no medición: 4 horas de uso por día, hasta 16 lotes, 6 filas por lote de media, unas 21 escrituras contabilizadas incluyendo índices por lote (3 por fila de evento y 3 por lote). Para purga en régimen estable se estima otro volumen equivalente de escrituras, antes de consultas, reintentos y otros servicios.

| Instalaciones participantes/día | Solicitudes de recepción/día | Escrituras estimadas incl. purga/día |
| ---: | ---: | ---: |
| 10 | 160 | 6.720 |
| 50 | 800 | 33.600 |
| 100 | 1.600 | 67.200 |
| 500 | 8.000 | 336.000 |
| 1.000 | 16.000 | 672.000 |

La capacidad efectiva depende de actividad, categorías, lotes vacíos omitidos, índices, lecturas agregadas, tamaño del JSON y CPU. La recepción impone además un presupuesto global transaccional de 5.000 filas de eventos y 1.000 lotes nuevos por día UTC, configurable a la baja. En el escenario ilustrativo, 50 participantes generan 4.800 filas y 800 lotes; 100 o más superarían el límite y sus envíos se aplazarían mediante HTTP 429. Las cifras de la tabla superiores al límite representan demanda teórica, no capacidad admitida. Los reintentos idempotentes no consumen presupuesto de nuevos lotes. Los limitadores por ubicación no son una cuota global de D1. Medir meta.rows_read/rows_written, tamaño y CPU con fixtures antes de abrir producción; si se agotan recursos desactivar recepción, no contratar automáticamente un plan. Vigilar cron incluso cuando se alcance la cuota; reservar margen de purga.

Fuentes: https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/d1/platform/pricing/ ; https://developers.cloudflare.com/d1/platform/limits/ ; https://developers.cloudflare.com/d1/reference/time-travel/ ; https://www.cloudflare.com/products/zero-trust/access/

## Mantenimiento y validaciones

Ejecutar pruebas de contrato, SQLite real en memoria, JWT sintético, dashboard, Rust y suite de Duovra. Conservar resultados en output/qa y docs/stability-1.0.12.md. No se consideran verificadas la instalación PWA en iPhone, la política Access real, la capacidad Free en producción ni las mediciones de impacto nativo sin ejecución acreditada. El código de pruebas no utiliza datos privados ni proveedores reales.

Validación local 28/11/2026: API 12/12, modelo de dashboard 10/10, smoke Edge aislado con viewport móvil 390×844 y datos sintéticos correcto (filtros diarios y horarios, comparativa previa, percentiles, ES/EN, navegación inferior, caché vacía y cierre de sesión). TypeScript correcto; Vitest 303/303. Actualización 28/11/2026 (relevo Claude Code): suite Rust integrada ejecutada con el arnés gestionado (`rust-compile` + `rust-run` sobre artefacto acreditado), 185/185, incluidas las 8 pruebas del cliente de telemetría (bucle real por loopback con reintento y revocación, cola en disco tras reinicio, presupuesto de páginas, consentimiento, lote inmutable, validación estricta, cubetas horarias, retención UTC y cierre no limpio, HTTPS obligatorio y exclusión de debug). Paquete de distribución sin firmar regenerado: el binario no contiene endpoint de telemetría, por lo que la aplicación publicada informa «no disponible» y no genera identificadores ni eventos. No se presentan cifras de rendimiento nativo: faltan mediciones A/B con el servicio habilitado en un recinto sintético.

El catálogo de versiones del servidor empieza en 1.0.12. Para versiones posteriores debe ampliarse la allowlist y migrar la cola local para conservar la versión original de filas acumuladas o descartar explícitamente la cola de la versión anterior; nunca relabelar eventos históricos. El tamaño de cola de esta versión está acotado por la cardinalidad de métricas/categorías por hora y la retención de 82 días, además del lote inmutable de 100 filas.

## Validación extremo a extremo local — 28/11/2026 (tarde)

Contrato comprobado entre el cliente Rust real y la recepción real, sin desplegar nada: `telemetry::e2e_tests::el_cliente_real_y_el_worker_real_comparten_contrato_reintento_y_revocacion` arranca `scripts/qa/analytics-loopback.mjs`, que ejecuta `services/analytics/worker.mjs` con su SQL de producción (`migrations/0001_initial.sql`) sobre SQLite en memoria y escucha solo en `127.0.0.1`. La ruta `GET /__qa/stats` pertenece al arnés, no al Worker. Ejecutada en la suite Rust acreditada (198/198, `rust-run` `output/qa/managed/preflight-20261128-122418-062-session.json`).

| Aspecto | Qué acredita la ejecución |
|---|---|
| Ausencia de recopilación previa | Con la decisión pendiente, un evento no produce envío, base local ni identificador. |
| Consentimiento | Tras aceptar, `ready` cuenta una apertura, el idioma y el arranque (histograma de 9 cubetas). |
| Reintento y deduplicación | El primer envío recibe un 503 inyectado; el reintento lleva el mismo lote byte a byte y el Worker lo acepta (202) una sola vez. |
| Validación de entradas | Ningún lote del cliente es rechazado por el Worker (sin 400/409/413/415). |
| Agregación | Mensajes (2), modelo, función, error, operación fallida, idioma, aperturas, RAM y CPU con muestras; una instalación activa. |
| Ausencia de datos personales | Cada lote solo contiene `batchId`, `events`, `installationId` y `version`, y cada evento solo `day`, `hour`, `metric`, `key`, `value`, `samples` y `counts`. |
| Revocación | Tras revocar no hay más envíos y las tablas locales `events` y `pending` quedan vacías con la decisión «disabled». |

Siguen sin verificarse: despliegue real en Cloudflare (Workers, D1, Access, dashboard público o privado), PWA en iPhone y capacidad Free en producción. Requieren autorización expresa y no forman parte de los defectos locales pendientes. En distribución la telemetría sigue desactivada: el empaquetador elimina `STUDIO_TELEMETRY_ENDPOINT` y el binario no incrusta ningún endpoint.

## Cierre local — 28/11/2026 (noche)

- **Distribución:** el módulo de telemetría está compilado pero inerte. Sin `STUDIO_TELEMETRY_ENDPOINT` en compilación no hay transporte, la decisión queda «no disponible», no arranca el temporizador de envío, no se genera identificador ni eventos. No es ausencia de código.
- **Rendimiento:** la A/B (15,6 ms frente a 500 ms en 60 s) es una carga acelerada (5 eventos/s y envío cada 5 s). Costes unitarios medidos (`output/qa/telemetry-ab/costs-20261128.json`): reposo 0 ms en 30 s, evento aislado 5,4 ms, ráfaga de 5 eventos 6,2 ms, ciclo de envío completo 25,8 ms, 20 KiB en disco. El coste lo marca la durabilidad SQLite por evento real; no se optimiza para no alterar persistencia ni integridad. Detalle e interpretación en `docs/stability-1.0.12.md`.
- **Validación ejecutada en este cierre:** Rust 204/204 (incluidas las 9 pruebas del cliente y el extremo a extremo con el Worker real por loopback), Worker 12/12, modelo del dashboard 12/12.
- **Pendiente de autorización:** fase C del plan de lanzamiento. Nada de esto se ha desplegado.

## Procedimiento definitivo de despliegue (1.0.12)

Preparado y sin ejecutar. Forma parte de la fase C del lanzamiento de 1.0.12, antes del commit final y de la firma.

Consolida «Despliegue futuro» en una secuencia revisable. Cada fase necesita autorización expresa. No se ha creado ni modificado infraestructura y la telemetría de producción sigue desactivada.

**Mediciones A/B.** Están contextualizadas y no se repiten. 15,6 ms frente a 500 ms es CPU del proceso durante 60 s de **carga acelerada**: 300 eventos sintéticos (5 por segundo) y 12 envíos forzados cada 5 s, frente a un envío cada 15 minutos en producción. Los ≈ 484 ms adicionales corresponden a unas 120 transacciones SQLite durables, no a un coste en reposo, que es de 0 ms en 30 s. Con los costes unitarios medidos, una hora de 60 eventos y 4 envíos supone ≈ 0,43 s de CPU (extrapolación, no medición). RAM adicional ≈ 0,5 MiB. No se optimiza.

| Fase | Operación | Comprobación para avanzar |
| --- | --- | --- |
| 0. Requisitos legales | Completar en `docs/privacy.md` identidad y contacto del responsable, procedimiento privado de derechos, DPA de Cloudflare, transferencias y retención. Retirar «Borrador». | Política publicada en `main` en ES/EN. Sin esto no se pasa de la fase 5. |
| 1. Dominio y Worker | Elegir un subdominio de una zona propia en Cloudflare (p. ej. `analytics.<dominio>`); `workers.dev` y `pages.dev` los rechaza el propio Worker. Worker dedicado `duovra-analytics`, separado del de reportes. Copiar `wrangler.example.jsonc` a `wrangler.jsonc` (ignorado) y añadir `"routes": [{ "pattern": "analytics.<dominio>", "custom_domain": true }]`. | `workers_dev=false`, `preview_urls=false`, `run_worker_first=true`, `observability` desactivada. |
| 2. D1 | `npx wrangler@4 d1 create duovra-analytics-private` (plan Free: Time Travel de 7 días) y copiar su `database_id`. Migraciones: `npx wrangler@4 d1 migrations apply ANALYTICS --local --config services/analytics/wrangler.jsonc` y después `--remote`. | `d1 migrations list` sin pendientes; tablas de `0001_initial.sql`. Nunca reutilizar `studio-bug-reports`. |
| 3. Access con Google | Zero Trust → Settings → Authentication: Google como IdP (cliente OAuth propio con redirección `https://<equipo>.cloudflareaccess.com/cdn-cgi/access/callback`). Aplicación self-hosted para **todo** el dominio: política Allow con un único correo, solo Google, sesión corta. Segunda aplicación, exclusivamente para la ruta `/api/v1/ingest`, con política Bypass/Everyone. Sin comodines. | Ventana privada: `/`, cada asset y `/api/v1/stats` redirigen a Access. Otra cuenta de Google, denegada. |
| 4. Variables y secretos | `ANALYTICS_ORIGIN=https://analytics.<dominio>` (sin barra final), `ACCESS_ISSUER=https://<equipo>.cloudflareaccess.com`, `ACCESS_AUDIENCE=<AUD de la aplicación del panel>`, `ACCESS_EMAIL_ALLOWLIST=<un correo>`, `MAX_DAILY_EVENTS=5000`, `MAX_DAILY_BATCHES=1000`, `INGEST_ENABLED=false`. Secreto opcional `GITHUB_TOKEN` de solo lectura con `wrangler secret put`; sin él se usa la cuota pública. | Ningún valor privado en Git. No hay secreto administrativo en la aplicación. |
| 5. Despliegue cerrado | `node services/analytics/dashboard/build.mjs`; `node --test services/analytics/worker.test.mjs services/analytics/dashboard/model.test.mjs` (12/12 y 12/12); `wrangler deploy --dry-run`; `wrangler deploy`. | `POST /api/v1/ingest` → **503** con la recepción cerrada; `GET` → 405; otro host → 403; panel con sesión válida y datos vacíos; JWT alterado → 403; `Cache-Control: private, no-store`; cron `*/15` ejecutado sin error. |
| 6. Recepción controlada | En un entorno y una D1 de **pruebas** separados: `INGEST_ENABLED=true`, lotes sintéticos con `curl`. | 202 al aceptar; 202 al repetir el mismo lote sin duplicar; 409 con el mismo UUID y otro contenido; 400, 413 y 415 en entradas inválidas; 429 al superar límites. Medir `rows_read`, `rows_written` y CPU frente a los 10 ms de Workers Free. Purgar después. |
| 7. Abrir producción | Con las fases 0-6 cerradas y autorización: `INGEST_ENABLED=true` y `wrangler deploy`. | Aún no llega nada: ninguna aplicación publicada tiene endpoint. Vigilar cuotas y cron 48 h. |
| 8. Endpoint en Desktop 1.0.12 | Fijar `TELEMETRY_ENDPOINT='https://analytics.<dominio>/api/v1/ingest'` en `scripts/release/production-endpoints.mjs`. `build-windows.mjs` lo exporta como `STUDIO_TELEMETRY_ENDPOINT` solo en la build firmada (las `--unsigned` no lo llevan y el entorno heredado se descarta). | `node --test scripts/release/production-endpoints.test.mjs`. La allowlist del Worker ya admite `1.0.12`; para versiones posteriores hay que ampliar `VERSIONS` y desplegar antes de publicarlas. Validar en Sandbox con red los artefactos firmados: sin consentimiento, 0 peticiones; con consentimiento, 202; tras revocar, 0 peticiones y cola local vacía. |

**Retención.** 82 días activos + 7 de Time Travel ≤ 90; purga cada 15 minutos y las consultas excluyen lo expirado. **Capacidad.** Presupuesto transaccional de 5.000 filas y 1.000 lotes por día UTC, unas 50 instalaciones participantes en el escenario ilustrativo; el exceso recibe 429 y se aplaza. **Consentimiento y revocación.** Opcional, sin selección previa; revocar borra cola e identificador locales y no retira lo ya recibido.

**Parada y rollback.** Corte inmediato: `INGEST_ENABLED=false` y `wrangler deploy` (503; los clientes reintentan con backoff de hasta dos horas). Código: `wrangler rollback`. Datos: restaurar D1 con Time Travel obliga a purgar antes de reabrir. Las aplicaciones no dependen del servicio.

**Histórico — comportamiento del paquete sin endpoint antes del rediseño (Windows Sandbox, 28/11/2026). Corregido: ver «Aviso de consentimiento (1.0.12)».** Sin endpoint, el estado es `available=false` con decisión `pending`: el primer arranque **sí muestra** el aviso, indica «Esta compilación no tiene el servicio de estadísticas activado» y solo ofrece «Continuar sin estadísticas». Al pulsarlo se crea `telemetry-v1.sqlite3` con la decisión `disabled`, sin identificador, sin eventos y sin lotes. La frase anterior «la decisión queda «no disponible»» era imprecisa. Consecuencia: quien pulse ese botón en 1.0.12 no volverá a ver el aviso cuando el servicio exista. Ya no ocurre: sin servicio configurado el aviso no aparece y no se guarda ninguna decisión.

## Aviso de consentimiento (1.0.12)

> 29/11/2026: este apartado describe el modo **solicitud de consentimiento**, vigente mientras ninguna métrica tenga acreditado el régimen automático. El modo **informativo** y su persistencia están en «Modelo de recopilación por régimen».

Rediseño del 28/11/2026 (noche) sobre `src/components/settings/TelemetryPrivacy.tsx` y `src/styles/telemetry-notice.css`.

**Diseño.** Panel compacto de 440 px con icono de estadísticas, título «Ayúdanos a mejorar Duovra» / «Help us improve Duovra», una frase, tres puntos con iconos (uso y rendimiento con identificador aleatorio; sin conversaciones ni archivos; desactivable desde Ajustes), dos botones del mismo tamaño y el enlace «Política de privacidad». Reutiliza superficies, radios, la sombra `--shadow-glass-lift`, `--font-display`/Geist, la animación `settings-dialog-in`, `.btn` y `.btn-primary`. «Aceptar estadísticas» usa la lima de marca Dominó `--brand-lime` (#C4F25A, valor por defecto de `--accent`) aunque el usuario haya elegido otro matiz; «Continuar sin estadísticas» usa el estilo secundario gris `.btn`. Sin colores literales salvo el velo del fondo.

**Información antes de decidir.** El enlace abre dentro del propio aviso, sin conexión, el resumen de la política (categorías, lo que nunca se envía, identificador seudónimo y no anónimo, Cloudflare como infraestructura e IP, 90 días, revocación) y desde ahí la política completa (`docs/privacy.md` en `main`). El aviso no afirma anonimato.

**Cuándo aparece.** Solo si la compilación tiene Analytics configurado (`available`) y no hay decisión guardada (`pending`): instalación nueva o primera apertura tras actualizar desde una versión sin Analytics. La decisión pertenece al perfil local (`%APPDATA%\dev.duovra.studio.beta\telemetry-v1.sqlite3`), no a proyectos, conversaciones, cuentas de IA, modelos, idioma o tema, así que nada de eso la reinicia, ni tampoco reiniciar Windows o actualizar (el instalador conserva el perfil). Una caída del servidor no modifica una decisión guardada. Sin servicio configurado no se muestra y `set_consent(false)` no escribe nada (no queda un «no» ficticio que oculte el aviso cuando exista el servicio).

| Situación | Resultado |
| --- | --- |
| Analytics no configurado | Sin aviso, sin base local, sin identificador. En Ajustes solo se puede retirar una participación previa. |
| Configurado, sin decisión | Aviso. Nada se recoge ni se envía hasta aceptar. |
| Aceptado | Se guarda; identificador aleatorio y envíos cada 15 min. No vuelve a preguntar. |
| Rechazado o revocado | Se guarda `disabled`; nunca se trata como pendiente ni se vuelve a mostrar el aviso. Revocar borra cola e identificador locales. Se puede reactivar desde Ajustes. |
| Configurado pero servidor caído | La decisión no cambia; los lotes se reintentan con backoff. |
| Escape o cerrar Duovra sin elegir | Nunca equivale a aceptar ni a rechazar. Escape oculta el aviso **solo en esta sesión** (estado de módulo: no reaparece al volver a montar la interfaz); la decisión sigue pendiente y se vuelve a preguntar en el siguiente arranque. |
| Fallo al guardar | Mensaje de error; «Continuar sin estadísticas» cierra el aviso en esta sesión sin decidir. No se acepta nada. |

**Teclado y foco.** El foco inicial va al panel (`tabIndex=-1`), no a un botón: Intro o Espacio al aparecer no deciden nada. Orden de tabulación: rechazar, aceptar, política. El `<dialog>` modal deja inerte el resto de la ventana. Anillo de foco visible.

**Centrado.** `.telemetry-notice` declara `position: fixed; inset: 0; margin: auto; height: fit-content; max-height: calc(100dvh - 32px)` (el reset de Tailwind anula el `margin: auto` nativo); el panel interior se desplaza y sus bloques no se comprimen. La corrección de `.lp-capture-dialog` se conserva y `dialogPlacement.test.ts` cubre ambos.

**Validación (28/11/2026, noche).**

| Prueba | Resultado | Evidencia |
| --- | --- | --- |
| Rust `telemetry::tests`, incluidas `unconfigured_service_records_no_fictitious_decision` y `explicit_decisions_survive_restart_and_service_outage` (aceptación y rechazo persisten tras reiniciar con el servidor devolviendo 503 en todos los intentos; tras rechazar no se envía nada) | Suite completa 206/206 | `output/qa/managed/preflight-20261128-222714-406-session.json` (compilación) → `…222835-081-session.json` (ejecución) |
| Vitest `src/lib/telemetry.test.ts` (aparición en instalación y actualización, ausencia sin servicio, persistencia, rechazo no pendiente, Escape, fallo al guardar, revocación y reactivación) y `src/components/settings/telemetryNotice.test.ts` (acento reutilizado, sin colores propios, centrado, botones iguales, sin preselección, Escape, política) | Suite completa 331/331 | `npx vitest run` |
| QA visual en recinto web aislado (`scripts/qa/telemetry-notice/capture.mjs`: Vite en 127.0.0.1, Chrome con perfil efímero, red externa abortada, sin Tauri ni backend) | 107/107: centrado y dentro de la ventana en 1920×1040, 1280×720, 800×600, 560×420, 360×640 y escalas 125/150/200 %, ES y EN; redimensionado abierto; botones iguales; lima exacta `rgb(196, 242, 90)` con Dominó, Menta, Violeta y alto contraste; teclado y foco; Escape; política | `output/qa/telemetry-notice/2026-11-28T22-23-01/` (capturas y `results.json`) |

No acreditado todavía en la aplicación nativa: el recinto web monta la vista real con los estilos reales, pero no WebView2 ni el backend. Queda para la validación de los artefactos firmados en Windows Sandbox (fase E, pasos 32-35), que además es la única que puede mostrar el aviso con servicio configurado.

## Configuración del cliente de producción

- `scripts/release/production-endpoints.mjs` concentra los endpoints públicos de la build firmada: reportes (sin cambios) y Analytics (vacío hasta la fase C). `telemetryEndpointProblem` replica las reglas de `validated_endpoint` (HTTPS, sin credenciales, consulta, fragmento ni puerto, ruta `/api/v1/ingest`) y además rechaza `workers.dev`, `pages.dev`, loopback y hosts de pruebas.
- `build-windows.mjs` descarta cualquier `STUDIO_*_ENDPOINT` heredado y fija los de producción solo sin `--unsigned`; con el de Analytics vacío, la build firmada falla.
- `release.yml` comprueba el endpoint antes de instalar dependencias y ejecuta los contratos de Analytics; `ci.yml` también los ejecuta en cada PR.
- El binario solo contiene la URL pública de ingestión y, si hay métricas acreditadas, su lista (`STUDIO_TELEMETRY_AUTOMATIC`, calculada por `scripts/release/telemetry-regime.mjs` y descartada si viene heredada del entorno): ninguna credencial, token ni secreto administrativo. Con el manifiesto actual la lista está vacía y la recopilación sigue desactivada en cada instalación hasta que el usuario acepta.
- `release.yml` verifica el régimen antes de instalar dependencias y `ci.yml`/`release.yml` ejecutan `scripts/release/telemetry-regime.test.mjs`.
- Sin conexión o con respuestas de error: el lote queda en disco y se reintenta con el mismo UUID (deduplicación en D1) con backoff de hasta 2 h; un cierre intenta un envío acotado; la cola caduca a los 82 días.

## Rendimiento: conclusión para 1.0.12

Las mediciones ya estaban contextualizadas y no se repiten (ver «Procedimiento definitivo», párrafo *Mediciones A/B*): los 500 ms frente a 15,6 ms son 60 s de carga acelerada (300 eventos y 12 envíos), no uso normal; reposo 0 ms en 30 s; evento 5,4 ms; envío completo 25,8 ms; ≈ 0,5 MiB de RAM; 20 KiB en disco. El coste dominante es la durabilidad SQLite por evento y se mantiene por integridad. El rediseño del aviso no añade trabajo en segundo plano: sin consentimiento no hay temporizador, base ni eventos.

## Modelo de recopilación por régimen (cambio de requisitos, 29/11/2026)

Sustituye, en la medida en que exista base jurídica válida, el requisito anterior de recopilación exclusivamente voluntaria. No cambia las categorías de datos, el contrato del Worker, D1, el dashboard ni las 15 métricas: cambia **cuándo** se registra cada métrica.

**Dos regímenes, por métrica.**

- **Consentimiento** (por defecto para todas): igual que antes. Nada se registra hasta aceptar; revocable; revocar borra la cola y el identificador locales.
- **Automático**: solo para las métricas que la build firmada declara en `STUDIO_TELEMETRY_AUTOMATIC`. El empaquetador lo calcula a partir de `services/analytics/legal-basis.json` (métricas con `regime: "exempt"`, `accredited: true` y evidencia) y el cliente Rust lo vuelve a filtrar contra `AUTOMATIC_ELIGIBLE` (fallo cerrado: un nombre no elegible o desconocido anula toda la lista). Empieza cuando el aviso informativo vigente se ha mostrado y se ha cerrado con «Continuar»; se detiene con la oposición.

Con el manifiesto actual **no hay ninguna métrica automática**: la build firmada se comporta exactamente como el régimen de consentimiento ya validado.

**Estados que distingue el cliente** (`telemetry_status`):

| Campo | Valores | Significado |
| --- | --- | --- |
| `service` | `unconfigured` / `configured` / `unreachable` | Sin endpoint en la build; configurado; configurado pero el último envío falló (se reintenta con backoff; nada se bloquea). |
| `mode` | `consent` / `automatic` / `hybrid` | Régimen de la build: ninguna, todas o algunas métricas automáticas. Con `AUTOMATIC_ELIGIBLE` (7 de 13) el máximo posible es `hybrid`. |
| `notice` | `pending` / `shown` / `not_applicable` | En `consent` es la solicitud de consentimiento (pendiente sin decisión). En `hybrid`, el aviso informativo: pendiente hasta «Continuar» con la revisión vigente. |
| `decision` | `pending` / `enabled` / `disabled` / `unavailable` | **Solo** el consentimiento. El aviso informativo nunca lo modifica. |
| `automatic` | `inactive` / `active` / `objected` | Régimen automático sin aviso (o sin régimen), activo, o con oposición. |
| `automaticMetrics` / `consentMetrics` | listas cerradas | Qué métricas corresponden a cada régimen en esta build. |

**Persistencia** (`%APPDATA%\dev.duovra.studio.beta\telemetry-v1.sqlite3`, por perfil local):

- `consent`: decisión de consentimiento (sin cambios). «Continuar» no escribe aquí.
- `automatic` (nueva): `notice_revision` (aviso mostrado: registro de información, no de consentimiento), `objected`, identificador automático y su fecha de creación.
- `session` (nueva): sesión en curso, común a ambos regímenes (antes en columnas de `consent`, que se conservan sin uso por compatibilidad).
- Marcadores `telemetry-v1.revoked` (ya existente) y `telemetry-v1.objected` (nuevo): si SQLite falla al revocar u oponerse, el siguiente arranque no reactiva nada.

**Aparición única.** El aviso depende solo del perfil local: no lo reinician reiniciar Duovra o Windows, actualizar (el instalador conserva el perfil y las tablas se crean con `CREATE TABLE IF NOT EXISTS`), cambiar de proyecto, conversación, modelo, cuenta, idioma o tema, ni una caída del servicio. `NOTICE_REVISION` (Rust) y `noticeRevision` (manifiesto) permiten informar de nuevo una sola vez ante un cambio material; mientras tanto, el régimen automático se pausa. Escape o un fallo al guardar ocultan el aviso solo en esa sesión, sin registrar nada ni recopilar.

**Sin autorización ficticia.**

- «Continuar» llama a `telemetry_acknowledge_notice`, nunca a `telemetry_set_consent`; las pruebas lo comprueban en Rust, Vitest y en el recinto visual.
- Una preferencia de rechazo anterior (o el marcador de revocación) se conserva como **oposición** al régimen automático cuando este aparece por primera vez; nunca como autorización.
- Revocar el consentimiento no equivale a oponerse: en una build mixta, el régimen automático sigue (si no hay oposición) y se borran la cola de métricas con consentimiento y el lote pendiente.
- Oponerse borra la cola, la sesión y el identificador automático (salvo lo amparado por un consentimiento vigente) y detiene el muestreo de procesos al instante.

**Identificador.** Uno por perfil aunque convivan los regímenes (el consentimiento reutiliza el automático y viceversa, sin contar dos instalaciones). El automático se rota al cumplir 390 días (≤ 13 meses, AEPD) o si el reloj lo sitúa en el futuro, nunca con un lote pendiente y sin contarlo como instalación nueva. Sin huella digital del equipo.

**Interfaz.** `TelemetryNotice` conserva el diseño validado; en modo informativo muestra el título, la descripción y los tres puntos acordados y un único «Continuar» de ancho completo en `--brand-lime`. Ajustes → Datos y diagnóstico → «Privacidad y estadísticas» informa del estado del servicio, métricas por régimen, servidor, finalidad, conservación, identificadores, derechos y contacto. Para lo automático ofrece **oposición** (no un interruptor de consentimiento); el consentimiento solo aparece para las métricas que lo requieren.

## Régimen jurídico por métrica (revisión del 29/11/2026)

Revisión técnica documental, **no certificación jurídica**. Fuentes oficiales leídas el 29/11/2026:

- LSSI, art. 22.2 (texto consolidado, BOE): https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758 — exige consentimiento informado para almacenar o acceder a información en el equipo, con dos únicas excepciones: la transmisión de una comunicación y lo estrictamente necesario para un servicio expresamente solicitado. No menciona el interés legítimo.
- AEPD, «Uso de cookies para herramientas de medición de audiencia» (v. enero de 2024): https://www.aepd.es/guias/guia-cookies-analiticas-externas.pdf — admite la exención del art. 22.2 para la medición **estrictamente limitada a la audiencia del sitio o de la aplicación**, en nombre exclusivo del editor, para producir estadísticas anónimas, sin cruces ni transmisión a terceros. Lista como estrictamente necesarias: audiencia, referente, tipo de dispositivo/navegador/pantalla, **tiempo de carga** (agregado por hora), **tiempo dedicado**, **acciones de los usuarios (clics, selecciones)** y zona geográfica, todas agregadas diariamente salvo el tiempo de carga; «cualquier otro tratamiento» requiere consentimiento. Garantías mínimas: informar (p. ej. en la política), vida del identificador hasta 13 meses sin prórroga automática, conservación máxima de 25 meses, revisión periódica; con proveedor, contrato del art. 28 RGPD, sin reutilización y transferencias conformes. Se refiere a sitios web y aplicaciones móviles.
- AEPD, «Guía sobre el uso de las cookies» (actualizada en mayo de 2024): https://www.aepd.es/guias/guia-cookies.pdf — recuerda que, según el GT29, las cookies de análisis no están exentas del consentimiento aunque sea poco probable que supongan un riesgo si son de primera parte, agregadas, informadas y con posibilidad de negativa.
- CEPD, Directrices 2/2023 sobre el alcance técnico del art. 5.3 de la Directiva ePrivacy (v2.0, 7/10/2024): https://www.edpb.europa.eu/documents/guideline/guidelines-22023-on-technical-scope-of-art-53-of-eprivacy-directive_en — apartado 33: distribuir software que llama de forma proactiva a una API con información del equipo entra «claramente» en el ámbito del art. 5.3; apartado 44: el uso local no lo es mientras la información no salga del equipo.
- RGPD (DOUE L 119, 4/5/2016): https://www.boe.es/doue/2016/119/L00001-00088.pdf — art. 6.1.a y 6.1.f (bases), art. 13 (información), art. 21 (oposición al interés legítimo), art. 11 (tratamiento que no requiere identificación), art. 28 (encargado).
- GT29, Dictamen 04/2012 (WP194) sobre la exención del consentimiento de cookies.

**Conclusiones comunes.**

1. La telemetría de Duovra envía información derivada del equipo a un servidor: según el CEPD (ap. 33) está sujeta al art. 5.3 ePrivacy, transpuesto en el art. 22.2 LSSI, además del RGPD por el identificador seudónimo.
2. El interés legítimo (art. 6.1.f RGPD) **no sustituye** el consentimiento del art. 22.2 LSSI: es la base del RGPD solo si el acceso al equipo ya está exento por la LSSI.
3. El aviso informativo no es base jurídica: cumple el deber de información (art. 13 RGPD, garantía 1 de la AEPD) pero no habilita el acceso.
4. La única vía sin consentimiento identificada es la exención de medición de audiencia de la AEPD, para las métricas que encajan en su lista y con todas sus garantías. Su aplicación a una aplicación de **escritorio** es por analogía (la guía cita sitios web y aplicaciones móviles) y debe confirmarla quien asesore al responsable.

| # | Métrica | Datos técnicos | Finalidad | Necesidad y proporcionalidad | Identificadores | Retención | Base jurídica aplicable | Art. 22.2 LSSI | Excepción de medición de audiencia | Oposición | ¿Consentimiento? |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Descargas de GitHub | `download_count` público de los assets | Medir la difusión de las releases | No accede a equipos ni trata datos personales | Ninguno | Sin serie local; consulta en vivo | No aplica (datos públicos agregados) | No aplica | No aplica | No aplica | No. **Automática ya** |
| 2 | Instalaciones activas | Recuento distinto de UUID por intervalo, en el servidor | Audiencia | Derivada de los lotes recibidos; no añade datos | UUID de instalación | 82 + 7 días | La del régimen de cada lote | Sí, a través de los lotes | Sí, como audiencia | Vía régimen del lote | Según el régimen del lote |
| 3 | Aperturas | Recuento por hora UTC | Audiencia | Equivale a «medición de audiencia» | UUID | 82 + 7 días | 6.1.f RGPD **si** se acredita la exención; si no, 6.1.a | Sí | Candidata (audiencia) | Art. 21 RGPD en Ajustes | Hasta acreditar la exención |
| 4 | Instalaciones nuevas | Alta del UUID | Audiencia (crecimiento) | Un evento por identificador; la rotación no cuenta | UUID | 82 + 7 días | Ídem | Sí | Candidata (audiencia) | Ídem | Hasta acreditar |
| 5 | Mensajes | Recuento sin contenido | Uso de la función principal | «Acciones de los usuarios», sin texto | UUID | 82 + 7 días | Ídem | Sí | Candidata (acciones) | Ídem | Hasta acreditar |
| 6 | Duración de las sesiones | Segundos monotónicos por sesión | Uso | «Tiempo dedicado» | UUID | 82 + 7 días | Ídem | Sí | Candidata (tiempo dedicado) | Ídem | Hasta acreditar |
| 7 | Tiempo de arranque | ms en 9 cubetas, por hora | Rendimiento percibido | «Tiempo de carga» agregado por hora | UUID | 82 + 7 días | Ídem | Sí | Candidata (tiempo de carga) | Ídem | Hasta acreditar |
| 8 | Familias de modelos | Familia cerrada al iniciar turno | Uso de funciones | «Acciones/selecciones»; sin alias ni modelo exacto | UUID | 82 + 7 días | Ídem | Sí | Candidata (selecciones) | Ídem | Hasta acreditar |
| 9 | Funciones utilizadas | Identificadores estáticos de función | Uso de funciones | «Acciones de los usuarios» | UUID | 82 + 7 días | Ídem | Sí | Candidata (acciones) | Ídem | Hasta acreditar |
| 10 | Idioma | ES/EN | Priorizar traducciones | No figura en la lista de la AEPD | UUID | 82 + 7 días | 6.1.a RGPD | Sí | No | Retirada del consentimiento | **Sí** |
| 11 | Memoria RAM | Working set del proceso propio en MiB, cubetas | Estabilidad y rendimiento | Rendimiento distinto del tiempo de carga: fuera de la lista | UUID | 82 + 7 días | 6.1.a | Sí | No | Retirada | **Sí** |
| 12 | Uso de CPU | Porcentaje del proceso propio, cubetas | Estabilidad y rendimiento | Fuera de la lista | UUID | 82 + 7 días | 6.1.a | Sí | No | Retirada | **Sí** |
| 13 | Cierres inesperados | Marcador de sesión no cerrada | Estabilidad | Fuera de la lista | UUID | 82 + 7 días | 6.1.a | Sí | No | Retirada | **Sí** |
| 14 | Errores internos | Categoría cerrada, sin mensajes | Estabilidad | Fuera de la lista | UUID | 82 + 7 días | 6.1.a | Sí | No | Retirada | **Sí** |
| 15 | Operaciones fallidas | Familia cerrada, sin argumentos | Estabilidad | Fuera de la lista | UUID | 82 + 7 días | 6.1.a | Sí | No | Retirada | **Sí** |

Las 15 se conservan íntegras; las que requieren consentimiento mantienen su implementación y su activación (aviso de consentimiento o Ajustes). `AUTOMATIC_ELIGIBLE` en Rust contiene exactamente las métricas 3-9.

**Impedimentos pendientes antes de activar el régimen automático** (cada uno bloquea la build firmada a través de `regimeProblems`, salvo los marcados como revisión humana):

1. Identidad y contacto del responsable en `docs/privacy.md` (`controllerIdentified`; ningún `[PENDIENTE]`).
2. Acuerdo de encargado con Cloudflare (art. 28 RGPD), compromiso de no reutilización y base de las transferencias (`processorAgreement`).
3. Confirmación jurídica de que la exención de la AEPD se aplica a una aplicación de escritorio (revisión humana).
4. Granularidad: la AEPD indica agregación **diaria** para audiencia, tiempo dedicado y acciones (horaria solo para el tiempo de carga). Duovra agrega por hora todas las métricas para el panel; o se acredita que la hora es proporcional o se agregan por día esas métricas en régimen automático (revisión humana; no se ha cambiado para no reducir el panel).
5. «Datos estadísticos anónimos» como resultado: el panel solo muestra agregados, pero D1 conserva el UUID durante 82 días; debe valorarse en la ponderación del interés legítimo (revisión humana).
6. Ponderación documentada del interés legítimo (art. 6.1.f) y, si procede, evaluación de impacto (revisión humana).
7. Marcar `regime: "exempt"`, `accredited: true` y la evidencia en el manifiesto para cada métrica acreditada, y actualizar la política con la fecha de activación.

Mientras no se cumplan, `automaticMetrics(legalBasis)` devuelve una lista vacía y la build firmada lleva `STUDIO_TELEMETRY_AUTOMATIC` vacío.

## Validación del cambio de modelo (29/11/2026)

| Prueba | Resultado | Evidencia |
| --- | --- | --- |
| TypeScript (`tsc --noEmit`) | 0 errores | ejecución local |
| Vitest (suite completa) | 344/344 (331 anteriores + 13 nuevas: aviso informativo no es consentimiento, no reaparece tras reiniciar o con oposición, cambio material, rechazo previo como oposición, oposición sin atribuir operaciones en curso, fallo al registrar, servicio inaccesible, sin servicio, estados desconocidos; diseño: botón único de ancho completo en `--brand-lime`, «Continuar» sin consentimiento, textos acordados sin afirmar anonimato, Ajustes sin interruptor de consentimiento para lo automático) | `npx vitest run` |
| Contratos Node (Worker, dashboard, endpoints y régimen) | 33/33 (27 anteriores + 6 del régimen: manifiesto coherente sin automáticas, 15 métricas alineadas con Rust, métricas no elegibles bloqueadas, bloqueo sin acreditación/responsable/encargado/política, activación parcial acreditada, empaquetador) | `node --test …` |
| QA visual del aviso (consentimiento + informativo) | 182/182 (107 anteriores + 75 del modo informativo: ES/EN, Dominó, Menta, Violeta, alto contraste, política, error, 5 tamaños, escala 150 %, centrado, botón único de ancho completo, lima exacta `rgb(196, 242, 90)`, teclado, Escape, «Continuar» nunca acepta) | `output/qa/telemetry-notice/2026-11-29T00-41-12/` |
| Contratos Node con el validador de configuración de producción (`scripts/release/analytics-config.test.mjs`) | 36/36 (33 + 3) | `node --test …` |
| Rust (cliente de telemetría y suite) | **216/216** (206 anteriores + las 10 del régimen), 0 fallos, 2 mediciones `#[ignore]` excluidas a propósito. Ejecutado en local el 29/11 tras liberar memoria; detalle en `docs/stability-1.0.12.md` | `output/qa/managed/preflight-20261129-010029-445-session.json` (compilación) → `…010220-999-session.json` (ejecución) |

## Configuración de producción preparada (29/11/2026)

`scripts/release/analytics-config.mjs --write …` genera `services/analytics/wrangler.jsonc` (privado) desde la plantilla con el dominio propio, Access (equipo, AUD y un único correo) y la D1 real, y `--check` lo valida con las mismas reglas que `configuredOrigin`/`accessConfig` del Worker y `telemetryEndpointProblem` del cliente: recepción cerrada, sin `workers.dev`, sin observabilidad, cron `*/15`, limitadores, presupuestos máximos, sin secretos en `vars` y sin reutilizar la D1 de reportes. Procedimiento completo para el responsable: [production-setup-1.0.12.md](production-setup-1.0.12.md).

## Despliegue de producción (29/11/2026)

Ejecutado con autorización expresa. Coste: 0 €/mes. Se usan Workers Free, D1 Free y Google OAuth en modo de prueba. No hay dominio, ni Zero Trust (su activación exigía registrar un método de pago), ni otros servicios facturables.

| Pieza | Valor |
| --- | --- |
| Ingestión pública | `https://duovra-analytics-ingest.duovra.workers.dev/api/v1/ingest` (Worker `duovra-analytics-ingest`, `ANALYTICS_ROLE=ingest`). **Cerrada** (`INGEST_ENABLED=false` → 503). |
| Panel privado (PWA) | `https://duovra-analytics.duovra.workers.dev/` (Worker `duovra-analytics`, `ANALYTICS_ROLE=dashboard`, `AUTH_MODE=google`). |
| D1 | `duovra-analytics`, compartida por ambos Workers; vacía. Purga `*/15` desde el panel. |
| Endpoint del cliente | `scripts/release/production-endpoints.mjs` → `TELEMETRY_ENDPOINT` (la build firmada ya no falla por falta de endpoint). |

**Cambios de código** (sin cambios en Rust ni en el contrato):

- `worker.mjs`: rol de despliegue (`combined` | `ingest` | `dashboard`). `workers.dev` solo se admite en roles separados, con el origen exacto. Cada rol devuelve 404 en las rutas del otro.
- `google-auth.mjs`: OIDC con PKCE, `state` y `nonce`. Verificación RS256 del `id_token` y del correo autorizado. Cookie de sesión firmada (`__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict`, 8 h). Cierre de sesión con `Clear-Site-Data`. La redirección no incluye `login_hint` para no revelar el correo autorizado.
- En las llamadas salientes, `redirect: "error"` pasa a `"manual"`: el runtime de Workers no admite `error`, y una redirección se trata como fallo.
- La página de vuelta usa `Refresh` en lugar de un 302 para que la cookie `SameSite=Strict` viaje en la primera carga.
- Panel: «Iniciar sesión» y «Cerrar sesión» apuntan a `/auth/login` y `/auth/logout`.

**Validación real (29/11/2026).** Evidencias en `output/qa/analytics-deploy-1012/`.

| Comprobación | Resultado |
| --- | --- |
| Acceso con la cuenta autorizada (navegador integrado) | Panel visible; `/api/v1/stats` 200, `private, no-store`, sin UUID, correos ni hashes; cookie no accesible desde JS; 0 cachés |
| Sin sesión | `/` y `/index.html` → 302 a `/auth/login`; recursos (`app.mjs`, `sw.js`, manifest, iconos) y API → 403 |
| Sesión falsificada, callback sin flujo, JWT de Access falso | 403 |
| Rutas alternativas | URLs de versión 404; ingestión en el panel 404; panel y estadísticas en la ingestión 404; `/cdn-cgi/access/*` 404 |
| Cierre de sesión | Service worker eliminado, 0 cachés; estadísticas 403 y `/` vuelve a Google |
| Recepción sintética (Worker y D1 QA aislados, borrados después) | 16/16: 202, reintento idéntico y reordenado 202 sin duplicar, 409, 400 (campos, métrica, versión, histograma, fecha, clave duplicada), 415, 413, 405, presupuesto 429, ráfaga por IP 429 |
| Agregación sobre los datos QA reales | 9/9: 13 métricas del cliente más instalaciones activas, sumas sin duplicados, histogramas por cubeta, muestras, purga a 83 días |
| Unidad y contrato | Node 45/45 (Worker 13, Google 5, modelo 12, configuración 6, endpoints 3, régimen 6); smoke del panel en Edge, móvil 390×844 |

**No verificado todavía:**

- Rechazo de **otra cuenta de Google real**. Está cubierto por pruebas sintéticas, y Google, en modo «Prueba», solo admite al usuario de prueba.
- Instalación y uso en **iPhone** (Safari y aplicación instalada).
- Ejecución del cron en producción.
- CPU por petición frente al límite de 10 ms.
- Descargas de GitHub: la API respondió 403 por el cupo anónimo agotado en algunas IP de Cloudflare. Se resuelve con el secreto opcional `GITHUB_TOKEN` de solo lectura.

## Aceptación obligatoria (decisión del responsable, 29/11/2026)

El responsable decidió que las 13 estadísticas del cliente sean **obligatorias**: el aviso inicial se muestra una sola vez por perfil con un único botón «Aceptar y continuar», sin opción de rechazo, y Escape no lo cierra. Nada se recoge ni se envía antes de aceptar; la aceptación se guarda (`setTelemetryConsent(true)`) y el aviso no reaparece. La retirada del consentimiento en Ajustes se conserva (art. 7.3 RGPD) y no vuelve a mostrar el aviso. El régimen automático sigue sin métricas (`legal-basis.json` sin cambios) y el modo informativo no se usa en esta build.

**Riesgo comunicado y asumido expresamente por el responsable.** Condicionar el uso de la aplicación a aceptar estadísticas que no son necesarias para prestar el servicio puede invalidar el consentimiento por no ser libre (art. 4.11 y 7.4 y considerando 43 del RGPD; Directrices 05/2020 del CEPD, apartados 13-41) y, con ello, la base exigida por el art. 22.2 LSSI. La política describe el comportamiento real sin presentarlo como consentimiento libre ni optativo. No es una certificación jurídica.

Validación: Vitest 346/346, TypeScript 0 errores, contratos Node 50/50 y QA visual del aviso 183/183 (`output/qa/telemetry-notice/2026-11-29T13-16-32/`: un único botón de ancho completo en ES/EN, Escape no cierra ni decide, reintento tras fallo, tamaños, escalas y contraste). Sin cambios en Rust.
