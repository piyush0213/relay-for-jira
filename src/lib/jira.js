// Thin Jira REST wrapper. `asUser` respects the viewer's permissions; the
// trigger runs `asApp` because there is no interactive user.
import api, { route } from '@forge/api';

const FIELDS = [
  'summary', 'status', 'assignee', 'reporter', 'created', 'updated', 'priority',
  'issuelinks', 'comment', 'description', 'labels', 'duedate', 'issuetype', 'project',
];

const client = (mode) => (mode === 'app' ? api.asApp() : api.asUser());

// Escape every non-ASCII character so request bodies survive any charset
// handling between the Forge runtime and Jira (em dashes, emoji, accents).
const asciiJson = (obj) => Array.from(JSON.stringify(obj)).map((ch) => {
  const code = ch.codePointAt(0);
  if (code < 127) return ch;
  const hex = (n) => `${String.fromCharCode(92)}u${n.toString(16).padStart(4, '0')}`;
  if (code <= 0xffff) return hex(code);
  const v = code - 0x10000; // surrogate pair (emoji)
  return hex(0xd800 + (v >> 10)) + hex(0xdc00 + (v & 0x3ff));
}).join('');

async function json(res, what) {
  if (!res.ok) {
    const body = await res.text();
    const err = new Error(`${what} failed (${res.status}): ${body.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

export async function getIssue(key, mode = 'user') {
  const res = await client(mode).requestJira(
    route`/rest/api/3/issue/${key}?expand=changelog&fields=${FIELDS.join(',')}`,
  );
  return json(res, `Reading ${key}`);
}

let cachedSite;
export async function getSiteUrl(mode = 'user') {
  if (cachedSite) return cachedSite;
  try {
    const info = await json(await client(mode).requestJira(route`/rest/api/3/serverInfo`), 'serverInfo');
    cachedSite = info.baseUrl;
  } catch (e) {
    cachedSite = '';
  }
  return cachedSite;
}

/** Open issues of a project, newest activity first, with changelogs. */
export async function searchOpenIssues(projectKey, mode = 'user', max = 60) {
  const issues = [];
  let nextPageToken;
  do {
    const body = {
      jql: `project = "${projectKey.replace(/"/g, '')}" AND statusCategory != Done ORDER BY updated DESC`,
      fields: FIELDS,
      expand: 'changelog',
      maxResults: Math.min(50, max - issues.length),
      ...(nextPageToken ? { nextPageToken } : {}),
    };
    const res = await client(mode).requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json; charset=utf-8' },
      body: asciiJson(body),
    });
    const page = await json(res, `Searching ${projectKey}`);
    issues.push(...(page.issues || []));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && issues.length < max);
  return issues;
}

export async function addComment(key, adfBody, mode = 'user') {
  const res = await client(mode).requestJira(route`/rest/api/3/issue/${key}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json; charset=utf-8' },
    body: asciiJson({ body: adfBody }),
  });
  return json(res, `Commenting on ${key}`);
}

export async function assignIssue(key, accountId, mode = 'user') {
  const res = await client(mode).requestJira(route`/rest/api/3/issue/${key}/assignee`, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json; charset=utf-8' },
    body: asciiJson({ accountId }),
  });
  return json(res, `Assigning ${key}`);
}

export async function getUser(accountId, mode = 'user') {
  const res = await client(mode).requestJira(route`/rest/api/3/user?accountId=${accountId}`);
  return json(res, 'Reading user');
}

export async function findAssignableUsers(projectKey, query, mode = 'user') {
  const res = await client(mode).requestJira(
    route`/rest/api/3/user/assignable/search?project=${projectKey}&query=${query}&maxResults=10`,
  );
  return json(res, 'Finding users');
}

export async function listProjects(mode = 'user') {
  const res = await client(mode).requestJira(route`/rest/api/3/project/search?maxResults=50&orderBy=lastIssueUpdatedTime`);
  const page = await json(res, 'Listing projects');
  return page.values || [];
}
