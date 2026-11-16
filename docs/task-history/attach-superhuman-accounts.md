# Attach Superhuman Accounts

## What & Why

Attach the two already-authorized Superhuman connections to this Repl so the agent can use each account's Superhuman tools. The current session is in Planner mode and cannot attach integrations directly, so this follow-up must be completed by an agent with environment-change permissions.

## Done looks like

- Both Superhuman connections are attached and callable in this Repl.
- Each connection is verified through its linked-account metadata without opening mailbox content or changing account settings.
- The user receives a concise confirmation of which connections are ready; email addresses are masked and no message contents are exposed.
- No email is sent, drafted, modified, or otherwise changed during setup.

## Out of scope

- Reading or summarizing email, contacts, calendar events, or attachments.
- Sending messages, creating drafts, changing defaults, sharing threads, or modifying mailbox settings.
- Adding Superhuman functionality to the QC Platform application.

## Steps

1. **Attach the authorized connections** — Attach both Superhuman integration handles already authorized for this Repl, keeping each connection separate and not selecting a new default account.
2. **Verify connection metadata only** — Confirm both integrations are ready and use the account-list capability to verify each linked account without querying mail, calendar, contacts, or message contents.
3. **Report setup status safely** — Tell the user which connections are available, masking account addresses and noting any connection that could not be attached; do not expose credentials or mailbox data.

## Relevant files

- `.local/integration_skills/superhuman_35d42c46_mcp/SKILL.md`
- `.local/integration_skills/superhuman_cba75b80_mcp/SKILL.md`
- `.local/skills/query-integration-data/SKILL.md`
- `.local/custom_skills/handle-personal-and-sensitive-data/SKILL.md`
