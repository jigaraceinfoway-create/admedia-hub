# AdMedia Hub — Engineering Playbook & Scaffold

Process, templates and local infrastructure for building **AdMedia Hub**, a multi-tenant
advertisement booking, production and settlement platform spanning Print, Digital, TV and
Radio. Written for AI coding agents (Claude Code, Cursor, Codex) and the humans reviewing them.

Start with **`CLAUDE-CODE-SETUP.md`** — install steps and an end-to-end walkthrough.

## Contents

```
AGENTS.md                       The playbook, specific to this project. Tool-agnostic.
CLAUDE.md                       Import wrapper — Claude Code reads this, not AGENTS.md.
CLAUDE-CODE-SETUP.md            Setup + usage guide.  ← start here

docs/requirements/              The specification baseline.
  AdMedia_Hub_Requirements.docx   Business Requirements (BRD)
  AdMedia_Hub_SRS.docx            Software Requirements Specification v1.0

.claude/
  settings.json                 Permission rules (deny → ask → allow).
  commands/                     One slash command per lifecycle phase.
    competitor-analysis · adr · feature-spec · feature-plan
    feature-build · test-gaps · review · docker-verify
  agents/
    architect · code-reviewer · test-writer · competitor-analyst

docs/
  adr/0000-template.md          ADR template with weighted options analysis.
  adr/0001-...                  The ADR that establishes ADRs.
  features/_template.md         Feature spec — FR/US traceability, Given/When/Then criteria.
  research/_template.md         Competitor analysis report.

Dockerfile.api / Dockerfile.web       Multi-stage, non-root, healthchecked, dev targets.
docker-compose.yml                    db · cache · storage · mail · migrate · api · worker · web
docker-compose.override.yml           Dev: bind mounts, hot reload, debugger port.
docker-compose.prod.yml               Production-like run behind nginx.
infra/nginx.conf  .dockerignore  .env.example  Makefile
```

## The ten domain invariants

`AGENTS.md` §1.1 is the part that matters most. Each maps to a requirement, and breaking any
is a production incident rather than a bug:

| | Invariant |
|---|---|
| I-1 | Partner data isolation — enforced at the query layer, not the UI |
| I-2 | `partner_cost` / `portal_margin` never reach advertiser or partner surfaces |
| I-3 | Rate cards, creative versions, status history and audit logs are append-only |
| I-4 | Bookings price at the rate card active when they were booked |
| I-5 | One central status-transition function; invalid transitions rejected |
| I-6 | Audit records commit in the same transaction as the change they describe |
| I-7 | Money is `DECIMAL(14,2)` / `Decimal`, never a JS float |
| I-8 | Payment capture and webhooks are idempotent |
| I-9 | A Release Order references only a `Creative Locked` version |
| I-10 | Nothing business-configurable is hard-coded — it is master data |

`AGENTS.md` §5.3 turns each into a mandatory test suite.

## Stack

pnpm monorepo · Next.js (App Router) + NestJS + TypeScript · PostgreSQL 16 + Prisma ·
Redis + BullMQ · S3-compatible object storage (MinIO locally) · REST/JSON at `/api/v1`.

The decisions already made and their rationale are in `AGENTS.md` §3.1 — including why this
is a modular monolith rather than microservices. Deviating is allowed; deviating silently
is not (§3.3 is the selection gate, `docs/adr/` is where the argument goes).

Current delivery phase: **Phase 1 MVP — Print only.** Build Print behind the medium-agnostic
workflow engine, not instead of it.

## First steps

1. Copy the files in (see `CLAUDE-CODE-SETUP.md`).
2. Adjust `AGENTS.md` §0 if your repo layout or module names differ from the assumed ones.
3. Resolve or explicitly defer the SRS §9.2 open items: GST rates, launch payment gateways,
   SLA targets, approval-matrix thresholds. Until signed off, they are configuration with a
   labelled default — never a hard-coded guess. Every one of them is editable at
   `/admin` (Admin and Portal Owner only), alongside the values the SRS never specified
   at all: page geometry, ad size presets, cancellation bands and commission models.
   A default that cannot be changed there is a hard-coded constant, which §1.1 I-10
   treats as a defect.
4. `make init && make fresh`, then verify against the §6.5 checklist.

## Deploying

`docs/deployment/render.md` walks through a free-tier deployment (Render for the
services, Neon for Postgres, Cloudflare R2 for files, Resend for email) using the
committed `render.yaml` blueprint. It is a demo posture, not a production one —
the guide lists what you give up and what to buy first when that stops being
acceptable.

## Verified

All three compose configurations (base, base+override, base+prod) pass `docker compose config`
with all eight services. The Makefile parses. Claude Code specifics in the setup guide were
checked against <https://code.claude.com/docs> on 2026-08-24.
