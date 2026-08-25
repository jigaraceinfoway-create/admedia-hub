# Feature: <name>

**Slug:** `<feature-slug>`
**Owner:** <name>
**Status:** Draft | Approved | In progress | Shipped
**Issue / ticket:** <link>
**Implements:** `FR-XXX-NN`, `FR-XXX-NN` · **User stories:** `US-XXX-NN`
**SRS sections:** §X.X, §X.X · **Delivery phase:** 1 (MVP – Print) | 2 | 3 | 4 | 5
**Domain invariants touched:** I-1 … I-10 (AGENTS.md §1.1), or "none"
**Related ADRs:** <ADR-XXXX, or "none">
**Feature flag:** `<flag_name>` (or "none — always on")

> If no FR covers the behaviour being built, say so here explicitly. Either it is out of
> scope, or the SRS has a gap worth recording — never invent a requirement and build it
> silently. SRS §9.2 open items (GST rates, gateways, SLA values, approval thresholds) must
> be implemented as configuration with a labelled default, never a hard-coded guess.

---

## 1. Problem

Who has this problem, how often, and what it costs them today. Include the current
workaround — if there isn't one, that is itself a finding worth stating.

**Evidence:** support tickets, user interviews, analytics, competitor gap analysis (link it).

---

## 2. Goal

One sentence. The observable change in user or system behaviour once this ships.

**Success metric:** how we will know it worked, and when we will check.

### Non-goals

Explicitly list what this feature does *not* do. This section prevents scope creep more
reliably than any other part of the spec.

-

---

## 3. User stories

- As a **<role>**, I want **<action>**, so that **<outcome>**.
- As a **<role>**, I want **<action>**, so that **<outcome>**.

---

## 4. Acceptance criteria

> Each of these becomes at least one test. If a criterion cannot be written as
> Given/When/Then, the feature is not understood yet — go back to §1.

**AC-1**
Given <precondition>
When <action>
Then <observable outcome>

**AC-2**
Given …
When …
Then …

**AC-3 (permission)**
Given a user who does not own the resource
When they request it
Then they receive 404 and no part of the payload

**AC-4 (validation)**
Given <invalid input>
When submitted
Then a 400 with a field-level error, and nothing is persisted

**AC-5 (tenant isolation — required for any partner-facing surface, I-1)**
Given I am authenticated as an operator for Partner A
When I request Partner B's <resource> by ID, including via a direct API call
Then I receive an authorization error and no part of the payload

**AC-6 (margin confidentiality — required wherever a booking is serialised, I-2)**
Given I am authenticated as an Advertiser or Media Partner
When I retrieve a booking through any endpoint, export or dashboard
Then the response contains no `partner_cost`, `portal_margin` or procurement rate

**AC-7 (money — required for anything that computes an amount, I-7)**
Given <specific rates, premiums, discount and tax>
When the total is computed
Then the result is exactly ₹<amount> to the paisa, and equals
base + premiums + creative_fee − discount + service_fee + tax

---

## 5. Out of scope

Things a reader might reasonably assume are included, but are not. Say where each will be
handled instead ("follow-up ticket", "never", "phase 2").

-

---

## 6. Data model changes

| Table | Change | Nullable? | Index | Backfill needed? |
|---|---|---|---|---|

**Migration order:** <e.g. add nullable column → backfill → add NOT NULL constraint → drop old column, in separate deploys>
**Rollback:** how the `down` migration behaves, and what data (if any) is lost.
**Expected row counts / growth:**

---

## 7. API surface

| Method | Path | Auth | Request | Response | Notes |
|---|---|---|---|---|---|
| POST | `/api/v1/…` | required | `CreateXDto` | `201 XResponseDto` | idempotent via `Idempotency-Key` |
| GET | `/api/v1/…` | required | query: `cursor`, `limit` | `200 Paginated<XDto>` | cursor paginated |

**Breaking change?** yes/no. If yes: version bump, deprecation window, migration notes for clients.
**Error cases:** 400 / 401 / 403 / 404 / 409 / 422 / 429 — what triggers each.

---

## 8. UX

**Entry points:** where in the product does the user encounter this.

**States — all five are required, none is optional:**

| State | Behaviour |
|---|---|
| Loading | skeleton matching final layout; no layout shift |
| Empty | explains what would fill it and offers the action that does |
| Error | what went wrong in user language + a retry affordance |
| Success | |
| Permission denied | |

**Accessibility:** keyboard path through the flow, focus management, labels, announcements.
**Responsive:** behaviour at mobile / tablet / desktop breakpoints.
**Designs:** <link>

---

## 9. Risks & open questions

| # | Risk / question | Impact | Mitigation / who answers | Status |
|---|---|---|---|---|

Open questions must be resolved before Gate 2 (technical plan) is approved.

---

## 10. Rollout

- **Flag:** `<name>` — default off, enabled for internal users first
- **Sequence:** migration deploy → backend deploy → frontend deploy → flag on for cohort → full
- **Rollback trigger:** the specific signal that means we turn it off (error rate, latency, support volume)
- **Rollback procedure:** flag off is sufficient? or does data need reverting?
- **Monitoring:** dashboards and alerts that must exist before the flag goes on

---

## 11. Test plan

| Layer | What it covers |
|---|---|
| Unit | business rules in the service layer, edge cases from §4 |
| Integration | endpoint → service → repository → real Postgres, incl. authz and validation |
| E2E | the primary happy path from §3, plus one failure path |
| Migration | up and down against seeded data |
| Performance | query count assertion on list endpoints; p95 check if the path is hot |

---

## 12. Definition of Done

- [ ] Every AC in §4 has a passing test, tagged with its AC / US ID
- [ ] Domain invariants named at the top of this spec are covered by tests (§5.3 suites)
- [ ] No business-configurable value hard-coded (I-10)
- [ ] `pnpm lint && pnpm typecheck && pnpm test` clean
- [ ] Coverage on changed lines ≥ 80%; 100% on pricing, commission, tax, refund, permissions
- [ ] Verified end to end in the Docker stack from a cold `make fresh`
- [ ] Migration applies and rolls back cleanly
- [ ] Flag verified both on and off
- [ ] `.env.example`, README, and API docs updated
- [ ] Self-review of the diff completed (AGENTS.md §4.7)
