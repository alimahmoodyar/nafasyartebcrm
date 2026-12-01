CREATE TABLE IF NOT EXISTS attendance_faces (
 member_id TEXT PRIMARY KEY NOT NULL,
 vectors TEXT NOT NULL,
 revision INTEGER NOT NULL,
 created TEXT NOT NULL,
 updated TEXT NOT NULL,
 recorded_by TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS training_attendance_faces (
 member_id TEXT PRIMARY KEY NOT NULL,
 vectors TEXT NOT NULL,
 revision INTEGER NOT NULL,
 created TEXT NOT NULL,
 updated TEXT NOT NULL,
 recorded_by TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER reset_freeze_attendance_faces_insert BEFORE INSERT ON attendance_faces WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
--> statement-breakpoint
CREATE TRIGGER reset_freeze_attendance_faces_update BEFORE UPDATE ON attendance_faces WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
--> statement-breakpoint
CREATE TRIGGER reset_freeze_attendance_faces_delete BEFORE DELETE ON attendance_faces WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
