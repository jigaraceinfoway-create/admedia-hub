# ADR-0000: <Short title of the decision>

**Status:** Proposed | Accepted | Deprecated | Superseded by ADR-XXXX
**Date:** YYYY-MM-DD
**Deciders:** <names>
**Informed by:** <link to competitor analysis / spike / incident, if any>

---

## Context

What is the situation that forces a decision? Cover:

- The functional requirement driving this
- Scale targets (concurrent users, req/s, data volume, 12-month growth) — mark estimates as estimates
- Latency and availability budget
- Consistency requirements
- Compliance constraints (data residency, PII, retention)
- Team reality: size, existing expertise, on-call capacity
- Budget ceiling and time horizon
- What we already have that is relevant

State facts, not conclusions. A reader six months from now should be able to disagree
with the decision using only this section.

---

## Decision drivers

Ranked, with weights if scored (see AGENTS.md §3.2):

| Criterion | Weight | Why it matters here |
|---|---|---|
| Fit for requirement | 25% | |
| Team familiarity | 15% | |
| Operational burden | 15% | |
| Ecosystem maturity | 10% | |
| Community health | 10% | |
| Cost at target scale | 10% | |
| Exit cost if wrong | 10% | |
| License compatibility | 5% | |

---

## Options considered

> At least three, and one of them must be "extend what we already have" or "do nothing".

### Option A — <name>

**Summary:**

**Pros:**
-

**Cons:**
-

**Cost at target scale:**
**Operational burden:**
**Exit cost if we're wrong:**
**Score:** X.X / 5

### Option B — <name>

(same structure)

### Option C — Do nothing / extend existing

(same structure — take this option seriously, it is often correct)

---

## Decision

We will **<chosen option>**, because **<the one or two drivers that actually decided it>**.

Rejected alternatives and the specific reason each lost:

- **<Option B>** — rejected because …
- **<Option C>** — rejected because …

---

## Consequences

**Positive**
-

**Negative** *(be honest — an ADR with no downsides is a sales pitch)*
-

**Neutral / follow-up work required**
- [ ] Local Docker setup updated (`docker-compose.yml`, `make fresh` still under 5 min)
- [ ] `.env.example` updated
- [ ] Runbook / troubleshooting notes added
- [ ] Monitoring and alerting for the new component
- [ ] Team knowledge-sharing session

---

## Revisit when

The concrete trigger that should reopen this decision — a scale threshold, a cost line,
a dependency going unmaintained, or a date.

Example: *"Revisit when write throughput exceeds 2k/s sustained, or when the monthly bill
for this component passes $800, or by 2027-06 — whichever comes first."*

---

## References

- <link> — accessed YYYY-MM-DD
