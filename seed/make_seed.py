"""Generates a Jira JSON-import file with a realistic, backdated Payments team history.
All people and events are fictional demo data for the Relay hackathon demo."""
import json
import os
from datetime import datetime, timedelta, timezone

NOW = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
# Real Atlassian accountIds + emails of the four demo users on YOUR site.
# Copy users.example.json to users.json (git-ignored) and fill it in.
_HERE = os.path.dirname(os.path.abspath(__file__))
U = {k: tuple(v) for k, v in json.load(open(os.path.join(_HERE, "users.json"), encoding="utf-8")).items()}


def t(days, hours=0):
    return (NOW - timedelta(days=days, hours=hours)).strftime("%Y-%m-%dT%H:%M:%S.000+0000")


def m(u):  # wiki-markup mention
    return f"[~accountid:{U[u][0]}]"


def c(u, days, body, hours=0):
    return {"author": U[u][0], "created": t(days, hours), "body": body}


def assign(by, days, frm, to, hours=0):
    return {
        "author": U[by][0],
        "created": t(days, hours),
        "items": [{
            "fieldType": "jira", "field": "assignee",
            "from": U[frm][0] if frm else None, "fromString": U[frm][1] if frm else None,
            "to": U[to][0] if to else None, "toString": U[to][1] if to else None,
        }],
    }


def status(by, days, frm, to, hours=0):
    ids = {"Backlog": "10000", "Selected for Development": "10001", "In Progress": "3", "Done": "10002"}
    return {"author": U[by][0], "created": t(days, hours), "items": [{
        "fieldType": "jira", "field": "status", "from": ids.get(frm, "1"), "fromString": frm, "to": ids.get(to, "3"), "toString": to}]}


issues = []


def issue(n, summary, itype, st, reporter, assignee, created, desc, comments=(), history=(), priority="Medium", due=None, labels=()):
    d = {
        "externalId": str(n), "key": f"PAY-{n}", "summary": summary, "issueType": itype, "status": st,
        "priority": priority, "reporter": U[reporter][0], "created": t(created),
        "updated": t(min([created] + [0])), "description": desc, "labels": list(labels),
        "comments": list(comments), "history": list(history),
    }
    if assignee:
        d["assignee"] = U[assignee][0]
    if due:
        d["duedate"] = due
    if st == "Done":
        d["resolution"] = "Done"
    issues.append(d)


# PAY-1 — the flagship: decisions, ping-pong, blocker, unanswered question
issue(1, "Migrate card tokenization to Vault v2", "Story", "In Progress", "sam", "arjun", 26,
      "h3. Goal\nMove all card tokens from the legacy tokenizer to Vault v2 so we can retire the on-prem HSM by Q1.\n\nh3. Acceptance criteria\n* New cards are tokenized in Vault v2\n* Existing v1 tokens keep working for recurring charges\n* Rollback plan documented and tested in staging",
      comments=[
          c("maya", 24, "Spiked this. Vault v2 tokens are 48 chars vs 32 today, so the `card_token` column and the mobile SDK both need changes."),
          c("sam", 23, f"{m('maya')} can we avoid a forced mobile app update? Store release takes ~10 days."),
          c("maya", 22, "We decided to keep issuing v1-format tokens to mobile clients for 90 days and translate server-side. No forced update."),
          c("piyush", 21, "Agreed. Going with dual-write: write to both tokenizers until the backfill finishes, then flip reads."),
          c("maya", 15, "Dual-write is live in staging. Backfill script is in `payments-tools/backfill_v2.py`. Remaining: prod KMS keys (PAY-4) and the rollback runbook."),
          c("arjun", 9, f"Picked this up from Maya. {m('maya')} where is the staging rollback test you mentioned — did it cover recurring charges?"),
          c("maya", 8, "Rollback was tested for one-off charges only. Recurring is not covered yet — that is the risky part."),
          c("sam", 4, f"{m('maya')} does the rollback plan also cover partial refunds on v2 tokens? Finance is asking before sign-off."),
          c("arjun", 2, "Still blocked on the prod KMS keys. Can't run the prod backfill dry-run without them."),
      ],
      history=[assign("sam", 26, None, "maya"), status("maya", 24, "Backlog", "In Progress"),
               assign("piyush", 10, "maya", "arjun"), assign("piyush", 6, "arjun", "maya"), assign("maya", 5, "maya", "arjun")],
      priority="High", labels=["vault-v2", "q1-hsm-retirement"])

# PAY-2 — solo context + stale
issue(2, "Retry storm on webhook delivery after provider outage", "Bug", "In Progress", "maya", "maya", 19,
      "After the Adyen outage on Nov 18 our webhook retries hammered merchant endpoints (40k req/min). Need exponential backoff with jitter and a per-merchant circuit breaker.",
      comments=[
          c("maya", 18, "Root cause: retry queue has fixed 5s delay and no cap. Prototype with exponential backoff + full jitter is on branch `webhooks/backoff`."),
          c("maya", 12, "Circuit breaker half done. Opens after 20 consecutive 5xx per merchant. Need to decide the cool-down window."),
      ],
      history=[status("maya", 18, "Backlog", "In Progress")], priority="High")

# PAY-3 — healthy, collaborative
issue(3, "Checkout: show saved cards first", "Story", "In Progress", "sam", "arjun", 14,
      "Returning customers should see their saved cards above the new-card form. Default to the most recently used card. Respect the 'remember card' consent flag.",
      comments=[
          c("arjun", 12, f"{m('sam')} should expired cards be hidden or shown greyed out?"),
          c("sam", 12, "Show them greyed out with an 'Update card' link — support says customers get confused when cards disappear."),
          c("arjun", 7, "Decision: we'll go with greyed-out expired cards and a max of 5 saved cards visible, with 'Show all'."),
          c("maya", 6, "Backend endpoint `/v2/customers/{id}/cards?sort=last_used` is ready in staging."),
          c("arjun", 1, "UI done behind the `saved_cards_first` flag. QA tomorrow."),
      ],
      history=[assign("sam", 14, None, "arjun"), status("arjun", 12, "Selected for Development", "In Progress")])

# PAY-4 — the blocker, thin spec
issue(4, "Provision KMS keys for Vault v2 in prod", "Task", "Selected for Development", "maya", "piyush", 16,
      "Need prod keys.", history=[assign("maya", 16, None, "piyush")], priority="High")

# PAY-5 — unanswered questions from PM
issue(5, "Refund API returns 500 for partial refunds over 30 days", "Bug", "In Progress", "sam", "maya", 9,
      "Partial refunds on charges older than 30 days fail with HTTP 500 `ledger_period_closed`. 37 support tickets this week.",
      comments=[
          c("maya", 8, "Reproduced. The ledger rejects writes into closed periods; we need to post the refund into the current period with a back-reference."),
          c("sam", 5, f"{m('maya')} can we hotfix by routing these to manual refunds until the fix ships? Support needs an answer for the 37 open tickets."),
          c("sam", 3, "Also — is this the same root cause as the EU duplicate-charge reports in PAY-12?"),
      ],
      history=[assign("sam", 9, None, "maya"), status("maya", 8, "Backlog", "In Progress")], priority="Highest")

# PAY-6 — orphaned
issue(6, "Fraud rules: velocity check per device fingerprint", "Story", "In Progress", "sam", None, 11,
      "Block more than 5 card attempts per device fingerprint in 10 minutes. Thresholds configurable per merchant.",
      comments=[
          c("piyush", 10, "Started the rule engine changes, then got pulled onto the payouts incident."),
          c("sam", 6, "Who is picking this up? Risk team wants it before the holiday peak."),
      ],
      history=[assign("sam", 11, None, "piyush"), status("piyush", 10, "Backlog", "In Progress"), assign("piyush", 7, "piyush", None)])

# PAY-7 — done
issue(7, "Settlement report timezone off by one day", "Bug", "Done", "sam", "maya", 30,
      "Daily settlement CSV uses UTC midnight; merchants in APAC see transactions on the wrong day.",
      comments=[c("maya", 28, "Fixed: report now uses the merchant's configured timezone."), c("sam", 27, "Confirmed with two APAC merchants. Closing.")],
      history=[assign("sam", 30, None, "maya"), status("maya", 29, "Backlog", "In Progress"), status("maya", 27, "In Progress", "Done")])

# PAY-8 — healthy model issue
issue(8, "Add idempotency keys to payout endpoint", "Story", "In Progress", "piyush", "piyush", 8,
      "h3. Why\nRetries on `POST /payouts` can double-pay sellers.\n\nh3. Acceptance criteria\n* `Idempotency-Key` header required\n* Same key + same body returns the original response for 24h\n* Same key + different body returns 422",
      comments=[
          c("maya", 7, f"{m('piyush')} should keys be scoped per merchant or global?"),
          c("piyush", 7, "Per merchant. We decided on a 24h TTL in Redis, persisted to Postgres for audit."),
          c("maya", 4, "Reviewed the PR — looks good. One nit on the 422 error body."),
          c("piyush", 1, "Addressed the nit. Rolling out to 10% of merchants today."),
      ],
      history=[status("piyush", 7, "Selected for Development", "In Progress")])

# PAY-9 — overdue, review
issue(9, "PCI scope review for new logging pipeline", "Task", "In Progress", "piyush", "maya", 20,
      "Confirm the new OpenTelemetry pipeline never receives PAN or CVV. Auditor needs our evidence pack.",
      comments=[
          c("maya", 17, "Added a redaction processor that drops any field matching PAN/CVV patterns before export."),
          c("piyush", 15, "Agreed to keep logs in-region (eu-west-1) only; no cross-region replication."),
          c("maya", 6, "Evidence pack 80% done. Waiting on the auditor's template."),
      ],
      history=[assign("piyush", 20, None, "maya"), status("maya", 18, "Backlog", "In Progress")], due="2026-12-04")

# PAY-10 — mobile crash, question to Maya
issue(10, "Mobile: 3DS challenge webview crashes on Android 15", "Bug", "In Progress", "sam", "arjun", 6,
      "Crash in `ThreeDSWebView` when the issuer page opens a new window. ~2% of Android checkouts affected.",
      comments=[
          c("arjun", 5, "Repro on Pixel 8 / Android 15. The issuer page calls window.open, which our webview blocks and then crashes."),
          c("arjun", 3, f"{m('maya')} do we have the list of issuers that use pop-ups? The backend logs should have the ACS URLs."),
          c("sam", 2, "Marking high — this is costing real conversions."),
      ],
      history=[assign("sam", 6, None, "arjun"), status("arjun", 5, "Backlog", "In Progress")], priority="High")

# PAY-11 — Maya's undocumented runbook, solo
issue(11, "Document the payout reconciliation runbook", "Task", "Selected for Development", "piyush", "maya", 13,
      "Only Maya knows the manual steps when the bank file and ledger disagree. Write it down.",
      comments=[c("maya", 13, "Will do after PAY-9. Steps live in my notes for now.")],
      history=[assign("piyush", 13, None, "maya")])

# PAY-12 — EU duplicate charges, handed from Sam to Maya
issue(12, "Investigate duplicate charge reports from EU customers", "Bug", "In Progress", "sam", "maya", 7,
      "Since Nov 30, ~60 EU customers report being charged twice for one order. All on SEPA Direct Debit.",
      comments=[
          c("sam", 7, "Collected 60 order IDs in the attached sheet. All SEPA, all merchants on the new checkout."),
          c("maya", 5, "Found it: SEPA mandate confirmation is retried by both the client and the webhook handler. We decided to make the webhook the single source of truth."),
          c("maya", 4, f"{m('piyush')} can we get a one-off refund script approved for the 60 affected orders?"),
          c("sam", 1, "Customer comms drafted. Waiting on the refund script before sending."),
      ],
      history=[assign("sam", 7, None, "sam"), assign("sam", 6, "sam", "maya"), status("maya", 5, "Backlog", "In Progress")], priority="Highest")

links = [
    {"name": "Blocks", "sourceId": "4", "destinationId": "1"},
    {"name": "Relates", "sourceId": "5", "destinationId": "12"},
    {"name": "Blocks", "sourceId": "2", "destinationId": "10"},
]

data = {
    "users": [{"name": v[0], "fullname": v[1], "email": v[2], "active": True} for v in U.values()],
    "links": links,
    "projects": [{"name": "Payments Platform", "key": "PAY", "type": "software", "issues": issues}],
}
open(os.path.join(_HERE, "pay_seed.json"), "w", encoding="utf-8").write(json.dumps(data, indent=1))
print(len(issues), "issues written")
