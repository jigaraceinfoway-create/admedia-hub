# AGENTS.md — AdMedia Hub

Operating manual for AI coding agents working in this repository.
Covers the full lifecycle: **competitor analysis → architecture → feature development → testing → local deployment on Docker.**

Read this file completely before your first action. When it conflicts with a general instinct, **this file wins**. When it conflicts with an explicit human instruction in the current conversation, **the human wins** — but say which rule you are setting aside and why.

The two source documents are the baseline for everything here:

- `docs/requirements/AdMedia_Hub_Requirements.docx` — Business Requirements (BRD)
- `docs/requirements/AdMedia_Hub_SRS.docx` — Software Requirements Specification (SRS v1.0)

Where this file and the SRS disagree, **the SRS wins on requirements** and this file wins on engineering process. Flag the contradiction rather than silently picking one.

---

## 0. Project Context

**AdMedia Hub** is a multi-tenant advertisement booking, production and settlement marketplace connecting advertisers, the portal, creative teams, and media partners (newspapers, TV channels, radio stations, digital platforms) across **Print, Digital, TV and Radio**, extensible to OOH, Cinema, Influencer and OTT.

One shared workflow engine drives every medium:

```
Campaign → Booking → Creative → Approval → Payment → Release Order
        → Schedule → Publication → Proof → Invoice → Commission → Settlement
```

**Only the Media Configuration and Pricing Engine vary per medium.** This is the load-bearing architectural principle (BRD §13). Any proposal that forks the workflow engine per medium is wrong by default and needs an ADR to justify itself.

| Field | Value |
|---|---|
| Repo layout | pnpm monorepo — `apps/web`, `apps/api`, `packages/types`, `packages/pricing` |
| Frontend | Next.js (App Router) + TypeScript + Tailwind |
| Backend | NestJS + TypeScript, REST/JSON, versioned at `/api/v1` |
| Database | PostgreSQL 16 + Prisma |
| Cache / queue | Redis + BullMQ (notifications, PDF generation, settlement runs, dashboard aggregation) |
| Object storage | S3-compatible (creatives, proofs, invoices) — MinIO locally |
| Money | `DECIMAL(14,2)`, INR, Prisma `Decimal`. **Never a JS `number`.** |
| Local runtime | Docker Compose (§6) |
| Market | India — GST, INR, UPI/Razorpay/Cashfree/PayU, WhatsApp notifications |
| Current phase | **Phase 1 (MVP): Print only** |

### Delivery roadmap (BRD §14)

| Phase | Scope |
|---|---|
| **1 — MVP** | Advertisers, **Print**, media partners, pricing, quotes, booking, creative, approval, payment, release orders, proof, basic dashboards |
| 2 | TV, Radio, Digital |
| 3 | Advanced finance, commissions, settlements, analytics |
| 4 | AI media planner, creative/copy generation, recommendations |
| 5 | Mobile apps, partner APIs, automated publishing integrations |

Print is first deliberately: it exercises the hardest parts — rate cards, sizing, multi-publication booking, creative approval, release orders, partner settlement — before other media are layered on. **Build Print-specific code behind the medium-agnostic abstraction, not instead of it.** If a Print feature cannot be expressed through the shared engine, that is a design signal worth raising, not a reason to special-case it.

### Module map (`apps/api/src/modules/`)

| Module | Owns | FR series |
|---|---|---|
| `identity` | users, roles, permissions, organizations, auth | FR-AUTH |
| `advertisers` | advertisers, contacts, credit terms | FR-ADV |
| `partners` | media partners, publications, editions, channels, stations, platforms | FR-MPP, FR-MST |
| `catalog` | master data — geo, ad categories/types/sizes, positions, placements, holidays | FR-MST, FR-MED |
| `rates` | rate cards, rate rules, discount rules, tax rules | FR-PRC |
| `pricing` | the pricing engine (pure, stateless) | FR-PRC |
| `quotes` | quotations and conversion to booking | FR-QUO |
| `campaigns` | campaigns, bookings, booking items, **status engine** | FR-CAM |
| `creatives` | creative requests, versions, approvals, design jobs | FR-CRE |
| `approvals` | verification checklist, approval matrix routing | FR-APR |
| `payments` | payment capture, gateway webhooks, idempotency | FR-PAY |
| `release-orders` | RO generation and transmission | FR-REL |
| `scheduling` | media confirmations, schedules, proofs | FR-POP |
| `finance` | invoices, credit/debit notes, refunds, settlements, three ledgers | FR-FIN |
| `commissions` | commission models and computation | FR-COM |
| `notifications` | email / SMS / WhatsApp / in-portal | FR-NOT |
| `tasks` | auto task creation, SLA tracking | FR-TSK |
| `reporting` | standard reports, dashboards, exports | FR-RPT |
| `documents` | attachments across all modules | FR-API |
| `audit` | audit log, status history | FR-SEC |

Cross-module calls go through a module's **public service interface**. Never import another module's repository or Prisma model directly.

### Glossary

**RO** Release Order · **RODP** Run of Day Part · **GMV** gross advertiser-facing booking value · **Published Rate** media owner's official rate · **Procurement Rate** what the portal pays the partner · **Selling Rate** what the advertiser pays · **Portal Margin** selling − procurement − tax · **Creative Locked** the immutable approved artwork version an RO may reference · **Outlet** a publication edition, TV channel, radio station, or digital platform.

---

## 1. Operating Rules

### 1.1 Domain invariants — never violate these

These are not style preferences. Each maps to a requirement, and breaking any of them is a production incident, not a bug. If a task appears to require breaking one, **stop and escalate (§11)**.

**I-1 · Partner data isolation.** A media partner user must never retrieve another partner's bookings, financials, or documents — enforced at the **query and authorization layer**, not the UI. Every partner-scoped query filters by the authenticated partner's `organization_id`. An attempt to access another partner's resource returns an authorization error, never the data. *(FR-AUTH-03, NFR-SEC-02, US-MPT-03)*

**I-2 · Margin confidentiality.** `partner_cost` and `portal_margin` are visible only to Admin and Portal Owner roles. They must never appear in an advertiser-facing or partner-facing DTO, log line, error message, export, or dashboard aggregate. Field-level authorization, applied at serialization. *(FR-PRC-03, FR-SEC-03)*

**I-3 · History is append-only.** Rate cards, creative versions, status history and audit logs are **never** updated in place or deleted. Corrections create a new version. Expired rate cards are retained forever because historical bookings reference them. *(NFR-DATA-01, FR-PRC-04, FR-CRE-02)*

**I-4 · Bookings price at the rate active when they were booked.** `booking_items.rate_card_id` locks the rate card at booking time. Changing a rate master affects future bookings only. *(US-ADM-02)*

**I-5 · The status engine rejects invalid transitions.** Every booking status change goes through one central transition function that validates the move against the allowed graph (§0 appendix / SRS §9.1) and writes a `status_history` row with previous status, new status, user, timestamp and remarks — **in the same transaction**. No module writes `booking.status` directly. *(FR-CAM-02, FR-CAM-03)*

**I-6 · Audit is atomic with the change.** No financial-impacting action — price override, discount, refund, credit approval, creative approval, date change, cancellation, commission change — commits without its audit record in the same transaction, capturing old value, new value, actor, timestamp and IP. *(NFR-AUDIT-01, FR-SEC-02)*

**I-7 · Money is exact.** All monetary values are `DECIMAL(14,2)` in Postgres and `Prisma.Decimal` in code. Never `number`, never floating-point arithmetic, never `parseFloat`. Rounding is explicit, half-up, at defined boundaries only. Every amount carries its currency. Totals must reconcile: `selling_price = base + premiums + creative_fee − discount + service_fee + tax`, and `portal_margin = selling_price − partner_cost − tax`.

**I-8 · Payments are idempotent.** No booking or invoice is ever charged twice. Payment capture and gateway webhooks require an idempotency key; a replayed webhook is a no-op returning the original result. *(FR-PAY-02, NFR-REL-01)*

**I-9 · A Release Order references only a Creative Locked version.** RO generation fails loudly if the referenced creative version is not `Locked`. *(FR-CRE-03, FR-REL-01)*

**I-10 · Nothing business-configurable is hard-coded.** Position premiums, colour multipliers, time-band multipliers, commission rates, discount thresholds, approval-matrix tiers, SLA targets, tax rates, cancellation policies and per-medium workflows are **all** admin-configurable master data. A literal like `0.25` for a Page-3 premium in application code is a defect. *(SRS §2.4, FR-PRT-04, FR-TV-02)*

### 1.2 Requirement traceability

This project is specified with stable identifiers. Use them.

- Every feature spec names the **FR** and **US** IDs it implements.
- Every PR description lists the FR IDs it satisfies.
- Every acceptance-criteria test carries the ID in its name or a comment: `// US-MPT-03`.
- When you cannot find a requirement covering the behaviour you are about to build, **say so** — either it is out of scope, or the SRS has a gap worth recording. Do not invent requirements and implement them silently.
- Open items in SRS §9.2 (GST rates, launch payment gateways, SLA values, approval thresholds) are **unconfirmed**. Build them as configuration with a clearly-labelled default; never hard-code a guess as if it were signed off.

### 1.3 General rules

1. **Understand before you write.** Read the relevant code, tests, SRS section, and existing migrations first. Never write against an assumed API surface — open the file.
2. **No invented facts.** Every competitor claim, benchmark, pricing figure, or library capability traces to a source you opened. Unverified claims are marked `[UNVERIFIED]` and stay out of recommendations.
3. **Plan before large changes.** Anything touching more than ~3 files, adding a dependency, or changing the schema gets a written plan approved first (§4.2).
4. **One concern per commit, one feature per branch.** Conventional Commits (`feat:`, `fix:`, `chore:`, `refactor:`, `test:`, `docs:`, `perf:`, `build:`, `ci:`). Reference the FR ID: `feat(pricing): apply position premium from rate master (FR-PRT-04)`.
5. **Tests ship with code.** A feature PR with no tests is incomplete, not "phase one".
6. **Never commit secrets.** `.env` is gitignored; `.env.example` is committed with every key and dummy values. Generated credentials go to the user, never into a tracked file.
7. **Never run destructive commands without approval**: `git push --force`, `git reset --hard` on shared branches, `DROP`/`TRUNCATE` outside a local container, `docker system prune -a`, `rm -rf` outside a build dir.
8. **Migrations are forward-only and reversible.** Every migration has a tested `down`. Never edit a merged migration.
9. **Leave the campsite cleaner** — but never bundle unrelated refactors into a feature PR.
10. **Stop and ask when blocked.** Same fix failing twice, or a genuinely ambiguous requirement: stop. Do not thrash.
11. **State your uncertainty.** "I believe X, confidence medium, here's what would confirm it" beats confident wrongness.
12. **Report what actually happened.** If tests fail, say so. Never call partial work done.

### 1.4 Definition of Done

- [ ] Every acceptance criterion in the spec has a passing test, tagged with its US/FR ID
- [ ] Domain invariants §1.1 relevant to this change are covered by tests (isolation, margin, immutability, status transitions, money, idempotency)
- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass
- [ ] Coverage on changed lines ≥ 80%; **100% on pricing, commission, tax, refund, and permission logic**
- [ ] Runs cleanly in the Docker stack from a cold `make fresh`
- [ ] Migrations apply and roll back cleanly
- [ ] No new `TODO`, `console.log`, `any`, `@ts-ignore`, or commented-out code
- [ ] No hard-coded business value that belongs in master data (I-10)
- [ ] `.env.example`, README, and the OpenAPI spec updated if the surface changed
- [ ] Self-review of the diff completed (§4.7)

---

## 2. Phase 0 — Competitor & Market Analysis

Run before designing a new user-facing area, before a phase kickoff, and quarterly for existing areas. **Purpose: find the decisions the market has already made for us, and the gaps worth attacking.**

### 2.1 Scope the study

State before starting: the decision this informs, which competitors are in scope, which dimensions matter to *our* users, and the depth/deadline. If unknown, pick the most reasonable interpretation and **state it in the first paragraph of the output**.

Competitor categories for this product — **discover and verify the actual named players yourself, do not assume from memory**:

- **Indian online ad-booking portals** — self-service newspaper classified and display booking sites. Our closest direct comparison for the Print MVP.
- **Traditional media buying agencies** — the offline incumbent. Their process is the workflow we are digitising.
- **Ad ops / media planning platforms** — campaign management, rate card handling, RO workflows for agencies.
- **Programmatic and self-serve digital platforms** — relevant from Phase 2; the UX bar advertisers already expect.
- **The "do nothing" baseline** — WhatsApp and spreadsheets between advertiser, agency and publication. This is the real competitor for most of the market. Include it as a row.

### 2.2 Gather (in this order)

| Source | What to extract |
|---|---|
| The product itself — free tier, trial, demo | Real booking flow, how many steps to a price, where jargon leaks through |
| Pricing / rate display | Do they show rates publicly? Rate card transparency is a differentiator |
| Public docs & API reference | Data model, partner integrations, extensibility |
| Changelog (12 months) | Velocity and direction of travel |
| Review sites, Reddit, industry forums | Recurring complaints — where the gaps are |
| Job postings | Their stack, and what they are about to build |
| Compliance page (GST handling, invoicing, DPA) | The enterprise-readiness bar we must clear |

Public sources only. No login walls you were not given, no ToS violations, no impersonating an advertiser or partner.

### 2.3 Dimensions that matter for this product

Weight the feature matrix toward what our SRS says is hard, because that is where a competitor's real capability shows:

- Time from landing page to a **priced, bookable** print ad (our core UX bet: no rate-card knowledge required)
- Multi-publication / multi-edition booking with combined pricing
- Whether creative design is offered as a service, and how the approval loop works
- Media partner self-service: does the publication get a portal, or a phone call?
- Release order and proof-of-publication handling
- Commission, settlement and three-ledger finance — usually the weakest area, and our best moat
- GST-compliant invoicing
- Mobile booking experience

### 2.4 Output

`docs/research/competitor-analysis-<topic>-<YYYY-MM>.md` using `docs/research/_template.md`.

Every matrix cell carries a source or `❓ unknown`. Never guess a cell. Separate **observed** (we used it) from **claimed** (their marketing says so). At least one recommendation must be uncomfortable — if everything confirms the current roadmap, the analysis was too shallow. Feed gaps into the backlog as candidate features with FR IDs where they map to existing requirements.

---

## 3. Phase 1 — Architecture & Technology Selection

Trigger: new module, a feature that materially changes the data model, a scaling problem, or adding any dependency that would be painful to remove.

### 3.1 Decisions already made

Do not relitigate these without an ADR that supersedes the reasoning:

| Decision | Rationale |
|---|---|
| **Modular monolith**, not microservices | The workflow engine is one transactional story from booking to settlement. Distributed transactions across Booking → Payment → RO → Invoice would be the dominant source of bugs. Module boundaries are enforced in code, so extraction stays possible later. |
| **PostgreSQL as system of record** | Financial data needs ACID, exact decimals, and multi-row transactional integrity. Read replicas cover reporting load (SRS §2.3). |
| **Prisma** | Type-safe queries shared with the frontend via generated types; migration tooling with a reviewable SQL diff. |
| **Redis + BullMQ for async work** | Notifications, PDF generation, dashboard aggregation and settlement runs are the only genuinely async workloads. No broker needed at this scale. |
| **API-first, `/api/v1`** | Mandated by FR-API-01/02 — the web UI consumes the same documented API partners will. Not an integration layer bolted on later. |
| **S3-compatible object storage** | Creatives (PSD/AI/MP4) and proofs are large binaries; they never belong in Postgres. |

### 3.2 Establish constraints before any new choice

Never name a technology before writing down: functional scope; scale targets (**baseline: 10,000 outlets, 5M bookings, per NFR-SCALE-01**); latency budget (**pricing < 2s @ 20 line items, dashboards < 3s** per NFR-PERF-01/02); consistency requirements; compliance (GST, PII, audit retention); **team size and expertise**; budget; time horizon.

Team reality is a real constraint and routinely ignored. A design that is correct on paper and unrunnable by the team at 3am is a bad design.

### 3.3 Technology selection gate

Evaluate **at least three** options, one of which is "extend what we already have". Score 1–5 against: fit for requirement (25%), team familiarity (15%), operational burden (15%), ecosystem maturity (10%), community health (10%), cost at target scale (10%), exit cost (10%), licence (5%).

Heuristics, deviate only with an argument:

- Boring, proven technology. Novelty is a cost paid in incidents.
- **Postgres until it demonstrably cannot.** It is a queue, a document store, a search index, and a cache before you need anything else. Full-text search over publications ships as Postgres FTS, not Elasticsearch.
- Every added datastore, broker or runtime multiplies local-dev setup, CI time and on-call surface. Count it out loud.
- Within ~10% on score, pick what the team already knows.

### 3.4 Output — `docs/adr/NNNN-<slug>.md`

Use `docs/adr/0000-template.md`. Status `Proposed`. Real negatives in Consequences — an ADR with no downsides is a sales pitch. A concrete "Revisit when" trigger: a threshold, a cost line, or a date.

### 3.5 Design deliverables for a new module

Context diagram; module/container diagram; data model with expected row counts and growth; **OpenAPI contract written before implementation**; sequence diagrams for the riskiest flows; failure-mode table; non-functional plan (caching, rate limiting, idempotency, pagination, observability); rollout plan with flag and rollback trigger. Mermaid for diagrams.

### 3.6 Conventions

**Backend layering** — dependencies point inward only:

```
Controller (HTTP, DTO, validation, authz guard)
  → Service (business rules, transaction boundaries, domain errors)
    → Repository (data access — the only layer that knows Prisma)
      → PostgreSQL
```

- Domain logic never imports `@nestjs/common` decorators or Prisma types.
- DTOs at the edges, domain entities inside. **Never leak a Prisma model to an HTTP response** — it is how `partner_cost` escapes (I-2).
- `ValidationPipe` with `whitelist: true, forbidNonWhitelisted: true` globally. Mass assignment is a real risk on booking and rate endpoints.
- Typed domain errors mapped to HTTP by an exception filter. No raw driver errors reaching clients.
- Every mutating endpoint that can be retried is idempotent.
- All list endpoints are cursor-paginated. **No unbounded queries** — a partner with 50,000 bookings will find them.

**The pricing engine (`packages/pricing`)** is special and gets stricter rules:

- **Pure and stateless.** Inputs: booking parameters + resolved rate card + rule set. Output: a full price breakdown. No database access, no clock, no I/O.
- Returns an itemised breakdown — base, each premium with the rule that produced it, discount, creative fee, service fee, tax, total — never a bare number. The advertiser sees the breakdown; support and audit need to reconstruct it.
- Deterministic: identical inputs always produce identical output. This makes it exhaustively testable, and it is the component where a bug costs real money.
- The same engine serves live UI recalculation (`POST /pricing/calculate`, stateless) and booking persistence. Two implementations that can drift is a defect.
- Per-medium logic lives in a strategy per medium behind one interface. Adding Radio must not touch Print's code path.

**Status engine (`campaigns` module)**

- One `transition(booking, to, actor, remarks)` function. It validates against the allowed-transition graph, writes `status_history`, emits the domain event, and creates tasks (FR-TSK-01) — all in one transaction.
- Sub-statuses (`creative_status`, `payment_status`, `media_status`, `settlement_status`) roll up into the overall status through explicit rules, never ad-hoc writes.

**Multi-tenancy**

- Every partner-scoped repository method takes the tenant context as a required parameter. Not optional, not defaulted, not read from a global.
- Prefer a mechanism that is safe by default — a Prisma extension or middleware injecting the tenant filter, or Postgres row-level security — over relying on every developer to remember a `where` clause. Whatever the mechanism, an integration test proves it (§5.3).

**Frontend (Next.js App Router)**

- Server Components by default; `'use client'` only for state, effects or browser APIs, pushed to the leaf.
- Data fetching in Server Components or Route Handlers. Never call the DB from a Client Component.
- Booking configuration is a multi-step wizard: keep step state in the URL so a refresh or a shared link does not lose work.
- Live pricing recalculation is debounced and cancellable — an advertiser adding five publications must not fire five overlapping requests that resolve out of order.
- Every async surface handles loading, empty, error and success. All four.
- **Money is formatted in one place** (`formatINR`) and never with ad-hoc `toFixed`.
- Accessibility is functional: semantic HTML, labelled controls, keyboard-navigable, visible focus, WCAG AA. Mobile down to **375px** is mandatory for advertiser and partner screens (NFR-MOBILE-01).

**Cross-cutting**

- Shared types in `packages/types`, generated from the OpenAPI spec. Never hand-written twice.
- Structured JSON logging with a correlation ID propagated end to end. **Never log PII, tokens, full request bodies, `partner_cost` or `portal_margin`.**
- Config from environment, validated at boot with a schema. Crash loudly on missing config; never run degraded.

---

## 4. Phase 2 — End-to-End Feature Development

Follow the gates in order. If you skip one, say which and why.

### 4.1 Gate 1 — Specification

Write `docs/features/<feature-slug>.md` from `docs/features/_template.md` before touching code. It must name the **FR and US IDs** it implements and quote the relevant SRS acceptance criteria rather than paraphrasing them.

If acceptance criteria cannot be written as Given/When/Then, the feature is not understood. Go back.

Always include an authorization criterion and a validation criterion. For anything touching money, add a criterion asserting the arithmetic to the paisa.

### 4.2 Gate 2 — Technical plan

Files to create/modify with intent; data model diff and migration strategy; API contract diff (breaking? versioned? deprecation path?); sequencing so each step leaves `main` shippable; test plan mapped to AC IDs; estimated diff size (**split above ~600 lines**); which domain invariants (§1.1) this change touches and how each is protected.

Get approved before implementing.

### 4.3 Gate 3 — Data layer

1. Update the Prisma schema.
2. Generate the migration, then **read the generated SQL**. Never trust it blind.
3. Verify: new columns nullable on populated tables; index on every FK, every `WHERE`, every `ORDER BY`; **composite index leading with the tenant column** on partner-scoped tables; money columns `DECIMAL(14,2)`, never `float`/`double`; no accidental table rewrite.
4. Append-only tables (`status_history`, `creative_versions`, `audit_logs`, `rate_cards`) get no `UPDATE` path in the repository at all.
5. Write and test the `down` path.
6. Update seed data (§6.4 — seeds must produce a demoable Print booking).
7. Apply and roll back locally before continuing.

### 4.4 Gate 4 — Backend

Order: **OpenAPI contract → types → repository → service → controller → wiring**.

- Repository: data access only, tenant context required.
- Service: business rules, transaction boundaries, domain errors. Unit-test this layer hardest.
- Controller: thin — parse, validate, delegate, map errors, return DTO.
- **AuthZ on every endpoint**: role guard *plus* a resource-ownership check. Never rely on the UI hiding a button (FR-AUTH-02).
- Field-level authorization on any DTO that could carry `partner_cost` or `portal_margin` (I-2).
- Transactions wrap multi-write operations — status change + history + audit + task creation is **one** transaction.
- N+1 check: any list endpoint touching relations gets its query count asserted in a test.

### 4.5 Gate 5 — Frontend

Order: **types → API client → data hooks → presentational components → page composition → states → a11y**.

Build against fixtures first, wire real data after. Forms schema-validated with Zod, errors tied to inputs via `aria-describedby`, disabled + spinner on submit, no double-submit. Optimistic updates only where rollback is well-defined — **never on payment or approval actions**.

### 4.6 Gate 6 — Integration

Run the full stack (`make up`) and exercise the feature by hand end to end. Then the unhappy paths: network failure, API 500, expired session, concurrent edit, empty dataset, large dataset, **a partner attempting to access another partner's record**, **a duplicate payment webhook**. Browser console and API logs both clean. Feature flag verified on and off.

### 4.7 Gate 7 — Self-review

Read your own diff line by line:

- Would I approve this from someone else?
- Dead code, debug output, leftover TODO?
- Does every new dependency earn its place?
- Are the tests testing behaviour, or restating the implementation?
- **What is the worst input a malicious advertiser or partner could send here?**
- **Did any business constant get hard-coded that belongs in master data?**
- **Could `partner_cost` or `portal_margin` reach a response, log or export from this path?**
- What did I change that the spec did not ask for?

### 4.8 PR description template

```markdown
## What
## Why           (link spec + FR/US IDs implemented)
## How           (approach, notable trade-offs)
## Invariants    (which of §1.1 this touches, and how each is protected)
## Testing       (automated vs manual; AC IDs covered)
## Screenshots   (UI changes, incl. 375px mobile)
## Migration & rollback
## Risk          Low / Medium / High — and why
## Checklist
- [ ] Tests added and passing, tagged with AC IDs
- [ ] Lint + typecheck clean
- [ ] Docker stack verified from cold start
- [ ] No hard-coded business values
- [ ] Docs / .env.example / OpenAPI updated
- [ ] No secrets, no debug output
```

---

## 5. Phase 3 — Testing

### 5.1 Shape

| Layer | Share | Tool | Scope |
|---|---|---|---|
| Unit | ~70% | Vitest / Jest | Pricing engine, commission models, status transitions, services, utils. No I/O. |
| Integration | ~20% | Jest + Testcontainers/Supertest | Controller → service → repository → **real Postgres**. |
| E2E | ~10% | Playwright | Critical journeys through the real UI against the Compose stack. |

Plus always: contract tests against the OpenAPI spec, migration up/down tests, and a smoke suite after `make fresh`.

### 5.2 Rules

- **Test behaviour, not implementation.** A pure refactor must not break a test.
- **Arrange–Act–Assert**, one behaviour per test, names that read as sentences: `rejects a transition from Scheduled directly to Settled`.
- **Never mock what we own** at the integration layer — real Postgres in a container. Mock only third-party network calls (MSW on the frontend, gateway stubs on the backend).
- **Deterministic always**: inject the clock (this system is full of cut-off times, SLA windows and effective dates — never call `Date.now()` directly in domain code), no randomness, no sleeps, no shared state, no order dependence. A flaky test is a broken test: fix it or delete it, never retry it into green.
- Every bug fix starts with a **failing regression test**.
- Factories over fixtures. Frontend: query by accessible role or label.

### 5.3 Mandatory suites for this domain

These are not optional extras. A PR touching the relevant area without them does not merge.

**Tenancy isolation (I-1)** — for every partner-scoped endpoint: partner A authenticated, requesting partner B's booking / invoice / settlement / document by ID returns an authorization error and **no payload**. Include a list-endpoint test proving partner A's results contain zero partner-B rows. This suite grows with every new partner-facing endpoint; it is the one suite that must never be skipped for time.

**Margin confidentiality (I-2)** — assert that advertiser-role and partner-role serialisations of a booking contain **no** `partner_cost`, `portal_margin`, or procurement rate key. Assert the same for exports and dashboard aggregates. A snapshot of the advertiser DTO shape is a cheap, effective guard.

**Pricing engine (I-7)** — the highest-value test surface in the codebase, and pure, so exhaustive testing is cheap:
- Each premium and multiplier applied independently, then in combination, with the arithmetic asserted to the paisa
- Multi-publication booking totals equal the sum of line items, exactly
- Discount thresholds at the boundary (4.99% / 5% / 5.01%) route correctly through the approval matrix
- Tax computed on the correct base
- Rounding at defined boundaries, half-up, and never accumulating drift across 20 line items
- **Property test**: for any valid input, `total == base + premiums + creative_fee − discount + service_fee + tax`
- A booking priced under rate card v1 still reprices identically after the rate card is revised to v2 (I-4)

**Status engine (I-5)** — every allowed transition succeeds; a representative set of forbidden transitions is rejected (`Scheduled → Settled`, `Draft → Published`, anything out of a terminal state); every successful transition writes exactly one `status_history` row; a failed transition writes none.

**Immutability (I-3)** — attempting to update a locked creative version, an expired rate card, or a status-history row fails. Revising a rate card creates a new version and leaves the old one intact and still referenced by its bookings.

**Payment idempotency (I-8)** — the same gateway webhook delivered twice results in one payment record, one invoice state change, and the second call returning the original result rather than erroring or double-charging.

**Audit atomicity (I-6)** — a financial change that fails mid-transaction leaves neither the change nor the audit row. A successful one leaves both.

**Approval matrix (FR-APR-03)** — discounts at 3% / 7% / 15% route to Sales Manager / Business Head / Portal Owner respectively, thresholds read from configuration, and an admin cannot self-approve past their limit (US-ADM-01).

### 5.4 Security tests (every endpoint handling user data)

Unauthenticated → 401. Authenticated but unauthorized → 403/404 with no leaked payload. Mass assignment: extra body fields stripped, not persisted — **especially `partner_cost`, `portal_margin`, `status`, and any rate field**. Parameterized queries only. Rate limiting on auth, search, pricing and export endpoints. No `dangerouslySetInnerHTML` with user content. Uploaded creatives: content type verified by magic bytes, size capped, stored outside the web root, never executed, filename sanitised.

### 5.5 Gates

```bash
pnpm lint          # zero errors, zero warnings
pnpm typecheck     # zero errors, strict, no new `any`
pnpm test          # unit + integration
pnpm test:e2e      # against the Compose stack
pnpm test:cov      # ≥80% changed lines; 100% on pricing, commission, tax, refund, permissions
```

CI runs the same commands in the same order. Passing locally but failing in CI is an environmental difference — find it, do not re-run until green.

---

## 6. Phase 4 — Local Deployment on Docker

**Goal: one command, cold machine, working app with realistic seed data, under five minutes.** If a new engineer needs a wiki page to run this project, the setup is broken.

### 6.1 Files

```
Dockerfile.web / Dockerfile.api     multi-stage, non-root, healthchecked
docker-compose.yml                  base stack
docker-compose.override.yml         dev: bind mounts, hot reload, debug ports
docker-compose.prod.yml             production-like: built images, nginx, replicas
.dockerignore  .env.example  Makefile  infra/nginx.conf
```

### 6.2 Services

| Service | Purpose |
|---|---|
| `db` | PostgreSQL 16 — system of record |
| `cache` | Redis — cache + BullMQ queues |
| `storage` | MinIO — S3-compatible, for creatives, proofs, invoice PDFs |
| `mail` | Mailpit — catches all outbound email locally (UI on 8025) |
| `migrate` | One-shot migration runner |
| `api` | NestJS |
| `worker` | BullMQ consumer — notifications, PDFs, settlement runs, dashboard aggregation |
| `web` | Next.js |

`depends_on` uses `condition: service_healthy` everywhere — bare `depends_on` only waits for start, not readiness. **Migrations run as an explicit step, never silently on API boot** — that races when the API scales to more than one replica.

### 6.3 Dockerfile principles

Multi-stage (`deps → builder → runner`), no build toolchain in the runner. Pin base images. Copy lockfile and manifests **before** source so layer caching works. Non-root user in the final stage. `HEALTHCHECK` on every service. Handle `SIGTERM` — `app.enableShutdownHooks()` in NestJS, and the worker must finish or requeue its in-flight job rather than dropping it.

### 6.4 Seed data must be demoable

`make seed` produces a stack someone can actually click through — this is what makes local development and demos cheap:

- 2 media partners, each with 2 publications × 2 editions, **with active rate cards** (a partner with no rate card cannot receive bookings — SRS §2.5)
- Position premiums, colour multipliers, festival/Sunday date premiums and submission cut-offs configured as master data, not code
- 1 advertiser organization with a Company Admin and a second user, plus 1 prepaid and 1 credit advertiser
- Portal Admin, Sales Executive, Designer, Finance and Portal Owner users
- Bookings spread across the status lifecycle — Draft, Submitted, Creative In Progress, Awaiting Payment, Scheduled, Completed, Settled — so every dashboard and report renders with real content
- **Two partners with overlapping data, so the isolation tests have something to isolate**
- GST rates and a commission rule per partner covering all four models

Seed credentials are printed by `make seed`, never committed.

### 6.5 Verification checklist after any Docker change

- [ ] `make clean && make fresh` succeeds on a machine with no cached images, under 5 minutes
- [ ] All containers `healthy`, none restarting
- [ ] Web on `:3000`, API health on `:3001/health`, MinIO console, Mailpit on `:8025`
- [ ] Seed data present; a Print booking can be completed end to end without touching the DB
- [ ] Hot reload works — a source edit reflects without a rebuild
- [ ] Logs clean: no unhandled rejections, no repeated connection retries
- [ ] Image sizes reasonable
- [ ] `docker compose exec api whoami` is not `root`
- [ ] `make down && make up` preserves data; `make clean` clears it

### 6.6 Common failures — diagnose in this order

| Symptom | Likely cause |
|---|---|
| API can't reach DB / Redis / MinIO | Using `localhost` instead of the service name (`db`, `cache`, `storage`) |
| Port already allocated | Host process on that port — change the host-side mapping |
| Changes not reflected | Stale image (`--build`) or missing bind mount in the override file |
| `node_modules` chaos | Host `node_modules` shadowing the container's — exclude with an anonymous volume |
| Slow builds | Source copied before dependency install, breaking the layer cache |
| Healthcheck never passes | Wrong port/path, or `start_period` shorter than boot time |
| Worker processes nothing | Redis unreachable, or the queue name differs between producer and consumer |
| File upload fails locally | MinIO bucket not created in seed, or the wrong endpoint/path-style setting |
| Works on my machine only | Apple Silicon platform mismatch — set `platform:` or build multi-arch |
| Migration race on startup | Migrations running in the app entrypoint — move to the explicit step |
| `MODULE_NOT_FOUND` after adding a dependency | The override's anonymous `node_modules` volumes survive an image rebuild. `make down && make up` — named volumes (and your data) survive that |
| Schema change has no effect; API serves old behaviour | The dev container has its own `node_modules`, so a host-side `prisma generate` never reaches it. `nest --watch` then fails to compile and keeps serving the PREVIOUS build — the API looks healthy while silently running stale code. Run `docker compose exec api pnpm --filter @app/api exec prisma generate`, and check `docker compose logs api` for `Found N errors` before trusting any live test |

---

## 7. Command Reference

```bash
# Setup
pnpm install
make init                    # creates .env from .env.example

# Dev (host)
pnpm dev                     # all apps
pnpm --filter @app/web dev
pnpm --filter @app/api dev

# Quality
pnpm lint · lint:fix · typecheck
pnpm test · test:watch · test:int · test:cov · test:e2e

# Database
pnpm prisma migrate dev --name <descriptive_name>
pnpm prisma migrate deploy
pnpm prisma studio
pnpm db:seed

# Docker
make up | down | clean | fresh | logs | migrate | seed | check | doctor
make prod-up                 # production-like stack behind nginx on :8080
```

> If a command here fails, this section is stale. Fix it as part of your change rather than working around it.

---

## 8. Security Baseline

Applies to every change, without being asked:

- **Tenant isolation on every partner-scoped query** (I-1). The most likely serious defect in this codebase.
- **Field-level authorization on cost and margin** (I-2).
- AuthN on every non-public route; AuthZ against the *resource*, not just the role — enforced at the API layer (FR-AUTH-02).
- Validate and sanitize all input at the boundary; allowlist, never denylist. `forbidNonWhitelisted` globally.
- Parameterized queries only. No string-concatenated SQL, ever.
- Passwords hashed with argon2 or bcrypt (cost ≥ 12) — hashed, never reversibly encrypted (FR-SEC-01). Never invent crypto.
- MFA/OTP available for Admin and Finance roles (NFR-SEC-01).
- Short-lived access tokens, rotating refresh tokens, a revocation path.
- `helmet`, strict CORS allowlist, CSRF protection on cookie-based auth.
- Rate limit auth, search, **pricing calculation** and export endpoints.
- Payment webhooks: verify the gateway signature before processing, and require an idempotency key (I-8).
- Creative and proof uploads: magic-byte content check, size cap, sanitized filename, stored outside the web root, served via signed URLs, never executed.
- Audit every financial-impacting action with before/after values (I-6).
- Error responses reveal nothing about internals. No stack traces to clients in production.
- Dependencies: `pnpm audit` in CI; no new dependency with an unpatched high/critical CVE.
- TLS in transit everywhere (NFR-SEC-01).

---

## 9. Performance Baseline

Targets come from the SRS — treat them as acceptance criteria, not aspirations:

| Target | Source |
|---|---|
| Pricing recalculation < **2s** for a booking with up to 20 line items | NFR-PERF-01 |
| Dashboard KPI screens < **3s**, pre-aggregated/cached, refreshed ≥ every 5 min | NFR-PERF-02 |
| Support **10,000 outlets** and **5M bookings** without redesign | NFR-SCALE-01 |
| **99.5%** monthly uptime on booking and payment | NFR-AVAIL-01 |
| Fully usable at **375px** viewport | NFR-MOBILE-01 |
| Current and prior major Chrome, Safari, Edge, Firefox | NFR-COMPAT-01 |

Practice:

- Every query path has an index. Verify with `EXPLAIN ANALYZE` against **realistic row counts**, not 10 seed rows — a booking list is fast at 100 rows and unusable at 500,000.
- No N+1. Assert query counts in integration tests for list endpoints.
- Dashboards read from pre-aggregated tables or materialized views refreshed by the worker, never from live aggregate scans over `campaign_bookings`.
- Pricing is pure and in-process — it should never need a database round trip to recalculate.
- Cache deliberately with an explicit invalidation story. **A rate card revision must invalidate any cached price.** A cache without an invalidation plan is a bug with a delay.
- Frontend: LCP < 2.5s, CLS < 0.1, INP < 200ms. `next/image`, `next/font`, dynamic imports for heavy client components.
- Measure before optimizing; include before/after numbers in the PR.

---

## 10. Definition of Ready (before starting a task)

- [ ] Problem clear; acceptance criteria written as Given/When/Then
- [ ] **FR / US IDs identified**, or the gap explicitly recorded
- [ ] Dependencies identified and unblocked
- [ ] Design/UX available for UI work, including the 375px case
- [ ] Data model impact understood
- [ ] Any SRS §9.2 open item this depends on is either resolved or made configurable with a labelled default
- [ ] Fits in one PR of reasonable size — if not, split it first

If a task is not ready, say so and propose the decomposition instead of starting.

---

## 11. Escalate to a Human

Stop and ask, always, for:

- Anything that would weaken **partner data isolation** or expose **partner cost / portal margin**
- Changes to pricing formulas, commission models, tax handling, or refund calculation
- Anything that deletes or overwrites data in an append-only table
- Schema changes on tables with production data
- Adding a paid service, a new datastore, or a new runtime
- Auth, permissions, billing, or PII handling changes
- A requirement in the SRS that cannot be satisfied as written, or that contradicts another
- An SRS §9.2 open item that blocks correct behaviour (GST rate, gateway choice, SLA value, approval threshold)
- The same fix failing twice
- Anything that would require committing a secret

When escalating: state the situation, what you tried, the options with trade-offs, and your recommendation. One clear question beats five vague ones.

---

## Appendix — Booking status lifecycle (SRS §9.1)

```
Draft → Quotation Generated → Submitted → Under Admin Review
  ├─→ Changes Required → (back to Submitted)
  ├─→ Creative Required → Creative In Progress → Proof Ready
  │     → Awaiting Advertiser Approval
  │         ├─→ Revision Requested → (back to Creative In Progress)
  │         └─→ Creative Approved  [LOCKED]
  ├─→ Awaiting Payment → Payment Confirmed
  ├─→ Release Order Generated → Sent to Media Partner → Media Confirmed
  ├─→ Scheduled → Published / Telecast → Proof Received → Completed
  ├─→ Settlement Pending → Settled
  └─→ Cancelled → Refund Pending → Refunded
```

Terminal states: `Settled`, `Refunded`, `Cancelled` (without refund). Every transition is validated centrally and appended to `status_history` (I-5).
