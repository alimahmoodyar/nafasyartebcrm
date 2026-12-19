-- The internal job id no longer allocates the public device number.
CREATE TABLE board_station_jobs_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
  protocol TEXT NOT NULL DEFAULT 'HN-SWD-1' CHECK(protocol IN ('HN-SWD-1','HN-SWD-2')),
  activation_key TEXT UNIQUE,
  CHECK(activation_key IS NULL OR (protocol='HN-SWD-2' AND code IS NOT NULL AND length(activation_key)=32)),
  CHECK(uid IS NULL OR length(uid)=24),
  CHECK(code IS NULL OR (uid IS NOT NULL AND length(code)=10 AND recorded_at IS NOT NULL))
);

INSERT INTO board_station_jobs_v2(id,body,firmware_id,file_hash,operator,issued_at,expires,ticket_hash,uid,code,recorded_at,failure)
 SELECT id,body,firmware_id,file_hash,operator,issued_at,expires,ticket_hash,uid,code,recorded_at,failure FROM board_station_jobs;
DROP TABLE board_station_jobs;
ALTER TABLE board_station_jobs_v2 RENAME TO board_station_jobs;
CREATE INDEX serial_six_high ON serial_reservations(serial) WHERE serial GLOB '[0-9][0-9][0-9][0-9][0-9][0-9]';
CREATE INDEX IF NOT EXISTS board_station_time ON board_station_jobs(issued_at DESC);
CREATE INDEX IF NOT EXISTS board_station_code ON board_station_jobs(code);
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_jobs_insert BEFORE INSERT ON board_station_jobs WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_jobs_update BEFORE UPDATE ON board_station_jobs WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_jobs_delete BEFORE DELETE ON board_station_jobs WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
