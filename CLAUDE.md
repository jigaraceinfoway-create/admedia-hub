# CLAUDE.md — AdMedia Hub

This project's engineering playbook lives in `AGENTS.md` so that every AI tool
(Claude Code, Cursor, Copilot, Codex) reads the same rules from one file.

Claude Code loads that file through the import below. Do not duplicate content here.

@AGENTS.md

---

## Requirements baseline

The specification lives in `docs/requirements/`:

- `AdMedia_Hub_Requirements.docx` — Business Requirements (BRD)
- `AdMedia_Hub_SRS.docx` — Software Requirements Specification v1.0

Read the relevant SRS section before implementing anything. Requirements carry stable IDs
(`FR-PRT-04`, `US-MPT-03`, `NFR-PERF-01`) — cite them in specs, commits, PRs and test names.
Where this file or `AGENTS.md` disagrees with the SRS on *what* to build, the SRS wins;
flag the contradiction rather than silently choosing.

`.docx` is not directly readable — extract it once with:

```bash
pnpm dlx officeparser docs/requirements/AdMedia_Hub_SRS.docx > docs/requirements/SRS.txt
```

or use `python-docx`. Keep the extracted text out of git if it duplicates the source.

---

## Claude Code specific notes

- Use plan mode (`Shift+Tab`) for anything crossing more than ~3 files. `AGENTS.md` §4.2
  requires an approved technical plan before implementation — plan mode is how you produce it.
- Slash commands for each lifecycle phase live in `.claude/commands/`. Run `/help` to list them.
- Specialist subagents live in `.claude/agents/` (`architect`, `code-reviewer`, `test-writer`,
  `competitor-analyst`). Invoke explicitly when you want that lens.
- Run `/context` before long sessions and `/clear` between unrelated tasks. A stale context
  is a common source of wrong assumptions about this codebase.
- Personal, uncommitted preferences go in `CLAUDE.local.md` (gitignored), not in this file.

## The five things most likely to go wrong here

Stated plainly because they are easy to get wrong and expensive to discover late — the
full statements are `AGENTS.md` §1.1:

1. **Partner data isolation** — one media partner must never see another's data. Filter by
   tenant at the query layer on every partner-scoped endpoint, and test it.
2. **`partner_cost` / `portal_margin`** must never reach an advertiser or partner response,
   log, export or dashboard.
3. **Money is `Decimal`, never a JS `number`.** Rounding is explicit and totals reconcile.
4. **History is append-only** — rate cards, creative versions, status history, audit logs.
   Corrections create new versions.
5. **Nothing business-configurable is hard-coded.** Premiums, multipliers, commission rates,
   discount thresholds and SLA targets are master data. A literal `0.25` in pricing code
   is a defect.
