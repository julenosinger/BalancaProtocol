-- Additive migration. A digest is public, a signature is never stored here.
CREATE TABLE IF NOT EXISTS v5_lease (
 scope TEXT PRIMARY KEY, grant_id TEXT NOT NULL, generation INTEGER NOT NULL,
 digest TEXT NOT NULL, evidence TEXT NOT NULL, deadline INTEGER NOT NULL,
 reserved_at INTEGER NOT NULL, CHECK(deadline > reserved_at)
);
-- Additional limits for a permitted operation. A grant has one exact sequence.
CREATE TABLE IF NOT EXISTS v5_policy (
 plan TEXT NOT NULL, chain INTEGER NOT NULL, role TEXT NOT NULL, grant_id TEXT NOT NULL,
 purpose TEXT NOT NULL CHECK(purpose IN ('SWAP_ATOMIC','RECONCILE_ATOMIC','HEDGE_IOC')),
 trader TEXT NOT NULL, buy INTEGER NOT NULL CHECK(buy IN (0,1)), size TEXT NOT NULL,
 max_in TEXT NOT NULL, min_out TEXT NOT NULL, nonce TEXT NOT NULL,
 sequence TEXT NOT NULL, revision TEXT NOT NULL, signature TEXT NOT NULL,
 PRIMARY KEY(plan,chain,role,grant_id)
);
CREATE TABLE IF NOT EXISTS v5_execution (
 scope TEXT PRIMARY KEY, intent TEXT NOT NULL UNIQUE, phase TEXT NOT NULL,
 reference TEXT, filled TEXT NOT NULL DEFAULT '0', stamp INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS v5_round (
 scope TEXT PRIMARY KEY, challenge TEXT NOT NULL, digest TEXT NOT NULL, deadline INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS v5_hedge_origin (
 id TEXT PRIMARY KEY,scope TEXT NOT NULL,position TEXT NOT NULL,exposure TEXT NOT NULL,
 delta TEXT NOT NULL,nonce TEXT NOT NULL,trader TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS v5_reading (
 scope TEXT PRIMARY KEY, evidence TEXT NOT NULL, expires INTEGER NOT NULL
);
