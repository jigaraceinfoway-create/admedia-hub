---
description: Draft an Architecture Decision Record with real options analysis and a weighted score
argument-hint: <the decision to make, e.g. "queue for background jobs">
allowed-tools: Read, Write, Glob, Grep, WebSearch, WebFetch, Bash(ls:*)
---

Draft an ADR for: **$ARGUMENTS**

Follow `AGENTS.md` §3 and the template at @docs/adr/0000-template.md.

Existing decisions — read these first and tell me if this ground is already covered:
@docs/adr/

Before proposing any option, write down the constraints from §3.1: functional scope, scale
targets, latency and availability budget, consistency needs, compliance, **team reality**,
budget, and time horizon. If you do not know a constraint, ask me for it or state your
assumption in the ADR — do not quietly invent a number.

Then:

1. Identify the next ADR number by listing `docs/adr/`.
2. Evaluate **at least three** options. One must be "extend what we already have" or
   "do nothing", and you must take it seriously rather than setting it up to lose.
3. Score each against the weighted criteria in §3.2 and show the table.
4. Apply the selection heuristics honestly: prefer boring technology; Postgres until it
   demonstrably cannot; a modular monolith under ~15 engineers; count the local-dev, CI,
   and on-call cost of every new datastore or runtime; when two options are within ~10%,
   pick the one the team already knows.
5. Write `docs/adr/NNNN-<slug>.md` with status `Proposed`.

The Consequences section must contain real negatives. An ADR with no downsides is a sales
pitch and I will reject it. The "Revisit when" trigger must be concrete — a threshold, a
cost line, or a date — not "when requirements change".

If the decision changes local development, note what `docker-compose.yml`, `.env.example`,
and `make fresh` need in the follow-up checklist.
