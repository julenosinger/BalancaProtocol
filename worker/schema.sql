CREATE TABLE IF NOT EXISTS auth (id TEXT PRIMARY KEY, owner TEXT, expires INTEGER, kind TEXT);
CREATE TABLE IF NOT EXISTS operations (
 scope TEXT NOT NULL, id TEXT NOT NULL, intent TEXT NOT NULL, guard TEXT, version INTEGER NOT NULL,
 body TEXT NOT NULL, changed INTEGER NOT NULL, PRIMARY KEY(scope,id), UNIQUE(scope,guard)
);
CREATE TABLE IF NOT EXISTS audit (scope TEXT,id TEXT,version INTEGER,intent TEXT,body TEXT,changed INTEGER,PRIMARY KEY(scope,id,version));
CREATE TRIGGER IF NOT EXISTS record_start AFTER INSERT ON operations BEGIN
 INSERT INTO audit VALUES(NEW.scope,NEW.id,NEW.version,NEW.intent,NEW.body,NEW.changed);
END;
CREATE TRIGGER IF NOT EXISTS record_change AFTER UPDATE ON operations BEGIN
 INSERT INTO audit VALUES(NEW.scope,NEW.id,NEW.version,NEW.intent,NEW.body,NEW.changed);
END;
CREATE UNIQUE INDEX IF NOT EXISTS consumed_proof ON operations(scope,json_extract(body,'$.proof')) WHERE guard IS NULL;
CREATE TABLE IF NOT EXISTS markets(
 id TEXT PRIMARY KEY,network TEXT NOT NULL,address TEXT NOT NULL,manifest TEXT NOT NULL,updated INTEGER NOT NULL,
 UNIQUE(network,address)
);
CREATE TABLE IF NOT EXISTS cursors(
 market TEXT,address TEXT, start INTEGER NOT NULL,height INTEGER NOT NULL,hash TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(market,address)
);
CREATE TABLE IF NOT EXISTS protocol_events(
 market TEXT,address TEXT,height INTEGER,block_hash TEXT,tx TEXT,idx INTEGER,kind TEXT,body TEXT,PRIMARY KEY(market,address,tx,idx)
);
CREATE INDEX IF NOT EXISTS history_by_market ON protocol_events(market,height,idx);
CREATE TABLE IF NOT EXISTS observations(
 market TEXT,height INTEGER,hash TEXT,stamp INTEGER,body TEXT,PRIMARY KEY(market,height)
);
