CREATE TABLE trees (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  greeting TEXT NOT NULL,
  look TEXT NOT NULL,
  open_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE gifts (
  id TEXT PRIMARY KEY,
  tree_id TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  sender TEXT NOT NULL,
  message TEXT NOT NULL,
  kind TEXT NOT NULL,
  wrap TEXT NOT NULL,
  photo BLOB,
  photo_type TEXT,
  shared INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX gifts_by_tree ON gifts(tree_id, created_at);
CREATE TABLE hits (
  who TEXT NOT NULL,
  hour INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (who, hour)
);
