-- Optional private executor only. Never run this from the preview.
CREATE TABLE IF NOT EXISTS v5_ioc237 (
 plan TEXT NOT NULL, intent TEXT NOT NULL, agent TEXT NOT NULL, nonce INTEGER NOT NULL,
 digest TEXT NOT NULL UNIQUE, PRIMARY KEY(plan,intent), UNIQUE(agent,nonce)
);
