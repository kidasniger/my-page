ALTER TABLE pages ADD COLUMN picture TEXT;
CREATE TABLE pending_pages (
  uid TEXT NOT NULL,
  page_id TEXT NOT NULL,
  name TEXT NOT NULL,
  picture TEXT,
  token_enc TEXT NOT NULL,
  token_iv TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (uid, page_id)
);
