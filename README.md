# Relay for Jira

**Context shouldn't get lost when Jira work changes hands.**

Every reassignment, vacation and team change loses context: the decision buried in comment #23, the question nobody answered, the one person who actually knows why. The new owner spends hours reconstructing it. Or they don't, and they repeat mistakes.

Relay reads an issue's whole history (comments, changelog, links, mentions) and turns it into a **handoff brief**. It also watches a whole project for **context risk** before anyone leaves.

**Demo video:** https://youtu.be/PiF32padoi0 · **Devpost:** https://devpost.com/software/relay-for-jira

Built on Atlassian Forge for **Codegeist 2026** (Apps for Software Teams). It is a 100% "Runs on Atlassian" app: no external servers, no egress, no LLM API keys.

## What it does

| Surface | What you get |
|---|---|
| **Issue panel**: *Relay · Context brief* | A 0–100 **context health** score, risks, the decisions made, **unanswered questions** (with who should answer), open blockers, **who holds context** (ranked), a timeline, and concrete next steps. One click posts the brief as a comment @mentioning the person taking over. |
| **Auto handoff on reassignment** (trigger) | When an issue is reassigned, Relay posts the brief for the new owner automatically: *"you've taken this over from Maya Chen"*. It can be turned off per project. |
| **Project page**: *Relay Context Radar* | Charts for issues at risk and risk types, a table sorted by health, a **People & leave impact** view (who is a single point of failure), a **Leave planner** that proposes a cover for each issue of a person going away (preferring people who already have context, and flagging **cold starts**), and one-click **"Hand off all with briefs"**. |
| **Rovo agent**: *Relay* | Chat with it: "Brief me on PAY-12", "Which issues are at risk of losing context?", "I'm on leave next week, who should cover my issues?", "Post a handoff brief for Sam". |
| **Atlassian MCP server** (`rovo:mcp`) | The same four tools (`get-handoff-brief`, `find-context-risks`, `plan-leave-coverage`, `post-handoff-brief`) exposed to external AI clients through Atlassian's MCP. |

### Context risks Relay detects
`BLOCKED` by an open issue · `UNANSWERED` questions (aged) · `PING_PONG` (reassigned ≥2×) · `STALE` (in progress but idle) · `BUS_FACTOR` (one person holds all context) · `ORPHANED` (unassigned with history) · `THIN_SPEC` · `OVERDUE` · soft blocks.

The engine (`src/lib/analyze.js`) is deterministic and explainable. Every risk says why it fired, so the brief can be trusted and audited.

## Install (judges / testers)

1. Open the installation link (Jira) while signed in as a site admin:
   **https://developer.atlassian.com/console/install/2f846f50-6881-4e7a-a60b-e00d1aa4ff32?signature=AYABeIoIa7ys54yPO0WHYRG%2BRK0AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBpa%2FHl59Trdr7YCc6QSndawAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDCTmwZHOXPK8WjYWKAIBEIA7nwiSklrPJJhGsJdVYpYa3ocHfI%2BkhJF3Pw%2FiHXvkHCRYE8HB409qFhVodFC49FjXHHszt3zojV6IdmMAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHxP%2FD4MkzKGI%2FlmvXgHHkmAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM3tKsRISjWmfR4q%2BbAgEQgDtHHkEm3x1YS06IBFVa5fPuxM4S9YA0123nA64J3cEMHaB37FYTd%2BJv6b4rq01TsfoLlcY7V7my8lF%2FOwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARBT3vqtzftUt%2B4AfPWDWiIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxSAHTenqUkRXuUVtUCARCAO2OuhXmAt%2FBv93nw%2FUh29XzabP3YHKyNI4BEfS%2BayHNxMiQsB6n7YjyIhZra9iE8%2FvT6NlKyYyXh%2BvZqAgAAAAAMAAAQAAAAAAAAAAAAAAAAAO97eY9pTyOif2KZ%2BzYB7xH%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIkG69WMXMzBJXRvxi%2FOgifiw07PITGy117sS5pS8Ik%2FT%2F1l3rWeGGfEa8NwF6u7icXes0Vk6RyLrIspVTBqQfLrko%3D&product=jira**
2. Choose your site and click **Get app**.
3. Open any issue that has some history, click **View app actions** on the issue, then choose **Relay · Context brief**.
4. Open a software project, then open **Relay Context Radar** from the project's apps in the sidebar.
5. Reassign an issue. Within a few seconds Relay comments a brief for the new owner.
6. In Rovo chat, pick the **Relay** agent and try the conversation starters. Rovo must be enabled on the site.

### Realistic demo data (optional)
`seed/make_seed.py` generates a Jira JSON import with a fictional Payments team: 12 issues with backdated comments, decisions, unanswered questions, reassignments and blockers.

1. Invite three teammates to your site, then copy `seed/users.example.json` to `seed/users.json` and fill in the account IDs.
2. Run `python seed/make_seed.py`.
3. In Jira, go to **System → External system import → JSON** and import `seed/pay_seed.json`.

## Develop

```bash
npm install
forge register        # creates your own app id
forge deploy
forge install --site <your-site>.atlassian.net --product jira
```

Requires Forge CLI ≥ 12 and Node 22+ (the runtime is `nodejs24.x`).

```
src/
  index.js            resolvers, assignment trigger, Rovo actions / MCP tool handlers
  lib/analyze.js      context engine: decisions, questions, holders, risks, health, next steps
  lib/radar.js        project radar, leave impact, leave planner
  lib/handoff.js      ADF handoff comment
  lib/jira.js         REST wrapper (asUser / asApp)
  lib/store.js        Forge KVS: settings, handoff log, dedupe
  frontend/panel.jsx  issue panel (UI Kit)
  frontend/radar.jsx  project page (UI Kit + charts)
  agent/prompt.md     Rovo agent instructions
```

## Permissions
`read:jira-work`, `write:jira-work` (comments and reassignment only, always user-initiated or on the reassignment event), `read:jira-user`, `storage:app`. See [PRIVACY.md](PRIVACY.md).

## License
[MIT](LICENSE)
