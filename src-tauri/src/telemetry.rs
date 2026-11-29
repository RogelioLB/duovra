//! Telemetría: contrato cerrado, persistencia independiente y transporte nativo.
//!
//! Régimen por métrica (docs/telemetry-analytics.md, «Régimen jurídico por métrica»):
//! - **Consentimiento** (por defecto para todas): nada se registra hasta aceptar; revocable.
//! - **Automático**: solo las métricas que la build firmada declara en `STUDIO_TELEMETRY_AUTOMATIC`
//!   (y solo si figuran en `AUTOMATIC_ELIGIBLE`) tras acreditar su base jurídica
//!   (services/analytics/legal-basis.json). Empieza cuando el aviso informativo vigente se ha mostrado
//!   y el usuario lo ha cerrado con «Continuar», y se detiene con la oposición. «Continuar» nunca se
//!   registra como consentimiento: la tabla `consent` solo cambia con `set_consent`.
use std::{
    path::{Path, PathBuf},
    sync::{atomic::{AtomicBool, AtomicU8, Ordering}, Arc},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use anyhow::{ensure, Result};
use reqwest::{Client, Url};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;
use tokio::sync::{mpsc, oneshot};
use uuid::Uuid;
mod processes;
#[cfg(test)]
mod e2e_tests;

const INTERVAL: Duration = Duration::from_secs(15 * 60);
const MAX_BATCH: usize = 100;
// El servidor acepta 82 días para reservar margen al borrado periódico de 90 días.
const LIVE_DAYS: i64 = 82;
const MAX_VALUE: i64 = 1_000_000_000;
const MAX_SAMPLES: i64 = 100_000;
const VERSION: &str = env!("CARGO_PKG_VERSION");
/// Revisión del aviso informativo. Se incrementa solo ante un cambio material del tratamiento que
/// exija informar de nuevo: entonces el aviso reaparece una vez y la recopilación automática se
/// detiene hasta cerrarlo. Cambiar de idioma, tema, cuenta, proyecto o versión no la modifica.
pub(crate) const NOTICE_REVISION: i64 = 1;
/// Vida máxima del identificador del régimen automático (AEPD, medición de audiencia: hasta 13 meses
/// sin prórroga automática). Se rota sin contarlo como instalación nueva.
const ID_LIFETIME_DAYS: i64 = 390;
/// Las 13 métricas que se originan en el cliente. Las otras dos del catálogo (instalaciones activas,
/// derivada en el servidor del identificador, y descargas de GitHub, API pública) no salen del equipo.
const METRICS: [&str; 13] = ["opens", "new_installations", "messages", "session_seconds", "startup_ms",
    "unexpected_closes", "models", "features", "language", "errors", "failed_operations", "ram_mib", "cpu_percent"];
/// Únicas métricas que pueden pasar al régimen automático: encajan en la lista de mediciones de audiencia
/// estrictamente necesarias de la AEPD (audiencia, tiempo de carga, tiempo dedicado, acciones). El resto
/// (idioma, RAM, CPU, cierres inesperados, errores y operaciones fallidas) sigue sujeto a consentimiento
/// aunque la build pida otra cosa.
pub(crate) const AUTOMATIC_ELIGIBLE: [&str; 7] = ["opens", "new_installations", "messages", "session_seconds",
    "startup_ms", "models", "features"];

/// Conjunto de métricas del cliente (bit i = `METRICS[i]`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Metrics(u16);
impl Metrics {
    const ALL: Self = Self((1 << METRICS.len()) - 1);
    fn bit(metric: &str) -> Option<u16> { METRICS.iter().position(|m| *m == metric).map(|i| 1 << i) }
    fn contains(self, metric: &str) -> bool { Self::bit(metric).is_some_and(|b| self.0 & b != 0) }
    fn is_empty(self) -> bool { self.0 == 0 }
    fn union(self, other: Self) -> Self { Self(self.0 | other.0) }
    fn without(self, other: Self) -> Self { Self(self.0 & !other.0) }
    fn names(self) -> Vec<&'static str> { METRICS.iter().copied().filter(|m| self.contains(m)).collect() }
    /// Falla cerrado: un nombre desconocido o no elegible anula toda la lista (régimen de consentimiento).
    fn parse_automatic(raw: Option<&str>) -> Self {
        let Some(raw) = raw.map(str::trim).filter(|r| !r.is_empty()) else { return Self(0) };
        let mut set = 0;
        for name in raw.split(',').map(str::trim) {
            if !AUTOMATIC_ELIGIBLE.contains(&name) { return Self(0); }
            set |= Self::bit(name).unwrap_or(0);
        }
        Self(set)
    }
}

macro_rules! categories {
    ($name:ident { $($variant:ident => $key:literal),+ $(,)? }) => {
        #[derive(Debug, Clone, Copy, Deserialize, Serialize)]
        pub enum $name { $(#[serde(rename = $key)] $variant),+ }
        impl $name {
            fn key(self) -> &'static str { match self { $(Self::$variant => $key),+ } }
            fn accepts(key: &str) -> bool { matches!(key, $($key)|+) }
        }
    }
}
categories!(Model { ClaudeHaiku => "claude_haiku", ClaudeSonnet => "claude_sonnet",
    ClaudeOpus => "claude_opus", CodexGpt6 => "codex_gpt6", CodexGpt5 => "codex_gpt5", Other => "other" });
categories!(Feature { Chat => "chat", Projects => "projects", Context => "context",
    Activity => "activity", Workbench => "workbench", LivePreview => "live_preview",
    Settings => "settings", Plans => "plans", Questions => "questions", Worktrees => "worktrees",
    Backup => "backup", Restore => "restore", Export => "export" });
categories!(Language { Es => "es", En => "en" });
categories!(ErrorKind { Storage => "storage", Provider => "provider", Network => "network", Internal => "internal" });
categories!(Operation { Send => "send", Queue => "queue", Backup => "backup", Restore => "restore",
    Worktree => "worktree", Preview => "preview", Update => "update", Export => "export", Other => "other" });
categories!(Component { Backend => "backend", Webview => "webview", Agents => "agents" });

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Event {
    Model { model: Model },
    Message {},
    Language { locale: Language },
    Feature { feature: Feature },
    Error { error: ErrorKind },
    FailedOperation { operation: Operation },
    RamMib { component: Component, value: u32 },
    CpuPercent { component: Component, value: u32 },
}
impl Event {
    fn metric(self) -> Option<(&'static str, &'static str, i64, i64)> {
        Some(match self {
            Self::Model { model } => ("models", model.key(), 1, 0),
            Self::Message {} => ("messages", "total", 1, 0),
            Self::Language { locale } => ("language", locale.key(), 1, 0),
            Self::Feature { feature } => ("features", feature.key(), 1, 0),
            Self::Error { error } => ("errors", error.key(), 1, 0),
            Self::FailedOperation { operation } => ("failed_operations", operation.key(), 1, 0),
            Self::RamMib { component, value } if value <= 1_048_576 => ("ram_mib", component.key(), value.into(), 1),
            Self::CpuPercent { component, value } if value <= 100 => ("cpu_percent", component.key(), value.into(), 1),
            _ => return None,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
#[repr(u8)]
pub enum Consent { Pending = 0, Disabled = 1, Enabled = 2, Unavailable = 3 }
/// Servicio no configurado (sin endpoint en la build), configurado, o configurado pero sin respuesta.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Service { Unconfigured, Configured, Unreachable }
/// Régimen de la build: todo con consentimiento, todo automático o mixto.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode { Consent, Automatic, Hybrid }
/// Aviso pendiente, ya mostrado (registro de información, no de consentimiento) o no aplicable.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Notice { NotApplicable, Pending, Shown }
/// Estado del régimen automático: inactivo (sin aviso o sin régimen), activo u objeto de oposición.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Automatic { Inactive, Active, Objected }
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Snapshot { consent: Consent, notice: Notice, automatic: Automatic, unreachable: bool }
impl Snapshot {
    const UNAVAILABLE: Self = Self { consent: Consent::Unavailable, notice: Notice::NotApplicable,
        automatic: Automatic::Inactive, unreachable: false };
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryStatus {
    /// Decisión del régimen de consentimiento (no cambia con el aviso informativo).
    decision: Consent,
    available: bool,
    service: Service,
    mode: Mode,
    notice: Notice,
    automatic: Automatic,
    automatic_metrics: Vec<&'static str>,
    consent_metrics: Vec<&'static str>,
    notice_revision: i64,
}
impl Consent {
    fn load(value: &AtomicU8) -> Self {
        match value.load(Ordering::Acquire) { 0 => Self::Pending, 1 => Self::Disabled,
            2 => Self::Enabled, _ => Self::Unavailable }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
struct WireEvent {
    day: String,
    hour: u8,
    metric: String,
    key: String,
    value: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    samples: Option<i64>,
    #[serde(default, rename = "counts", skip_serializing_if = "Option::is_none")]
    histogram: Option<[i64;9]>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Batch {
    batch_id: String,
    installation_id: String,
    version: String,
    events: Vec<WireEvent>,
}
fn is_uuid(value: &str) -> bool {
    Uuid::parse_str(value).is_ok_and(|u| u.get_version_num() == 4
        && u.get_variant() == uuid::Variant::RFC4122 && u.to_string() == value)
}
fn utc_day(offset: i64) -> String {
    let days = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() / 86400;
    civil_day(days as i64 + offset)
}
fn utc_stamp() -> (String,u8) {
    let seconds = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    (civil_day((seconds/86400) as i64), ((seconds/3600)%24) as u8)
}
// Conversión del día UTC desde la época Unix, sin zona horaria ni dependencia adicional.
fn civil_day(days: i64) -> String {
    let z = days + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = mp + if mp < 10 { 3 } else { -9 };
    let year = y + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}
fn valid_day(day: &str) -> bool {
    // Solo las fechas UTC reales de la ventana de retención.
    day.len() == 10 && (1-LIVE_DAYS..=0).any(|offset| utc_day(offset) == day)
}
fn allowed(metric: &str, key: &str) -> bool {
    match metric {
        "opens" | "new_installations" | "messages" | "session_seconds" | "startup_ms" => key == "total",
        "unexpected_closes" => key == "unclean",
        "models" => Model::accepts(key),
        "features" => Feature::accepts(key),
        "language" => Language::accepts(key),
        "errors" => ErrorKind::accepts(key),
        "failed_operations" => Operation::accepts(key),
        "ram_mib" | "cpu_percent" => Component::accepts(key),
        _ => false,
    }
}
fn gauge(metric: &str) -> bool {
    matches!(metric, "session_seconds" | "startup_ms" | "ram_mib" | "cpu_percent")
}
fn histogram_edges(metric: &str) -> Option<&'static [i64;8]> {
    match metric {
        "startup_ms" => Some(&[250,500,1000,2000,4000,8000,16000,32000]),
        "ram_mib" => Some(&[32,64,128,256,512,1024,2048,4096]),
        "cpu_percent" => Some(&[1,5,10,20,35,50,75,90]),
        _ => None,
    }
}
fn valid_event(event: &WireEvent) -> bool {
    let (today,current_hour) = utc_stamp();
    if !valid_day(&event.day) || event.hour > 23 || (event.day == today && event.hour > current_hour)
        || !allowed(&event.metric, &event.key) || !(0..=MAX_VALUE).contains(&event.value) {
        return false;
    }
    match event.samples {
        Some(samples) if gauge(&event.metric) && (1..=MAX_SAMPLES).contains(&samples) => {
            let per_sample = match event.metric.as_str() {
                "cpu_percent" => 100,
                "ram_mib" => 1_048_576,
                "startup_ms" => 600_000,
                _ => 7_776_000,
            };
            if event.value > samples * per_sample { return false; }
            match (histogram_edges(&event.metric), event.histogram) {
                (None,None) => true,
                (Some(edges),Some(counts)) => {
                    if counts.iter().any(|&n| !(0..=samples).contains(&n)) || counts.iter().sum::<i64>() != samples {
                        return false;
                    }
                    let min: i64 = counts.iter().enumerate().map(|(i,n)| n * if i==0 {0} else {edges[i-1]+1}).sum();
                    let max: i64 = counts.iter().enumerate().map(|(i,n)| n * if i==8 {per_sample} else {edges[i]}).sum();
                    (min..=max).contains(&event.value)
                }
                _ => false,
            }
        }
        None if !gauge(&event.metric) => event.value > 0 && event.histogram.is_none(),
        _ => false,
    }
}
impl Batch {
    fn valid(&self, installation_id: &str) -> bool {
        self.version == VERSION && is_uuid(&self.batch_id) && is_uuid(&self.installation_id)
            && self.installation_id == installation_id && !self.events.is_empty()
            && self.events.len() <= MAX_BATCH && self.events.iter().all(valid_event)
            && self.events.iter().enumerate().all(|(index,event)| !self.events[..index].iter()
                .any(|other| (event.day.as_str(),event.hour,event.metric.as_str(),event.key.as_str())
                    == (other.day.as_str(),other.hour,other.metric.as_str(),other.key.as_str())))
    }
}

/// Base local y métricas que la build declara automáticas (vacío = solo consentimiento).
struct Store(Connection, Metrics);
impl Store {
    fn open(path: &Path) -> Result<Self> { Self::open_with(path, Metrics::default()) }
    fn open_with(path: &Path, automatic: Metrics) -> Result<Self> {
        let db = Connection::open(path)?;
        db.execute_batch("PRAGMA page_size=4096; PRAGMA secure_delete=ON; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;
            CREATE TABLE IF NOT EXISTS consent (singleton INTEGER PRIMARY KEY CHECK(singleton=1),
              enabled INTEGER NOT NULL, installation_id TEXT, session_day TEXT, session_hour INTEGER,
              session_seconds INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS events (day TEXT NOT NULL, hour INTEGER NOT NULL CHECK(hour BETWEEN 0 AND 23),
              metric TEXT NOT NULL, key TEXT NOT NULL, value INTEGER NOT NULL, samples INTEGER NOT NULL,
              h0 INTEGER NOT NULL,h1 INTEGER NOT NULL,h2 INTEGER NOT NULL,h3 INTEGER NOT NULL,h4 INTEGER NOT NULL,
              h5 INTEGER NOT NULL,h6 INTEGER NOT NULL,h7 INTEGER NOT NULL,h8 INTEGER NOT NULL,
              PRIMARY KEY(day,hour,metric,key));
            CREATE TABLE IF NOT EXISTS pending (singleton INTEGER PRIMARY KEY CHECK(singleton=1), body TEXT NOT NULL);
            -- Régimen automático: revisión del aviso mostrado (información, no consentimiento),
            -- oposición e identificador propio con su fecha de creación para rotarlo.
            CREATE TABLE IF NOT EXISTS automatic (singleton INTEGER PRIMARY KEY CHECK(singleton=1),
              notice_revision INTEGER NOT NULL, objected INTEGER NOT NULL CHECK(objected IN (0,1)),
              installation_id TEXT, id_day TEXT);
            -- Sesión en curso, común a ambos regímenes (antes en `consent`).
            CREATE TABLE IF NOT EXISTS session (singleton INTEGER PRIMARY KEY CHECK(singleton=1),
              day TEXT NOT NULL, hour INTEGER NOT NULL, seconds INTEGER NOT NULL DEFAULT 0);")?;
        let pages:i64=db.query_row("PRAGMA max_page_count=8192",[],|r|r.get(0))?;
        let page_size:i64=db.query_row("PRAGMA page_size",[],|r|r.get(0))?;
        ensure!(pages.saturating_mul(page_size)<=32*1024*1024,"cola fuera del límite");
        Ok(Self(db, automatic))
    }
    fn consent_id(db: &Connection) -> Result<Option<String>> {
        Ok(db.query_row("SELECT installation_id FROM consent WHERE singleton=1 AND enabled=1", [], |r| r.get(0))
            .optional()?.flatten())
    }
    /// (revisión del aviso, oposición, identificador, día de creación).
    fn automatic_row(db: &Connection) -> Result<Option<(i64, bool, Option<String>, Option<String>)>> {
        Ok(db.query_row("SELECT notice_revision,objected,installation_id,id_day FROM automatic WHERE singleton=1", [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))).optional()?)
    }
    fn automatic_active(&self) -> Result<bool> {
        Ok(!self.1.is_empty() && Self::automatic_row(&self.0)?
            .is_some_and(|(revision, objected, ..)| revision >= NOTICE_REVISION && !objected))
    }
    /// Métricas que se pueden registrar ahora: todas con consentimiento; con el régimen automático
    /// activo, además, las declaradas automáticas.
    fn active(&self) -> Result<Metrics> {
        let consent = if self.status()? == Consent::Enabled { Metrics::ALL } else { Metrics::default() };
        Ok(if self.automatic_active()? { consent.union(self.1) } else { consent })
    }
    /// Un único identificador por perfil: el del consentimiento si existe; si no, el del régimen automático.
    fn installation_id(&self) -> Result<Option<String>> {
        if let Some(id) = Self::consent_id(&self.0)? { return Ok(Some(id)); }
        if !self.automatic_active()? { return Ok(None); }
        Ok(Self::automatic_row(&self.0)?.and_then(|row| row.2).filter(|id| is_uuid(id)))
    }
    fn notice_state(&self) -> Result<(Notice, Automatic)> {
        if self.1.is_empty() { return Ok((Notice::NotApplicable, Automatic::Inactive)); }
        Ok(match Self::automatic_row(&self.0)? {
            None => (Notice::Pending, Automatic::Inactive),
            Some((revision, true, ..)) => (if revision >= NOTICE_REVISION { Notice::Shown } else { Notice::NotApplicable }, Automatic::Objected),
            Some((revision, false, ..)) if revision >= NOTICE_REVISION => (Notice::Shown, Automatic::Active),
            Some(_) => (Notice::Pending, Automatic::Inactive),
        })
    }
    /// Registra que el aviso vigente se ha mostrado y cerrado con «Continuar». No es consentimiento:
    /// no toca la tabla `consent`. Conserva una oposición previa.
    fn acknowledge_notice(&mut self, available: bool) -> Result<()> {
        let automatic = self.1;
        let tx = self.0.transaction()?;
        let row = Self::automatic_row(&tx)?;
        let objected = row.as_ref().is_some_and(|r| r.1);
        let (mut id, mut id_day) = row.map(|r| (r.2, r.3)).unwrap_or_default();
        let mut fresh = false;
        if !objected && available && !automatic.is_empty() && id.is_none() {
            let consent = Self::consent_id(&tx)?;
            fresh = consent.is_none();
            id = Some(consent.unwrap_or_else(|| Uuid::new_v4().to_string()));
            id_day = Some(utc_day(0));
        }
        tx.execute("INSERT INTO automatic(singleton,notice_revision,objected,installation_id,id_day) VALUES(1,?1,?2,?3,?4)
            ON CONFLICT(singleton) DO UPDATE SET notice_revision=excluded.notice_revision,
            installation_id=excluded.installation_id,id_day=excluded.id_day",
            params![NOTICE_REVISION, objected, id, id_day])?;
        if fresh {
            let (day, hour) = utc_stamp();
            Self::add_gated(&tx, automatic, &day, hour, "new_installations", "total", 1, 0)?;
        }
        tx.commit()?;
        Ok(())
    }
    /// Oposición (RGPD art. 21) al régimen automático, o su retirada. Oponerse borra la cola y el
    /// identificador automático salvo lo que siga amparado por un consentimiento vigente.
    fn set_objection(&mut self, objected: bool, available: bool) -> Result<()> {
        let automatic = self.1;
        let consent = self.status()? == Consent::Enabled;
        let tx = self.0.transaction()?;
        let row = Self::automatic_row(&tx)?;
        let revision = row.as_ref().map_or(0, |r| r.0);
        let (mut id, mut id_day) = (None, None);
        let mut fresh = false;
        if objected {
            if !consent {
                tx.execute("DELETE FROM events", [])?;
                tx.execute("DELETE FROM pending", [])?;
                tx.execute("DELETE FROM session", [])?;
            }
        } else if available && !automatic.is_empty() && revision >= NOTICE_REVISION {
            let previous = Self::consent_id(&tx)?;
            fresh = previous.is_none();
            id = Some(previous.unwrap_or_else(|| Uuid::new_v4().to_string()));
            id_day = Some(utc_day(0));
        }
        tx.execute("INSERT INTO automatic(singleton,notice_revision,objected,installation_id,id_day) VALUES(1,?1,?2,?3,?4)
            ON CONFLICT(singleton) DO UPDATE SET objected=excluded.objected,
            installation_id=excluded.installation_id,id_day=excluded.id_day",
            params![revision, objected, id, id_day])?;
        if fresh {
            let (day, hour) = utc_stamp();
            Self::add_gated(&tx, automatic, &day, hour, "new_installations", "total", 1, 0)?;
        }
        tx.commit()?;
        Ok(())
    }
    /// Rota el identificador automático al cumplir su vida máxima (o si el reloj lo sitúa en el futuro).
    /// No se rota con un lote pendiente, para no invalidar su reenvío, ni si lo comparte un consentimiento.
    fn rotate_expired_id(&self) -> Result<()> {
        let Some((_, false, Some(id), day)) = Self::automatic_row(&self.0)? else { return Ok(()) };
        let today = utc_day(0);
        let expired = day.as_deref().is_none_or(|d| d < utc_day(-ID_LIFETIME_DAYS).as_str() || d > today.as_str());
        let pending: bool = self.0.query_row("SELECT EXISTS(SELECT 1 FROM pending)", [], |r| r.get(0))?;
        if expired && !pending && Self::consent_id(&self.0)?.as_deref() != Some(id.as_str()) {
            self.0.execute("UPDATE automatic SET installation_id=?1,id_day=?2 WHERE singleton=1",
                params![Uuid::new_v4().to_string(), today])?;
        }
        Ok(())
    }
    /// Registra solo si la métrica está activa en el régimen aplicable; en otro caso no deja rastro.
    #[allow(clippy::too_many_arguments)]
    fn add_gated(db: &Connection, active: Metrics, day: &str, hour: u8, metric: &str, key: &str, value: i64, samples: i64) -> Result<()> {
        if active.contains(metric) { Self::add_at(db, day, hour, metric, key, value, samples) } else { Ok(()) }
    }
    fn status(&self) -> Result<Consent> {
        let row: Option<(bool, Option<String>)> = self.0.query_row(
            "SELECT enabled,installation_id FROM consent WHERE singleton=1", [],
            |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        match row {
            None => Ok(Consent::Pending),
            Some((false, None)) => Ok(Consent::Disabled),
            Some((true, None)) => Ok(Consent::Enabled),
            Some((true, Some(id))) if is_uuid(&id) => Ok(Consent::Enabled),
            _ => anyhow::bail!("consentimiento inválido"),
        }
    }
    fn set_consent(&mut self, enabled: bool, available: bool) -> Result<()> {
        if enabled && self.status()? == Consent::Enabled {
            let id: Option<String> = self.0.query_row(
                "SELECT installation_id FROM consent WHERE singleton=1", [], |r| r.get(0))?;
            if id.is_some() == available { return Ok(()); }
        }
        // Con el régimen automático activo se conserva su sesión y se reutiliza su identificador, para
        // no contar dos veces la misma instalación. Sin él, el comportamiento es el de siempre.
        let automatic = self.automatic_active()?;
        let shared = if automatic { Self::automatic_row(&self.0)?.and_then(|r| r.2) } else { None };
        let kept = self.1.names().iter().map(|m| format!("'{m}'")).collect::<Vec<_>>().join(",");
        let tx = self.0.transaction()?;
        if !automatic {
            tx.execute("DELETE FROM events", [])?;
            tx.execute("DELETE FROM pending", [])?;
            tx.execute("DELETE FROM session", [])?;
        } else if !enabled {
            // Se borra lo que solo amparaba el consentimiento; el lote pendiente puede mezclar ambos.
            tx.execute(&format!("DELETE FROM events WHERE metric NOT IN ({kept})"), [])?;
            tx.execute("DELETE FROM pending", [])?;
        }
        tx.execute("DELETE FROM consent", [])?;
        let fresh = shared.is_none();
        let id = (enabled && available).then(|| shared.unwrap_or_else(|| Uuid::new_v4().to_string()));
        tx.execute("INSERT INTO consent(singleton,enabled,installation_id) VALUES(1,?1,?2)", params![enabled,id])?;
        if enabled && available && fresh {
            let (day,hour) = utc_stamp();
            Self::add_at(&tx,&day,hour,"new_installations","total",1,0)?;
        }
        tx.commit()?;
        Ok(())
    }
    #[cfg(test)]
    fn add(db: &Connection, day: &str, metric: &str, key: &str, value: i64, samples: i64) -> Result<()> {
        Self::add_at(db,day,utc_stamp().1,metric,key,value,samples)
    }
    fn add_at(db: &Connection, day: &str, hour: u8, metric: &str, key: &str, value: i64, samples: i64) -> Result<()> {
        let histogram = histogram_edges(metric).map(|edges| {
            let mut bins = [0;9];
            bins[edges.iter().position(|&edge| value <= edge).unwrap_or(8)] = 1;
            bins
        });
        let event = WireEvent { day: day.into(), hour, metric: metric.into(), key: key.into(), value,
            samples: (samples > 0).then_some(samples), histogram };
        ensure!(valid_event(&event), "métrica fuera de contrato");
        let h = histogram.unwrap_or([0;9]);
        // La clave compuesta limita cardinalidad a 82 días por hora/categoría. Si se llega
        // al límite de un acumulador se descarta la nueva muestra, no se altera la media.
        db.execute("INSERT INTO events(day,hour,metric,key,value,samples,h0,h1,h2,h3,h4,h5,h6,h7,h8)
            VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)
            ON CONFLICT(day,hour,metric,key) DO UPDATE SET value=value+excluded.value,samples=samples+excluded.samples,
            h0=h0+excluded.h0,h1=h1+excluded.h1,h2=h2+excluded.h2,h3=h3+excluded.h3,h4=h4+excluded.h4,
            h5=h5+excluded.h5,h6=h6+excluded.h6,h7=h7+excluded.h7,h8=h8+excluded.h8
            WHERE value+excluded.value<=?16 AND samples+excluded.samples<=?17",
            params![day,hour,metric,key,value,samples,h[0],h[1],h[2],h[3],h[4],h[5],h[6],h[7],h[8],MAX_VALUE,MAX_SAMPLES])?;
        Ok(())
    }
    fn prune_events(db: &Connection) -> Result<()> {
        // Incluso con cambios arbitrarios del reloj, la cola mantiene una cota absoluta.
        let (today,hour) = utc_stamp();
        db.execute("DELETE FROM events WHERE day<?1 OR day>?2 OR (day=?2 AND hour>?3)",
            params![utc_day(1-LIVE_DAYS),today,hour])?;
        Ok(())
    }
    fn record_batch(&mut self, events: &[Event]) -> Result<()> {
        let active = self.active()?;
        let tx = self.0.transaction()?;
        let (today,hour) = utc_stamp();
        for event in events {
            if let Some((metric,key,value,samples)) = event.metric() {
                Self::add_gated(&tx,active,&today,hour,metric,key,value,samples)?;
            }
        }
        Self::prune_events(&tx)?;
        tx.commit()?;
        Ok(())
    }
    fn prune(&self) -> Result<()> {
        Self::prune_events(&self.0)?;
        let id = self.installation_id()?;
        let pending: Option<String> = self.0.query_row("SELECT body FROM pending WHERE singleton=1",
            [], |r| r.get(0)).optional()?;
        if let Some(body) = pending {
            let valid = id.as_deref().is_some_and(|id| {
                serde_json::from_str::<Batch>(&body).is_ok_and(|batch| batch.valid(id))
            });
            if !valid { self.0.execute("DELETE FROM pending", [])?; }
        }
        Ok(())
    }
    fn start_session(&mut self, locale: Language, startup_ms: Option<u32>) -> Result<()> {
        let active = self.active()?;
        ensure!(!active.is_empty(), "sin régimen activo");
        let (today,hour) = utc_stamp();
        let tx = self.0.transaction()?;
        let prior: Option<(String, i64, i64)> = tx.query_row("SELECT day,hour,seconds FROM session WHERE singleton=1", [],
            |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional()?;
        if let Some((day, prior_hour, seconds)) = prior.filter(|(d, ..)| valid_day(d)) {
            Self::add_gated(&tx,active,&today,hour,"unexpected_closes","unclean",1,0)?;
            if let Ok(prior_hour) = u8::try_from(prior_hour) {
                if prior_hour <= 23 && (day != today || prior_hour <= hour) && (0..=7_776_000).contains(&seconds) {
                    Self::add_gated(&tx,active,&day,prior_hour,"session_seconds","total",seconds,1)?;
                }
            }
        }
        Self::add_gated(&tx,active,&today,hour,"opens","total",1,0)?;
        Self::add_gated(&tx,active,&today,hour,"language",locale.key(),1,0)?;
        if let Some(ms) = startup_ms.filter(|ms| *ms <= 600_000) {
            Self::add_gated(&tx,active,&today,hour,"startup_ms","total",ms.into(),1)?;
        }
        tx.execute("INSERT INTO session(singleton,day,hour,seconds) VALUES(1,?1,?2,0)
            ON CONFLICT(singleton) DO UPDATE SET day=excluded.day,hour=excluded.hour,seconds=0", params![today,hour])?;
        Self::prune_events(&tx)?;
        tx.commit()?;
        Ok(())
    }
    fn heartbeat(&self, seconds: i64) -> Result<()> {
        self.0.execute("UPDATE session SET seconds=?1 WHERE singleton=1", [seconds.clamp(0, 7_776_000)])?;
        Ok(())
    }
    fn close_session(&mut self, seconds: i64) -> Result<()> {
        let active = self.active()?;
        let tx = self.0.transaction()?;
        let prior: Option<(String, i64)> = tx.query_row("SELECT day,hour FROM session WHERE singleton=1", [],
            |r| Ok((r.get(0)?,r.get(1)?))).optional()?;
        if let Some((day, Ok(hour))) = prior.filter(|(d, _)| valid_day(d)).map(|(d, h)| (d, u8::try_from(h))) {
            let (today,current_hour) = utc_stamp();
            if hour <= 23 && (day != today || hour <= current_hour) {
                Self::add_gated(&tx,active,&day,hour,"session_seconds","total",seconds.clamp(0,7_776_000),1)?;
            }
        }
        tx.execute("DELETE FROM session", [])?;
        Self::prune_events(&tx)?;
        tx.commit()?;
        Ok(())
    }
    fn batch(&mut self) -> Result<Option<Batch>> {
        self.rotate_expired_id()?;
        self.prune()?;
        let Some(id) = self.installation_id()? else { return Ok(None) };
        let tx = self.0.transaction()?;
        let pending: Option<String> = tx.query_row("SELECT body FROM pending WHERE singleton=1", [], |r| r.get(0)).optional()?;
        if let Some(body) = pending {
            if let Ok(batch) = serde_json::from_str::<Batch>(&body) {
                if batch.valid(&id) { return Ok(Some(batch)); }
            }
            // Nunca se reescribe un batch ID: se descarta el lote caducado o inválido.
            tx.execute("DELETE FROM pending", [])?;
        }
        let rows = {
            let mut stmt = tx.prepare("SELECT day,hour,metric,key,value,samples,h0,h1,h2,h3,h4,h5,h6,h7,h8
                FROM events ORDER BY day,hour,metric,key LIMIT ?1")?;
            let rows = stmt.query_map([MAX_BATCH as i64], |r| {
                let metric: String = r.get(2)?;
                let samples: i64 = r.get(5)?;
                let histogram = if histogram_edges(&metric).is_some() {
                    Some([r.get(6)?,r.get(7)?,r.get(8)?,r.get(9)?,r.get(10)?,r.get(11)?,r.get(12)?,r.get(13)?,r.get(14)?])
                } else { None };
                Ok(WireEvent { day:r.get(0)?,hour:r.get(1)?,metric,key:r.get(3)?,value:r.get(4)?,
                    samples:(samples != 0).then_some(samples),histogram })
            })?.collect::<rusqlite::Result<Vec<_>>>()?;
            rows
        };
        for row in &rows {
            tx.execute("DELETE FROM events WHERE day=?1 AND hour=?2 AND metric=?3 AND key=?4", params![row.day,row.hour,row.metric,row.key])?;
        }
        let events: Vec<_> = rows.into_iter().filter(valid_event).collect();
        if events.is_empty() { tx.commit()?; return Ok(None); }
        let batch = Batch { batch_id: Uuid::new_v4().to_string(), installation_id: id,
            version: VERSION.into(), events };
        ensure!(batch.valid(&batch.installation_id), "lote inválido");
        tx.execute("INSERT INTO pending(singleton,body) VALUES(1,?1)", [serde_json::to_string(&batch)?])?;
        tx.commit()?;
        Ok(Some(batch))
    }
    fn acknowledge(&self, id: &str) -> Result<()> {
        let body: Option<String> = self.0.query_row("SELECT body FROM pending WHERE singleton=1", [], |r| r.get(0)).optional()?;
        if body.and_then(|b| serde_json::from_str::<Batch>(&b).ok()).is_some_and(|b| b.batch_id == id) {
            self.0.execute("DELETE FROM pending", [])?;
        }
        Ok(())
    }
}

enum Command {
    Status(oneshot::Sender<Snapshot>),
    Consent(bool, oneshot::Sender<Result<Consent,String>>),
    Notice(oneshot::Sender<Result<(),String>>),
    Objection(bool, oneshot::Sender<Result<(),String>>),
    Ready(Language, Option<u32>, oneshot::Sender<Option<bool>>),
    Record(Event),
    Tick,
    Sent(String, bool),
    Shutdown(oneshot::Sender<()>),
}
/// Régimen automático de la build y su estado vivo (aviso mostrado y sin oposición).
#[derive(Clone, Default)]
struct Policy { automatic: Metrics, live: Arc<AtomicBool> }
#[derive(Clone, Default)]
pub struct Telemetry {
    tx: Option<mpsc::Sender<Command>>,
    status: Arc<AtomicU8>,
    available: bool,
    owned: Arc<parking_lot::Mutex<processes::Sampler>>,
    generation: Arc<std::sync::atomic::AtomicU64>,
    consent_lock: Arc<tokio::sync::Mutex<()>>,
    policy: Policy,
}
/// Métricas automáticas declaradas por la build firmada (vacío salvo base jurídica acreditada).
fn automatic_config() -> Metrics { Metrics::parse_automatic(option_env!("STUDIO_TELEMETRY_AUTOMATIC")) }
fn production(identifier: &str) -> bool {
    !(cfg!(debug_assertions) || cfg!(feature = "qa-loopback") || cfg!(feature = "qa-isolation")
        || tauri::is_dev() || identifier != "dev.duovra.studio.beta"
        || option_env!("DUOVRA_RELEASE_BUILD") != Some("1")
        || ["DUOVRA_BETA_TEST_PROFILE","DUOVRA_RC1_TEST_PROFILE","DUOVRA_BACKGROUND_TEST_PROFILE",
            "DUOVRA_PATTERN_TEST_PROFILE","DUOVRA_ISOLATED_QA_SESSION","DUOVRA_ISOLATED_QA_ROOT",
            "DUOVRA_QA_LIVE_REPORT","DUOVRA_QA"].iter().any(|name| std::env::var_os(name).is_some()))
}
fn endpoint(identifier: &str) -> Option<Url> {
    if !production(identifier) { return None; }
    validated_endpoint(option_env!("STUDIO_TELEMETRY_ENDPOINT")?)
}
fn validated_endpoint(raw: &str) -> Option<Url> {
    let url = Url::parse(raw).ok()?;
    (url.scheme() == "https" && url.host_str().is_some() && url.username().is_empty()
        && url.password().is_none() && url.query().is_none() && url.fragment().is_none()
        && url.path() == "/api/v1/ingest").then_some(url)
}
// Solo se observa el proceso nativo propio. No se enumeran procesos, usuarios,
// ventanas ni rutas. La CPU se normaliza por la capacidad lógica disponible.
#[derive(Default)]
struct BackendSampler {
    previous: Option<(Instant,u64)>,
}
impl BackendSampler {
    #[cfg(windows)]
    fn sample(&mut self, store: &Store) {
        use windows::Win32::{
            Foundation::{FILETIME,HANDLE},
            System::Threading::{GetCurrentProcess, GetProcessTimes},
        };
        // ABI de PROCESS_MEMORY_COUNTERS (psapi.h, disponible en kernel32 desde Windows 7).
        // Evita habilitar otro módulo de bindings de Windows para una sola consulta.
        #[repr(C)]
        #[derive(Default)]
        struct ProcessMemoryCounters {
            cb: u32,
            page_fault_count: u32,
            peak_working_set_size: usize,
            working_set_size: usize,
            quota_peak_paged_pool_usage: usize,
            quota_paged_pool_usage: usize,
            quota_peak_non_paged_pool_usage: usize,
            quota_non_paged_pool_usage: usize,
            pagefile_usage: usize,
            peak_pagefile_usage: usize,
        }
        #[link(name = "kernel32")]
        extern "system" {
            fn K32GetProcessMemoryInfo(process: HANDLE, counters: *mut std::ffi::c_void, size: u32) -> i32;
        }
        let now = Instant::now();
        let mut memory = ProcessMemoryCounters::default();
        let cb = std::mem::size_of::<ProcessMemoryCounters>() as u32;
        memory.cb = cb;
        let (mut created,mut exited,mut kernel,mut user) =
            (FILETIME::default(),FILETIME::default(),FILETIME::default(),FILETIME::default());
        let process = unsafe { GetCurrentProcess() };
        let (day,hour) = utc_stamp();
        let active = store.active().unwrap_or_default();
        if unsafe { K32GetProcessMemoryInfo(process,(&mut memory as *mut ProcessMemoryCounters).cast(),cb) } != 0 {
            let mib = memory.working_set_size / (1024 * 1024);
            if mib <= 1_048_576 {
                let _ = Store::add_gated(&store.0,active,&day,hour,"ram_mib","backend",mib as i64,1);
            }
        }
        if unsafe { GetProcessTimes(process,&mut created,&mut exited,&mut kernel,&mut user) }.is_ok() {
            let ticks = |t: FILETIME| (u64::from(t.dwHighDateTime) << 32) | u64::from(t.dwLowDateTime);
            let total = ticks(kernel).saturating_add(ticks(user));
            if let Some((previous,old)) = self.previous.replace((now,total)) {
                let elapsed = now.duration_since(previous).as_secs_f64();
                if elapsed >= 1.0 && total >= old {
                    let cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1) as f64;
                    let percent = ((total-old) as f64 / 10_000_000.0 / elapsed / cores * 100.0)
                        .round().clamp(0.0,100.0) as i64;
                    let _ = Store::add_gated(&store.0,active,&day,hour,"cpu_percent","backend",percent,1);
                }
            }
        }
    }
    #[cfg(not(windows))]
    fn sample(&mut self, _store: &Store) {}
}
async fn send_batch(client: &Client, endpoint: Url, batch: &Batch) -> bool {
    client.post(endpoint).json(batch).send().await
        .is_ok_and(|r| r.status().as_u16() == 202)
}
fn write_revocation_marker(path: &Path) -> std::io::Result<()> {
    std::fs::OpenOptions::new().write(true).create(true).truncate(true).open(path)?.sync_all()
}
fn remove_revocation_marker(path: &Path) -> std::io::Result<()> {
    match std::fs::remove_file(path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        result => result,
    }
}
impl Telemetry {
    pub fn new(data_dir: Option<PathBuf>, identifier: &str, app: tauri::AppHandle) -> Self {
        let mut this = Self { status: Arc::new(AtomicU8::new(Consent::Unavailable as u8)), ..Default::default() };
        if !production(identifier) { return this; }
        let Some(dir) = data_dir else { return this; };
        let transport = endpoint(identifier).and_then(|endpoint| {
            let client = Client::builder().https_only(true).redirect(reqwest::redirect::Policy::none())
                .timeout(Duration::from_secs(20)).build().ok()?;
            Some((endpoint,client))
        });
        this.available = transport.is_some();
        // Sin servicio configurado no hay régimen automático que aplicar.
        if this.available { this.policy.automatic = automatic_config(); }
        let (tx, rx) = mpsc::channel(512);
        let weak = tx.downgrade();
        let worker_weak = weak.clone();
        this.status.store(Consent::Pending as u8, Ordering::Release);
        let status = Arc::clone(&this.status);
        let policy = this.policy.clone();
        let path = dir.join("telemetry-v1.sqlite3");
        let worker = std::thread::Builder::new().name("duovra-telemetry".into()).spawn(move || {
            run_worker_with(path, transport, rx, worker_weak, status, INTERVAL, policy);
        });
        if worker.is_err() {
            this.status.store(Consent::Unavailable as u8, Ordering::Release);
            this.available = false;
            return this;
        }
        this.tx = Some(tx);
        if this.available { this.start_ticker(weak,Some(app),INTERVAL); }
        this
    }
    fn start_ticker(&self, weak:mpsc::WeakSender<Command>, app:Option<tauri::AppHandle>, interval:Duration) {
        let mut sampler=self.clone();
        sampler.tx=None;
        tauri::async_runtime::spawn(async move {
            let mut timer = tokio::time::interval(interval);
            timer.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            timer.tick().await;
            loop {
                timer.tick().await;
                let Some(tx) = weak.upgrade() else { break; };
                let mut active=sampler.clone();
                active.tx=Some(tx.clone());
                if let Some(app)=app.as_ref() {active.sample_owned(app).await;}
                if tx.send(Command::Tick).await.is_err() { break; }
            }
        });
    }
    /// Hay algún régimen activo: consentimiento otorgado o régimen automático vivo.
    fn enabled(&self)->bool {
        self.available && (Consent::load(&self.status)==Consent::Enabled || self.policy.live.load(Ordering::Acquire))
    }
    pub fn record(&self, event: Event) {
        if self.enabled() {
            if let Some(tx) = &self.tx { let _ = tx.try_send(Command::Record(event)); }
        }
    }
    pub(crate) fn register_agent(&self, child:&tokio::process::Child) {
        let mut owned=self.owned.lock();
        if self.enabled() {owned.register(child);}
    }
    async fn sample_owned(&self, app:&tauri::AppHandle) {
        if !self.enabled() {return}
        let generation=self.generation.load(Ordering::Acquire);
        let valid=|| self.enabled() && self.generation.load(Ordering::Acquire)==generation;
        let mut events={
            let mut owned=self.owned.lock();
            if !valid() {return}
            owned.agent_events()
        };
        events.extend(processes::webview_events(app,&self.owned,valid).await);
        // Serializa con la retirada: no introducir muestras de una participación anterior.
        let _owned=self.owned.lock();
        if valid() {for event in events {self.record(event);}}
    }
    fn describe(&self, s: Snapshot) -> TelemetryStatus {
        let automatic = self.policy.automatic;
        let mode = if automatic.is_empty() { Mode::Consent }
            else if automatic == Metrics::ALL { Mode::Automatic } else { Mode::Hybrid };
        let service = if !self.available { Service::Unconfigured }
            else if s.unreachable { Service::Unreachable } else { Service::Configured };
        TelemetryStatus { decision: s.consent, available: self.available && s.consent != Consent::Unavailable,
            service, mode, notice: s.notice, automatic: s.automatic, automatic_metrics: automatic.names(),
            consent_metrics: Metrics::ALL.without(automatic).names(), notice_revision: NOTICE_REVISION }
    }
    pub async fn status(&self) -> TelemetryStatus {
        let Some(tx) = &self.tx else { return self.describe(Snapshot::UNAVAILABLE); };
        let (reply, rx) = oneshot::channel();
        if tx.send(Command::Status(reply)).await.is_err() { return self.describe(Snapshot::UNAVAILABLE); }
        self.describe(rx.await.unwrap_or(Snapshot::UNAVAILABLE))
    }
    /// Detiene en el acto la observación de procesos de una participación que se retira.
    fn stop_sampling(&self) {
        let mut owned=self.owned.lock();
        self.generation.fetch_add(1,Ordering::AcqRel);
        *owned=Default::default();
    }
    pub async fn set_consent(&self, enabled: bool) -> Result<TelemetryStatus,String> {
        let _consent=self.consent_lock.lock().await;
        if enabled && !self.available {return Err("Telemetría no disponible.".into());}
        // Sin servicio configurado no hay consentimiento que pedir: rechazar desde un estado pendiente
        // no se guarda, para que la decisión se tome cuando exista Analytics y no quede un «no» ficticio.
        // Una participación previa sí se puede retirar (borra la cola y el identificador locales).
        if !enabled && !self.available && self.status().await.decision != Consent::Enabled {
            return Ok(self.status().await);
        }
        if !enabled {
            self.status.store(Consent::Disabled as u8,Ordering::Release);
            self.stop_sampling();
        }
        let tx = self.tx.as_ref().ok_or("Telemetría no disponible.")?;
        let (reply, rx) = oneshot::channel();
        tx.send(Command::Consent(enabled, reply)).await.map_err(|_| "Telemetría no disponible.")?;
        rx.await.map_err(|_| "Telemetría no disponible.")??;
        Ok(self.status().await)
    }
    /// «Continuar» en el aviso informativo: registra que la información se ha mostrado. No es
    /// consentimiento y no existe sin régimen automático ni servicio configurado.
    pub async fn acknowledge_notice(&self) -> Result<TelemetryStatus,String> {
        let _consent=self.consent_lock.lock().await;
        if !self.available || self.policy.automatic.is_empty() { return Err("Aviso informativo no aplicable.".into()); }
        let tx = self.tx.as_ref().ok_or("Telemetría no disponible.")?;
        let (reply, rx) = oneshot::channel();
        tx.send(Command::Notice(reply)).await.map_err(|_| "Telemetría no disponible.")?;
        rx.await.map_err(|_| "Telemetría no disponible.")??;
        Ok(self.status().await)
    }
    /// Oposición al régimen automático (o su retirada). Sin régimen automático no hay a qué oponerse:
    /// el régimen de consentimiento se retira con `set_consent(false)`.
    pub async fn set_objection(&self, objected: bool) -> Result<TelemetryStatus,String> {
        let _consent=self.consent_lock.lock().await;
        if self.policy.automatic.is_empty() { return Err("No hay estadísticas automáticas.".into()); }
        if objected {
            self.policy.live.store(false, Ordering::Release);
            if Consent::load(&self.status) != Consent::Enabled { self.stop_sampling(); }
        }
        let tx = self.tx.as_ref().ok_or("Telemetría no disponible.")?;
        let (reply, rx) = oneshot::channel();
        tx.send(Command::Objection(objected, reply)).await.map_err(|_| "Telemetría no disponible.")?;
        rx.await.map_err(|_| "Telemetría no disponible.")??;
        Ok(self.status().await)
    }
    pub async fn ready(&self, locale: Language, startup_ms: Option<u32>) -> Option<bool> {
        if self.enabled() {
            if let Some(tx) = &self.tx {
                let (reply,rx)=oneshot::channel();
                if tx.send(Command::Ready(locale,startup_ms,reply)).await.is_ok() {return rx.await.ok().flatten()}
            }
        }
        None
    }
    pub async fn shutdown(&self) {
        if let Some(tx) = &self.tx {
            let (reply, rx) = oneshot::channel();
            if tx.send(Command::Shutdown(reply)).await.is_ok() { let _ = rx.await; }
        }
    }
}
/// Régimen de consentimiento únicamente (pruebas y builds sin métricas automáticas acreditadas).
#[cfg(test)]
fn run_worker(path: PathBuf, transport: Option<(Url,Client)>, rx: mpsc::Receiver<Command>,
    weak: mpsc::WeakSender<Command>, status: Arc<AtomicU8>, retry_interval:Duration) {
    run_worker_with(path, transport, rx, weak, status, retry_interval, Policy::default());
}
fn refresh_live(live: &AtomicBool, store: &Option<Store>) {
    live.store(store.as_ref().is_some_and(|s| s.automatic_active().unwrap_or(false)), Ordering::Release);
}
fn run_worker_with(path: PathBuf, transport: Option<(Url,Client)>, mut rx: mpsc::Receiver<Command>,
    weak: mpsc::WeakSender<Command>, status: Arc<AtomicU8>, retry_interval:Duration, policy: Policy) {
    // Sin transporte no hay régimen automático: ni aviso informativo ni identificador.
    let automatic = if transport.is_some() { policy.automatic } else { Metrics::default() };
    let live = policy.live;
    // Un marcador vacío y sin identificador permite que un fallo de SQLite al revocar
    // no reactive el consentimiento anterior al reiniciar. Solo se elimina tras opt-in.
    let revoked = path.with_extension("revoked");
    // Mismo criterio para la oposición al régimen automático: solo se elimina al retirarla.
    let objected_marker = path.with_extension("objected");
    let mut store = if path.exists() { Store::open_with(&path, automatic).ok() } else { None };
    let mut initial = if path.exists() {
        store.as_ref().and_then(|s| s.status().ok()).unwrap_or(Consent::Unavailable)
    } else { Consent::Pending };
    if revoked.try_exists().unwrap_or(true) {
        initial = Consent::Disabled;
        if let Some(s) = store.as_mut() {
            if s.set_consent(false,false).is_err() { initial = Consent::Unavailable; }
        } else if path.exists() {
            initial = Consent::Unavailable;
        }
    } else if initial == Consent::Enabled {
        if store.as_mut().is_none_or(|s| s.set_consent(true,transport.is_some()).is_err()) {
            initial = Consent::Unavailable;
        }
    }
    if !automatic.is_empty() && initial != Consent::Unavailable {
        // Una oposición sin persistir o un rechazo previo del consentimiento se conservan como
        // oposición: nunca se interpretan como una autorización nueva.
        let marker = objected_marker.try_exists().unwrap_or(true);
        if marker && store.is_none() { store = Store::open_with(&path, automatic).ok(); }
        if let Some(s) = store.as_mut() {
            let first = Store::automatic_row(&s.0).map(|row| row.is_none()).unwrap_or(false);
            if marker || (first && initial == Consent::Disabled) { let _ = s.set_objection(true, true); }
        }
    }
    if initial == Consent::Enabled {
        if store.as_ref().is_none_or(|s| s.prune().is_err()) { initial = Consent::Unavailable; }
    } else if let Some(s) = store.as_ref() {
        if s.automatic_active().unwrap_or(false) { let _ = s.prune(); }
    }
    status.store(initial as u8, Ordering::Release);
    refresh_live(&live, &store);
    let collecting = || Consent::load(&status) == Consent::Enabled || live.load(Ordering::Acquire);
    let mut session: Option<Instant> = None;
    let mut sampler = BackendSampler::default();
    let mut failures = 0u32;
    let mut retry_after = Instant::now();
    let mut in_flight: Option<(String, tauri::async_runtime::JoinHandle<()>)> = None;
    let mut deferred = None;
    while let Some(command) = deferred.take().or_else(|| rx.blocking_recv()) {
        match command {
            Command::Status(reply) => {
                let consent = Consent::load(&status);
                let (notice, automatic_state) = if transport.is_none() {
                    (Notice::NotApplicable, Automatic::Inactive)
                } else if automatic.is_empty() {
                    // Régimen de consentimiento: el aviso es la solicitud de consentimiento.
                    (match consent { Consent::Pending => Notice::Pending, Consent::Unavailable => Notice::NotApplicable,
                        _ => Notice::Shown }, Automatic::Inactive)
                } else {
                    match store.as_ref() {
                        Some(s) => s.notice_state().unwrap_or((Notice::NotApplicable, Automatic::Inactive)),
                        None if path.exists() => (Notice::NotApplicable, Automatic::Inactive),
                        None => (Notice::Pending, Automatic::Inactive),
                    }
                };
                let _ = reply.send(Snapshot { consent, notice, automatic: automatic_state, unreachable: failures > 0 });
            }
            Command::Consent(enabled, reply) => {
                if !enabled {
                    status.store(Consent::Disabled as u8, Ordering::Release);
                    // El régimen automático, si sigue activo, conserva su sesión.
                    if !live.load(Ordering::Acquire) {
                        session = None;
                        sampler = BackendSampler::default();
                    }
                    failures = 0;
                    retry_after = Instant::now();
                    if let Some((_, task)) = in_flight.take() { task.abort(); }
                }
                let result = (|| -> Result<Consent> {
                    if let Some(parent) = path.parent() { std::fs::create_dir_all(parent)?; }
                    // Ante un fallo del marcador aún se intenta el borrado transaccional.
                    // Si ambos fallan, la interfaz recibe un error y queda deshabilitada.
                    if !enabled { let _ = write_revocation_marker(&revoked); }
                    if store.is_none() {
                        store = Some(Store::open_with(&path, automatic)?);
                    }
                    store.as_mut().unwrap().set_consent(enabled,transport.is_some())?;
                    if enabled { remove_revocation_marker(&revoked)?; }
                    Ok(if enabled { Consent::Enabled } else { Consent::Disabled })
                })();
                match result {
                    Ok(consent) => { status.store(consent as u8, Ordering::Release); let _ = reply.send(Ok(consent)); }
                    Err(_) => {
                        status.store(Consent::Unavailable as u8, Ordering::Release);
                        let _ = reply.send(Err("No se pudo guardar la decisión de telemetría.".into()));
                    }
                }
            }
            Command::Notice(reply) => {
                let result = (|| -> Result<()> {
                    if let Some(parent) = path.parent() { std::fs::create_dir_all(parent)?; }
                    if store.is_none() { store = Some(Store::open_with(&path, automatic)?); }
                    store.as_mut().unwrap().acknowledge_notice(transport.is_some())
                })();
                refresh_live(&live, &store);
                let _ = reply.send(result.map_err(|_| "No se pudo registrar el aviso.".into()));
            }
            Command::Objection(objected, reply) => {
                if objected && Consent::load(&status) != Consent::Enabled {
                    session = None;
                    sampler = BackendSampler::default();
                    failures = 0;
                    retry_after = Instant::now();
                    if let Some((_, task)) = in_flight.take() { task.abort(); }
                }
                let result = (|| -> Result<()> {
                    if let Some(parent) = path.parent() { std::fs::create_dir_all(parent)?; }
                    if objected { let _ = write_revocation_marker(&objected_marker); }
                    if store.is_none() { store = Some(Store::open_with(&path, automatic)?); }
                    store.as_mut().unwrap().set_objection(objected, transport.is_some())?;
                    if !objected { remove_revocation_marker(&objected_marker)?; }
                    Ok(())
                })();
                refresh_live(&live, &store);
                let _ = reply.send(result.map_err(|_| "No se pudo guardar la oposición.".into()));
            }
            Command::Ready(locale, startup, reply) => {
                let mut started=None;
                if transport.is_some() && collecting() {
                  if session.is_some() {
                    started=Some(false);
                  } else if let Some(store) = store.as_mut() {
                    if store.start_session(locale,startup).is_ok() {
                        session = Some(Instant::now());
                        sampler.sample(store);
                        started=Some(true);
                    } else {
                        if Consent::load(&status) == Consent::Enabled { status.store(Consent::Unavailable as u8,Ordering::Release); }
                        live.store(false, Ordering::Release);
                    }
                  }
                }
                let _=reply.send(started);
            }
            Command::Record(event) if collecting() && session.is_some() => {
                // Agrupa ráfagas sin añadir espera: una sola transacción FULL por hasta
                // 64 registros, sin adelantar un cambio de consentimiento u otro control.
                let mut events = vec![event];
                while events.len() < 64 {
                    match rx.try_recv() {
                        Ok(Command::Record(event)) => events.push(event),
                        Ok(control) => { deferred = Some(control); break; }
                        Err(_) => break,
                    }
                }
                if let Some(store) = store.as_mut() {
                    let _ = store.record_batch(&events);
                }
            }
            Command::Tick if collecting() && transport.is_some() => {
                if let Some(store) = store.as_mut() {
                    if let Some(start) = session {
                        let _ = store.heartbeat(start.elapsed().as_secs().min(7_776_000) as i64);
                        sampler.sample(store);
                    }
                    if in_flight.is_none() && Instant::now() >= retry_after {
                        if let Ok(Some(batch)) = store.batch() {
                            let id = batch.batch_id.clone();
                            let done_id = id.clone();
                            let (endpoint,client) = transport.as_ref().unwrap();
                            let client = client.clone();
                            let endpoint = endpoint.clone();
                            let weak = weak.clone();
                            let task = tauri::async_runtime::spawn(async move {
                                let confirmed = send_batch(&client,endpoint,&batch).await;
                                if let Some(tx) = weak.upgrade() { let _ = tx.send(Command::Sent(done_id,confirmed)).await; }
                            });
                            in_flight = Some((id,task));
                        }
                    }
                }
            }
            Command::Sent(id, confirmed) => {
                if in_flight.as_ref().is_some_and(|(current,_)| *current == id) {
                    in_flight = None;
                    if confirmed && collecting() {
                        failures = 0;
                        retry_after = Instant::now();
                        if let Some(store) = store.as_ref() { let _ = store.acknowledge(&id); }
                    } else {
                        failures = failures.saturating_add(1).min(3);
                        retry_after = Instant::now() + retry_interval * (1 << failures);
                    }
                }
            }
            Command::Shutdown(reply) => {
                if let Some((_, task)) = in_flight.take() { task.abort(); }
                if let (Some(start),Some(store)) = (session.take(),store.as_mut()) {
                    sampler.sample(store);
                    let _ = store.close_session(start.elapsed().as_secs().min(7_776_000) as i64);
                }
                // El cierre no espera una conexión lenta ni elimina un lote sin acuse.
                if collecting() && Instant::now() >= retry_after {
                    if let (Some(store),Some((endpoint,client))) = (store.as_mut(),transport.as_ref()) {
                        if let Ok(Some(batch)) = store.batch() {
                            let confirmed = tauri::async_runtime::block_on(async {
                                tokio::time::timeout(Duration::from_secs(2),send_batch(client,endpoint.clone(),&batch))
                                    .await.unwrap_or(false)
                            });
                            if confirmed { let _ = store.acknowledge(&batch.batch_id); }
                        }
                    }
                }
                let _ = reply.send(());
                break;
            }
            _ => {}
        }
    }
    if let Some((_,task)) = in_flight { task.abort(); }
    live.store(false, Ordering::Release);
    status.store(Consent::Unavailable as u8, Ordering::Release);
}

#[tauri::command]
pub async fn telemetry_status(state: State<'_, Telemetry>) -> Result<TelemetryStatus,String> { Ok(state.status().await) }
#[tauri::command]
pub async fn telemetry_set_consent(state: State<'_, Telemetry>, enabled: bool) -> Result<TelemetryStatus,String> {
    state.set_consent(enabled).await
}
/// «Continuar» del aviso informativo. Registra información recibida, nunca consentimiento.
#[tauri::command]
pub async fn telemetry_acknowledge_notice(state: State<'_, Telemetry>) -> Result<TelemetryStatus,String> {
    state.acknowledge_notice().await
}
#[tauri::command]
pub async fn telemetry_set_objection(state: State<'_, Telemetry>, objected: bool) -> Result<TelemetryStatus,String> {
    state.set_objection(objected).await
}
#[tauri::command]
pub async fn telemetry_ready(app:tauri::AppHandle,state: State<'_, Telemetry>, locale: Language, startup_ms: Option<u32>) -> Result<(),String> {
    let started=state.ready(locale,startup_ms).await.ok_or("Telemetría no disponible.")?;
    let sampler=state.inner().clone();
    if started && sampler.enabled() {tauri::async_runtime::spawn(async move {sampler.sample_owned(&app).await;});}
    Ok(())
}
#[tauri::command]
pub fn telemetry_record(state: State<'_, Telemetry>, event: Event) {
    // Los gauges solo proceden de mediciones nativas, nunca del renderer.
    if !matches!(event,Event::RamMib{..}|Event::CpuPercent{..}) {state.record(event);}
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool,AtomicUsize};
    use std::io::{BufRead,BufReader,Read,Write};
    struct Fixture {
        url:Url,
        bodies:Arc<parking_lot::Mutex<Vec<Vec<u8>>>>,
        stop:Arc<AtomicBool>,
        server:Option<std::thread::JoinHandle<()>>,
    }
    impl Fixture {
        fn new(failures:usize)->Self {
            let listener=std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            listener.set_nonblocking(true).unwrap();
            let url=Url::parse(&format!("http://{}/api/v1/ingest",listener.local_addr().unwrap())).unwrap();
            let bodies=Arc::new(parking_lot::Mutex::new(Vec::new()));
            let stop=Arc::new(AtomicBool::new(false));
            let (copy,stopped)=(bodies.clone(),stop.clone());
            let remaining=AtomicUsize::new(failures);
            let server=std::thread::spawn(move || {
                while !stopped.load(Ordering::Acquire) {
                    match listener.accept() {
                        Ok((mut conn,_))=>{
                            conn.set_read_timeout(Some(Duration::from_secs(1))).unwrap();
                            conn.set_write_timeout(Some(Duration::from_secs(1))).unwrap();
                            let mut reader=BufReader::new(&mut conn);
                            let mut line=String::new();
                            if reader.read_line(&mut line).is_err() || !line.starts_with("POST /api/v1/ingest ") {continue}
                            let mut length=None;
                            loop {
                                line.clear();
                                if reader.read_line(&mut line).unwrap_or(0)==0 || line=="\r\n" {break}
                                if let Some((key,value))=line.split_once(':') {
                                    if key.eq_ignore_ascii_case("content-length") {length=value.trim().parse::<usize>().ok();}
                                }
                            }
                            let Some(length)=length.filter(|n| *n<=32768) else {continue};
                            let mut body=vec![0;length];
                            if reader.read_exact(&mut body).is_err() {continue}
                            copy.lock().push(body);
                            let failed=remaining.try_update(Ordering::AcqRel,Ordering::Acquire,|n|n.checked_sub(1)).is_ok();
                            let reply=if failed {"503 Service Unavailable"}else{"202 Accepted"};
                            let _=write!(conn,"HTTP/1.1 {}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",reply);
                        }
                        Err(e) if e.kind()==std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(5)),
                        Err(_)=>break,
                    }
                }
            });
            Self {url,bodies,stop,server:Some(server)}
        }
        async fn wait_for(&self,count:usize) {
            tokio::time::timeout(Duration::from_secs(5),async {
                while self.bodies.lock().len()<count {tokio::time::sleep(Duration::from_millis(10)).await;}
            }).await.expect("lote sintético no recibido");
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            self.stop.store(true,Ordering::Release);
            if let Some(thread)=self.server.take() {let _=thread.join();}
        }
    }
    struct TempDb(PathBuf);
    impl TempDb {
        fn new()->Self {
            let p=std::env::temp_dir().join(format!("duovra-telemetry-test-{}",Uuid::new_v4()));
            std::fs::create_dir(&p).unwrap();Self(p)
        }
        fn path(&self)->PathBuf {self.0.join("telemetry.sqlite3")}
    }
    impl Drop for TempDb {fn drop(&mut self) {let _=std::fs::remove_dir_all(&self.0);}}
    fn test_worker(path:PathBuf, fixture:&Fixture)->(Telemetry,std::thread::JoinHandle<()>) {
        let _=rustls::crypto::ring::default_provider().install_default();
        let client=Client::builder().no_proxy().timeout(Duration::from_secs(1)).build().unwrap();
        let (tx,rx)=mpsc::channel(512);
        let weak=tx.downgrade();
        let status=Arc::new(AtomicU8::new(Consent::Pending as u8));
        let interval=Duration::from_millis(80);
        let (transport,worker_status,worker_weak)=(Some((fixture.url.clone(),client)),status.clone(),weak.clone());
        let worker=std::thread::spawn(move ||run_worker(path,transport,rx,worker_weak,worker_status,interval));
        let t=Telemetry {tx:Some(tx),status,available:true,owned:Default::default(),generation:Default::default(),consent_lock:Default::default(),..Default::default()};
        t.start_ticker(weak,None,interval);
        (t,worker)
    }
    #[test]
    fn real_loopback_periodic_retry_and_revocation() {
        tauri::async_runtime::block_on(async {
            let fixture=Fixture::new(1);let temp=TempDb::new();
            let (t,worker)=test_worker(temp.path(),&fixture);
            assert_eq!(t.status().await.decision,Consent::Pending);
            t.record(Event::Message{});
            tokio::time::sleep(Duration::from_millis(240)).await;
            assert!(fixture.bodies.lock().is_empty());
            assert!(!temp.path().exists());
            t.set_consent(true).await.unwrap();
            assert_eq!(t.ready(Language::Es,Some(100)).await,Some(true));
            assert_eq!(t.ready(Language::Es,Some(100)).await,Some(false));
            t.record(Event::Message{});
            fixture.wait_for(2).await;
            let bodies=fixture.bodies.lock().clone();
            assert_eq!(bodies[0],bodies[1],"el reintento debe preservar el lote");
            let batch:Batch=serde_json::from_slice(&bodies[0]).unwrap();
            assert!(batch.valid(&batch.installation_id));
            t.set_consent(false).await.unwrap();
            let received=fixture.bodies.lock().len();
            t.record(Event::Message{});
            tokio::time::sleep(Duration::from_millis(320)).await;
            assert_eq!(fixture.bodies.lock().len(),received);
            t.shutdown().await;worker.join().unwrap();
            let s=Store::open(&temp.path()).unwrap();
            assert_eq!(s.status().unwrap(),Consent::Disabled);
            for table in ["events","pending"] {
                let count:i64=s.0.query_row(&format!("SELECT count(*) FROM {table}"),[],|r|r.get(0)).unwrap();
                assert_eq!(count,0);
            }
        });
    }
    #[test]
    fn disk_queue_recovers_exact_batch_after_restart() {
        tauri::async_runtime::block_on(async {
            let fixture=Fixture::new(0);let temp=TempDb::new();
            let expected={
                let mut s=Store::open(&temp.path()).unwrap();
                s.set_consent(true,true).unwrap();
                s.start_session(Language::En,None).unwrap();
                s.batch().unwrap().unwrap()
            };
            let (t,worker)=test_worker(temp.path(),&fixture);
            assert_eq!(t.status().await.decision,Consent::Enabled);
            fixture.wait_for(1).await;
            let actual:Batch=serde_json::from_slice(&fixture.bodies.lock()[0]).unwrap();
            assert_eq!(actual.batch_id,expected.batch_id);
            assert_eq!(actual.events,expected.events);
            t.shutdown().await;worker.join().unwrap();
        });
    }
    fn offline_worker(path:PathBuf)->(Telemetry,std::thread::JoinHandle<()>) {
        let (tx,rx)=mpsc::channel(512);
        let weak=tx.downgrade();
        let status=Arc::new(AtomicU8::new(Consent::Pending as u8));
        let worker_status=status.clone();
        let worker=std::thread::spawn(move ||run_worker(path,None,rx,weak,worker_status,Duration::from_millis(80)));
        (Telemetry {tx:Some(tx),status,available:false,owned:Default::default(),generation:Default::default(),consent_lock:Default::default(),..Default::default()},worker)
    }
    #[test]
    fn unconfigured_service_records_no_fictitious_decision() {
        tauri::async_runtime::block_on(async {
            let temp=TempDb::new();
            let (t,worker)=offline_worker(temp.path());
            let status=t.status().await;
            assert_eq!((status.decision,status.available),(Consent::Pending,false));
            assert!(t.set_consent(true).await.is_err());
            let declined=t.set_consent(false).await.unwrap();
            assert_eq!((declined.decision,declined.available),(Consent::Pending,false));
            t.shutdown().await;worker.join().unwrap();
            assert!(!temp.path().exists(),"sin servicio no se crea base ni decisión");
            assert!(!temp.path().with_extension("revoked").exists());
        });
    }
    #[test]
    fn explicit_decisions_survive_restart_and_service_outage() {
        tauri::async_runtime::block_on(async {
            // Servidor caído durante toda la prueba: la decisión no cambia ni se reinicia.
            let fixture=Fixture::new(usize::MAX);
            let accepted=TempDb::new();
            let (t,worker)=test_worker(accepted.path(),&fixture);
            t.set_consent(true).await.unwrap();
            fixture.wait_for(2).await;
            assert_eq!(t.status().await.decision,Consent::Enabled);
            t.shutdown().await;worker.join().unwrap();
            let (t,worker)=test_worker(accepted.path(),&fixture);
            assert_eq!(t.status().await.decision,Consent::Enabled,"la aceptación persiste tras reiniciar");
            t.shutdown().await;worker.join().unwrap();
            let declined=TempDb::new();
            let (t,worker)=test_worker(declined.path(),&fixture);
            t.set_consent(false).await.unwrap();
            t.shutdown().await;worker.join().unwrap();
            let sent=fixture.bodies.lock().len();
            let (t,worker)=test_worker(declined.path(),&fixture);
            assert_eq!(t.status().await.decision,Consent::Disabled,"el rechazo persiste y no vuelve a pendiente");
            t.record(Event::Message{});
            tokio::time::sleep(Duration::from_millis(240)).await;
            assert_eq!(fixture.bodies.lock().len(),sent,"tras rechazar no se envía nada");
            t.shutdown().await;worker.join().unwrap();
        });
    }
    fn store() -> Store { Store::open(Path::new(":memory:")).unwrap() }
    #[test]
    fn local_storage_has_hard_page_budget() {
        let s=store();
        let cap:i64=s.0.query_row("PRAGMA max_page_count",[],|r|r.get(0)).unwrap();
        let size:i64=s.0.query_row("PRAGMA page_size",[],|r|r.get(0)).unwrap();
        assert!(cap*size<=32*1024*1024);
    }
    #[test]
    fn explicit_consent_and_revocation() {
        let mut s = store();
        assert_eq!(s.status().unwrap(),Consent::Pending);
        s.set_consent(true,true).unwrap();
        let first = s.batch().unwrap().unwrap();
        assert_eq!(first.events[0].metric,"new_installations");
        s.set_consent(false,true).unwrap();
        assert_eq!(s.status().unwrap(),Consent::Disabled);
        for table in ["events","pending"] {
            let count: i64 = s.0.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0)).unwrap();
            assert_eq!(count,0);
        }
        s.set_consent(true,true).unwrap();
        assert_ne!(first.installation_id,s.batch().unwrap().unwrap().installation_id);
    }
    #[test]
    fn unavailable_endpoint_keeps_only_decision() {
        let mut s = store();
        s.set_consent(true,false).unwrap();
        assert_eq!(s.status().unwrap(),Consent::Enabled);
        let id: Option<String> = s.0.query_row("SELECT installation_id FROM consent", [], |r| r.get(0)).unwrap();
        assert!(id.is_none());
        let count: i64 = s.0.query_row("SELECT count(*) FROM events", [], |r| r.get(0)).unwrap();
        assert_eq!(count,0);
        s.set_consent(true,true).unwrap();
        assert_eq!(s.batch().unwrap().unwrap().events[0].metric,"new_installations");
        s.set_consent(true,false).unwrap();
        let count: i64 = s.0.query_row("SELECT count(*) FROM pending", [], |r| r.get(0)).unwrap();
        assert_eq!(count,0);
    }
    #[test]
    fn retry_batch_immutable_and_ack_exact() {
        let mut s = store();
        s.set_consent(true,true).unwrap();
        let batch = s.batch().unwrap().unwrap();
        Store::add(&s.0,&utc_day(0),"messages","total",1,0).unwrap();
        let retry = s.batch().unwrap().unwrap();
        assert_eq!(batch.batch_id,retry.batch_id);
        assert_eq!(batch.events,retry.events);
        s.acknowledge(&Uuid::new_v4().to_string()).unwrap();
        assert_eq!(s.batch().unwrap().unwrap().batch_id,batch.batch_id);
        s.acknowledge(&batch.batch_id).unwrap();
        let next = s.batch().unwrap().unwrap();
        assert_ne!(next.batch_id,batch.batch_id);
        assert_eq!(next.events[0].metric,"messages");
    }
    #[test]
    fn strict_wire_and_aggregation() {
        assert!(serde_json::from_str::<Event>(r#"{"kind":"feature","feature":"private path"}"#).is_err());
        assert!(serde_json::from_str::<Event>(r#"{"kind":"message","content":"secret"}"#).is_err());
        assert!(Event::CpuPercent{component:Component::Backend,value:101}.metric().is_none());
        let mut s = store();
        s.set_consent(true,true).unwrap();
        let (day,hour) = utc_stamp();
        for n in [10,20] { Store::add_at(&s.0,&day,hour,"cpu_percent","backend",n,1).unwrap(); }
        let b = s.batch().unwrap().unwrap();
        let sample = b.events.iter().find(|e| e.metric=="cpu_percent").unwrap();
        assert_eq!((sample.value,sample.samples),(30,Some(2)));
        assert_eq!(sample.histogram,Some([0,0,1,1,0,0,0,0,0]));
        let json = serde_json::to_value(sample).unwrap();
        assert!(json.get("counts").is_some());
        assert!(json.get("histogram").is_none());
        assert!(Store::add(&s.0,&utc_day(0),"errors","secret",1,0).is_err());
    }
    #[test]
    fn hourly_counts_include_zero_and_overflow() {
        let mut s = store();
        s.set_consent(true,true).unwrap();
        let day = utc_day(-1);
        for n in [0,250,251,32_000,32_001] {
            Store::add_at(&s.0,&day,1,"startup_ms","total",n,1).unwrap();
        }
        Store::add_at(&s.0,&day,2,"startup_ms","total",500,1).unwrap();
        let b = s.batch().unwrap().unwrap();
        let hourly: Vec<_> = b.events.iter().filter(|e| e.metric=="startup_ms").collect();
        assert_eq!(hourly.len(),2);
        assert_eq!(hourly[0].hour,1);
        assert_eq!(hourly[0].samples,Some(5));
        assert_eq!(hourly[0].histogram,Some([2,1,0,0,0,0,0,1,1]));
        assert_eq!(hourly[1].histogram,Some([0,1,0,0,0,0,0,0,0]));
        let mut invalid = hourly[0].clone();
        invalid.histogram = Some([5,0,0,0,0,0,0,0,0]);
        assert!(!valid_event(&invalid));
        invalid = hourly[0].clone();
        invalid.hour = 24;
        assert!(!valid_event(&invalid));
    }
    #[test]
    fn utc_retention_and_clean_close() {
        assert_eq!(civil_day(0),"1970-01-01");
        assert_eq!(civil_day(11016),"2000-02-29");
        assert!(!valid_day(&utc_day(-90)));
        let mut s = store();
        s.set_consent(true,true).unwrap();
        s.start_session(Language::Es,Some(100)).unwrap();
        s.close_session(42).unwrap();
        s.start_session(Language::En,None).unwrap();
        let b = s.batch().unwrap().unwrap();
        assert!(!b.events.iter().any(|e| e.metric=="unexpected_closes"));
        assert!(b.events.iter().any(|e| e.metric=="session_seconds" && e.value==42));
    }
    #[test]
    fn stale_queue_and_unclean_close() {
        let mut s = store();
        s.set_consent(true,true).unwrap();
        assert!(!valid_day(&utc_day(-LIVE_DAYS)));
        assert!(valid_day(&utc_day(1-LIVE_DAYS)));
        let batch = s.batch().unwrap().unwrap();
        let mut stale = batch.clone();
        stale.events[0].day = utc_day(-LIVE_DAYS);
        s.0.execute("UPDATE pending SET body=?1", [serde_json::to_string(&stale).unwrap()]).unwrap();
        s.prune().unwrap();
        assert!(s.batch().unwrap().is_none());
        s.start_session(Language::Es,None).unwrap();
        s.heartbeat(123).unwrap();
        s.start_session(Language::En,None).unwrap();
        let b = s.batch().unwrap().unwrap();
        assert!(b.events.iter().any(|e| e.metric=="unexpected_closes" && e.value==1));
        assert!(b.events.iter().any(|e| e.metric=="session_seconds" && e.value==123 && e.samples==Some(1)));
    }
    #[test]
    fn https_only_and_debug_excluded() {
        assert!(validated_endpoint("http://example.com/api/v1/ingest").is_none());
        assert!(validated_endpoint("https://example.com/api/v1/ingest?secret=x").is_none());
        assert!(validated_endpoint("https://example.com/api/v1/ingest").is_some());
        assert!(endpoint("dev.duovra.studio.qa.isolated").is_none());
        if cfg!(debug_assertions) { assert!(endpoint("dev.duovra.studio.beta").is_none()); }
    }
    // ---- Régimen automático e informativo (1.0.12, cambio de requisitos) ----
    fn automatic_set() -> Metrics { Metrics::parse_automatic(Some("opens,new_installations,messages,features")) }
    fn automatic_store() -> Store { Store::open_with(Path::new(":memory:"), automatic_set()).unwrap() }
    fn count(s:&Store, sql:&str) -> i64 { s.0.query_row(sql,[],|r|r.get(0)).unwrap() }
    fn queued(s:&Store) -> Vec<String> {
        let mut stmt=s.0.prepare("SELECT metric FROM events ORDER BY metric").unwrap();
        stmt.query_map([],|r|r.get(0)).unwrap().collect::<rusqlite::Result<Vec<String>>>().unwrap()
    }
    #[test]
    fn automatic_set_fails_closed_and_keeps_the_fifteen_metrics() {
        // 13 métricas del cliente + instalaciones activas (servidor) + descargas de GitHub (API pública).
        assert_eq!(METRICS.len(), 13);
        assert_eq!(Metrics::ALL.names(), METRICS.to_vec());
        for m in METRICS { assert!(allowed(m, if m=="unexpected_closes" {"unclean"} else if m=="models" {"other"}
            else if m=="features" {"chat"} else if m=="language" {"es"} else if m=="errors" {"internal"}
            else if m=="failed_operations" {"other"} else if matches!(m,"ram_mib"|"cpu_percent") {"backend"} else {"total"}), "{m}"); }
        assert!(Metrics::parse_automatic(None).is_empty());
        assert!(Metrics::parse_automatic(Some("  ")).is_empty());
        assert_eq!(Metrics::parse_automatic(Some("opens, features")).names(), vec!["opens","features"]);
        // Una sola métrica no elegible (o desconocida) devuelve todo al régimen de consentimiento.
        for bad in ["opens,language","opens,ram_mib","cpu_percent","errors","opens,bogus","opens;features"] {
            assert!(Metrics::parse_automatic(Some(bad)).is_empty(), "{bad}");
        }
        for m in AUTOMATIC_ELIGIBLE { assert!(METRICS.contains(&m)); }
        assert_eq!(Metrics::ALL.without(Metrics::parse_automatic(Some(AUTOMATIC_ELIGIBLE.join(",").as_str()))).names(),
            vec!["unexpected_closes","language","errors","failed_operations","ram_mib","cpu_percent"]);
    }
    #[test]
    fn informative_notice_is_never_recorded_as_consent() {
        let mut s=automatic_store();
        assert_eq!(s.notice_state().unwrap(),(Notice::Pending,Automatic::Inactive));
        assert!(s.active().unwrap().is_empty(), "antes del aviso no se registra nada");
        s.record_batch(&[Event::Message{}]).unwrap();
        assert!(queued(&s).is_empty());
        s.acknowledge_notice(true).unwrap();
        assert_eq!(s.status().unwrap(),Consent::Pending,"«Continuar» no es consentimiento");
        assert_eq!(count(&s,"SELECT count(*) FROM consent"),0);
        assert_eq!(s.notice_state().unwrap(),(Notice::Shown,Automatic::Active));
        // Solo las métricas automáticas: idioma y errores siguen sujetos a consentimiento.
        s.start_session(Language::Es,Some(300)).unwrap();
        s.record_batch(&[Event::Message{},Event::Language{locale:Language::En},Event::Error{error:ErrorKind::Internal},
            Event::Feature{feature:Feature::Chat}]).unwrap();
        assert_eq!(queued(&s),vec!["features","messages","new_installations","opens"]);
        let batch=s.batch().unwrap().unwrap();
        assert!(batch.valid(&batch.installation_id));
        // Repetir el aviso no crea otra instalación ni otro identificador.
        s.acknowledge_notice(true).unwrap();
        assert_eq!(s.installation_id().unwrap().as_deref(),Some(batch.installation_id.as_str()));
        assert_eq!(count(&s,"SELECT count(*) FROM events WHERE metric='new_installations'"),0);
    }
    #[test]
    fn objection_stops_collection_and_clears_local_data() {
        let mut s=automatic_store();
        s.acknowledge_notice(true).unwrap();
        let first=s.installation_id().unwrap().unwrap();
        s.batch().unwrap().unwrap();
        s.set_objection(true,true).unwrap();
        assert_eq!(s.notice_state().unwrap(),(Notice::Shown,Automatic::Objected));
        assert!(s.active().unwrap().is_empty());
        assert!(s.installation_id().unwrap().is_none());
        for table in ["events","pending","session"] { assert_eq!(count(&s,&format!("SELECT count(*) FROM {table}")),0,"{table}"); }
        s.record_batch(&[Event::Message{}]).unwrap();
        assert!(queued(&s).is_empty(),"tras oponerse no se registra nada");
        // Repetir el aviso conserva la oposición.
        s.acknowledge_notice(true).unwrap();
        assert_eq!(s.notice_state().unwrap().1,Automatic::Objected);
        s.set_objection(false,true).unwrap();
        assert_eq!(s.notice_state().unwrap(),(Notice::Shown,Automatic::Active));
        assert_ne!(s.installation_id().unwrap().unwrap(),first,"retirar la oposición no reutiliza el identificador");
    }
    #[test]
    fn material_change_reinforms_once_and_pauses_automatic_collection() {
        let mut s=automatic_store();
        s.acknowledge_notice(true).unwrap();
        s.0.execute("UPDATE automatic SET notice_revision=?1",[NOTICE_REVISION-1]).unwrap();
        assert_eq!(s.notice_state().unwrap(),(Notice::Pending,Automatic::Inactive));
        assert!(s.active().unwrap().is_empty());
        let id=Store::automatic_row(&s.0).unwrap().unwrap().2;
        s.acknowledge_notice(true).unwrap();
        assert_eq!(s.notice_state().unwrap(),(Notice::Shown,Automatic::Active));
        assert_eq!(Store::automatic_row(&s.0).unwrap().unwrap().2,id,"informar de nuevo no cambia el identificador");
    }
    #[test]
    fn hybrid_regimes_share_one_identifier() {
        let mut s=automatic_store();
        s.acknowledge_notice(true).unwrap();
        let id=s.installation_id().unwrap().unwrap();
        s.set_consent(true,true).unwrap();
        assert_eq!(s.installation_id().unwrap().unwrap(),id);
        assert_eq!(s.active().unwrap(),Metrics::ALL);
        assert_eq!(count(&s,"SELECT count(*) FROM events WHERE metric='new_installations'"),1,"no se cuenta dos veces");
        s.start_session(Language::Es,None).unwrap();
        s.set_consent(false,true).unwrap();
        assert_eq!(s.status().unwrap(),Consent::Disabled);
        assert_eq!(s.notice_state().unwrap(),(Notice::Shown,Automatic::Active),"retirar el consentimiento no es oponerse");
        assert_eq!(count(&s,"SELECT count(*) FROM session"),1,"el régimen automático conserva su sesión");
        s.record_batch(&[Event::Language{locale:Language::En},Event::Message{}]).unwrap();
        // Se ha borrado el idioma (solo con consentimiento); se conserva lo automático.
        assert_eq!(queued(&s),vec!["messages","new_installations","opens"]);
    }
    #[test]
    fn automatic_identifier_rotates_after_its_lifetime_without_counting_an_installation() {
        let mut s=automatic_store();
        s.acknowledge_notice(true).unwrap();
        let old=s.installation_id().unwrap().unwrap();
        s.0.execute("UPDATE automatic SET id_day=?1",[utc_day(-ID_LIFETIME_DAYS-1)]).unwrap();
        let batch=s.batch().unwrap().unwrap();
        assert_ne!(batch.installation_id,old);
        assert_eq!(batch.events.iter().filter(|e| e.metric=="new_installations").count(),1);
        // Con un lote pendiente no se rota: su reenvío conserva el mismo identificador.
        s.0.execute("UPDATE automatic SET id_day=?1",[utc_day(-ID_LIFETIME_DAYS-1)]).unwrap();
        assert_eq!(s.batch().unwrap().unwrap().installation_id,batch.installation_id);
    }
    fn automatic_worker(path:PathBuf, fixture:Option<&Fixture>)->(Telemetry,std::thread::JoinHandle<()>) {
        let _=rustls::crypto::ring::default_provider().install_default();
        let transport=fixture.map(|f| (f.url.clone(),Client::builder().no_proxy().timeout(Duration::from_secs(1)).build().unwrap()));
        let available=transport.is_some();
        let (tx,rx)=mpsc::channel(512);
        let weak=tx.downgrade();
        let status=Arc::new(AtomicU8::new(Consent::Pending as u8));
        let policy=Policy{automatic:automatic_set(),live:Default::default()};
        let interval=Duration::from_millis(80);
        let (worker_status,worker_weak,worker_policy)=(status.clone(),weak.clone(),policy.clone());
        let worker=std::thread::spawn(move ||run_worker_with(path,transport,rx,worker_weak,worker_status,interval,worker_policy));
        let t=Telemetry{tx:Some(tx),status,available,policy,..Default::default()};
        if available { t.start_ticker(weak,None,interval); }
        (t,worker)
    }
    #[test]
    fn automatic_regime_end_to_end_once_per_profile() {
        tauri::async_runtime::block_on(async {
            let fixture=Fixture::new(1);let temp=TempDb::new();
            let (t,worker)=automatic_worker(temp.path(),Some(&fixture));
            let status=t.status().await;
            assert_eq!((status.mode,status.notice,status.automatic,status.decision),(Mode::Hybrid,Notice::Pending,Automatic::Inactive,Consent::Pending));
            assert_eq!(status.service,Service::Configured);
            assert_eq!(status.automatic_metrics,vec!["opens","new_installations","messages","features"]);
            assert_eq!(status.consent_metrics.len(),9);
            t.record(Event::Message{});
            assert_eq!(t.ready(Language::Es,Some(100)).await,None,"sin aviso no hay sesión");
            tokio::time::sleep(Duration::from_millis(240)).await;
            assert!(fixture.bodies.lock().is_empty());
            assert!(!temp.path().exists(),"sin aviso no se crea base ni identificador");
            let shown=t.acknowledge_notice().await.unwrap();
            assert_eq!((shown.notice,shown.automatic,shown.decision),(Notice::Shown,Automatic::Active,Consent::Pending));
            assert_eq!(t.ready(Language::Es,Some(100)).await,Some(true));
            t.record(Event::Message{});
            t.record(Event::Error{error:ErrorKind::Internal});
            // Primer envío con 503: el reintento lleva el mismo lote (deduplicación) y el estado lo refleja.
            fixture.wait_for(1).await;
            let start=Instant::now();
            while t.status().await.service!=Service::Unreachable {
                assert!(start.elapsed()<Duration::from_secs(2),"la caída del servicio debe reflejarse en el estado");
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
            fixture.wait_for(2).await;
            let bodies=fixture.bodies.lock().clone();
            assert_eq!(bodies[0],bodies[1]);
            let text=String::from_utf8(bodies.concat()).unwrap();
            assert!(!text.contains("\"errors\""),"las métricas con consentimiento no salen sin él");
            let batch:Batch=serde_json::from_slice(&bodies[0]).unwrap();
            assert!(batch.events.iter().all(|e| automatic_set().contains(&e.metric)));
            t.shutdown().await;worker.join().unwrap();
            // Reinicio: el aviso no reaparece y la decisión de consentimiento sigue pendiente.
            let (t,worker)=automatic_worker(temp.path(),Some(&fixture));
            let again=t.status().await;
            assert_eq!((again.notice,again.automatic,again.decision),(Notice::Shown,Automatic::Active,Consent::Pending));
            let objected=t.set_objection(true).await.unwrap();
            assert_eq!(objected.automatic,Automatic::Objected);
            let sent=fixture.bodies.lock().len();
            t.record(Event::Message{});
            tokio::time::sleep(Duration::from_millis(320)).await;
            assert_eq!(fixture.bodies.lock().len(),sent,"tras oponerse no se envía nada");
            t.shutdown().await;worker.join().unwrap();
            assert!(temp.path().with_extension("objected").exists());
            let (t,worker)=automatic_worker(temp.path(),Some(&fixture));
            assert_eq!(t.status().await.automatic,Automatic::Objected,"la oposición persiste tras reiniciar");
            t.shutdown().await;worker.join().unwrap();
        });
    }
    #[test]
    fn previous_refusal_is_kept_as_objection_not_as_new_authorization() {
        tauri::async_runtime::block_on(async {
            let fixture=Fixture::new(0);let temp=TempDb::new();
            { let mut s=Store::open(&temp.path()).unwrap(); s.set_consent(false,true).unwrap(); }
            let (t,worker)=automatic_worker(temp.path(),Some(&fixture));
            let status=t.status().await;
            assert_eq!((status.decision,status.automatic,status.notice),(Consent::Disabled,Automatic::Objected,Notice::NotApplicable));
            assert_eq!(t.ready(Language::Es,None).await,None);
            t.record(Event::Message{});
            tokio::time::sleep(Duration::from_millis(240)).await;
            assert!(fixture.bodies.lock().is_empty());
            t.shutdown().await;worker.join().unwrap();
        });
    }
    #[test]
    fn unconfigured_service_shows_no_informative_notice() {
        tauri::async_runtime::block_on(async {
            let temp=TempDb::new();
            let (t,worker)=automatic_worker(temp.path(),None);
            let status=t.status().await;
            assert_eq!((status.service,status.notice,status.automatic),(Service::Unconfigured,Notice::NotApplicable,Automatic::Inactive));
            assert!(t.acknowledge_notice().await.is_err());
            t.shutdown().await;worker.join().unwrap();
            assert!(!temp.path().exists());
        });
    }
    #[test]
    fn consent_only_build_rejects_notice_and_objection() {
        tauri::async_runtime::block_on(async {
            let fixture=Fixture::new(0);let temp=TempDb::new();
            let (t,worker)=test_worker(temp.path(),&fixture);
            let status=t.status().await;
            assert_eq!((status.mode,status.notice),(Mode::Consent,Notice::Pending));
            assert!(t.acknowledge_notice().await.is_err(),"sin régimen automático el aviso solo pide consentimiento");
            assert!(t.set_objection(true).await.is_err());
            assert_eq!(t.status().await.decision,Consent::Pending);
            t.shutdown().await;worker.join().unwrap();
        });
    }
}

