CREATE TABLE IF NOT EXISTS board_station_agents (
 fingerprint TEXT PRIMARY KEY, approved_by TEXT NOT NULL, approved_at INTEGER NOT NULL
);
ALTER TABLE board_station_policy ADD COLUMN protocol TEXT NOT NULL DEFAULT 'HN-SWD-1';
ALTER TABLE board_station_jobs ADD COLUMN station_key TEXT;
ALTER TABLE board_station_jobs ADD COLUMN delivered_at INTEGER;
ALTER TABLE board_station_lab ADD COLUMN station_key TEXT;
ALTER TABLE board_station_lab ADD COLUMN delivered_at INTEGER;
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_agents_insert BEFORE INSERT ON board_station_agents WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_agents_update BEFORE UPDATE ON board_station_agents WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
CREATE TRIGGER IF NOT EXISTS reset_freeze_board_station_agents_delete BEFORE DELETE ON board_station_agents WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
