-- Additive indexes and checkpoints only. Keep activation_samples untouched.
CREATE TABLE IF NOT EXISTS v5_final236(
 chain INTEGER NOT NULL,slot INTEGER NOT NULL,hash TEXT NOT NULL,
 final_height INTEGER NOT NULL,final_hash TEXT NOT NULL,
 PRIMARY KEY(chain,slot,hash)
);
CREATE TABLE IF NOT EXISTS v5_proof_metrics236(
 chain INTEGER NOT NULL,stamp INTEGER NOT NULL,ok INTEGER NOT NULL,ms INTEGER NOT NULL,reason TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS proof_time236 ON v5_proof_metrics236(chain,stamp);
CREATE TABLE IF NOT EXISTS v5_capital236(
 scope TEXT PRIMARY KEY, ref TEXT NOT NULL UNIQUE, amount TEXT NOT NULL, stamp INTEGER NOT NULL, state TEXT NOT NULL, receipt TEXT
);
CREATE TABLE IF NOT EXISTS v5_events236(
 chain INTEGER NOT NULL, plan TEXT NOT NULL, height INTEGER NOT NULL, hash TEXT NOT NULL,
 tx TEXT NOT NULL, idx INTEGER NOT NULL,kind TEXT NOT NULL,body TEXT NOT NULL,
 PRIMARY KEY(chain,plan,height,hash,tx,idx)
);
CREATE TABLE IF NOT EXISTS v5_cursor236(chain INTEGER NOT NULL,plan TEXT NOT NULL,height INTEGER NOT NULL,hash TEXT NOT NULL,PRIMARY KEY(chain,plan));
