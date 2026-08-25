---
description: Gates 3-6 — implement an approved plan layer by layer, with tests
argument-hint: <feature-slug>
---

Implement the approved plan for: **$ARGUMENTS**

Spec: @docs/features/
Follow `AGENTS.md` §4.3 – §4.6 in order. Announce each gate as you enter it, and do not
start a gate until the previous one is green.

**Gate 3 — Data layer**
Update the schema, generate the migration, then **read the generated SQL**. Verify: new
columns on existing tables are nullable, every FK and every `WHERE`/`ORDER BY` column is
indexed, and no accidental table rewrite. Write and test the `down` path. Update seed data.
Apply and roll back locally before moving on.

**Gate 4 — Backend**
Order: contract → types → repository → service → controller → wiring.
Repository does data access only; service holds the business rules and transaction
boundaries; controller stays thin. AuthZ on every endpoint, checked against the resource,
not just the role. Never leak an ORM model to an HTTP response. Write the service unit
tests as you go, not afterwards.

**Gate 5 — Frontend**
Order: types → API client → data hooks → presentational components → page composition →
states → accessibility. Build against fixtures before wiring real data. All four async
states handled. Forms schema-validated with errors tied to inputs via `aria-describedby`.
No layout shift.

**Gate 6 — Integration**
Run `make up`, exercise the feature by hand end to end, then test the unhappy paths:
network failure, API 500, expired session, concurrent edit, empty dataset, large dataset.
Browser console and API logs must both be clean. Verify the feature flag both on and off.

Rules throughout:

- Every acceptance criterion in the spec ends up with a test that would fail without the code.
- No `any`, no `@ts-ignore`, no `console.log`, no commented-out code, no new TODOs.
- Conventional Commits, one concern per commit.
- If something in the plan turns out to be wrong, stop and tell me rather than improvising
  a different architecture.
- If the same fix fails twice, stop and ask.

Finish with `make check`, then report exactly what passed and what did not. Do not describe
the feature as done if anything is red.
