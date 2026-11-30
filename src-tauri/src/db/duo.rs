//! Persistencia de Duo Mode (1.0.13).
//!
//! `duo_runs` guarda cada ejecución Duo con su configuración congelada, el plan validado, las
//! instrucciones del usuario, los ciclos y el resumen final. `duo_phases` guarda cada fase (plan,
//! construcción, revisión, corrección) con sus mensajes del historial, el contrato interpretado y las
//! evidencias observadas. Son tablas nuevas: no alteran ninguna existente, así que una versión anterior
//! de Duovra sigue abriendo la misma base (las ignora).
//!
//! Concurrencia: toda modificación pasa por `duo_update`, que comprueba la revisión (compare-and-set) y
//! la tabla de transiciones. Un índice único impide dos ejecuciones activas en la misma conversación.

use anyhow::{anyhow, bail, Result};
use rusqlite::{params, OptionalExtension, Row};
use serde::Serialize;
use serde_json::{json, Value};

use super::Db;
use crate::duo::state;
use crate::util::now_ms;

pub const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS duo_runs (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  worktree_id TEXT,
  root TEXT NOT NULL,
  modality TEXT NOT NULL,
  state TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  config TEXT NOT NULL DEFAULT '{}',
  request TEXT NOT NULL,
  anchor_message_id TEXT,
  plan TEXT NOT NULL DEFAULT 'null',
  plan_version INTEGER NOT NULL DEFAULT 0,
  plan_warnings TEXT NOT NULL DEFAULT '[]',
  approval TEXT NOT NULL DEFAULT 'null',
  instructions TEXT NOT NULL DEFAULT '[]',
  cycles INTEGER NOT NULL DEFAULT 0,
  retries INTEGER NOT NULL DEFAULT 0,
  current_phase TEXT,
  resume TEXT,
  detail TEXT,
  pause_requested INTEGER NOT NULL DEFAULT 0,
  limit_reached TEXT,
  baseline TEXT NOT NULL DEFAULT 'null',
  summary TEXT NOT NULL DEFAULT 'null',
  revision INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deadline INTEGER,
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS duo_runs_conversation ON duo_runs(conversation_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS duo_runs_one_active ON duo_runs(conversation_id) WHERE active = 1;
CREATE TABLE IF NOT EXISTS duo_phases (
  id TEXT PRIMARY KEY,
  duo_id TEXT NOT NULL REFERENCES duo_runs(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL,
  cycle INTEGER NOT NULL DEFAULT 0,
  attempt INTEGER NOT NULL DEFAULT 0,
  agent TEXT NOT NULL,
  model TEXT NOT NULL,
  effort TEXT,
  status TEXT NOT NULL,
  run_id TEXT,
  user_message_id TEXT,
  message_id TEXT,
  contract TEXT NOT NULL DEFAULT 'null',
  problems TEXT NOT NULL DEFAULT '[]',
  warnings TEXT NOT NULL DEFAULT '[]',
  evidence TEXT NOT NULL DEFAULT 'null',
  instructions TEXT NOT NULL DEFAULT '[]',
  error TEXT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  UNIQUE(duo_id, seq)
);
CREATE INDEX IF NOT EXISTS duo_phases_message ON duo_phases(message_id);
"#;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DuoRun {
    pub id: String,
    pub conversation_id: String,
    pub project_id: String,
    pub worktree_id: Option<String>,
    pub root: String,
    pub modality: String,
    pub state: String,
    pub config: Value,
    pub request: String,
    pub anchor_message_id: Option<String>,
    pub plan: Value,
    pub plan_version: i64,
    pub plan_warnings: Value,
    pub approval: Value,
    pub instructions: Value,
    pub cycles: i64,
    pub retries: i64,
    pub current_phase: Option<String>,
    pub resume: Option<String>,
    pub detail: Option<String>,
    pub pause_requested: bool,
    pub limit_reached: Option<String>,
    pub baseline: Value,
    pub summary: Value,
    pub revision: i64,
    pub created_at: i64,
    pub updated_at: i64,
    pub deadline: Option<i64>,
    pub finished_at: Option<i64>,
}

impl DuoRun {
    /// Cambia de estado respetando la tabla de transiciones.
    pub fn set_state(&mut self, to: &str) -> Result<()> {
        if self.state != to {
            state::check(&self.state, to)?;
        }
        self.state = to.to_owned();
        Ok(())
    }

    pub fn is_terminal(&self) -> bool {
        state::is_terminal(&self.state)
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DuoPhase {
    pub id: String,
    pub duo_id: String,
    pub seq: i64,
    pub kind: String,
    pub cycle: i64,
    pub attempt: i64,
    pub agent: String,
    pub model: String,
    pub effort: Option<String>,
    pub status: String,
    pub run_id: Option<String>,
    pub user_message_id: Option<String>,
    pub message_id: Option<String>,
    pub contract: Value,
    pub problems: Value,
    pub warnings: Value,
    pub evidence: Value,
    pub instructions: Value,
    pub error: Option<String>,
    pub started_at: i64,
    pub finished_at: Option<i64>,
}

fn json_of(row: &Row, idx: &str) -> rusqlite::Result<Value> {
    let s: String = row.get(idx)?;
    Ok(serde_json::from_str(&s).unwrap_or(Value::Null))
}

fn map_run(row: &Row) -> rusqlite::Result<DuoRun> {
    Ok(DuoRun {
        id: row.get("id")?,
        conversation_id: row.get("conversation_id")?,
        project_id: row.get("project_id")?,
        worktree_id: row.get("worktree_id")?,
        root: row.get("root")?,
        modality: row.get("modality")?,
        state: row.get("state")?,
        config: json_of(row, "config")?,
        request: row.get("request")?,
        anchor_message_id: row.get("anchor_message_id")?,
        plan: json_of(row, "plan")?,
        plan_version: row.get("plan_version")?,
        plan_warnings: json_of(row, "plan_warnings")?,
        approval: json_of(row, "approval")?,
        instructions: json_of(row, "instructions").map(|v| if v.is_array() { v } else { json!([]) })?,
        cycles: row.get("cycles")?,
        retries: row.get("retries")?,
        current_phase: row.get("current_phase")?,
        resume: row.get("resume")?,
        detail: row.get("detail")?,
        pause_requested: row.get::<_, i64>("pause_requested")? != 0,
        limit_reached: row.get("limit_reached")?,
        baseline: json_of(row, "baseline")?,
        summary: json_of(row, "summary")?,
        revision: row.get("revision")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        deadline: row.get("deadline")?,
        finished_at: row.get("finished_at")?,
    })
}

fn map_phase(row: &Row) -> rusqlite::Result<DuoPhase> {
    Ok(DuoPhase {
        id: row.get("id")?,
        duo_id: row.get("duo_id")?,
        seq: row.get("seq")?,
        kind: row.get("kind")?,
        cycle: row.get("cycle")?,
        attempt: row.get("attempt")?,
        agent: row.get("agent")?,
        model: row.get("model")?,
        effort: row.get("effort")?,
        status: row.get("status")?,
        run_id: row.get("run_id")?,
        user_message_id: row.get("user_message_id")?,
        message_id: row.get("message_id")?,
        contract: json_of(row, "contract")?,
        problems: json_of(row, "problems")?,
        warnings: json_of(row, "warnings")?,
        evidence: json_of(row, "evidence")?,
        instructions: json_of(row, "instructions")?,
        error: row.get("error")?,
        started_at: row.get("started_at")?,
        finished_at: row.get("finished_at")?,
    })
}

/// Datos de una ejecución nueva.
pub struct NewDuo<'a> {
    pub id: &'a str,
    pub conversation_id: &'a str,
    pub project_id: &'a str,
    pub worktree_id: Option<&'a str>,
    pub root: &'a str,
    pub modality: &'a str,
    pub config: &'a Value,
    pub request: &'a str,
    pub baseline: &'a Value,
    pub deadline: Option<i64>,
}

pub struct NewPhase<'a> {
    pub id: &'a str,
    pub kind: &'a str,
    pub cycle: i64,
    pub attempt: i64,
    pub agent: &'a str,
    pub model: &'a str,
    pub effort: Option<&'a str>,
    pub instructions: &'a Value,
}

impl Db {
    pub fn duo_create(&self, new: NewDuo) -> Result<DuoRun> {
        let now = now_ms();
        let c = self.conn.lock();
        let result = c.execute(
            "INSERT INTO duo_runs(id,conversation_id,project_id,worktree_id,root,modality,state,active,config,request,baseline,created_at,updated_at,deadline)
             VALUES (?1,?2,?3,?4,?5,?6,?7,1,?8,?9,?10,?11,?11,?12)",
            params![new.id, new.conversation_id, new.project_id, new.worktree_id, new.root, new.modality, state::CREATED,
                new.config.to_string(), new.request, new.baseline.to_string(), now, new.deadline],
        );
        match result {
            Ok(_) => {}
            Err(rusqlite::Error::SqliteFailure(err, _)) if err.code == rusqlite::ErrorCode::ConstraintViolation => {
                bail!("Ya hay una ejecución Duo activa en esta conversación.");
            }
            Err(err) => return Err(err.into()),
        }
        drop(c);
        self.duo_get(new.id)
    }

    pub fn duo_get(&self, id: &str) -> Result<DuoRun> {
        self.conn.lock().query_row("SELECT * FROM duo_runs WHERE id=?1", params![id], map_run)
            .optional()?.ok_or_else(|| anyhow!("La ejecución Duo no existe."))
    }

    pub fn duo_list(&self, conversation_id: &str) -> Result<Vec<DuoRun>> {
        let c = self.conn.lock();
        let mut st = c.prepare("SELECT * FROM duo_runs WHERE conversation_id=?1 ORDER BY created_at")?;
        let rows = st.query_map(params![conversation_id], map_run)?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    /// Ejecuciones no terminadas de todas las conversaciones (Activity Center, recuperación).
    pub fn duo_active_all(&self) -> Result<Vec<DuoRun>> {
        let c = self.conn.lock();
        let mut st = c.prepare("SELECT * FROM duo_runs WHERE active=1 ORDER BY updated_at DESC")?;
        let rows = st.query_map([], map_run)?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    /// Ejecuciones recientes (Activity Center): activas y terminadas en las últimas 24 h.
    pub fn duo_recent(&self, since: i64) -> Result<Vec<DuoRun>> {
        let c = self.conn.lock();
        let mut st = c.prepare("SELECT * FROM duo_runs WHERE active=1 OR updated_at>=?1 ORDER BY updated_at DESC LIMIT 50")?;
        let rows = st.query_map(params![since], map_run)?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    /// Hay una ejecución Duo sin terminar: la cola y los envíos normales de la conversación esperan.
    pub fn duo_blocks(&self, conversation_id: &str) -> bool {
        self.conn.lock().query_row("SELECT EXISTS(SELECT 1 FROM duo_runs WHERE conversation_id=?1 AND active=1)", params![conversation_id], |r| r.get::<_, bool>(0))
            .unwrap_or(false)
    }

    /// Modifica una ejecución con compare-and-set sobre la revisión. Si otra operación la cambió antes,
    /// falla sin escribir nada: el llamador vuelve a leer y decide (o descarta un evento tardío).
    pub fn duo_update(&self, id: &str, expected_revision: i64, change: impl FnOnce(&mut DuoRun) -> Result<()>) -> Result<DuoRun> {
        let mut c = self.conn.lock();
        let tx = c.transaction()?;
        let mut run = tx.query_row("SELECT * FROM duo_runs WHERE id=?1", params![id], map_run)
            .optional()?.ok_or_else(|| anyhow!("La ejecución Duo no existe."))?;
        if run.revision != expected_revision {
            bail!(StaleDuo);
        }
        let before = run.state.clone();
        change(&mut run)?;
        if run.state != before {
            state::check(&before, &run.state)?;
        }
        let now = now_ms();
        let terminal = state::is_terminal(&run.state);
        let reopened = !terminal && state::is_terminal(&before);
        run.revision += 1;
        run.updated_at = now;
        if terminal && run.finished_at.is_none() { run.finished_at = Some(now); }
        if reopened { run.finished_at = None; }
        let updated = tx.execute(
            "UPDATE duo_runs SET state=?3, active=?4, plan=?5, plan_version=?6, plan_warnings=?7, approval=?8, instructions=?9,
               cycles=?10, retries=?11, current_phase=?12, resume=?13, detail=?14, pause_requested=?15, limit_reached=?16,
               summary=?17, revision=?18, updated_at=?19, finished_at=?20, anchor_message_id=?21, deadline=?22, config=?23
             WHERE id=?1 AND revision=?2",
            params![id, expected_revision, run.state, !terminal, run.plan.to_string(), run.plan_version, run.plan_warnings.to_string(),
                run.approval.to_string(), run.instructions.to_string(), run.cycles, run.retries, run.current_phase, run.resume,
                run.detail, run.pause_requested, run.limit_reached, run.summary.to_string(), run.revision, now, run.finished_at,
                run.anchor_message_id, run.deadline, run.config.to_string()],
        );
        match updated {
            Ok(1) => {}
            Ok(_) => bail!(StaleDuo),
            // Reabrir (repetir la revisión) choca con otra ejecución activa en la conversación.
            Err(rusqlite::Error::SqliteFailure(err, _)) if err.code == rusqlite::ErrorCode::ConstraintViolation => {
                bail!("Ya hay otra ejecución Duo activa en esta conversación.");
            }
            Err(err) => return Err(err.into()),
        }
        tx.commit()?;
        Ok(run)
    }

    pub fn duo_phases(&self, duo_id: &str) -> Result<Vec<DuoPhase>> {
        let c = self.conn.lock();
        let mut st = c.prepare("SELECT * FROM duo_phases WHERE duo_id=?1 ORDER BY seq")?;
        let rows = st.query_map(params![duo_id], map_phase)?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    pub fn duo_phase(&self, id: &str) -> Result<DuoPhase> {
        self.conn.lock().query_row("SELECT * FROM duo_phases WHERE id=?1", params![id], map_phase)
            .optional()?.ok_or_else(|| anyhow!("La fase de Duo no existe."))
    }

    pub fn duo_insert_phase(&self, duo_id: &str, p: NewPhase) -> Result<DuoPhase> {
        let c = self.conn.lock();
        let seq: i64 = c.query_row("SELECT COALESCE(MAX(seq), 0) + 1 FROM duo_phases WHERE duo_id=?1", params![duo_id], |r| r.get(0))?;
        c.execute(
            "INSERT INTO duo_phases(id,duo_id,seq,kind,cycle,attempt,agent,model,effort,status,instructions,started_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,'starting',?10,?11)",
            params![p.id, duo_id, seq, p.kind, p.cycle, p.attempt, p.agent, p.model, p.effort, p.instructions.to_string(), now_ms()],
        )?;
        drop(c);
        self.duo_phase(p.id)
    }

    /// Actualiza una fase. Una fase cerrada (`done`, `failed`, `cancelled`, `interrupted`) no cambia
    /// de estado otra vez: así un cierre duplicado o tardío no la reescribe.
    pub fn duo_update_phase(&self, id: &str, change: impl FnOnce(&mut DuoPhase)) -> Result<DuoPhase> {
        let mut c = self.conn.lock();
        let tx = c.transaction()?;
        let mut phase = tx.query_row("SELECT * FROM duo_phases WHERE id=?1", params![id], map_phase)
            .optional()?.ok_or_else(|| anyhow!("La fase de Duo no existe."))?;
        let closed = PHASE_CLOSED.contains(&phase.status.as_str());
        let before = phase.status.clone();
        change(&mut phase);
        if closed && phase.status != before {
            bail!("La fase ya estaba cerrada.");
        }
        if !closed && PHASE_CLOSED.contains(&phase.status.as_str()) && phase.finished_at.is_none() {
            phase.finished_at = Some(now_ms());
        }
        tx.execute(
            "UPDATE duo_phases SET status=?2, run_id=?3, user_message_id=?4, message_id=?5, contract=?6, problems=?7, warnings=?8,
               evidence=?9, error=?10, finished_at=?11 WHERE id=?1",
            params![id, phase.status, phase.run_id, phase.user_message_id, phase.message_id, phase.contract.to_string(),
                phase.problems.to_string(), phase.warnings.to_string(), phase.evidence.to_string(), phase.error, phase.finished_at],
        )?;
        tx.commit()?;
        Ok(phase)
    }

    /// Al abrir Duovra: ninguna fase sigue en curso (su proceso terminó con la aplicación). Se marcan
    /// interrumpidas y la ejecución espera la decisión del usuario desde un punto seguro. Nunca se
    /// relanza nada automáticamente.
    pub(crate) fn recover_duo(&self) -> Result<()> {
        let active = self.duo_active_all()?;
        for run in active {
            // Las esperas del usuario ya son un punto seguro: no se modifican.
            if [state::AWAITING_APPROVAL, state::AWAITING_INTERVENTION, state::PAUSED].contains(&run.state.as_str()) {
                continue;
            }
            // Toda fase abierta de la ejecución queda interrumpida, no solo la actual: un cierre entre
            // el registro de la fase y la actualización de la ejecución deja una fase `starting`
            // que aún no es la actual. Su turno nunca se relanza solo.
            for p in self.duo_phases(&run.id)?.into_iter().filter(|p| !PHASE_CLOSED.contains(&p.status.as_str())) {
                let _ = self.duo_update_phase(&p.id, |p| {
                    p.status = "interrupted".into();
                    p.error = Some("La aplicación se cerró durante esta fase.".into());
                });
            }
            let result = self.duo_update(&run.id, run.revision, |r| {
                if r.state == state::CANCELLING {
                    r.set_state(state::CANCELLED)?;
                    r.detail = Some("Cancelada: la aplicación se cerró antes de confirmar la cancelación.".into());
                    return Ok(());
                }
                // Paso desde el que se puede continuar.
                let step = match r.state.as_str() {
                    state::CREATED | state::PLANNING => state::STEP_PLAN.to_owned(),
                    state::BUILDING => state::STEP_BUILD.to_owned(),
                    state::FIXING => state::STEP_FIX.to_owned(),
                    state::REVIEWING => state::STEP_REVIEW.to_owned(),
                    state::VALIDATING => state::STEP_VALIDATE.to_owned(),
                    // Preparando una transferencia: el paso siguiente quedó guardado al entrar. Sin él
                    // (datos anteriores), se asume la construcción, que exige revisar Git antes de repetir.
                    state::PREPARING => r.resume.clone().unwrap_or_else(|| state::STEP_BUILD.to_owned()),
                    _ => r.resume.clone().unwrap_or_else(|| state::STEP_PLAN.to_owned()),
                };
                let step = step.as_str();
                let target = if r.state == state::CREATED { state::FAILED } else { state::AWAITING_INTERVENTION };
                r.set_state(target)?;
                r.resume = Some(step.to_owned());
                r.pause_requested = false;
                r.detail = Some(if state::step_has_effects(step) {
                    "La aplicación se cerró mientras Codex trabajaba. Revisa los cambios de Git antes de repetir la fase: Duovra no la relanza sola.".into()
                } else {
                    "La aplicación se cerró durante una fase de solo lectura. Puedes repetirla desde aquí.".into()
                });
                Ok(())
            });
            if let Err(err) = result {
                eprintln!("No se pudo recuperar la ejecución Duo {}: {err}", run.id);
            }
        }
        Ok(())
    }
}

pub const PHASE_CLOSED: [&str; 4] = ["done", "failed", "cancelled", "interrupted"];

/// Otro proceso cambió la ejecución entre la lectura y la escritura.
#[derive(Debug)]
pub struct StaleDuo;

impl std::fmt::Display for StaleDuo {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("La ejecución Duo cambió mientras se procesaba. Vuelve a intentarlo.")
    }
}

impl std::error::Error for StaleDuo {}

#[cfg(test)]
pub fn is_stale(err: &anyhow::Error) -> bool {
    err.downcast_ref::<StaleDuo>().is_some()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db_with_conversation() -> (Db, String, String) {
        let db = Db::open_memory().unwrap();
        let project = db.create_project("p", "P", "C:/tmp/p").unwrap();
        let conv = db.create_conversation("c", &project.id, Some("C")).unwrap();
        (db, project.id, conv.id)
    }

    fn create(db: &Db, id: &str, project: &str, conv: &str) -> Result<DuoRun> {
        db.duo_create(NewDuo {
            id, conversation_id: conv, project_id: project, worktree_id: None, root: "C:/tmp/p",
            modality: state::VERIFIED, config: &json!({}), request: "hola", baseline: &Value::Null, deadline: None,
        })
    }

    #[test]
    fn una_sola_ejecucion_activa_por_conversacion() {
        let (db, project, conv) = db_with_conversation();
        let run = create(&db, "d1", &project, &conv).unwrap();
        assert!(create(&db, "d2", &project, &conv).unwrap_err().to_string().contains("activa"));
        assert!(db.duo_blocks(&conv));
        let run = db.duo_update(&run.id, run.revision, |r| r.set_state(state::CANCELLED)).unwrap();
        assert!(run.finished_at.is_some());
        assert!(!db.duo_blocks(&conv));
        create(&db, "d2", &project, &conv).unwrap();
    }

    #[test]
    fn compare_and_set_rechaza_revisiones_antiguas_y_transiciones_invalidas() {
        let (db, project, conv) = db_with_conversation();
        let run = create(&db, "d1", &project, &conv).unwrap();
        let next = db.duo_update(&run.id, run.revision, |r| r.set_state(state::PLANNING)).unwrap();
        // Un evento tardío con la revisión anterior no escribe nada.
        let err = db.duo_update(&run.id, run.revision, |r| r.set_state(state::FAILED)).unwrap_err();
        assert!(is_stale(&err));
        // Saltarse fases no es posible aunque la revisión sea la correcta.
        assert!(db.duo_update(&run.id, next.revision, |r| { r.state = state::COMPLETED.into(); Ok(()) }).is_err());
        assert_eq!(db.duo_get(&run.id).unwrap().state, state::PLANNING);
    }

    #[test]
    fn una_fase_cerrada_no_se_reescribe() {
        let (db, project, conv) = db_with_conversation();
        create(&db, "d1", &project, &conv).unwrap();
        let p = db.duo_insert_phase("d1", NewPhase { id: "f1", kind: "plan", cycle: 0, attempt: 0, agent: "claude", model: "opus", effort: None, instructions: &json!([]) }).unwrap();
        assert_eq!(p.seq, 1);
        db.duo_update_phase("f1", |p| p.status = "done".into()).unwrap();
        assert!(db.duo_update_phase("f1", |p| p.status = "failed".into()).is_err());
        assert_eq!(db.duo_phase("f1").unwrap().status, "done");
    }

    #[test]
    fn la_recuperacion_no_relanza_y_marca_un_punto_seguro() {
        let (db, project, conv) = db_with_conversation();
        let run = create(&db, "d1", &project, &conv).unwrap();
        let run = db.duo_update(&run.id, run.revision, |r| r.set_state(state::PLANNING)).unwrap();
        let run = db.duo_update(&run.id, run.revision, |r| r.set_state(state::PREPARING)).unwrap();
        db.duo_insert_phase("d1", NewPhase { id: "f1", kind: "build", cycle: 0, attempt: 0, agent: "codex", model: "m", effort: None, instructions: &json!([]) }).unwrap();
        db.duo_update(&run.id, run.revision, |r| { r.set_state(state::BUILDING)?; r.current_phase = Some("f1".into()); Ok(()) }).unwrap();
        db.recover_duo().unwrap();
        let after = db.duo_get("d1").unwrap();
        assert_eq!(after.state, state::AWAITING_INTERVENTION);
        assert_eq!(after.resume.as_deref(), Some(state::STEP_BUILD));
        assert!(after.detail.unwrap().contains("Revisa los cambios"));
        assert_eq!(db.duo_phase("f1").unwrap().status, "interrupted");
        // Recuperar dos veces no cambia nada más.
        let rev = db.duo_get("d1").unwrap().revision;
        db.recover_duo().unwrap();
        assert_eq!(db.duo_get("d1").unwrap().revision, rev);
    }

    #[test]
    fn un_cierre_entre_registrar_la_fase_y_lanzarla_no_replanifica_ni_relanza() {
        // Cierre justo después de `duo_insert_phase` y antes de actualizar la ejecución: el estado sigue
        // en «preparando», la fase nueva está en `starting` y aún no es la actual.
        let (db, project, conv) = db_with_conversation();
        let run = create(&db, "d1", &project, &conv).unwrap();
        let run = db.duo_update(&run.id, run.revision, |r| r.set_state(state::PLANNING)).unwrap();
        db.duo_update(&run.id, run.revision, |r| { r.set_state(state::PREPARING)?; r.resume = Some(state::STEP_FIX.into()); Ok(()) }).unwrap();
        db.duo_insert_phase("d1", NewPhase { id: "f2", kind: "fix", cycle: 1, attempt: 0, agent: "codex", model: "m", effort: None, instructions: &json!([]) }).unwrap();
        db.recover_duo().unwrap();
        let after = db.duo_get("d1").unwrap();
        assert_eq!(after.state, state::AWAITING_INTERVENTION);
        assert_eq!(after.resume.as_deref(), Some(state::STEP_FIX), "no vuelve a planificar");
        assert!(after.detail.unwrap().contains("Revisa los cambios"), "repetir exige revisar Git");
        assert_eq!(db.duo_phase("f2").unwrap().status, "interrupted");
        // Sin paso guardado (datos anteriores), se asume la fase con efectos, nunca la planificación.
        let (db, project, conv) = db_with_conversation();
        let run = create(&db, "d1", &project, &conv).unwrap();
        let run = db.duo_update(&run.id, run.revision, |r| r.set_state(state::PLANNING)).unwrap();
        db.duo_update(&run.id, run.revision, |r| r.set_state(state::PREPARING)).unwrap();
        db.recover_duo().unwrap();
        assert_eq!(db.duo_get("d1").unwrap().resume.as_deref(), Some(state::STEP_BUILD));
    }

    #[test]
    fn cancelando_al_cerrar_queda_cancelada() {
        let (db, project, conv) = db_with_conversation();
        let run = create(&db, "d1", &project, &conv).unwrap();
        let run = db.duo_update(&run.id, run.revision, |r| r.set_state(state::PLANNING)).unwrap();
        db.duo_update(&run.id, run.revision, |r| r.set_state(state::CANCELLING)).unwrap();
        db.recover_duo().unwrap();
        let after = db.duo_get("d1").unwrap();
        assert_eq!(after.state, state::CANCELLED);
        assert!(!db.duo_blocks(&conv));
    }

    #[test]
    fn borrar_la_conversacion_borra_sus_ejecuciones() {
        let (db, project, conv) = db_with_conversation();
        create(&db, "d1", &project, &conv).unwrap();
        db.duo_insert_phase("d1", NewPhase { id: "f1", kind: "plan", cycle: 0, attempt: 0, agent: "claude", model: "opus", effort: None, instructions: &json!([]) }).unwrap();
        db.delete_conversation(&conv).unwrap();
        assert!(db.duo_get("d1").is_err());
        assert!(db.duo_phase("f1").is_err());
    }
}
