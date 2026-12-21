-- Future one-shot release only. D1 batch migration. Keep the previous controls for rollback.
-- Rehearse first. Do not run while another grant or a transaction is outstanding.
ALTER TABLE controls RENAME TO controls_readonly_v1;
CREATE TABLE controls (
 market TEXT PRIMARY KEY, stopped INTEGER NOT NULL DEFAULT 1 CHECK(stopped IN (0,1)),
 emergency_stop INTEGER NOT NULL DEFAULT 0 CHECK(emergency_stop IN (0,1)),
 generation INTEGER NOT NULL CHECK(generation>0), grant_id TEXT,
 CHECK(stopped=1 OR (length(grant_id)=66 AND grant_id IS NOT NULL))
);
INSERT INTO controls(market,stopped,emergency_stop,generation)
 SELECT market,stopped,emergency_stop,generation FROM controls_readonly_v1;
CREATE TABLE pair_attempts (
 market TEXT NOT NULL, sequence TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('witness','reconciler')),
 signer TEXT NOT NULL, grant_id TEXT NOT NULL, nonce TEXT NOT NULL, calldata_hash TEXT NOT NULL,
 tx TEXT UNIQUE, cost TEXT NOT NULL, until_at INTEGER NOT NULL, day INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('RESERVED','RECOVERY_REQUIRED','FINALIZED')),
 PRIMARY KEY(market,sequence,role), UNIQUE(grant_id,role), UNIQUE(signer,nonce), UNIQUE(signer,day)
);
CREATE TABLE pair_audit (
 grant_id TEXT NOT NULL, at_ms INTEGER NOT NULL, state TEXT NOT NULL, details TEXT NOT NULL CHECK(json_valid(details)),
 PRIMARY KEY(grant_id,at_ms,state)
);
