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
