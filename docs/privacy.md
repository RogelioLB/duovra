# Política de privacidad / Privacy policy — Duovra Analytics

**Versión 2.0 (borrador) para Duovra 1.0.12. No publicada.** Describe el tratamiento implementado en el cliente, la recepción, la base de datos y el panel de Analytics (arquitectura «anonimización desde el origen»). Los campos `[PENDIENTE: …]` los debe facilitar el responsable antes de publicarla; no se han inventado. Mientras existan, la build firmada no activa ninguna estadística del cliente y la recepción permanece cerrada. Este documento no constituye una certificación de cumplimiento jurídico.

*Fecha de entrada en vigor: `[PENDIENTE: fecha de publicación]`.*

## Español

### 1. Responsable

- Responsable del tratamiento: `[PENDIENTE: nombre y apellidos o denominación de la entidad responsable]`.
- Correo de contacto y privacidad (buzón específico de Duovra): `[PENDIENTE: correo específico]`.
- Delegado de protección de datos: no designado `[PENDIENTE: confirmar]`.

Duovra es una aplicación de escritorio de código abierto (licencia MIT, `github.com/yagues1/duovra`). Esta política cubre **solo** las estadísticas de Duovra (Analytics). Tus conversaciones, proyectos y archivos se quedan en tu equipo; lo que envías a Claude Code o Codex lo tratan esos proveedores según sus propias condiciones. Los reportes de errores y las actualizaciones son servicios aparte.

### 2. Finalidad

Conocer de forma agregada cómo se usa Duovra y cómo se comporta para **mejorar la estabilidad, optimizar la aplicación y desarrollar nuevas funcionalidades**. Sin publicidad, venta de datos, perfiles, decisiones automatizadas ni seguimiento entre aplicaciones, y sin cruzar los datos con otros tratamientos.

### 3. Cómo funciona

- Duovra calcula en tu equipo **totales por día UTC** (contadores e intervalos). No envía la hora, valores exactos de rendimiento ni eventos individuales.
- Los envíos **no llevan ningún identificador** de instalación, usuario, sesión, equipo ni cuenta, ni hashes o huellas digitales. Cada envío lleva un código aleatorio propio que solo sirve para no contarlo dos veces si se reintenta; se descarta al confirmarse y no permite relacionar envíos entre sí.
- Para contar instalaciones activas, tu equipo aporta como máximo «1» por día y «1» por mes natural; lo que ya ha aportado se recuerda solo en tu equipo.
- Las estadísticas automáticas y las opcionales viajan en envíos separados.
- En el servidor, cada envío se suma a los totales del día y no se guarda por separado. Las cifras con menos de 3 aportaciones no se muestran en el panel.

### 4. Qué se recopila y con qué base

| Estadística | Base | Cómo se activa / cómo se detiene |
| --- | --- | --- |
| Aperturas, perfiles que aportan por primera vez, instalaciones activas por día y por mes, mensajes enviados (sin contenido), duración de las sesiones (intervalos), tiempo de arranque (intervalos), familias de modelos y funciones utilizadas | `[PENDIENTE: según la acreditación — medición de audiencia exenta (art. 22.2 LSSI y guía de la AEPD) e interés legítimo (art. 6.1.f RGPD), o consentimiento (art. 6.1.a RGPD y art. 22.2 LSSI)]` | Si son automáticas: tras un aviso inicial mostrado una vez; puedes **oponerte** en cualquier momento en Ajustes → Datos y diagnóstico. Si no lo son: solo si las aceptas. |
| Idioma de la interfaz, memoria RAM y uso de CPU (intervalos), cierres inesperados, códigos de errores internos y operaciones fallidas (diagnóstico opcional) | Consentimiento (art. 6.1.a RGPD y art. 22.2 LSSI) | Solo si eliges «Compartir». Aceptar y rechazar son igual de sencillos; **rechazar no limita ninguna función** y no se vuelve a preguntar. Puedes cambiar de opinión en Ajustes. |
| Descargas | No aplica | Contadores públicos de GitHub Releases; no se accede a tu equipo. |

**Nunca** se envían: conversaciones, prompts, respuestas, código, nombres o contenidos de archivos, rutas, proyectos o repositorios, credenciales, claves, tokens, contraseñas, tu correo o identidad, ubicación, nombre del equipo, configuración individual, variables de entorno, comandos, terminal, capturas ni trazas.

### 5. Tu dirección IP y la infraestructura

- **Cloudflare, Inc.** (Workers y D1) recibe los envíos como encargado del tratamiento `[PENDIENTE: confirmar la aceptación del acuerdo de tratamiento de datos (DPA) en la cuenta]`.
- Para entregar cada envío, tu **dirección IP** llega a Cloudflare. Duovra la usa solo unos segundos como clave de un limitador contra abusos; **no la guarda**, no la registra, no la combina con el contenido y no la usa para estadísticas. Es un tratamiento de datos personales breve, basado en el interés legítimo de proteger el servicio (art. 6.1.f RGPD). Cloudflare también trata metadatos de red para operar y proteger su red bajo su propia política de privacidad.
- Cloudflare puede tratar datos fuera del Espacio Económico Europeo (incluido EE. UU.). Transferencias amparadas en `[PENDIENTE: confirmar — Marco de Privacidad de Datos UE-EE. UU. y/o cláusulas contractuales tipo del DPA de Cloudflare]`.
- **Google** se usa solo para que el responsable acceda al panel privado; no recibe tus estadísticas.

### 6. Conservación

Totales diarios: hasta **90 días** (82 activos + 7 de copias de recuperación). Códigos de deduplicación: 10 días. En tu equipo, los totales pendientes caducan con la misma ventana y un envío no confirmado se descarta a los 8 días.

### 7. Tus derechos

- **Oposición** a las estadísticas automáticas y **retirada del consentimiento** de las opcionales: en Ajustes → Datos y diagnóstico. Surten efecto inmediato y borran lo pendiente en tu equipo.
- Lo ya recibido son totales diarios sin identificadores, que no pueden asociarse a ti (art. 11 RGPD). Puedes ejercer igualmente tus derechos de acceso, rectificación, supresión, limitación, oposición y portabilidad escribiendo a `[PENDIENTE: correo específico]`; responderemos en un mes. No envíes conversaciones ni credenciales.
- Puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es) o la autoridad de tu país.

### 8. Seguridad

HTTPS obligatorio; formato cerrado y validado (se rechaza cualquier campo identificativo); limitadores y presupuesto diario; recepción y panel en servicios separados; panel accesible solo tras iniciar sesión con Google con un único usuario autorizado; respuestas sin caché; registros del servicio desactivados; ningún secreto administrativo en la aplicación.

### 9. Cambios

Cualquier cambio material se publicará aquí con su fecha y se mostrará de nuevo el aviso inicial una sola vez.

## English

### 1. Controller

- Controller: `[PENDING: full name or name of the responsible entity]`.
- Contact and privacy email (Duovra-specific mailbox): `[PENDING: dedicated email]`.
- Data protection officer: not appointed `[PENDING: confirm]`.

Duovra is an open-source desktop app (MIT, `github.com/yagues1/duovra`). This policy covers **only** Duovra's statistics (Analytics). Your conversations, projects and files stay on your computer; what you send to Claude Code or Codex is processed by those providers under their own terms. Bug reports and updates are separate services.

### 2. Purpose

Aggregated understanding of how Duovra is used and how it behaves, to **improve stability, optimize the app and develop new features**. No advertising, data sales, profiling, automated decisions, cross-app tracking or combination with other processing.

### 3. How it works

- Duovra computes **per-UTC-day totals** (counters and ranges) on your computer. It does not send times of day, exact performance values or individual events.
- Uploads **carry no identifier** for installation, user, session, device or account, and no hashes or fingerprints. Each upload carries its own random code used only to avoid counting it twice when retried; it is discarded once confirmed and cannot link uploads together.
- To count active installations, your computer contributes at most "1" per day and "1" per calendar month; what it has already contributed is remembered only on your computer.
- Automatic and optional statistics travel in separate uploads.
- On the server, each upload is added to the day's totals and is not stored separately. Figures with fewer than 3 contributions are not shown on the dashboard.

### 4. What is collected and on which basis

| Statistic | Basis | How it starts / how it stops |
| --- | --- | --- |
| Launches, profiles contributing for the first time, active installations per day and per month, messages sent (no content), session duration (ranges), startup time (ranges), model families and features used | `[PENDING: depending on accreditation — exempt audience measurement (Spanish LSSI Art. 22(2) and AEPD guidance) and legitimate interest (GDPR Art. 6(1)(f)), or consent (GDPR Art. 6(1)(a) and LSSI Art. 22(2))]` | If automatic: after an initial notice shown once; you can **object** at any time in Settings → Data and diagnostics. Otherwise: only if you accept them. |
| Interface language, RAM and CPU usage (ranges), unexpected closes, internal error codes and failed operations (optional diagnostics) | Consent (GDPR Art. 6(1)(a) and LSSI Art. 22(2)) | Only if you choose "Share". Accepting and declining are equally easy; **declining does not limit any feature** and you will not be asked again. You can change your mind in Settings. |
| Downloads | Not applicable | Public GitHub Releases counters; your computer is not accessed. |

**Never** sent: conversations, prompts, responses, code, file names or contents, paths, projects or repositories, credentials, keys, tokens, passwords, your email or identity, location, computer name, individual configuration, environment variables, commands, terminal, screenshots or traces.

### 5. Your IP address and the infrastructure

- **Cloudflare, Inc.** (Workers and D1) receives uploads as processor `[PENDING: confirm acceptance of the data processing addendum (DPA) on the account]`.
- To deliver each upload, your **IP address** reaches Cloudflare. Duovra uses it only for a few seconds as the key of an abuse rate limiter; it **does not store it**, log it, combine it with the content or use it for statistics. This is a brief processing of personal data based on the legitimate interest in protecting the service (GDPR Art. 6(1)(f)). Cloudflare also processes network metadata to operate and protect its network under its own privacy policy.
- Cloudflare may process data outside the European Economic Area (including the US). Transfers rely on `[PENDING: confirm — EU-US Data Privacy Framework and/or standard contractual clauses in Cloudflare's DPA]`.
- **Google** is used only for the controller to access the private dashboard; it does not receive your statistics.

### 6. Retention

Daily totals: up to **90 days** (82 live + 7 of recovery copies). Deduplication codes: 10 days. On your computer, pending totals expire within the same window and an unconfirmed upload is discarded after 8 days.

### 7. Your rights

- **Objection** to automatic statistics and **withdrawal of consent** for optional ones: Settings → Data and diagnostics. They take effect immediately and delete what is pending on your computer.
- What has already been received are daily totals without identifiers that cannot be linked to you (GDPR Art. 11). You may still exercise your rights of access, rectification, erasure, restriction, objection and portability by writing to `[PENDING: dedicated email]`; we will reply within one month. Do not send conversations or credentials.
- You may complain to the Spanish Data Protection Agency (aepd.es) or your local authority.

### 8. Security

Mandatory HTTPS; closed, validated format (any identifying field is rejected); rate limits and daily budget; ingestion and dashboard in separate services; dashboard reachable only after Google sign-in by a single authorized user; no-cache responses; service logs disabled; no administrative secret in the app.

### 9. Changes

Any material change will be published here with its date, and the initial notice will be shown once again.
