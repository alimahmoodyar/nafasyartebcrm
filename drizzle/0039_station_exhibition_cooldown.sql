CREATE INDEX IF NOT EXISTS idx_inventory_operations_station_face_cooldown ON inventory_operations(
  json_extract(payload,'$.stationEvent.memberId'),
  json_extract(payload,'$.stationEvent.capturedAt')
) WHERE kind IN ('personnel_field_start','personnel_field_end');
