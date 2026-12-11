-- Structured utility bills carry the subscription and location when no party was supplied.
-- Keep the optional party slot so existing bill and rent details remain readable.
UPDATE accounting_accounts
SET details = json_set(details, '$[0].required', json('false')),
    revision = revision + 1
WHERE id IN ('account:1204', 'account:2401')
  AND json_extract(details, '$[0].kind') = 'party'
  AND json_extract(details, '$[0].required') = 1;
