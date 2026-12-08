CREATE TABLE interactive_apps (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX interactive_apps_owner ON interactive_apps(owner);
CREATE TABLE interactive_app_versions (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL REFERENCES interactive_apps(id),
  definition TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX interactive_app_versions_app ON interactive_app_versions(app_id, created_at);
CREATE TABLE interactive_app_links (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  version_id TEXT NOT NULL REFERENCES interactive_app_versions(id),
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX interactive_app_links_version ON interactive_app_links(version_id);
CREATE TABLE interactive_app_publications (
  version_id TEXT PRIMARY KEY REFERENCES interactive_app_versions(id),
  submission_id TEXT NOT NULL,
  policy_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','withdrawn')),
  reason TEXT,
  poster TEXT,
  changed_at INTEGER NOT NULL
);
CREATE INDEX interactive_app_publications_status ON interactive_app_publications(status,changed_at);
CREATE TABLE interactive_app_github_cache (
  cache_key TEXT PRIMARY KEY,
  result TEXT NOT NULL,
  expires INTEGER NOT NULL
);
