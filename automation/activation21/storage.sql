CREATE TABLE IF NOT EXISTS release21 (
 singleton INTEGER PRIMARY KEY CHECK (singleton=1), chain INTEGER NOT NULL CHECK(chain IN (99801,99901)),
 stopped INTEGER NOT NULL DEFAULT 1 CHECK(stopped IN (0,1)), emergency_stop INTEGER NOT NULL DEFAULT 0 CHECK(emergency_stop IN (0,1)),
 generation INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS controls (
 market TEXT PRIMARY KEY, stopped INTEGER NOT NULL DEFAULT 1, emergency_stop INTEGER NOT NULL DEFAULT 0,
 generation INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS activation_samples (
 chain INTEGER NOT NULL, slot INTEGER NOT NULL, completed INTEGER NOT NULL, body TEXT NOT NULL,
 PRIMARY KEY(chain,slot)
);
CREATE TABLE IF NOT EXISTS role_observations (
 chain INTEGER NOT NULL, role TEXT NOT NULL, height INTEGER NOT NULL, block_hash TEXT NOT NULL,
 confirmed_nonce TEXT NOT NULL, pending_nonce TEXT NOT NULL, balance TEXT NOT NULL,
 PRIMARY KEY(chain,role,height,block_hash)
);
CREATE TABLE IF NOT EXISTS activation_leases (
 chain INTEGER PRIMARY KEY, slot INTEGER NOT NULL, expire INTEGER NOT NULL, token TEXT NOT NULL
);
