-- Only balanca-automation-testnet-db. No auth cookies, wallet data or signed payloads.
CREATE TABLE IF NOT EXISTS controls (
  market TEXT PRIMARY KEY,
  stopped INTEGER NOT NULL DEFAULT 1 CHECK(stopped=1),
  emergency_stop INTEGER NOT NULL DEFAULT 0 CHECK(emergency_stop IN (0,1)),
  generation INTEGER NOT NULL CHECK(generation>=0)
);
INSERT OR IGNORE INTO controls (market,stopped,generation)
VALUES ('0x8ecd3371971a7af7af47b6af5ee3876c9cfe238155b094a6a0b7f9fd3e731067',1,1);
CREATE TABLE IF NOT EXISTS cycles (
  market TEXT NOT NULL, slot INTEGER NOT NULL, finished INTEGER NOT NULL,
  status TEXT NOT NULL, details TEXT NOT NULL CHECK(json_valid(details)),
  PRIMARY KEY(market,slot)
);
CREATE INDEX IF NOT EXISTS cycles_status ON cycles(market,status,slot DESC);
CREATE TABLE IF NOT EXISTS checkpoints (
  market TEXT NOT NULL, tx TEXT NOT NULL, block_hash TEXT NOT NULL,
  finality TEXT NOT NULL, observed INTEGER NOT NULL, event TEXT NOT NULL CHECK(json_valid(event)),
  PRIMARY KEY(market,tx,block_hash,finality)
);
