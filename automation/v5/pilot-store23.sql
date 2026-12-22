-- Opt-in only for an independently authorized paused proof. Never run by preview or dry signers.
CREATE TABLE IF NOT EXISTS v5_grant (
 plan TEXT NOT NULL, chain INTEGER NOT NULL, role TEXT NOT NULL, grant_id TEXT NOT NULL,
 begin_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, generation INTEGER NOT NULL,
 finalized_hash TEXT NOT NULL, finalized_number TEXT NOT NULL,
 stopped INTEGER NOT NULL DEFAULT 1 CHECK(stopped IN (0,1)),
 emergency_stop INTEGER NOT NULL DEFAULT 1 CHECK(emergency_stop IN (0,1)),
 CHECK(end_ms > begin_ms AND end_ms-begin_ms <= 300000),
 PRIMARY KEY(plan,chain,role)
);
CREATE TABLE IF NOT EXISTS v5_used (
 scope TEXT PRIMARY KEY, grant_id TEXT NOT NULL, digest TEXT NOT NULL,
 reserved_at INTEGER NOT NULL, UNIQUE(grant_id,scope)
);
