CREATE TABLE IF NOT EXISTS board_station_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT CHECK(id BETWEEN 1 AND 99999),
  body TEXT NOT NULL UNIQUE REFERENCES serial_reservations(serial),
  firmware_id TEXT NOT NULL REFERENCES firmware_files(version_id),
  file_hash TEXT NOT NULL,
  operator TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  ticket_hash TEXT NOT NULL UNIQUE,
  uid TEXT UNIQUE,
  code TEXT UNIQUE,
  recorded_at INTEGER,
  failure TEXT,
  CHECK(uid IS NULL OR length(uid)=24),
  CHECK(code IS NULL OR (uid IS NOT NULL AND length(code)=10 AND recorded_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS board_station_policy (
 product_id TEXT PRIMARY KEY REFERENCES records(id),
 firmware_id TEXT NOT NULL REFERENCES firmware_files(version_id),
 file_hash TEXT NOT NULL,
 revision INTEGER NOT NULL,
 approved_by TEXT NOT NULL,
 approved_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS board_station_time ON board_station_jobs(issued_at DESC);
CREATE INDEX IF NOT EXISTS board_station_code ON board_station_jobs(code);
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_jobs_insert BEFORE INSERT ON board_station_jobs WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_jobs_update BEFORE UPDATE ON board_station_jobs WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_jobs_delete BEFORE DELETE ON board_station_jobs WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_policy_insert BEFORE INSERT ON board_station_policy WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_policy_update BEFORE UPDATE ON board_station_policy WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_policy_delete BEFORE DELETE ON board_station_policy WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
