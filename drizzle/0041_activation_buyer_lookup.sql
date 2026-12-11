CREATE INDEX IF NOT EXISTS idx_activation_profile_serial ON flow_entities(json_extract(data,'$.serial')) WHERE type='phone_activation_device';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_activation_profile_mobile ON flow_entities(json_extract(data,'$.customer.mobile')) WHERE type='phone_activation_device';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_activation_profile_national_id ON flow_entities(json_extract(data,'$.customer.nationalId')) WHERE type='phone_activation_device';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_legacy_activation_mobile ON flow_entities(json_extract(data,'$.event.details.mobile')) WHERE type='legacy_activation_event';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_legacy_activation_national_id ON flow_entities(json_extract(data,'$.event.details.nationalId')) WHERE type='legacy_activation_event';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_legacy_code_mobile ON flow_entities(json_extract(data,'$.customer.mobile')) WHERE type='phone_activation_event' AND json_extract(data,'$.legacyCodeOnly')=1;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_legacy_code_national_id ON flow_entities(json_extract(data,'$.customer.nationalId')) WHERE type='phone_activation_event' AND json_extract(data,'$.legacyCodeOnly')=1;
