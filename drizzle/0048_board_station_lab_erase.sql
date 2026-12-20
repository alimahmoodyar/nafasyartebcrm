-- Keep every trial and receipt. Only a new lab order sealed for a full
-- erase of this exact chip may bind a UID already present in lab history.
-- Apply after 0047 in the migration runner's transaction.
CREATE TABLE board_station_lab_v2 (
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
 uid TEXT CHECK(uid IS NULL OR length(uid)=24),
 code TEXT UNIQUE,
 recorded_at INTEGER,
 failure TEXT,
 station_key TEXT,
 delivered_at INTEGER,
 erase_uid TEXT CHECK(erase_uid IS NULL OR (length(erase_uid)=24 AND (uid IS NULL OR uid=erase_uid))),
 CHECK ((code IS NULL AND recorded_at IS NULL) OR
  (code IS NOT NULL AND uid IS NOT NULL AND length(code)=10 AND recorded_at IS NOT NULL AND failure IS NULL))
);
INSERT INTO board_station_lab_v2(id,body,product_id,model,version,firmware_id,file_hash,operator,issued_at,expires,ticket_hash,uid,code,recorded_at,failure,station_key,delivered_at)
 SELECT id,body,product_id,model,version,firmware_id,file_hash,operator,issued_at,expires,ticket_hash,uid,code,recorded_at,failure,station_key,delivered_at FROM board_station_lab;
DROP TRIGGER protect_lab_serial;
DROP TABLE board_station_lab;
ALTER TABLE board_station_lab_v2 RENAME TO board_station_lab;
CREATE INDEX board_lab_chip ON board_station_lab(uid);
CREATE TRIGGER board_lab_keep_once BEFORE UPDATE OF uid ON board_station_lab
 WHEN NEW.uid IS NOT NULL AND NEW.erase_uid IS NULL AND EXISTS(
  SELECT 1 FROM board_station_lab WHERE uid=NEW.uid AND id<>NEW.id
 ) BEGIN SELECT RAISE(IGNORE); END;
CREATE INDEX board_lab_history ON board_station_lab(operator,id DESC);
CREATE TRIGGER protect_lab_serial BEFORE INSERT ON serial_reservations WHEN EXISTS(SELECT 1 FROM board_station_lab WHERE body=NEW.serial) BEGIN SELECT RAISE(ABORT,'LAB_SERIAL_CONFLICT'); END;
CREATE TRIGGER reset_freeze_board_station_lab_insert BEFORE INSERT ON board_station_lab WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER reset_freeze_board_station_lab_update BEFORE UPDATE ON board_station_lab WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER reset_freeze_board_station_lab_delete BEFORE DELETE ON board_station_lab WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
