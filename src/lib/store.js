// App storage: per-project settings and a log of handoffs Relay performed.
import { kvs } from '@forge/kvs';

const DEFAULTS = { autoBrief: true };

export async function getSettings(projectKey) {
  const s = await kvs.get(`settings:${projectKey}`);
  return { ...DEFAULTS, ...(s || {}) };
}

export async function saveSettings(projectKey, patch) {
  const next = { ...(await getSettings(projectKey)), ...patch };
  await kvs.set(`settings:${projectKey}`, next);
  return next;
}

export async function logHandoff(projectKey, entry) {
  const key = `log:${projectKey}`;
  const log = (await kvs.get(key)) || [];
  log.unshift({ ...entry, at: new Date().toISOString() });
  await kvs.set(key, log.slice(0, 25));
}

export async function getLog(projectKey) {
  return (await kvs.get(`log:${projectKey}`)) || [];
}

/** Returns true if a brief was posted on this issue in the last `seconds`. */
export async function recentlyBriefed(issueKey, seconds = 90) {
  const at = await kvs.get(`briefed:${issueKey}`);
  return Boolean(at && Date.now() - at < seconds * 1000);
}

export async function markBriefed(issueKey) {
  await kvs.set(`briefed:${issueKey}`, Date.now());
}
