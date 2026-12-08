// Relay's analysis engine. Pure functions: a raw Jira issue (REST v3, with
// changelog) goes in, a structured "context brief" comes out. No network here,
// so the same logic serves the issue panel, the project radar, the reassignment
// trigger, the Rovo agent actions and the MCP tools.

import { adfToText, adfMentions } from './adf';

const DAY = 86400000;

const DECISION_RE =
  /\b(we decided|decided to|decision[:\s]|agreed (to|on|that)|we('ll| will) go with|going with|let'?s go with|approved|settled on|final call|we chose|chose to|we will use|we'll use|conclusion[:\s]|ruled out|won'?t do|not going to)\b/i;
const BLOCKER_WORDS_RE = /\b(blocked (on|by)|waiting (on|for)|depends on|can'?t proceed|stuck on)\b/i;

const daysBetween = (a, b) => Math.max(0, Math.floor((b - a) / DAY));
const clip = (s, n = 220) => {
  const t = (s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

function sentences(textBlock) {
  return (textBlock || '')
    .split(/\n+/)
    .flatMap((line) => line.match(/[^.!?]+[.!?]*/g) || [])
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
}

const isHuman = (u) => u && u.accountId && u.accountId !== 'unknown' && u.accountType !== 'app';
const person = (u) => (u ? { accountId: u.accountId, displayName: u.displayName || 'Unknown user' } : null);

/**
 * Build a context brief for one issue.
 * @param {object} issue  Jira issue from GET /rest/api/3/issue/{key}?expand=changelog
 * @param {object} opts   { now, siteUrl, newAssigneeId, previousAssigneeId }
 */
export function buildBrief(issue, opts = {}) {
  const now = opts.now || Date.now();
  const f = issue.fields || {};
  // Ignore Relay's own handoff briefs (posted by the app, or by a user from the
  // panel / Rovo) and other app comments, so quoted questions and decisions are
  // never double-counted.
  const isBrief = (c) => c.author?.accountType === 'app' || /Relay handoff brief/.test(adfToText(c.body).slice(0, 200));
  const comments = (f.comment?.comments || [])
    .filter((c) => !isBrief(c))
    .sort((a, b) => new Date(a.created) - new Date(b.created));
  const appComments = (f.comment?.comments || []).length - comments.length;
  const histories = (issue.changelog?.histories || []).slice().sort((a, b) => new Date(a.created) - new Date(b.created));
  const assignee = person(f.assignee);
  const statusCat = f.status?.statusCategory?.key || 'new';
  const isDone = statusCat === 'done';

  // ---- people registry ----
  const people = new Map();
  const touch = (u, pts, reason) => {
    if (!isHuman(u)) return;
    const p = people.get(u.accountId) || { accountId: u.accountId, displayName: u.displayName, score: 0, reasons: {} };
    p.displayName = u.displayName || p.displayName;
    p.score += pts;
    p.reasons[reason] = (p.reasons[reason] || 0) + 1;
    people.set(u.accountId, p);
  };
  const nameOf = (id) => people.get(id)?.displayName;

  if (f.reporter) touch(f.reporter, 2, 'reported');

  // ---- changelog: assignment trail, status timeline, edits ----
  const assigneeHistory = [];
  const timeline = [];
  let lastStatusChange = new Date(f.created).getTime();
  for (const h of histories) {
    for (const item of h.items || []) {
      const at = new Date(h.created).getTime();
      if (item.field === 'assignee') {
        assigneeHistory.push({ from: item.from, fromName: item.fromString, to: item.to, toName: item.toString, at: h.created, by: h.author?.displayName });
        if (item.from) touch({ accountId: item.from, displayName: item.fromString }, 5, 'previous owner');
        timeline.push({ at: h.created, text: `Reassigned ${item.fromString || 'Unassigned'} → ${item.toString || 'Unassigned'}`, by: h.author?.displayName });
      } else if (item.field === 'status') {
        lastStatusChange = at;
        touch(h.author, 1, 'moved status');
        timeline.push({ at: h.created, text: `Status ${item.fromString} → ${item.toString}`, by: h.author?.displayName });
      } else if (['description', 'summary', 'priority', 'Sprint', 'duedate', 'Fix Version', 'labels'].includes(item.field)) {
        touch(h.author, item.field === 'description' ? 2 : 1, `edited ${item.field}`);
        if (item.field === 'priority') timeline.push({ at: h.created, text: `Priority ${item.fromString} → ${item.toString}`, by: h.author?.displayName });
        if (item.field === 'description') timeline.push({ at: h.created, text: 'Description rewritten', by: h.author?.displayName });
      } else if (item.field === 'Link') {
        timeline.push({ at: h.created, text: item.toString ? `Linked: ${item.toString}` : `Unlinked: ${item.fromString}`, by: h.author?.displayName });
      }
    }
  }

  // ---- comments: decisions, questions, contributors ----
  const decisions = [];
  const questions = [];
  const parsed = comments.map((c) => ({
    id: c.id,
    author: c.author,
    at: new Date(c.created).getTime(),
    created: c.created,
    text: adfToText(c.body),
    mentions: [...adfMentions(c.body)],
  }));

  parsed.forEach((c, idx) => {
    touch(c.author, 3, 'commented');
    c.mentions.forEach((m) => {
      const p = people.get(m);
      if (p) {
        p.score += 1;
        p.reasons.mentioned = (p.reasons.mentioned || 0) + 1;
      }
    });
    for (const s of sentences(c.text)) {
      if (DECISION_RE.test(s)) {
        decisions.push({ text: clip(s), author: c.author?.displayName, authorId: c.author?.accountId, at: c.created, commentId: c.id });
        touch(c.author, 2, 'made a decision');
      }
      if (/\?\s*$/.test(s)) {
        const later = parsed.slice(idx + 1);
        // Answered when someone other than the asker replies later; if specific
        // people were @mentioned, one of them must be the one who replies.
        const answered = c.mentions.length
          ? later.some((l) => c.mentions.includes(l.author?.accountId))
          : later.some((l) => l.author?.accountId !== c.author?.accountId);
        questions.push({
          text: clip(s.replace(/^(@[A-Z][\w.'-]*(\s[A-Z][\w.'-]*)?[,:]?\s*)+/, '')),
          author: c.author?.displayName,
          authorId: c.author?.accountId,
          askedToIds: c.mentions,
          at: c.created,
          ageDays: daysBetween(c.at, now),
          answered,
          commentId: c.id,
        });
      }
    }
  });
  // Names for mentioned people who never acted on the issue.
  const mentionName = (id) => nameOf(id) || 'a teammate';
  const openQuestions = questions
    .filter((q) => !q.answered)
    .map((q) => ({ ...q, askedTo: q.askedToIds.map(mentionName) }));
  const answeredQuestions = questions.filter((q) => q.answered).length;

  // ---- dependencies ----
  const blockers = [];
  const dependents = [];
  for (const l of f.issuelinks || []) {
    const t = l.type || {};
    const other = l.inwardIssue || l.outwardIssue;
    if (!other) continue;
    const otherStatus = other.fields?.status;
    const entry = {
      key: other.key,
      summary: other.fields?.summary,
      status: otherStatus?.name,
      done: otherStatus?.statusCategory?.key === 'done',
      relation: l.inwardIssue ? t.inward : t.outward,
    };
    const isBlockType = /block/i.test(t.name || '') || /depend/i.test(t.name || '');
    if (isBlockType && l.inwardIssue) blockers.push(entry);
    else if (isBlockType && l.outwardIssue) dependents.push(entry);
  }
  const openBlockers = blockers.filter((b) => !b.done);
  const textualBlocker = parsed.slice(-3).find((c) => BLOCKER_WORDS_RE.test(c.text));

  // ---- context holders ----
  const currentOwnerId = opts.newAssigneeId || assignee?.accountId;
  const holders = [...people.values()]
    .map((p) => ({
      ...p,
      isAssignee: p.accountId === currentOwnerId,
      why: Object.entries(p.reasons)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([r, n]) => (n > 1 ? `${r} ×${n}` : r))
        .join(', '),
    }))
    .sort((a, b) => b.score - a.score);
  const othersWithContext = holders.filter((h) => !h.isAssignee && h.score >= 3);

  // ---- timing ----
  const createdAt = new Date(f.created).getTime();
  // "Activity" = real progress signals: comments and meaningful field changes.
  // Jira's `updated` stamp also moves on link edits, bulk imports, etc., so it
  // is deliberately ignored.
  const MEANINGFUL = ['status', 'assignee', 'description', 'summary', 'resolution', 'priority', 'Sprint', 'Fix Version'];
  const lastHistory = histories
    .filter((h) => (h.items || []).some((i) => MEANINGFUL.includes(i.field)))
    .reduce((mx, h) => Math.max(mx, new Date(h.created).getTime()), 0);
  const lastActivity = Math.max(
    new Date(f.created).getTime(),
    lastHistory,
    parsed.length ? parsed[parsed.length - 1].at : 0,
  );
  const ageDays = daysBetween(createdAt, now);
  const daysInStatus = daysBetween(lastStatusChange, now);
  const idleDays = daysBetween(lastActivity, now);
  const descriptionText = adfToText(f.description).trim();
  const reassignments = assigneeHistory.filter((a) => a.from && a.to).length;
  const overdue = f.duedate && !isDone && new Date(f.duedate).getTime() + DAY < now;

  // ---- risks + health ----
  const risks = [];
  const add = (code, weight, severity, message) => risks.push({ code, weight, severity, message });
  if (!isDone) {
    if (openBlockers.length) add('BLOCKED', Math.min(35, 20 * openBlockers.length), 'high', `Blocked by ${openBlockers.map((b) => `${b.key} (${b.status})`).join(', ')}`);
    else if (textualBlocker) add('SOFT_BLOCK', 8, 'medium', `Latest discussion mentions being blocked: "${clip(textualBlocker.text, 90)}"`);
    if (openQuestions.length) add('UNANSWERED', Math.min(30, openQuestions.reduce((sum, q) => sum + Math.min(15, 6 + 3 * q.ageDays), 0)), openQuestions.some((q) => q.ageDays >= 2) ? 'high' : 'medium', `${openQuestions.length} unanswered question${openQuestions.length > 1 ? 's' : ''} in comments`);
    if (reassignments >= 2) add('PING_PONG', 15, 'medium', `Reassigned ${reassignments} times — context has changed hands repeatedly`);
    if (statusCat === 'indeterminate' && idleDays >= 5) add('STALE', 20, 'high', `In progress but idle for ${idleDays} days`);
    else if (idleDays >= 14) add('STALE', 12, 'medium', `No activity for ${idleDays} days`);
    if (currentOwnerId && othersWithContext.length === 0 && (parsed.length || histories.length)) add('BUS_FACTOR', 20, 'medium', 'Only the owner holds context — nobody else has worked on this issue');
    if (!currentOwnerId && statusCat === 'indeterminate') add('ORPHANED', 20, 'high', 'In progress with nobody assigned');
    if (descriptionText.length < 60) add('THIN_SPEC', 10, 'low', 'Description is nearly empty — no written acceptance criteria');
    if (overdue) add('OVERDUE', 10, 'high', `Past its due date (${f.duedate})`);
  }
  const health = Math.max(0, 100 - risks.reduce((s, r) => s + r.weight, 0));
  const healthLabel = health >= 80 ? 'Healthy' : health >= 55 ? 'Needs attention' : 'At risk';

  // ---- next steps (plain, actionable) ----
  const nextSteps = [];
  openBlockers.forEach((b) => nextSteps.push(`Unblock: ${b.key} "${clip(b.summary, 60)}" is still ${b.status}.`));
  openQuestions.slice(0, 3).forEach((q) =>
    nextSteps.push(`Get an answer${q.askedTo.length ? ` from ${q.askedTo.join(', ')}` : ''} to ${q.author}'s question: "${clip(q.text, 90)}"`),
  );
  const topOther = holders.find((h) => !h.isAssignee);
  if (topOther) nextSteps.push(`Sync with ${topOther.displayName} — most context outside the owner (${topOther.why}).`);
  if (decisions.length) nextSteps.push(`Re-confirm the latest decision still stands: "${clip(decisions[decisions.length - 1].text, 90)}"`);
  if (descriptionText.length < 60 && !isDone) nextSteps.push('Write acceptance criteria into the description before work continues.');
  if (!nextSteps.length) nextSteps.push(isDone ? 'Issue is done — nothing to hand off.' : 'Context looks complete. Continue with the current plan.');

  const siteUrl = opts.siteUrl || '';
  return {
    key: issue.key,
    url: siteUrl ? `${siteUrl}/browse/${issue.key}` : undefined,
    summary: f.summary,
    type: f.issuetype?.name,
    priority: f.priority?.name,
    status: f.status?.name,
    statusCategory: statusCat,
    assignee,
    reporter: person(f.reporter),
    labels: f.labels || [],
    dueDate: f.duedate || null,
    ageDays,
    daysInStatus,
    idleDays,
    reassignments,
    assigneeHistory,
    descriptionPreview: clip(descriptionText, 300),
    decisions,
    openQuestions,
    answeredQuestions,
    blockers,
    dependents,
    contextHolders: holders.slice(0, 6).map(({ accountId, displayName, score, isAssignee, why }) => ({ accountId, displayName, score, isAssignee, why })),
    timeline: timeline.slice(-8).reverse(),
    risks: risks.sort((a, b) => b.weight - a.weight).map(({ code, severity, message }) => ({ code, severity, message })),
    health,
    healthLabel,
    nextSteps,
    stats: { comments: parsed.length, historyEntries: histories.length, people: people.size, priorBriefs: appComments },
  };
}

/** One-paragraph plain summary, used by the agent actions and MCP tools. */
export function briefToMarkdown(b) {
  const lines = [];
  lines.push(`## ${b.key}: ${b.summary}`);
  lines.push(`Context health **${b.health}/100 (${b.healthLabel})** · ${b.status} · owner ${b.assignee?.displayName || 'unassigned'} · ${b.ageDays}d old, ${b.daysInStatus}d in status, idle ${b.idleDays}d`);
  if (b.risks.length) lines.push(`\n**Risks**\n${b.risks.map((r) => `- [${r.severity}] ${r.message}`).join('\n')}`);
  if (b.decisions.length) lines.push(`\n**Decisions**\n${b.decisions.map((d) => `- ${d.text} — ${d.author}`).join('\n')}`);
  if (b.openQuestions.length) lines.push(`\n**Open questions**\n${b.openQuestions.map((q) => `- "${q.text}" — ${q.author}, ${q.ageDays}d ago${q.askedTo.length ? `, asked to ${q.askedTo.join(', ')}` : ''}`).join('\n')}`);
  if (b.blockers.length) lines.push(`\n**Blockers**\n${b.blockers.map((x) => `- ${x.key} ${x.summary} (${x.status}${x.done ? ', done' : ''})`).join('\n')}`);
  if (b.contextHolders.length) lines.push(`\n**Who holds context**\n${b.contextHolders.map((h) => `- ${h.displayName}${h.isAssignee ? ' (owner)' : ''}: ${h.why}`).join('\n')}`);
  lines.push(`\n**Next steps**\n${b.nextSteps.map((s) => `- ${s}`).join('\n')}`);
  if (b.url) lines.push(`\n${b.url}`);
  return lines.join('\n');
}
