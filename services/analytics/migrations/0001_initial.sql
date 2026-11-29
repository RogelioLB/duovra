-- D1 dedicado exclusivamente a Analytics; no comparte datos con reportes.
PRAGMA foreign_keys = ON;
CREATE TABLE telemetry_batches (
  batch_id TEXT PRIMARY KEY NOT NULL,
  installation_id TEXT NOT NULL,
  version TEXT NOT NULL,
  received_day TEXT NOT NULL,
  last_event_day TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  receipt_nonce TEXT NOT NULL
);
CREATE INDEX telemetry_batches_received ON telemetry_batches(received_day);
CREATE INDEX telemetry_batches_last_event ON telemetry_batches(last_event_day);
-- Presupuesto global de aceptación por día UTC, independiente de los PoP.
CREATE TABLE telemetry_budget (
  day TEXT PRIMARY KEY NOT NULL,
  events INTEGER NOT NULL CHECK(typeof(events) = 'integer' AND events BETWEEN 0 AND 5000),
  batches INTEGER NOT NULL DEFAULT 0 CHECK(typeof(batches) = 'integer' AND batches BETWEEN 0 AND 1000)
);
CREATE TABLE telemetry_events (
  batch_id TEXT NOT NULL REFERENCES telemetry_batches(batch_id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  hour INTEGER NOT NULL CHECK(typeof(hour) = 'integer' AND hour BETWEEN 0 AND 23),
  metric TEXT NOT NULL,
  category TEXT NOT NULL,
  value INTEGER NOT NULL CHECK(value >= 0),
  samples INTEGER CHECK(samples > 0),
  counts TEXT CHECK(counts IS NULL OR (json_valid(counts) AND json_type(counts) = 'array' AND json_array_length(counts) = 9)),
  CHECK((metric IN ('startup_ms', 'ram_mib', 'cpu_percent') AND counts IS NOT NULL AND samples IS NOT NULL)
    OR (metric = 'session_seconds' AND counts IS NULL AND samples IS NOT NULL)
    OR (metric NOT IN ('startup_ms', 'ram_mib', 'cpu_percent', 'session_seconds') AND counts IS NULL AND samples IS NULL)),
  PRIMARY KEY(batch_id, day, hour, metric, category)
);
CREATE INDEX telemetry_events_day ON telemetry_events(day, hour);
