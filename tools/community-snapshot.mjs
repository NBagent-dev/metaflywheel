#!/usr/bin/env node
// P650 · Community snapshot: read the public GitHub signals with receipts.
//
// Usage: node tools/community-snapshot.mjs [owner/repo]
// Default: NBagent-dev/metaflywheel
//
// Public API only; no token is used for these low-volume reads (the unauthenticated
// rate limit is 60 requests per hour; this script makes five). The output is a dated
// snapshot to be copied into docs/community.md / docs/community.zh-CN.md by hand —
// it is not a live dashboard, and later readings are added as new dated snapshots.
const REPO = process.argv[2] || 'NBagent-dev/metaflywheel';
const API = 'https://api.github.com';
const HEADERS = {
  'User-Agent': 'metaflywheel-community-snapshot',
  'Accept': 'application/vnd.github+json'
};

async function get(path) {
  const res = await fetch(API + path, { headers: HEADERS });
  if (!res.ok) throw new Error(path + ' -> HTTP ' + res.status);
  return res.json();
}

const [repo, contributors, releases, runs, issues] = await Promise.all([
  get('/repos/' + REPO),
  get('/repos/' + REPO + '/contributors?per_page=100'),
  get('/repos/' + REPO + '/releases'),
  get('/repos/' + REPO + '/actions/runs?per_page=1'),
  get('/repos/' + REPO + '/issues?state=open&per_page=100')
]);

const owner = REPO.split('/')[0];
const openIssues = (issues || []).filter(function (i) { return i && !i.pull_request; });
const externalIssues = openIssues.filter(function (i) { return i.user && i.user.login !== owner; });

const snapshot = {
  measuredAt: new Date().toISOString().slice(0, 10),
  repo: REPO,
  stars: repo.stargazers_count,
  forks: repo.forks_count,
  subscribers: repo.subscribers_count,
  watchers: repo.watchers_count,
  openIssues: repo.open_issues_count,
  contributors: (contributors || []).map(function (c) { return c.login; }),
  releases: (releases || []).length,
  workflowRuns: runs.total_count,
  externalOpenIssues: externalIssues.length,
  openIssueList: openIssues.map(function (i) {
    return {
      number: i.number,
      title: i.title,
      author: i.user && i.user.login,
      openedAt: i.created_at,
      comments: i.comments
    };
  })
};

console.log(JSON.stringify(snapshot, null, 2));
console.log('');
console.log('Copy these numbers into docs/community.md / docs/community.zh-CN.md by hand (a dated snapshot, not a live dashboard).');
