# Política de privacidad / Privacy policy — Duovra Analytics

**Versión 1.1 para Duovra 1.0.12. Pendiente de publicación.** Este documento describe el tratamiento real implementado en el cliente, el Worker, la base de datos y el panel de Analytics. Los campos marcados con `[PENDIENTE: …]` los debe facilitar el responsable antes de publicarla; no se han inventado. La recepción de estadísticas permanece cerrada hasta que estén completos y la política esté publicada. Este documento no constituye una certificación de cumplimiento jurídico.

*Fecha de entrada en vigor: `[PENDIENTE: fecha de publicación de Duovra 1.0.12]`.*

## Español

### 1. Responsable

- Responsable del tratamiento: `[PENDIENTE: nombre y apellidos o razón social]`.
- Dirección postal o de contacto: `[PENDIENTE: dirección]`.
- Correo electrónico para privacidad, derechos y oposición: `[PENDIENTE: correo de contacto]`.
- Delegado de protección de datos: no designado (no es obligatorio para este tratamiento) `[PENDIENTE: confirmar]`.

Duovra es una aplicación de escritorio de código abierto (licencia MIT, `github.com/yagues1/duovra`). Esta política cubre **solo** las estadísticas de Duovra (Analytics). Tus conversaciones, proyectos y archivos se guardan en tu equipo; lo que envías a Claude Code o Codex lo tratan esos proveedores según sus propias condiciones, y los reportes de errores que envías manualmente y las actualizaciones son servicios aparte, sin relación con estas estadísticas.

### 2. Finalidad

Conocer de forma agregada cómo se usa Duovra y cómo se comporta para **mejorar la estabilidad, optimizar la aplicación y desarrollar nuevas funcionalidades**. Los datos se usan solo para Duovra: no para publicidad, venta de datos, perfiles comerciales, decisiones automatizadas ni seguimiento entre aplicaciones o servicios, y no se cruzan con otros tratamientos.

### 3. Qué se recopila, con qué base jurídica y cómo se activa

| Estadística | Base jurídica | Cómo se activa / cómo se detiene |
| --- | --- | --- |
| Aperturas, instalaciones nuevas, mensajes (sin contenido), duración de las sesiones, tiempo de arranque, familias de modelos, funciones utilizadas, idioma de la interfaz, memoria RAM y uso de CPU, cierres inesperados, errores internos y operaciones fallidas (13 estadísticas) | Consentimiento (art. 6.1.a RGPD y art. 22.2 LSSI) | En el primer inicio, Duovra muestra una sola vez el aviso «Ayúdanos a mejorar Duovra». **Aceptar el envío de estadísticas es necesario para empezar a usar Duovra**: el aviso no tiene opción de rechazo y no se cierra con Escape. Nada se recoge ni se envía antes de pulsar «Aceptar y continuar». La aceptación se guarda y el aviso no vuelve a mostrarse al abrir, reiniciar ni actualizar. Puedes **retirar el consentimiento** en cualquier momento en Ajustes → Datos y diagnóstico; desde ese momento no se recoge ni se envía nada y Duovra sigue funcionando |
| Instalaciones activas | La de los lotes recibidos | Se calcula en el servidor a partir del identificador de los lotes; no añade datos |
| Descargas | No aplica | Contadores públicos de GitHub Releases; no se accede a tu equipo ni se tratan datos personales |

Duovra no tiene activa ninguna estadística automática (sin aceptación) en esta versión.

### 4. Datos que se tratan

Solo estas categorías cerradas, agregadas por día u hora UTC:

- Un **identificador aleatorio de instalación** (UUID v4). No deriva de tu equipo, cuenta ni correo, y Duovra no usa técnicas de huella digital (*fingerprinting*). Permite contar instalaciones activas y deduplicar envíos. Es un dato **seudónimo, no anónimo**.
- Versión pública de Duovra.
- Recuentos de aperturas, instalaciones nuevas, mensajes enviados (sin su contenido), familias de modelos (por ejemplo «Claude Sonnet», sin alias propios), funciones usadas e idioma de la interfaz (ES/EN).
- Tiempos de sesión y de arranque, y consumo aproximado de memoria y CPU de los procesos de Duovra, en intervalos.
- Recuentos de cierres inesperados, errores internos y operaciones fallidas por categorías cerradas, sin mensajes ni trazas.

**Nunca** se envían: conversaciones, prompts, respuestas de modelos, código, nombres o contenidos de archivos, rutas, nombres de proyectos o repositorios, credenciales, claves de API, tokens, contraseñas, tu correo o identidad, ubicación, historial de navegación, variables de entorno, comandos, capturas ni trazas.

### 5. Infraestructura, destinatarios y transferencias

- **Cloudflare, Inc.** (Workers y D1) recibe y almacena los lotes como encargado del tratamiento, conforme a su acuerdo de tratamiento de datos (DPA) `[PENDIENTE: confirmar aceptación del DPA en la cuenta]`. Para entregar la conexión, tu **dirección IP** llega a Cloudflare; Duovra la usa solo como clave efímera de los limitadores de abuso y **no la guarda** en la base de estadísticas. Los registros de peticiones y la observabilidad del Worker están desactivados; Cloudflare puede tratar metadatos de red propios de su servicio según su política.
- Cloudflare puede tratar datos fuera del Espacio Económico Europeo (incluido EE. UU.). Las transferencias se amparan en `[PENDIENTE: confirmar — Marco de Privacidad de Datos UE-EE. UU. y/o cláusulas contractuales tipo del DPA de Cloudflare]`.
- **Google** se usa solo para que el responsable inicie sesión en el panel privado (inicio de sesión con Google verificado por el propio servicio); no recibe tus estadísticas.
- No se comparten datos con anunciantes ni se ceden a terceros ajenos a la prestación del servicio, salvo obligación legal.

### 6. Conservación y eliminación

Hasta **90 días**: los datos activos se borran automáticamente a los 82 días (purga cada 15 minutos) y las copias de recuperación de D1 caducan a los 7 días. No hay archivo histórico. En tu equipo, la cola pendiente caduca con la misma ventana. Retirar el consentimiento borra la cola local y el identificador; una nueva participación usa otro identificador. La retirada no borra automáticamente lotes ya recibidos: puedes pedirlo (apartado 7).

### 7. Tus derechos y cómo oponerte

- **Retirada del consentimiento**: en Ajustes → Datos y diagnóstico → «Retirar consentimiento». Surte efecto inmediato en tu equipo, se conserva tras reiniciar o actualizar y no afecta a la licitud del tratamiento previo.
- Acceso, rectificación, supresión, limitación, portabilidad y oposición también escribiendo a `[PENDIENTE: correo de contacto]`. El servicio no conoce tu identidad y Duovra no muestra el identificador de instalación, por lo que normalmente no es posible asociar lotes recibidos a una persona; en ese caso se aplica el art. 11 RGPD y se te informará de ello. No envíes conversaciones ni credenciales. Respuesta en el plazo de un mes.
- Puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es) o la autoridad de tu país.

### 8. Seguridad

HTTPS obligatorio; validación estricta del formato (lotes de hasta 100 filas y 32 KiB, solo métricas y versiones permitidas); limitadores por IP y globales; deduplicación; panel y API de consulta en un servicio separado de la recepción, accesibles solo tras iniciar sesión con Google con un único usuario autorizado, con verificación de la firma, audiencia, emisor, caducidad y correo del token y sesión firmada de corta duración; respuestas sin caché; ningún secreto administrativo en la aplicación. Analytics está aislado de los reportes de errores y de las actualizaciones.

### 9. Cambios

Cualquier cambio material del tratamiento se publicará aquí con su fecha y se pedirá una aceptación nueva.

## English

### 1. Controller

- Controller: `[PENDING: full name or legal name]`.
- Postal or contact address: `[PENDING: address]`.
- Email for privacy, rights and objections: `[PENDING: contact email]`.
- Data protection officer: not appointed (not required for this processing) `[PENDING: confirm]`.

Duovra is an open-source desktop app (MIT, `github.com/yagues1/duovra`). This policy covers **only** Duovra's statistics (Analytics). Your conversations, projects and files stay on your computer; what you send to Claude Code or Codex is processed by those providers under their own terms, and bug reports you send manually and updates are separate services, unrelated to these statistics.

### 2. Purpose

Aggregated understanding of how Duovra is used and how it behaves in order to **improve stability, optimize the application and develop new features**. Data is used only for Duovra: not for advertising, data sales, commercial profiling, automated decisions or tracking across apps or services, and it is not combined with other processing.

### 3. What is collected, on which legal basis and how it is activated

| Statistic | Legal basis | How it starts / how it stops |
| --- | --- | --- |
| Launches, new installations, messages (no content), session duration, startup time, model families, features used, interface language, RAM and CPU usage, unexpected closes, internal errors and failed operations (13 statistics) | Consent (GDPR Art. 6(1)(a) and Spanish LSSI Art. 22(2)) | On first launch Duovra shows the "Help us improve Duovra" notice once. **Accepting the sending of statistics is required to start using Duovra**: the notice has no decline option and cannot be closed with Escape. Nothing is collected or sent before you click "Accept and continue". The acceptance is saved and the notice is not shown again on launch, restart or update. You can **withdraw consent** at any time in Settings → Data and diagnostics; from then on nothing is collected or sent and Duovra keeps working |
| Active installations | That of the received batches | Computed on the server from the batches' identifier; adds no data |
| Downloads | Not applicable | Public GitHub Releases counters; your device is not accessed and no personal data is processed |

No automatic statistic (without acceptance) is active in this version.

### 4. Data processed

Only these closed categories, aggregated per UTC day or hour:

- A **random installation identifier** (UUID v4). It is not derived from your device, account or email, and Duovra uses no fingerprinting techniques. It allows counting active installations and deduplicating uploads. It is **pseudonymous, not anonymous**.
- Public Duovra version.
- Counts of launches, new installations, messages sent (without their content), model families (e.g. "Claude Sonnet", no custom aliases), features used and interface language (ES/EN).
- Session and startup times and approximate memory and CPU usage of Duovra's processes, in ranges.
- Counts of unexpected closes, internal errors and failed operations by closed categories, without messages or traces.

**Never** sent: conversations, prompts, model responses, code, file names or contents, paths, project or repository names, credentials, API keys, tokens, passwords, your email or identity, location, browsing history, environment variables, commands, screenshots or traces.

### 5. Infrastructure, recipients and transfers

- **Cloudflare, Inc.** (Workers and D1) receives and stores batches as processor under its data processing addendum `[PENDING: confirm DPA acceptance on the account]`. To deliver the connection your **IP address** reaches Cloudflare; Duovra uses it only as a short-lived key for abuse rate limiting and **does not store it** in the statistics database. Request logs and Worker observability are disabled; Cloudflare may process network metadata inherent to its service under its own policy.
- Cloudflare may process data outside the European Economic Area (including the US). Transfers rely on `[PENDING: confirm — EU-US Data Privacy Framework and/or standard contractual clauses in Cloudflare's DPA]`.
- **Google** is used only for the controller to sign in to the private dashboard (Google sign-in verified by the service itself); it does not receive your statistics.
- No data is shared with advertisers or disclosed to third parties unrelated to providing the service, unless legally required.

### 6. Retention and deletion

Up to **90 days**: active data is deleted automatically after 82 days (purge every 15 minutes) and D1 recovery copies expire after 7 days. No historical archive. On your computer the pending queue expires within the same window. Withdrawing consent deletes the local queue and the identifier; a new participation uses a new identifier. Withdrawal does not automatically erase batches already received: you can request it (section 7).

### 7. Your rights and how to object

- **Withdrawal of consent**: Settings → Data and diagnostics → "Withdraw consent". It takes effect immediately on your computer, persists across restarts and updates and does not affect earlier lawful processing.
- Access, rectification, erasure, restriction, portability and objection also by writing to `[PENDING: contact email]`. The service does not know your identity and Duovra does not display the installation identifier, so received batches normally cannot be linked to a person; in that case GDPR Art. 11 applies and you will be told so. Do not send conversations or credentials. Reply within one month.
- You may complain to the Spanish Data Protection Agency (aepd.es) or your local authority.

### 8. Security

Mandatory HTTPS; strict format validation (batches of up to 100 rows and 32 KiB, only allowed metrics and versions); per-IP and global rate limits; deduplication; dashboard and query API in a service separate from ingestion, reachable only after Google sign-in by a single authorized user, with verification of token signature, audience, issuer, expiry and email and a short-lived signed session; no-cache responses; no administrative secret in the app. Analytics is isolated from bug reports and updates.

### 9. Changes

Any material change to the processing will be published here with its date and a new acceptance will be requested.
