CREATE INDEX IF NOT EXISTS idx_legacy_activation_device_set_serial ON flow_entities(json_extract(data,'$.event.deviceSetSerial')) WHERE type='legacy_activation_event';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_legacy_activation_set_serial ON flow_entities(json_extract(data,'$.event.setSerial')) WHERE type='legacy_activation_event';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_legacy_activation_serial ON flow_entities(json_extract(data,'$.event.serial')) WHERE type='legacy_activation_event';
