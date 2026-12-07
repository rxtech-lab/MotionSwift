CREATE TABLE editor_logins (
  state TEXT PRIMARY KEY,
  browser TEXT NOT NULL,
  verifier TEXT NOT NULL,
  return_path TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE editor_sessions (
  session_hash TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  account_token TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX editor_sessions_expiry ON editor_sessions(expires);
CREATE INDEX editor_logins_expiry ON editor_logins(expires);
