-- Duovra Analytics v2: anonimización desde el origen. Sustituye el esquema v1, que guardaba el
-- identificador de instalación de cada lote y sus filas individuales. La base estaba vacía y la
-- recepción cerrada cuando se preparó esta migración (comprobado antes de aplicarla).
-- No hay conversión de datos: el formato v1 deja de ser admisible.
DROP TABLE IF EXISTS telemetry_events;
DROP TABLE IF EXISTS telemetry_batches;
-- Recibos de deduplicación: solo el UUID aleatorio del lote, el hash de su contenido y el día UTC de
-- recepción. No guardan el contenido ni ningún dato del emisor y se purgan a los 10 días.
CREATE TABLE analytics_receipts (
  batch_id TEXT PRIMARY KEY NOT NULL,
  payload_hash TEXT NOT NULL,
  received_day TEXT NOT NULL,
  receipt_nonce TEXT NOT NULL
);
CREATE INDEX analytics_receipts_received ON analytics_receipts(received_day);
-- Totales diarios agregados en el momento de la recepción: las contribuciones de distintos lotes se
-- suman en la misma fila y no se puede reconstruir qué aportó cada lote. `reports` cuenta los lotes
-- que contribuyeron a la fila (umbral mínimo de publicación en el panel). Las medidas solo tienen
-- histograma (c0..c8) y `value` = 0. La categoría (`scope`) separa lo automático de lo opcional.
CREATE TABLE analytics_totals (
  day TEXT NOT NULL,
  version TEXT NOT NULL,
  scope TEXT NOT NULL CHECK(scope IN ('automatic', 'optional')),
  metric TEXT NOT NULL,
  category TEXT NOT NULL,
  value INTEGER NOT NULL DEFAULT 0 CHECK(typeof(value) = 'integer' AND value >= 0),
  reports INTEGER NOT NULL CHECK(typeof(reports) = 'integer' AND reports >= 1),
  c0 INTEGER NOT NULL DEFAULT 0, c1 INTEGER NOT NULL DEFAULT 0, c2 INTEGER NOT NULL DEFAULT 0,
  c3 INTEGER NOT NULL DEFAULT 0, c4 INTEGER NOT NULL DEFAULT 0, c5 INTEGER NOT NULL DEFAULT 0,
  c6 INTEGER NOT NULL DEFAULT 0, c7 INTEGER NOT NULL DEFAULT 0, c8 INTEGER NOT NULL DEFAULT 0,
  CHECK((metric IN ('session_seconds', 'startup_ms', 'ram_mib', 'cpu_percent') AND value = 0)
    OR (metric NOT IN ('session_seconds', 'startup_ms', 'ram_mib', 'cpu_percent') AND c0+c1+c2+c3+c4+c5+c6+c7+c8 = 0)),
  PRIMARY KEY(day, version, scope, metric, category)
);
CREATE INDEX analytics_totals_metric ON analytics_totals(metric, category, day);
