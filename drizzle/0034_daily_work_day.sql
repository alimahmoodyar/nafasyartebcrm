CREATE INDEX IF NOT EXISTS idx_access_audit_at ON access_audit(at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_inventory_operations_actor_created_kind ON inventory_operations(actor,created,kind);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_inventory_operations_created ON inventory_operations(created);
