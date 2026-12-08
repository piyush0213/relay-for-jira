// Project-level view: who holds context for what, and what breaks if they leave.

/**
 * @param {object[]} briefs  outputs of buildBrief for a project's open issues
 */
export function buildRadar(briefs, projectKey) {
  const open = briefs.filter((b) => b.statusCategory !== 'done');
  const byPerson = new Map();
  const ensure = (id, name) => {
    if (!byPerson.has(id)) byPerson.set(id, { accountId: id, displayName: name, owned: 0, atRisk: 0, soloContext: 0, contextOn: 0, issues: [] });
    return byPerson.get(id);
  };

  for (const b of open) {
    if (b.assignee) {
      const p = ensure(b.assignee.accountId, b.assignee.displayName);
      p.owned += 1;
      if (b.health < 55) p.atRisk += 1;
      if (b.risks.some((r) => r.code === 'BUS_FACTOR')) p.soloContext += 1;
      p.issues.push(b.key);
    }
    for (const h of b.contextHolders) {
      if (!h.isAssignee && h.score >= 3) ensure(h.accountId, h.displayName).contextOn += 1;
    }
  }

  const people = [...byPerson.values()]
    .map((p) => ({
      ...p,
      leaveImpact: p.soloContext >= 3 || p.atRisk >= 3 ? 'Severe' : p.soloContext >= 1 || p.atRisk >= 1 ? 'Moderate' : 'Low',
    }))
    .sort((a, b) => b.soloContext - a.soloContext || b.atRisk - a.atRisk || b.owned - a.owned);

  const riskCounts = {};
  open.forEach((b) => b.risks.forEach((r) => { riskCounts[r.code] = (riskCounts[r.code] || 0) + 1; }));

  return {
    projectKey,
    totals: {
      open: open.length,
      atRisk: open.filter((b) => b.health < 55).length,
      needsAttention: open.filter((b) => b.health >= 55 && b.health < 80).length,
      avgHealth: open.length ? Math.round(open.reduce((s, b) => s + b.health, 0) / open.length) : 100,
      openQuestions: open.reduce((s, b) => s + b.openQuestions.length, 0),
      blocked: open.filter((b) => b.risks.some((r) => r.code === 'BLOCKED')).length,
      soloContext: open.filter((b) => b.risks.some((r) => r.code === 'BUS_FACTOR')).length,
    },
    riskCounts,
    people,
    issues: open
      .slice()
      .sort((a, b) => a.health - b.health)
      .map((b) => ({
        key: b.key,
        url: b.url,
        summary: b.summary,
        status: b.status,
        assignee: b.assignee,
        health: b.health,
        healthLabel: b.healthLabel,
        topRisk: b.risks[0]?.message || '—',
        riskCodes: b.risks.map((r) => r.code),
        openQuestions: b.openQuestions.length,
      })),
  };
}

/**
 * Coverage plan for one person going on leave: for each of their open issues,
 * pick the teammate with the most context on that issue; otherwise the person
 * with the broadest context across the project.
 */
export function buildLeavePlan(briefs, accountId) {
  const open = briefs.filter((b) => b.statusCategory !== 'done');
  // Project-wide context score per person (excluding the leaver).
  const breadth = new Map();
  for (const b of open) {
    for (const h of b.contextHolders) {
      if (h.accountId === accountId) continue;
      const cur = breadth.get(h.accountId) || { accountId: h.accountId, displayName: h.displayName, score: 0 };
      cur.score += h.score;
      breadth.set(h.accountId, cur);
    }
  }
  const fallback = [...breadth.values()].sort((a, b) => b.score - a.score)[0] || null;
  const load = new Map(); // spread work: penalise people who already got many issues

  const mine = open.filter((b) => b.assignee?.accountId === accountId);
  const leaver = mine[0]?.assignee || null;
  const items = mine
    .sort((a, b) => a.health - b.health)
    .map((b) => {
      const candidates = b.contextHolders
        .filter((h) => h.accountId !== accountId)
        .map((h) => ({ ...h, adj: h.score - 2 * (load.get(h.accountId) || 0) }))
        .sort((x, y) => y.adj - x.adj);
      const pick = candidates[0] || (fallback && { ...fallback, why: 'broadest project context' });
      if (pick) load.set(pick.accountId, (load.get(pick.accountId) || 0) + 1);
      return {
        key: b.key,
        url: b.url,
        summary: b.summary,
        status: b.status,
        health: b.health,
        healthLabel: b.healthLabel,
        openQuestions: b.openQuestions.length,
        blockers: b.blockers.filter((x) => !x.done).length,
        cover: pick ? { accountId: pick.accountId, displayName: pick.displayName, why: pick.why || 'has context on this issue' } : null,
        coverHasContext: Boolean(candidates[0]),
      };
    });

  return {
    leaver,
    issues: items,
    uncoveredWithContext: items.filter((i) => !i.coverHasContext).length,
    summary: items.length
      ? `${leaver?.displayName || 'This person'} owns ${items.length} open issue${items.length > 1 ? 's' : ''}; ${items.filter((i) => i.coverHasContext).length} have a teammate with existing context, ${items.filter((i) => !i.coverHasContext).length} would need a cold start.`
      : 'This person has no open issues in this project.',
  };
}
