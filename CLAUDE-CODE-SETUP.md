# Using AGENTS.md with Claude Code

Setup takes about five minutes. The walkthrough after it shows the full lifecycle —
competitor analysis through Docker verification — as you would actually run it.

---

## The one thing that trips people up

**Claude Code reads `CLAUDE.md`, not `AGENTS.md`.**

Other tools (Cursor, Codex, some Copilot setups) read `AGENTS.md`. To keep one source of
truth instead of two files that drift apart, this bundle ships a tiny `CLAUDE.md` that
imports the real playbook:

```markdown
@AGENTS.md
```

That import syntax is native to Claude Code memory files. Imports resolve relative to the
file containing them and nest up to **4 levels deep**, so `AGENTS.md` can itself import
further files if you split it later.

A symlink (`ln -s AGENTS.md CLAUDE.md`) also works on macOS and Linux, but it breaks for
Windows teammates. The import is the portable choice.

> Related: `/init` reads an existing `AGENTS.md` (along with `.cursor/rules/`,
> `.windsurf/rules/`, `.clinerules`) when generating a `CLAUDE.md`. Don't run `/init` here —
> it would overwrite the import wrapper with a generated summary.

---

## Install

Unzip the bundle somewhere, then from **your repo root**:

```bash
BUNDLE=~/Downloads/agents-scaffold      # wherever you unzipped it

# 1. Playbook + the import wrapper Claude Code actually reads
cp "$BUNDLE"/AGENTS.md "$BUNDLE"/CLAUDE.md .

# 2. Templates
mkdir -p docs/adr docs/features docs/research
cp "$BUNDLE"/docs/adr/*.md docs/adr/
cp "$BUNDLE"/docs/features/_template.md docs/features/
cp "$BUNDLE"/docs/research/_template.md docs/research/

# 3. Claude Code config — slash commands, subagents, permissions
cp -r "$BUNDLE"/.claude .

# 4. Docker scaffolding — skip any file you already have
cp "$BUNDLE"/{Dockerfile.api,Dockerfile.web,.dockerignore,.env.example,Makefile} .
cp "$BUNDLE"/docker-compose*.yml .
mkdir -p infra && cp "$BUNDLE"/infra/nginx.conf infra/

# 5. Gitignore what must never be committed
printf '\n.env\nCLAUDE.local.md\n.claude/settings.local.json\n' >> .gitignore

git add -A && git commit -m "chore: add AGENTS.md engineering playbook and Claude Code config"
```

The Docker files assume a pnpm workspace with `apps/web`, `apps/api`, and `packages/types`.
Different layout? Keep them as a reference and ask Claude to adapt them:
*"Adapt Dockerfile.api and docker-compose.yml to this repo's actual structure — read the
workspace config first."*

Then fill in **§0 Project Context** in `AGENTS.md`. That table is what stops the agent
guessing about your stack. Leaving it blank is the single biggest cause of generic output.

Verify it loaded — start `claude` and run:

```
/memory      # should list CLAUDE.md and show AGENTS.md pulled in via the import
/context     # shows what is actually occupying the context window
```

---

## What each piece does

| Path | Purpose |
|---|---|
| `AGENTS.md` | The playbook. Tool-agnostic — Cursor and Codex read it too. |
| `CLAUDE.md` | Four-line wrapper that imports `AGENTS.md` + Claude Code specific notes. |
| `CLAUDE.local.md` | Your personal, uncommitted preferences. Gitignored. |
| `.claude/commands/*.md` | Slash commands, one per lifecycle phase. |
| `.claude/agents/*.md` | Specialist subagents with their own tools, model, and system prompt. |
| `.claude/settings.json` | Permission rules — committed, shared by the team. |
| `.claude/settings.local.json` | Your personal permission overrides. Gitignored. |
| `docs/adr/` | Architecture decisions. Read by the `architect` agent before it proposes anything. |
| `docs/features/` | Feature specs. The contract between Gate 1 and Gate 2. |
| `docs/research/` | Competitor analyses. |

### Memory hierarchy (highest precedence last)

1. Managed policy — `/etc/claude-code/CLAUDE.md` (Linux) or
   `/Library/Application Support/ClaudeCode/CLAUDE.md` (macOS)
2. User — `~/.claude/CLAUDE.md` — applies to all your projects
3. Project — `./CLAUDE.md` — committed, shared with the team ← **this bundle**
4. Local — `./CLAUDE.local.md` — yours only, gitignored

Files in subdirectories load on demand when Claude reads files there. So a monorepo can put
`apps/api/CLAUDE.md` with backend-only conventions and it only costs context when relevant.

---

## The commands

| Command | Phase | What it does |
|---|---|---|
| `/competitor-analysis <topic>` | 0 | Sourced market study → `docs/research/` |
| `/adr <decision>` | 1 | Weighted options analysis → `docs/adr/NNNN-*.md` |
| `/feature-spec <description>` | 2 · Gate 1 | Spec with Given/When/Then criteria |
| `/feature-plan <slug>` | 2 · Gate 2 | Implementation plan, no code written |
| `/feature-build <slug>` | 2 · Gates 3–6 | Layer-by-layer implementation with tests |
| `/test-gaps [path]` | 3 | Finds what coverage numbers hide, writes the missing tests |
| `/review [base]` | — | Full standards review of the current diff |
| `/docker-verify` | 4 | Cold-start check against the §6.5 checklist |

Arguments: `$ARGUMENTS` is everything you typed; `$1`, `$2` are positional. Subdirectories
namespace commands — `.claude/commands/db/migrate.md` becomes `/db:migrate`.

Two features these commands lean on:

- `!` runs a shell command and embeds its output into the prompt. `/review` uses
  `` !`git diff main...HEAD` `` so the diff arrives with the prompt instead of costing a tool call.
- `@` embeds a file or directory. `/feature-spec` pulls in the template that way.

### The subagents

| Agent | Model | Use it for |
|---|---|---|
| `architect` | opus | System design, tech selection, ADRs. Designs; never implements. |
| `code-reviewer` | opus | Pre-merge review. Fresh context = catches what you stopped seeing. |
| `test-writer` | sonnet | Writing and repairing tests, auditing suites for gaps. |
| `competitor-analyst` | opus | Market research with source discipline. |

Claude delegates to these automatically when a task matches the `description`, or you can
name one: *"use the architect agent to evaluate our job queue options."*

The real benefit is the **separate context window**. A reviewer that never saw you write the
code reviews it honestly; the same context that produced the code is biased toward approving it.

---

## Permissions

`.claude/settings.json` ships with sensible rules. Precedence is **deny → ask → allow**, and
first match wins — a deny beats an allow even if both match.

Pre-approved (read-only and routine): reads, greps, `pnpm test`, `make logs`, `git diff`.
Gated behind a prompt: `git push`, `make clean`, `make fresh`, schema edits, adding deps.
Blocked outright: reading `.env` and key files, `git push --force`, `git reset --hard`,
`docker system prune`, `DROP`/`TRUNCATE`.

Tune it for your repo. Patterns look like `Bash(make test:*)`, `Read(src/**)`,
`WebFetch(domain:docs.example.com)`, `Agent(code-reviewer)`.

Personal overrides go in `.claude/settings.local.json` — same shape, gitignored, and it does
not force your risk tolerance on teammates.

---

## Walkthrough — one feature, end to end

### Phase 0 · Competitor analysis

```
/competitor-analysis Indian online newspaper ad-booking portals — print classified and display
```

Produces `docs/research/competitor-analysis-*.md` with a sourced feature matrix and gap
analysis. Then push on it — the second pass is where the value is:

```
Which three gaps have the best opportunity-to-effort ratio, and what would have to be
true for each to be worth building?
```

### Phase 1 · Architecture

If the feature needs a decision (new datastore, new service, deviation from the decided stack
in `AGENTS.md` §3.1):

```
/adr how to store and version rate cards so historical bookings reprice identically
```

For a bigger design, use the agent directly, with real numbers:

```
Use the architect agent to design the pricing engine module. Constraints from the SRS:
recalculation under 2s for 20 line items, 10,000 outlets, 5M bookings, per-medium
strategies behind one interface, pure and stateless so it is exhaustively testable.
```

Give it real constraint numbers. Without them it invents plausible ones, and every downstream
decision inherits the fiction.

### Phase 2 · Feature development

```
/feature-spec multi-publication print booking with combined pricing (FR-PRT-02, US-ADV-01)
```

Naming the FR/US IDs in the request matters — the spec template requires them, and it keeps
the agent anchored to the SRS wording instead of paraphrasing it.

Review the spec yourself. Vague acceptance criteria here become vague tests later — this is
the cheapest place in the whole lifecycle to catch a misunderstanding.

Then enter plan mode with **`Shift+Tab`** (cycles permission modes; you want `plan`) and run:

```
/feature-plan multi-publication-print-booking
```

Plan mode blocks file edits until you approve, so the agent explores and proposes without
touching anything. Read the plan, push back, then approve. `Ctrl+G` opens it in your editor
if you want to change it directly.

```
/feature-build multi-publication-print-booking
```

It works through Gates 3–6 — data layer, backend, frontend, integration — announcing each.
Interrupt with **Esc** the moment it goes somewhere you did not intend. Redirecting after
three files is far cheaper than after thirty.

### Phase 3 · Testing

```
/test-gaps multi-publication-print-booking
```

Coverage percentages are the start, not the answer. This looks for the gaps a percentage
hides: untested error paths, missing authz cases, tests that would still pass if the feature
were deleted.

### Phase 4 · Docker verification

```
/docker-verify
```

Runs `make clean && make fresh`, times it, checks health, hot reload, logs, image sizes, and
non-root execution. The bar is a working app with seed data in under five minutes from cold.

### Before the PR

```
/review
```

Or, for genuine independence: *"Use the code-reviewer agent on the diff against main."*
Then fix what it found and re-run.

---

## Working well with it

**Fill in §0.** Non-negotiable. Everything else degrades to generic advice without it.

**Plan mode for anything non-trivial.** `Shift+Tab`. A wrong plan costs a minute to fix;
a wrong implementation costs an hour. `AGENTS.md` §4.2 requires an approved plan for
anything crossing more than ~3 files — plan mode is how you produce one.

**`/clear` between unrelated tasks.** Context from the last feature actively misleads the
next one. `/compact` is for when you need continuity but are running long; `/clear` is for a
genuine switch.

**Watch `/context`.** When it gets tight, quality drops before anything visibly breaks.

**Interrupt early with Esc.** Cheapest correction available.

**Ask for the trade-off, not the answer.** "What are three ways to do this and what does
each cost?" produces better decisions than "implement X" — and it surfaces the option you
had not considered.

**Make it argue with itself.** *"Review that as the code-reviewer agent"* or *"what's the
strongest case against this design?"* Fresh context finds what committed context defends.

**Keep the file honest.** When a command in §7 fails or a convention has changed, fix
`AGENTS.md` in the same PR. A playbook that lies is worse than none, because the agent
follows it confidently. Ask directly: *"§7 is out of date — verify each command against the
repo and update it."*

**Add project-specific rules as you find them.** Every time you correct the agent on
something that will recur, that correction belongs in `AGENTS.md`. Ten accumulated
corrections are worth more than anything generic in the starting file.

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Agent ignores the playbook | `CLAUDE.md` missing or the `@AGENTS.md` import is inside backticks (which makes it literal). Check with `/memory`. |
| Advice is generic | §0 Project Context is empty. Fill it in. |
| Slash command not listed | Wrong directory (must be `.claude/commands/`), or malformed YAML frontmatter — check the `---` fences. |
| Subagent never triggers | Its `description` is too vague. Rewrite it to say when to use it, and invoke it by name meanwhile. |
| Constant permission prompts | Add the pattern to `permissions.allow`. Use `.claude/settings.local.json` for personal ones. |
| Quality degrades mid-session | Context pressure. `/context` to confirm, then `/compact` or `/clear`. |
| Confidently wrong about the code | It is working from assumption. Tell it to read the specific files first — `AGENTS.md` §1.1 requires this, so cite the rule. |

---

## Source

Claude Code behaviour above (memory hierarchy, `@` imports and their 4-hop limit, slash
command format, subagent frontmatter, permission precedence, plan mode) verified against
the official documentation at <https://code.claude.com/docs> on 2026-08-24. Features move
quickly — if something here does not match your version, the docs win.
