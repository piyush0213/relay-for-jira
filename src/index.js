import Resolver from '@forge/resolver';
import { buildBrief, briefToMarkdown } from './lib/analyze';
import { buildRadar, buildLeavePlan } from './lib/radar';
import { handoffComment } from './lib/handoff';
import * as jira from './lib/jira';
import * as store from './lib/store';

const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

async function briefFor(key, mode = 'user', opts = {}) {
  const [issue, siteUrl] = await Promise.all([jira.getIssue(key, mode), jira.getSiteUrl(mode)]);
  return { issue, brief: buildBrief(issue, { siteUrl, ...opts }) };
}

async function projectBriefs(projectKey, mode = 'user') {
  const [issues, siteUrl] = await Promise.all([jira.searchOpenIssues(projectKey, mode), jira.getSiteUrl(mode)]);
  return issues.map((i) => buildBrief(i, { siteUrl }));
}

async function postHandoff(key, recipientId, mode, reason) {
  const { issue, brief } = await briefFor(key, mode, { newAssigneeId: recipientId });
  let recipient = null;
  if (recipientId) {
    if (issue.fields.assignee?.accountId === recipientId) recipient = { accountId: recipientId, displayName: issue.fields.assignee.displayName };
    else {
      const u = await jira.getUser(recipientId, mode);
      recipient = { accountId: u.accountId, displayName: u.displayName };
    }
  }
  await jira.addComment(key, handoffComment(brief, { recipient, reason }), mode);
  await store.markBriefed(key);
  await store.logHandoff(issue.fields.project.key, {
    issueKey: key,
    to: recipient?.displayName || null,
    health: brief.health,
    openQuestions: brief.openQuestions.length,
    decisions: brief.decisions.length,
    trigger: reason || 'manual',
  });
  return { brief, recipient };
}

// ---------------------------------------------------------------- UI resolvers
const resolver = new Resolver();

resolver.define('getBrief', async ({ context }) => {
  const key = context.extension?.issue?.key;
  const { brief } = await briefFor(key);
  return brief;
});

resolver.define('postHandoff', async ({ payload, context }) => {
  const key = context.extension?.issue?.key || payload.issueKey;
  const { brief, recipient } = await postHandoff(key, payload.recipientId, 'user', payload.recipientId ? 'you were asked to pick this up' : 'manual');
  return { ok: true, to: recipient?.displayName, health: brief.health };
});

resolver.define('getRadar', async ({ context }) => {
  const projectKey = context.extension?.project?.key;
  const briefs = await projectBriefs(projectKey);
  const [settings, log] = await Promise.all([store.getSettings(projectKey), store.getLog(projectKey)]);
  return { radar: buildRadar(briefs, projectKey), settings, log };
});

resolver.define('getLeavePlan', async ({ payload, context }) => {
  const projectKey = context.extension?.project?.key;
  const briefs = await projectBriefs(projectKey);
  return buildLeavePlan(briefs, payload.accountId);
});

resolver.define('handOff', async ({ payload, context }) => {
  // Reassigning fires the avi:jira:assigned:issue trigger, which posts the brief
  // (when auto-briefs are on). If they are off, post it directly.
  const { issueKey, accountId } = payload;
  const projectKey = context.extension?.project?.key || issueKey.split('-')[0];
  await jira.assignIssue(issueKey, accountId);
  const settings = await store.getSettings(projectKey);
  if (!settings.autoBrief) await postHandoff(issueKey, accountId, 'user', 'you are covering this while the owner is away');
  return { ok: true };
});

resolver.define('saveSettings', async ({ payload, context }) => {
  const projectKey = context.extension?.project?.key;
  return store.saveSettings(projectKey, payload);
});

export const handler = resolver.getDefinitions();

// ---------------------------------------------------------------- trigger
/** Fires on every (re)assignment: posts a handoff brief to the new owner. */
export async function onAssigned(event) {
  try {
    const key = event.issue?.key;
    const item = (event.changelog?.items || []).find((i) => i.field === 'assignee' || i.fieldId === 'assignee');
    const to = item?.to;
    if (!key || !to) return;
    const projectKey = event.issue.fields?.project?.key || key.split('-')[0];
    const settings = await store.getSettings(projectKey);
    if (!settings.autoBrief) return;
    if (await store.recentlyBriefed(key)) return;
    let fromName = item.fromString;
    if (item.from && !fromName) {
      try {
        fromName = (await jira.getUser(item.from, 'app')).displayName;
      } catch (e) {
        fromName = null;
      }
    }
    const reason = item.from ? `you've taken this over from ${fromName || 'the previous owner'}` : 'you have been assigned this issue';
    await postHandoff(key, to, 'app', reason);
    console.log(`Relay posted handoff brief on ${key}`);
  } catch (e) {
    console.error('Relay trigger failed', e.message);
  }
}

// ---------------------------------------------------------------- Rovo actions / MCP tools
function resolveIssueKey(payload) {
  const fromInput = (payload.issueKey || '').toString().trim().toUpperCase();
  if (ISSUE_KEY_RE.test(fromInput)) return fromInput;
  const fromContext = payload.context?.jira?.issueKey;
  if (fromContext && ISSUE_KEY_RE.test(String(fromContext))) return String(fromContext);
  return null;
}

async function resolveProjectKey(payload) {
  const p = (payload.projectKey || '').toString().trim().toUpperCase();
  if (p) return p;
  if (payload.context?.jira?.projectKey) return payload.context.jira.projectKey;
  const issueKey = resolveIssueKey(payload);
  if (issueKey) return issueKey.split('-')[0];
  const projects = await jira.listProjects();
  return projects[0]?.key || null;
}

const fail = (message) => ({ error: true, message });

export async function actionGetBrief(payload) {
  const key = resolveIssueKey(payload);
  if (!key) return fail('Tell me which issue — for example "PAY-12".');
  try {
    const { brief } = await briefFor(key);
    return { markdown: briefToMarkdown(brief), brief };
  } catch (e) {
    return fail(e.message);
  }
}

export async function actionContextRisks(payload) {
  const projectKey = await resolveProjectKey(payload);
  if (!projectKey) return fail('Which project should I scan?');
  try {
    const radar = buildRadar(await projectBriefs(projectKey), projectKey);
    return {
      projectKey,
      totals: radar.totals,
      mostAtRisk: radar.issues.slice(0, 8),
      contextConcentration: radar.people.slice(0, 6).map(({ issues, ...p }) => p),
    };
  } catch (e) {
    return fail(e.message);
  }
}

export async function actionLeavePlan(payload) {
  const projectKey = await resolveProjectKey(payload);
  if (!projectKey) return fail('Which project should I plan coverage for?');
  const name = (payload.personName || '').toString().trim();
  try {
    let accountId = null;
    if (!name || /^(me|myself|i)$/i.test(name)) accountId = payload.context?.accountId;
    if (!accountId) {
      const users = await jira.findAssignableUsers(projectKey, name);
      accountId = users[0]?.accountId;
    }
    if (!accountId) return fail(`I couldn't find anyone called "${name}" in ${projectKey}.`);
    const plan = buildLeavePlan(await projectBriefs(projectKey), accountId);
    return { projectKey, ...plan };
  } catch (e) {
    return fail(e.message);
  }
}

export async function actionPostHandoff(payload) {
  const key = resolveIssueKey(payload);
  if (!key) return fail('Tell me which issue to brief — for example "PAY-12".');
  try {
    let recipientId = null;
    const who = (payload.recipientName || '').toString().trim();
    if (who) {
      const users = await jira.findAssignableUsers(key.split('-')[0], who);
      recipientId = users[0]?.accountId || null;
      if (!recipientId) return fail(`I couldn't find "${who}" among people who can work on ${key}.`);
    }
    const { brief, recipient } = await postHandoff(key, recipientId, 'user', recipientId ? 'Rovo asked me to brief you on this issue' : 'requested via Rovo');
    return { ok: true, issueKey: key, postedFor: recipient?.displayName || 'the team', health: brief.health, url: brief.url };
  } catch (e) {
    return fail(e.message);
  }
}
