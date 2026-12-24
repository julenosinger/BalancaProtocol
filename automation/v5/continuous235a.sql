-- No default authority. One audited release per network and immutable V5 plan.
-- An explicit stop survives deployment, restarts and the passage of time.
CREATE TABLE IF NOT EXISTS v5_public_service (
 plan TEXT NOT NULL, chain INTEGER NOT NULL, checkpoint TEXT NOT NULL,
 safety_epoch INTEGER NOT NULL CHECK(safety_epoch>0),
 serial INTEGER NOT NULL CHECK(serial>0), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 PRIMARY KEY(plan,chain)
);
CREATE INDEX IF NOT EXISTS v5_round_expiry ON v5_round(deadline);
CREATE INDEX IF NOT EXISTS v5_reading_expiry ON v5_reading(expires);
CREATE INDEX IF NOT EXISTS v5_lease_expiry ON v5_lease(deadline);
