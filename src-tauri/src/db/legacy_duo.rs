//! Tablas heredadas de Duo Mode (1.0.13–1.0.19).
//!
//! Duo Mode se retiró en 1.0.20. `duo_runs` y `duo_phases` se siguen creando (`IF NOT EXISTS`) para que
//! el esquema v2 sea idéntico entre versiones: una base creada por 1.0.20 abre en 1.0.19 y viceversa,
//! sin migraciones ni cambios de `SCHEMA_VERSION`. Ningún código las lee ni las escribe; los mensajes
//! de fases antiguas siguen en `messages` y se muestran como mensajes normales.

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

#[cfg(test)]
mod tests {
    use super::super::Db;

    /// Una conversación con una ejecución Duo heredada activa abre y acepta turnos normales.
    #[test]
    fn conversacion_con_duo_heredado_abre_con_normalidad() {
        let db = Db::open_memory().unwrap();
        let project = db.create_project("p", "P", "C:/tmp/p").unwrap();
        let conv = db.create_conversation("c", &project.id, None).unwrap();
        db.conn.lock().execute(
            "INSERT INTO duo_runs (id, conversation_id, project_id, root, modality, state, active, request, created_at, updated_at)
             VALUES ('d1', ?1, ?2, 'C:/tmp/p', 'verified', 'building', 1, 'x', 0, 0)",
            rusqlite::params![conv.id, project.id],
        ).unwrap();
        assert!(db.get_conversation(&conv.id).is_ok());
        assert!(db.list_messages(&conv.id).unwrap().is_empty());
        assert_eq!(db.queue(&conv.id).unwrap().entries.len(), 0);
        let version: i64 = db.conn.lock().pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(version, super::super::SCHEMA_VERSION);
        assert_eq!(super::super::SCHEMA_VERSION, 2);
    }
}
