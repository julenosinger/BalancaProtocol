-- Apply only to a reviewed isolated release. No grants or active controls installed.
CREATE TABLE IF NOT EXISTS oracle_grants (
 market TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, generation INTEGER NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1))
);
CREATE TABLE IF NOT EXISTS oracle_attempts (
 id TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('reporter','verifier')), market TEXT NOT NULL,
 signer TEXT NOT NULL, nonce TEXT NOT NULL, day INTEGER NOT NULL, tx TEXT NOT NULL UNIQUE,
 calldata_hash TEXT NOT NULL, cost TEXT NOT NULL, state TEXT NOT NULL,
 PRIMARY KEY(id,role), UNIQUE(signer,nonce), UNIQUE(signer,day)
);
CREATE UNIQUE INDEX IF NOT EXISTS oracle_open ON oracle_attempts(signer) WHERE state!='FINALIZED';
