DROP TRIGGER line_values;
--> statement-breakpoint
CREATE TRIGGER line_values BEFORE INSERT ON accounting_lines
WHEN COALESCE((SELECT internal FROM reset_control WHERE id=1),0)=0 AND (NEW.debit='' OR NEW.credit='' OR NEW.debit GLOB '*[^0-9]*' OR NEW.credit GLOB '*[^0-9]*' OR length(NEW.debit)>18 OR length(NEW.credit)>18 OR (CAST(NEW.debit AS INTEGER)=0)=(CAST(NEW.credit AS INTEGER)=0) OR NOT json_valid(NEW.details) OR json_type(NEW.details)!='array' OR json_array_length(NEW.details) NOT BETWEEN 3 AND 5 OR EXISTS(SELECT 1 FROM json_each(NEW.details) entry
 WHERE entry.type<>'null' AND (entry.type<>'text' OR NOT EXISTS(
  SELECT 1 FROM accounting_accounts a
  WHERE a.id=NEW.account_id AND json_extract(a.details,'$['||entry.key||'].kind') IS NOT NULL)))
 OR EXISTS(SELECT 1 FROM accounting_accounts a,json_each(a.details) d WHERE a.id=NEW.account_id AND ((json_extract(d.value,'$.required')=1 AND json_extract(NEW.details,'$['||d.key||']') IS NULL) OR (json_extract(NEW.details,'$['||d.key||']') IS NOT NULL AND (json_extract(d.value,'$.kind') IS NULL OR json_type(NEW.details,'$['||d.key||']')!='text')))) OR NOT EXISTS(SELECT 1 FROM accounting_accounts WHERE id=NEW.account_id AND active=1 AND level='subsidiary'))
BEGIN SELECT RAISE(ABORT,'INVALID_ACCOUNTING_LINE'); END;
--> statement-breakpoint
DROP TRIGGER line_values_update;
--> statement-breakpoint
CREATE TRIGGER line_values_update BEFORE UPDATE ON accounting_lines
WHEN COALESCE((SELECT internal FROM reset_control WHERE id=1),0)=0 AND (NEW.debit='' OR NEW.credit='' OR NEW.debit GLOB '*[^0-9]*' OR NEW.credit GLOB '*[^0-9]*' OR length(NEW.debit)>18 OR length(NEW.credit)>18 OR (CAST(NEW.debit AS INTEGER)=0)=(CAST(NEW.credit AS INTEGER)=0) OR NOT json_valid(NEW.details) OR json_type(NEW.details)!='array' OR json_array_length(NEW.details) NOT BETWEEN 3 AND 5 OR EXISTS(SELECT 1 FROM json_each(NEW.details) entry
 WHERE entry.type<>'null' AND (entry.type<>'text' OR NOT EXISTS(
  SELECT 1 FROM accounting_accounts a
  WHERE a.id=NEW.account_id AND json_extract(a.details,'$['||entry.key||'].kind') IS NOT NULL)))
 OR EXISTS(SELECT 1 FROM accounting_accounts a,json_each(a.details) d WHERE a.id=NEW.account_id AND ((json_extract(d.value,'$.required')=1 AND json_extract(NEW.details,'$['||d.key||']') IS NULL) OR (json_extract(NEW.details,'$['||d.key||']') IS NOT NULL AND (json_extract(d.value,'$.kind') IS NULL OR json_type(NEW.details,'$['||d.key||']')!='text')))) OR NOT EXISTS(SELECT 1 FROM accounting_accounts WHERE id=NEW.account_id AND active=1 AND level='subsidiary'))
BEGIN SELECT RAISE(ABORT,'INVALID_ACCOUNTING_LINE'); END;
