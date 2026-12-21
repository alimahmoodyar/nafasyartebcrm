-- Metadata only. Signalling is transient and never part of support history.
CREATE TABLE support_presence(
 account TEXT PRIMARY KEY, label TEXT NOT NULL, roles TEXT NOT NULL,
 seen INTEGER NOT NULL, version TEXT, verified INTEGER
);
CREATE INDEX support_recent ON support_presence(seen DESC,account);
CREATE TABLE support_sessions(
 id TEXT PRIMARY KEY, member TEXT NOT NULL, member_name TEXT NOT NULL,
 helper TEXT, helper_name TEXT, reason TEXT NOT NULL, area TEXT NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('view','control')),
 state TEXT NOT NULL CHECK(state IN ('waiting','invited','joining','active','declined','ended','expired')),
 created INTEGER NOT NULL, invited INTEGER, accepted INTEGER, connected INTEGER, closed INTEGER,
 expires INTEGER NOT NULL, employee_key TEXT, manager_key TEXT, ended_by TEXT,
 host_ticket TEXT, viewer_ticket TEXT, host_until INTEGER, viewer_until INTEGER, pairing_secret TEXT
);
CREATE UNIQUE INDEX support_single_employee ON support_sessions(member) WHERE closed IS NULL;
CREATE UNIQUE INDEX support_single_manager ON support_sessions(helper) WHERE closed IS NULL;
CREATE INDEX support_queue ON support_sessions(state,created DESC);
CREATE INDEX support_timeout ON support_sessions(expires) WHERE closed IS NULL;
CREATE INDEX support_history ON support_sessions(member,created DESC);
CREATE INDEX support_history_admin ON support_sessions(created DESC);
CREATE TABLE support_signals(
 session TEXT PRIMARY KEY REFERENCES support_sessions(id) ON DELETE CASCADE,
 offer TEXT NOT NULL, answer TEXT, expires INTEGER NOT NULL
);
CREATE INDEX support_signals_ttl ON support_signals(expires);
CREATE TRIGGER support_close_signal AFTER UPDATE OF closed ON support_sessions
WHEN NEW.closed IS NOT NULL BEGIN
 DELETE FROM support_signals WHERE session=NEW.id;
END;
