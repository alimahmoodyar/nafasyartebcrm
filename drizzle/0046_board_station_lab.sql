-- No production reservation, activation link or serial counter for test boards.
CREATE TABLE board_station_lab (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 body TEXT NOT NULL UNIQUE CHECK(body GLOB '99[0-9][0-9][0-9][0-9]'),
 product_id TEXT NOT NULL,
 model TEXT NOT NULL,
 version TEXT NOT NULL,
 firmware_id TEXT NOT NULL REFERENCES firmware_files(version_id),
 file_hash TEXT NOT NULL,
 operator TEXT NOT NULL,
 issued_at INTEGER NOT NULL,
 expires INTEGER NOT NULL,
 ticket_hash TEXT NOT NULL UNIQUE,
 uid TEXT UNIQUE CHECK(uid IS NULL OR length(uid)=24),
 code TEXT UNIQUE,
 recorded_at INTEGER,
 failure TEXT,
 CHECK ((code IS NULL AND recorded_at IS NULL) OR
  (code IS NOT NULL AND uid IS NOT NULL AND length(code)=10 AND recorded_at IS NOT NULL AND failure IS NULL))
);
CREATE INDEX board_lab_history ON board_station_lab(operator,id DESC);
CREATE TRIGGER protect_lab_serial BEFORE INSERT ON serial_reservations WHEN EXISTS(SELECT 1 FROM board_station_lab WHERE body=NEW.serial) BEGIN SELECT RAISE(ABORT,'LAB_SERIAL_CONFLICT'); END;
CREATE TRIGGER reset_freeze_board_station_lab_insert BEFORE INSERT ON board_station_lab WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER reset_freeze_board_station_lab_update BEFORE UPDATE ON board_station_lab WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER reset_freeze_board_station_lab_delete BEFORE DELETE ON board_station_lab WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
