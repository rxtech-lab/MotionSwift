export const suites = Object.freeze({short: 'Short', sustained: 'Sustained', 'test-film': 'Test Film', three: '3D', lyrics: 'Lyric'});
export const maxReportBytes = 2 * 1024 * 1024;
export const validSha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
export const positiveInt = value => Number.isSafeInteger(value) && value > 0;
export const runID = report => `${report.runId}-${report.attempt}`;
export const workflowOutcomes = ['success', 'failure', 'cancelled', 'timed_out', 'skipped', 'neutral', 'action_required', 'stale', 'startup_failure'];
const plainText = (value, max = 512) => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
const optionalText = value => value == null || value === '' || plainText(value);
const timing = value => Number.isFinite(value) && value >= 0 && value <= 1e12;

export class ReportError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function requireField(valid, field) {
  if (!valid) throw new ReportError('Invalid ' + field);
}
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).filter(key => value[key] !== undefined).sort()
      .map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}
export function validateSuite(suite) {
  requireField(['complete', 'partial', 'failed', 'skipped', 'unavailable'].includes(suite.outcome), 'suite outcome');
  requireField(suite.outcome === 'complete' ? optionalText(suite.reason) : plainText(suite.reason), 'suite outcome reason');
  requireField(Array.isArray(suite.measurements) && suite.measurements.length <= 4000, 'measurements');
  const profileText = suite.measurements.length ? plainText : optionalText;
  requireField(profileText(suite.machine) && profileText(suite.settings), 'machine and settings');
  requireField(!['skipped','unavailable'].includes(suite.outcome) || !suite.measurements.length, 'absent suite');
  const ids = new Set();
  for (const row of suite.measurements) {
    requireField(row && plainText(row.key, 180) && /^[\w@./:-]+$/.test(row.key) && !ids.has(row.key), 'workload identity');
    ids.add(row.key);
    requireField(plainText(row.label) && plainText(row.config, 128) && plainText(row.settings), 'workload configuration');
    requireField(['s','ms'].includes(row.unit) && ['median','maximum','p50','p95','wall'].includes(row.statistic), 'unit or statistic');
    requireField(['measured','failed','unavailable','skipped'].includes(row.status), 'measurement status');
    requireField(Array.isArray(row.samples) && row.samples.length <= 1024 && row.samples.every(timing), 'samples');
    requireField(row.status === 'measured' ? timing(row.value) && optionalText(row.reason) :
      row.value === null && !row.samples.length && plainText(row.reason), 'measurement value or reason');
  }
  return suite;
}
export function validateSource(report, repository) {
  requireField(report?.version === 1, 'report version');
  requireField(report.repository === repository && /^[\w.-]+\/[\w.-]+$/.test(repository), 'repository');
  requireField(positiveInt(report.runId) && positiveInt(report.attempt), 'attempt identity');
  requireField(report.prNumber === null || positiveInt(report.prNumber), 'PR number');
  requireField(validSha(report.headSha) && validSha(report.baseSha) && validSha(report.testedSha), 'commits');
  requireField(plainText(report.title, 512), 'title');
  requireField(Array.isArray(report.suites) && report.suites.length === Object.keys(suites).length, 'suites');
  const seen = new Set();
  for (const suite of report.suites) {
    requireField(suite && Object.hasOwn(suites, suite.id) && !seen.has(suite.id), 'suite identity');
    seen.add(suite.id);
    validateSuite(suite);
  }
  return report;
}
export function validateReport(report, repository) {
  validateSource(report, repository);
  requireField(positiveInt(report.runNumber) && workflowOutcomes.includes(report.workflowOutcome), 'workflow');
  requireField(typeof report.measuredAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(report.measuredAt) && Number.isFinite(Date.parse(report.measuredAt)), 'measurement date');
  requireField(typeof report.hasArtifact === 'boolean' && (report.hasArtifact || report.suites.every(s => s.outcome === 'unavailable')), 'artifact status');
  return report;
}
export function validatePull(pull, repository) {
  requireField(pull?.repository === repository && positiveInt(pull.number) && validSha(pull.headSha) && plainText(pull.title, 512), 'pull request');
  requireField(typeof pull.updatedAt === 'string' && Number.isFinite(Date.parse(pull.updatedAt)), 'pull request date');
  return pull;
}
