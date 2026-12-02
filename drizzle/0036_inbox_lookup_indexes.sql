CREATE INDEX IF NOT EXISTS idx_flow_message_thread ON flow_entities(type,json_extract(data,'$.thread'),created DESC,id DESC) WHERE type='inbox_message';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_flow_file_thread ON flow_entities(type,json_extract(data,'$.thread'),created DESC,id DESC) WHERE type='inbox_file';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_flow_inbox_sender ON flow_entities(type,json_extract(data,'$.sender')) WHERE type='inbox_thread';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_flow_inbox_recipient ON flow_entities(type,json_extract(data,'$.recipientId')) WHERE type='inbox_thread';
