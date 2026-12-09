-- Clients you work for. One Telegram topic per client.
CREATE TABLE clients (
  slug          TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  topic_id      INTEGER UNIQUE,
  linear_teams  TEXT NOT NULL DEFAULT '[]',  -- JSON: ["ENG"]
  sentry        TEXT NOT NULL DEFAULT '[]',  -- JSON: ["org/project"]
  repos         TEXT NOT NULL DEFAULT '[]',  -- JSON: ["github:owner/repo", "gitlab:group/project"]
  drive_folder  TEXT,
  senders       TEXT NOT NULL DEFAULT '[]',  -- JSON: names or @usernames that map to this client
  context       TEXT NOT NULL DEFAULT '',    -- Markdown: stack, domain terms, conventions
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    INTEGER NOT NULL
);

-- A case collects messages about one issue until it is investigated.
CREATE TABLE cases (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  client_slug  TEXT NOT NULL REFERENCES clients(slug),
  title        TEXT,
  status       TEXT NOT NULL DEFAULT 'open',  -- open | investigating | reported | closed
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX cases_client ON cases(client_slug, status);

CREATE TABLE case_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id       INTEGER NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL,  -- text | forward | voice | photo | file
  text          TEXT,           -- message text, transcript, or extracted text
  r2_key        TEXT,           -- original media, if any
  media_type    TEXT,
  forward_from  TEXT,
  created_at    INTEGER NOT NULL
);
CREATE INDEX case_items_case ON case_items(case_id);

-- One row per Claude call that costs money: /investigate, /ask, screenshot reading. Feeds /usage.
CREATE TABLE runs (
  id                  TEXT PRIMARY KEY,
  kind                TEXT NOT NULL,  -- investigate | ask | ingest
  client_slug         TEXT,
  case_id             INTEGER,
  session_id          TEXT,
  status              TEXT NOT NULL,  -- starting | running | collecting | done | failed | deleted
  chat_id             INTEGER,
  thread_id           INTEGER,
  status_message_id   INTEGER,
  report_r2_key       TEXT,
  report_drive_id     TEXT,
  cost_usd            REAL NOT NULL DEFAULT 0,
  error               TEXT,
  started_at          INTEGER NOT NULL,
  ended_at            INTEGER,
  deleted_at          INTEGER
);
CREATE INDEX runs_started ON runs(started_at);

-- Knowledge base: notes, saved answers, reports. Chunks are embedded in Vectorize.
CREATE TABLE kb_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  namespace   TEXT NOT NULL,  -- client slug or "personal"
  type        TEXT NOT NULL,  -- note | link | answer | report
  title       TEXT,
  body        TEXT NOT NULL,
  source_url  TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX kb_items_ns ON kb_items(namespace, created_at);

CREATE TABLE kb_chunks (
  id          TEXT PRIMARY KEY,  -- also the Vectorize vector id
  item_id     INTEGER NOT NULL REFERENCES kb_items(id) ON DELETE CASCADE,
  seq         INTEGER NOT NULL,
  text        TEXT NOT NULL
);
CREATE INDEX kb_chunks_item ON kb_chunks(item_id);

-- Telegram updates: dedupe, audit log, and replay after picking a client.
CREATE TABLE updates (
  update_id    INTEGER PRIMARY KEY,
  received_at  INTEGER NOT NULL,
  raw          TEXT NOT NULL
);
