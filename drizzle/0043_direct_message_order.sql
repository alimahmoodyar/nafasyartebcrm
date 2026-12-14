CREATE INDEX IF NOT EXISTS idx_flow_direct_message_order ON flow_entities(type,json_extract(data,'$.thread'),json_extract(data,'$.sentRevision') DESC,created DESC,id DESC) WHERE type='inbox_message';
