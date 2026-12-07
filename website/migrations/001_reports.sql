CREATE TABLE IF NOT EXISTS pull_requests (
  repository TEXT NOT NULL, number INTEGER NOT NULL, head_sha TEXT NOT NULL, title TEXT NOT NULL,
  updated_at TEXT NOT NULL, PRIMARY KEY (repository, number)
);
CREATE TABLE IF NOT EXISTS attempts (
  repository TEXT NOT NULL, id TEXT NOT NULL, run_id INTEGER NOT NULL, run_number INTEGER NOT NULL,
  attempt INTEGER NOT NULL, pr_number INTEGER, head_sha TEXT NOT NULL, base_sha TEXT NOT NULL,
  tested_sha TEXT NOT NULL, title TEXT NOT NULL, measured_at TEXT NOT NULL, outcome TEXT NOT NULL, measurement_status TEXT NOT NULL,
  digest TEXT NOT NULL, source_json TEXT NOT NULL, baseline_id TEXT, baseline_reason TEXT, headline_json TEXT,
  PRIMARY KEY (repository, id), UNIQUE (repository, run_id, attempt),
  FOREIGN KEY (repository, baseline_id) REFERENCES attempts(repository, id)
);
CREATE INDEX IF NOT EXISTS attempt_history ON attempts(repository, pr_number, run_number DESC, attempt DESC);
CREATE INDEX IF NOT EXISTS main_commit ON attempts(repository, tested_sha, run_number DESC) WHERE pr_number IS NULL;
CREATE TABLE IF NOT EXISTS suite_outcomes (
  repository TEXT NOT NULL, run_key TEXT NOT NULL, suite TEXT NOT NULL, outcome TEXT NOT NULL, reason TEXT,
  PRIMARY KEY (repository, run_key, suite),
  FOREIGN KEY (repository, run_key) REFERENCES attempts(repository, id)
);
CREATE TABLE IF NOT EXISTS measurements (
  repository TEXT NOT NULL, run_key TEXT NOT NULL, suite TEXT NOT NULL, workload TEXT NOT NULL,
  machine TEXT NOT NULL, config TEXT NOT NULL, unit TEXT NOT NULL, statistic TEXT NOT NULL,
  status TEXT NOT NULL, value REAL, samples_json TEXT NOT NULL,
  PRIMARY KEY (repository, run_key, suite, workload),
  FOREIGN KEY (repository, run_key, suite) REFERENCES suite_outcomes(repository, run_key, suite)
);
CREATE INDEX IF NOT EXISTS comparable_timings ON measurements
  (repository, suite, workload, machine, config, unit, statistic, run_key) WHERE value IS NOT NULL;
CREATE TABLE IF NOT EXISTS winners (
  repository TEXT NOT NULL, scope TEXT NOT NULL, run_number INTEGER NOT NULL, attempt INTEGER NOT NULL, run_key TEXT NOT NULL,
  PRIMARY KEY (repository, scope), FOREIGN KEY (repository, run_key) REFERENCES attempts(repository, id)
);
