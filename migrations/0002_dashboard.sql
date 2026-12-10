-- One-time dashboard login links sent by /dashboard. Only a hash of the token is stored.
CREATE TABLE login_tokens (
  token_hash  TEXT PRIMARY KEY,
  expires_at  INTEGER NOT NULL
);
