ALTER TABLE gifts ADD COLUMN ribbon TEXT NOT NULL DEFAULT 'gold';
ALTER TABLE gifts ADD COLUMN paper TEXT NOT NULL DEFAULT 'plain';
ALTER TABLE gifts ADD COLUMN undo_hash TEXT;
ALTER TABLE trees ADD COLUMN code_hash TEXT;
CREATE TABLE owner_keys (
  key_hash TEXT PRIMARY KEY,
  tree_id TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE
);
CREATE INDEX owner_keys_by_tree ON owner_keys(tree_id);
