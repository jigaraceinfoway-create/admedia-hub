---
description: Gate 2 — produce a technical implementation plan from an approved spec
argument-hint: <feature-slug>
allowed-tools: Read, Glob, Grep, Bash(git:*), Bash(ls:*)
---

Produce the Gate 2 technical plan (`AGENTS.md` §4.2) for the feature: **$ARGUMENTS**

Read the spec first:
@docs/features/

Do not write or edit any files in this step. Use plan mode discipline: read, then propose.

The plan must contain:

1. **Files to create or modify**, each with a one-line statement of intent. Read the files
   you intend to change — no plan against an assumed API surface.
2. **Data model diff** and migration strategy, including the exact migration order (add
   nullable → backfill → constrain → drop, across separate deploys where needed) and how
   the `down` migration behaves.
3. **API contract diff.** Is it breaking? If so: version, deprecation window, client migration.
4. **Sequencing** — an ordered list of commits where every step leaves `main` shippable.
5. **Test plan** — what is unit, what is integration, what is E2E, mapped to the acceptance
   criteria by number. Every AC must appear at least once.
6. **Estimated diff size.** If it exceeds ~600 lines, split the feature and propose the split.
7. **Risks** — what could go wrong, and the cheapest thing that would de-risk it early.
8. Any ADR needed under §3 (new dependency, datastore, or a deviation from the default stack).

Then stop and wait for my approval. Do not begin implementation.
