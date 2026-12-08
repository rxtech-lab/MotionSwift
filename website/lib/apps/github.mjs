import {database,databaseUrl} from '../db.mjs';
import {calendarCells} from './templates.mjs';

const profileQuery = `query Profile($login:String!) { user(login:$login) { login name } }`;
const activityQuery = `query Activity($login:String!,$from:DateTime!,$to:DateTime!) {
  user(login:$login) { contributionsCollection(from:$from,to:$to) {
    contributionCalendar { weeks { contributionDays { date contributionCount } } }
  } }
}`;
const groups = {
  commitDays:'commitContributionsByRepository',pullRequests:'pullRequestContributionsByRepository',
  issues:'issueContributionsByRepository',reviews:'pullRequestReviewContributionsByRepository',
};
const recapQuery = `query Recap($login:String!,$from:DateTime!,$to:DateTime!) {
  user(login:$login) { contributionsCollection(from:$from,to:$to) {
    contributionCalendar { weeks { contributionDays { date contributionCount contributionLevel } } }
    commits:totalCommitContributions issues:totalIssueContributions
    pullRequests:totalPullRequestContributions reviews:totalPullRequestReviewContributions
    ${Object.entries(groups).map(([key,field]) => `repos_${key}:${field}(maxRepositories:12) {
      repository { nameWithOwner visibility stargazerCount primaryLanguage {name color} }
      contributions(first:1) { totalCount }
    }`).join('\n')}
  } }
}`;
const levels = ['NONE','FIRST_QUARTILE','SECOND_QUARTILE','THIRD_QUARTILE','FOURTH_QUARTILE'];

function recapDetails(collection) {
  const repos = new Map();
  for (const key of Object.keys(groups)) {
    for (const {repository,contributions} of collection['repos_'+key] ?? []) {
      if (repository?.visibility !== 'PUBLIC' || !repository.nameWithOwner || !contributions?.totalCount) continue;
      const name = repository.nameWithOwner;
      const repo = repos.get(name) ?? {name,language:repository.primaryLanguage?.name ?? null,
        color:repository.primaryLanguage?.color ?? null,stars:repository.stargazerCount};
      repo[key] = contributions.totalCount;
      repos.set(name,repo);
    }
  }
  const repositories = [...repos.values()].sort((a,b) =>
    (b.commitDays ?? 0)-(a.commitDays ?? 0) || (b.pullRequests ?? 0)-(a.pullRequests ?? 0) ||
    (b.reviews ?? 0)-(a.reviews ?? 0) || (b.issues ?? 0)-(a.issues ?? 0) || a.name.localeCompare(b.name));
  const {commits,issues,pullRequests,reviews} = collection;
  return {repositories:repositories.slice(0,3),mix:{commits,issues,pullRequests,reviews}};
}
const cacheTime = 20 * 60 * 1000;
const rateLimit = new Set(['RATE_LIMITED','ABUSE_DETECTED']);
export class GitHubError extends Error {
  constructor(message,status) {super(message);this.status = status;}
}

export async function loadGitHub(username,year,signal) {
  const key = username+':'+(year ?? 'profile');
  const db = databaseUrl() ? database() : null;
  const cached = await db?.execute({sql:'SELECT result FROM interactive_app_github_cache WHERE cache_key=? AND expires>?',
    args:[key,Date.now()]});
  if (cached?.rows[0]) return JSON.parse(cached.rows[0].result);
  const token = process.env.APP_GITHUB_TOKEN || process.env.GITHUB_READ_TOKEN;
  const result = await queryGitHub(username,year,signal,token);
  if (db) {
    const now = Date.now();
    await db.batch([
      {sql:'DELETE FROM interactive_app_github_cache WHERE expires<=?',args:[now]},
      {sql:`INSERT INTO interactive_app_github_cache VALUES (?,?,?)
        ON CONFLICT(cache_key) DO UPDATE SET result=excluded.result,expires=excluded.expires`,args:[key,JSON.stringify(result),now+cacheTime]},
    ],'write');
  }
  return result;
}

// A visitor OAuth token must never populate the shared public lookup cache.
export async function queryGitHub(username,year,signal,token,{recap=false}={}) {
  if (!token) throw new GitHubError('GitHub lookup is temporarily unavailable.',503);
  const variables = {login:username};
  if (year) {
    variables.from = year+'-01-01T00:00:00Z';
    variables.to = year+'-12-31T23:59:59Z';
  }
  const response = await fetch(process.env.APP_GITHUB_GRAPHQL_URL || 'https://api.github.com/graphql',{
    method:'POST',headers:{authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',redirect:'error',
    body:JSON.stringify({query:recap ? recapQuery : year ? activityQuery : profileQuery,variables}),
    signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
  });
  const data = await response.json().catch(() => ({}));
  const errors = data.errors ?? [];
  if (response.status === 429 || response.status === 403 && (response.headers.get('retry-after') || response.headers.get('x-ratelimit-remaining') === '0') ||
      errors.some(error => rateLimit.has(error.type))) throw new GitHubError('GitHub is rate limiting requests. Try again shortly.',429);
  if (response.status === 401) throw new GitHubError('GitHub authorization has expired.',401);
  const user = data.data?.user;
  if (errors.some(error => error.type === 'NOT_FOUND') || response.ok && data.data && user === null && !errors.length) {
    throw new GitHubError('GitHub account not found. Check the username and try again.',404);
  }
  if (!response.ok || errors.length || !user) throw new GitHubError('GitHub lookup is temporarily unavailable.',503);

  let result;
  if (year) {
    const weeks = user.contributionsCollection?.contributionCalendar?.weeks;
    if (!Array.isArray(weeks) || weeks.length > 54) throw new GitHubError('GitHub returned an unreadable contribution calendar.',502);
    const cells = calendarCells(year,weeks.map(week => week.contributionDays.map(({date,contributionCount:count,contributionLevel}) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isSafeInteger(count) || count < 0) throw new GitHubError('GitHub returned an unreadable contribution calendar.',502);
      const level = levels.indexOf(contributionLevel);
      return {date,count,...(recap && level >= 0 && {level})};
    })));
    result = {cells,total:cells.reduce((sum,cell) => sum+cell.count,0),...(recap && recapDetails(user.contributionsCollection))};
  } else {
    if (typeof user.login !== 'string') throw new GitHubError('GitHub returned an unreadable profile.',502);
    result = {login:user.login,name:user.name ?? ''};
  }
  return result;
}
