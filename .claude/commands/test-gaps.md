---
description: Find what the test suite does not actually cover, and write the missing tests
argument-hint: [path or feature-slug]
allowed-tools: Read, Write, Edit, Glob, Grep, Bash(pnpm:*), Bash(make:*), Bash(git:*)
---

Audit test coverage for: **$ARGUMENTS** (whole repo if empty). Follow `AGENTS.md` §5.

Coverage numbers are the starting point, not the answer. A file at 95% can still be
untested in every way that matters.

1. Run `make cov` and report the real numbers for the target area.

2. Then find the gaps that coverage percentages hide:
   - **Acceptance criteria** in the relevant spec with no corresponding test
   - **Error paths** — the `catch` blocks and non-2xx branches that never execute in tests
   - **AuthZ** — is there a test where a user requests another user's resource? (§5.3)
   - **Edge cases** — null, empty string, empty array, zero, negative, max length, unicode,
     duplicate submit, concurrent write, expired token, wrong tenant
   - **Integration boundaries** — is anything we own mocked where a real container should be used?
   - **Migrations** — is the `down` path tested?
   - **N+1** — do list endpoints assert their query count?
   - **Tests that assert nothing meaningful** — would they still pass if the feature were deleted?
   - **Flakiness** — real clocks, `Math.random`, sleeps, shared state, order dependence

3. Rank the gaps by risk: what breaks in production if this is wrong, times how likely it is.

4. Write the missing tests for the top gaps, highest risk first. Test behaviour, not
   implementation — a pure refactor must not break them. Arrange–Act–Assert, one behaviour
   per test, names that read as sentences. Use factories, not shared fixtures. Query by
   accessible role or label on the frontend.

5. Prove each new test earns its place: show it failing against deliberately broken code
   (or explain precisely how it would fail), then passing.

Report: gaps found, tests added, gaps deliberately left with the reason, and the coverage
delta. Do not pad the suite with tests that exist only to move the number.
