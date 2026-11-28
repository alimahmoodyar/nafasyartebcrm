CREATE TABLE flow_slots_v2 (
 location text NOT NULL,
 batch_id text NOT NULL REFERENCES records(id),
 quantity integer NOT NULL CHECK(quantity >= 0),
 note text NOT NULL DEFAULT '',
 PRIMARY KEY(location,batch_id)
);
--> statement-breakpoint
INSERT INTO flow_slots_v2(location,batch_id,quantity) SELECT location,batch_id,quantity FROM flow_slots;
--> statement-breakpoint
DROP TABLE flow_slots;
--> statement-breakpoint
ALTER TABLE flow_slots_v2 RENAME TO flow_slots;
--> statement-breakpoint
CREATE INDEX idx_flow_slots_batch ON flow_slots(batch_id);
--> statement-breakpoint
CREATE UNIQUE INDEX idx_flow_slots_shelf_location ON flow_slots(location) WHERE quantity>0 AND
 substr(location,instr(location,'|')+1) NOT GLOB 'F-01-0[1-9]' AND
 substr(location,instr(location,'|')+1) NOT GLOB 'F-01-1[0-9]' AND
 substr(location,instr(location,'|')+1) NOT GLOB 'F-01-2[0-4]';
--> statement-breakpoint
CREATE TABLE training_flow_slots_v2 (
 location text NOT NULL,
 batch_id text NOT NULL REFERENCES training_records(id),
 quantity integer NOT NULL CHECK(quantity >= 0),
 note text NOT NULL DEFAULT '',
 PRIMARY KEY(location,batch_id)
);
--> statement-breakpoint
INSERT INTO training_flow_slots_v2(location,batch_id,quantity) SELECT location,batch_id,quantity FROM training_flow_slots;
--> statement-breakpoint
DROP TABLE training_flow_slots;
--> statement-breakpoint
ALTER TABLE training_flow_slots_v2 RENAME TO training_flow_slots;
--> statement-breakpoint
CREATE INDEX idx_training_flow_slots_batch ON training_flow_slots(batch_id);
--> statement-breakpoint
CREATE UNIQUE INDEX idx_training_flow_slots_shelf_location ON training_flow_slots(location) WHERE quantity>0 AND
 substr(location,instr(location,'|')+1) NOT GLOB 'F-01-0[1-9]' AND
 substr(location,instr(location,'|')+1) NOT GLOB 'F-01-1[0-9]' AND
 substr(location,instr(location,'|')+1) NOT GLOB 'F-01-2[0-4]';
--> statement-breakpoint
CREATE TRIGGER reset_freeze_flow_slots_insert BEFORE INSERT ON flow_slots WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
--> statement-breakpoint
CREATE TRIGGER reset_freeze_flow_slots_update BEFORE UPDATE ON flow_slots WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
--> statement-breakpoint
CREATE TRIGGER reset_freeze_flow_slots_delete BEFORE DELETE ON flow_slots WHEN EXISTS(SELECT 1 FROM reset_control WHERE id=1 AND phase='maintenance' AND internal=0) BEGIN SELECT RAISE(ABORT,'RESET_MAINTENANCE'); END;
--> statement-breakpoint
CREATE TRIGGER unresolved_count_location_lock BEFORE UPDATE OF quantity,batch_id ON flow_slots
WHEN COALESCE((SELECT internal FROM reset_control WHERE id=1),0)<>1 AND NEW.quantity<OLD.quantity
AND EXISTS (
 SELECT 1 FROM flow_entities c,json_each(c.data,'$.items') i
 WHERE c.type='inventory_count' AND json_extract(c.data,'$.state')='review'
 AND json_extract(i.value,'$.location')=OLD.location
 AND json_extract(i.value,'$.itemId')=OLD.batch_id
 AND CAST(json_extract(i.value,'$.expected') AS INTEGER)>CAST(json_extract(i.value,'$.actual') AS INTEGER)
 AND NEW.quantity<CAST(json_extract(i.value,'$.expected') AS INTEGER)-CAST(json_extract(i.value,'$.actual') AS INTEGER)
)
BEGIN SELECT RAISE(ABORT,'UNRESOLVED_LOCATION_SHORTAGE'); END;
--> statement-breakpoint
CREATE TRIGGER unresolved_count_location_delete_lock BEFORE DELETE ON flow_slots
WHEN COALESCE((SELECT internal FROM reset_control WHERE id=1),0)<>1 AND EXISTS (
 SELECT 1 FROM flow_entities c,json_each(c.data,'$.items') i
 WHERE c.type='inventory_count' AND json_extract(c.data,'$.state')='review'
 AND json_extract(i.value,'$.location')=OLD.location
 AND json_extract(i.value,'$.itemId')=OLD.batch_id
 AND CAST(json_extract(i.value,'$.expected') AS INTEGER)>CAST(json_extract(i.value,'$.actual') AS INTEGER)
)
BEGIN SELECT RAISE(ABORT,'UNRESOLVED_LOCATION_SHORTAGE'); END;
