CREATE TABLE editor_session_refresh (
  session_hash TEXT NOT NULL PRIMARY KEY REFERENCES editor_sessions(session_hash) ON DELETE CASCADE,
  refresh_token TEXT NOT NULL,
  access_expires_at INTEGER NOT NULL
);
