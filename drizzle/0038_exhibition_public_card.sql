-- Existing published events get a separate printable card without rotating booth staff cards.
UPDATE flow_entities
SET data=json_set(data,'$.eventCardToken',
  lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) ||
        '-8' || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6)))),
    revision=revision+1
WHERE type='booth_event' AND json_extract(data,'$.publicSettings.enabled')=1
  AND json_extract(data,'$.eventCardToken') IS NULL;
