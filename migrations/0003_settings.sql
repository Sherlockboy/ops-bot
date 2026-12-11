-- Settings entered in the web setup. Secrets are encrypted (AES-GCM, key derived from APP_SECRET).
CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  encrypted   INTEGER NOT NULL DEFAULT 0,
  updated_at  INTEGER NOT NULL
);
