# Relay for Jira — Privacy Policy

_Last updated: December 8, 2026_

Relay is a Forge app that runs entirely on Atlassian's infrastructure ("Runs on Atlassian"). It has **no external servers, no egress, no analytics and no third-party services**.

## What Relay reads
- Jira issues, comments, changelogs (history) and issue links in projects the app is installed on, using the `read:jira-work` scope.
- Basic user profile data (account ID, display name, avatar) using `read:jira-user`, to show who holds context.

All analysis happens inside the Forge function invocation and is not stored, except for the items below.

## What Relay stores (Forge app storage, inside your Atlassian site's data residency)
- Per-project settings (whether automatic handoff briefs are on).
- A log of the last 25 handoffs Relay performed per project: issue key, recipient display name, context-health score, counts of decisions and open questions, and a timestamp.
- A short-lived (90 second) marker per issue to avoid posting duplicate briefs.

## What Relay writes
- Comments on Jira issues (the handoff brief), and issue assignee changes when a user clicks "Hand off" in the Leave planner. It uses `write:jira-work` only for these.

## Sharing
Relay does not sell, share or transmit any data outside your Atlassian site.

## Deletion
Uninstalling Relay deletes its app storage per Atlassian's Forge data retention rules. Comments it posted remain on the issues like any other comment and can be deleted by Jira admins.

## Contact
Open an issue at https://github.com/piyush0213/relay-for-jira/issues.
