-- Additive, per-environment migration. No default authority.
CREATE TABLE IF NOT EXISTS v5_market_policy (
 plan TEXT NOT NULL, chain INTEGER NOT NULL, serial INTEGER NOT NULL CHECK(serial>0),
 grant_id TEXT NOT NULL, document TEXT NOT NULL, end_ms INTEGER NOT NULL,
 revoked INTEGER NOT NULL CHECK(revoked IN (0,1)), PRIMARY KEY(plan,chain)
);
CREATE TABLE IF NOT EXISTS v5_probe (
 plan TEXT PRIMARY KEY, checked INTEGER NOT NULL
);
