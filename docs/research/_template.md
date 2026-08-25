# Competitor Analysis — <topic> — <YYYY-MM>

**Decision this informs:** <one sentence — build/buy, feature priority, pricing, positioning>
**Scope:** <which competitors, which dimensions, which segments>
**Explicitly not covered:** <so a reader knows the edges of this study>
**Analyst:** <name / agent>
**Confidence:** High | Medium | Low — <why>
**Method:** <what was actually done: trials used, docs read, threads sampled, time spent>

> Rule for this document: every factual claim carries a source in §10, or is marked
> `[UNVERIFIED]` and kept out of §8. Distinguish **observed** (we used the product) from
> **claimed** (their marketing says so). `❓ unknown` is a respectable cell value; a guess is not.

---

## 1. TL;DR

Three to five bullets — only findings that would change our roadmap.

-
-
-

---

## 2. Landscape map

| Competitor | Segment | Pricing model | Entry price | Notable strength | Notable weakness |
|---|---|---|---|---|---|
| | | | | | |

Include the **"do nothing / spreadsheet"** baseline as a row. It is often the real competitor.

---

## 3. Feature matrix

Rows = capabilities *our users* care about, not capabilities that are easy to check.

Legend: ✅ full · 🟡 partial · ❌ none · ❓ unknown

| Capability | Us | <A> | <B> | <C> | Source # |
|---|---|---|---|---|---|
| | | | | | |

---

## 4. Technical teardown

For each competitor, as far as public information allows:

- **Observable stack** — from job posts, response headers, docs, status page
- **API design** — REST/GraphQL, auth model, versioning, rate limits, webhook support
- **Implied data model** — what their API objects reveal about their domain
- **Performance** — measured, with the method stated (endpoint, payload, location, sample size)
- **Integration surface** — native integrations, marketplace, SDKs
- **Extensibility** — custom fields, scripting, plugins
- **Reliability posture** — status page history, published SLA
- **Compliance** — SOC 2, ISO, GDPR/DPA, data residency options

---

## 5. UX & onboarding

| Competitor | Signup → first value | Steps to activation | Where users get stuck |
|---|---|---|---|

Notes on interaction patterns worth stealing, and anti-patterns worth avoiding.

---

## 6. Pricing & packaging

| Competitor | Free tier | Entry | Mid | Enterprise | What's gated where |
|---|---|---|---|---|---|

**What their packaging implies** about their cost structure, their ideal customer, and
which features they consider defensible.

---

## 7. Gap analysis

| # | Gap | Evidence (source #) | Opportunity size | Effort for us | Verdict |
|---|---|---|---|---|---|
| 1 | | | S/M/L | S/M/L | Pursue / Watch / Ignore |

Gaps come from three places: features nobody has, features everybody has that we lack
(table stakes), and **recurring complaints in reviews** — that third source is usually the
richest and the most often skipped.

---

## 8. Recommendations

Ranked. At least one must be uncomfortable — if every finding confirms the existing plan,
the analysis was too shallow.

**R1 — <recommendation>**
- Rationale:
- What would have to be true for this to work:
- First concrete step:
- Owner / timeframe:

**R2 — …**

---

## 9. Threats & watch list

| Threat | Who | Why it would hurt | Leading indicator to watch | Re-check |
|---|---|---|---|---|

---

## 10. Sources

| # | Claim it supports | URL | Type (observed/claimed) | Accessed |
|---|---|---|---|---|
| 1 | | | | YYYY-MM-DD |

---

## Research ethics

Public sources only. No access behind a login we were not granted, no ToS violations, no
impersonating a customer or prospect, no scraping that a site's robots policy forbids.
Competitor trials are used under their own terms, as ourselves.
