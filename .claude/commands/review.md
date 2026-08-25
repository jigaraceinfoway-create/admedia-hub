---
description: Review the current diff against the AGENTS.md standards before opening a PR
argument-hint: [base branch, defaults to main]
allowed-tools: Read, Glob, Grep, Bash(git:*), Bash(pnpm:*), Bash(make:*)
---

Review the current changes as a demanding senior reviewer. Base: **$1** (default `main`).

Changed files:
!`git diff --stat ${1:-main}...HEAD`

Full diff:
!`git diff ${1:-main}...HEAD`

Review against `AGENTS.md` §4.7, §5, §8, and §9. Read the surrounding code — a diff alone
hides the context that makes a change wrong.

Check, in this order:

**Correctness** — logic errors, off-by-one, unhandled promise rejections, missing `await`,
error paths that swallow failures, race conditions on concurrent writes.

**Security (§8)** — authZ checked against the resource and not just the role; input
validated at the boundary; parameterized queries only; mass-assignment protection; no
secrets or PII in logs; no stack traces to clients; rate limits on auth and expensive
routes; `dangerouslySetInnerHTML` with unsanitized content.

**Data layer** — migration reversible; new columns nullable on populated tables; indexes for
FKs and filtered/sorted columns; transaction boundaries around multi-write operations;
N+1 queries in any list endpoint.

**Tests (§5)** — does each acceptance criterion have a test? Do the tests assert behaviour
or merely restate the implementation? Would any of them pass if the feature were deleted?
Any source of flakiness (real clocks, randomness, sleeps, shared state, order dependence)?

**Frontend** — all four async states; accessible names and keyboard paths; no layout shift;
`'use client'` pushed to the leaf.

**Performance (§9)** — unbounded queries, missing pagination, unnecessary client bundle
weight, caching without an invalidation story.

**Hygiene** — dead code, debug output, `any`, `@ts-ignore`, leftover TODOs, unrelated
refactors bundled in, dependencies that do not earn their place, `.env.example` not updated.

Output format: findings grouped as **Blocking / Should fix / Nit**, each with file:line, what
is wrong, why it matters, and the concrete fix. Then a one-line verdict: approve, approve
with comments, or request changes. If you find nothing blocking, say so plainly rather than
inventing something to justify the review.
