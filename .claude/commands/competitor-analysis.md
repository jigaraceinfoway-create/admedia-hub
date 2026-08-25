---
description: Run a Phase 0 competitor and market analysis, producing a sourced report in docs/research/
argument-hint: <topic or competitor list>
allowed-tools: WebSearch, WebFetch, Read, Write, Glob, Grep
---

Run the Phase 0 workflow from `AGENTS.md` §2 for: **$ARGUMENTS**

Existing research for context (do not duplicate, do update if stale):
@docs/research/

Follow the template at @docs/research/_template.md exactly.

Steps:

1. **Scope it.** State in one paragraph: the decision this informs, which competitors are in
   scope (direct, adjacent, and the do-nothing baseline), which dimensions matter, and what
   you are deliberately not covering. If I have not told you the decision, pick the most
   likely one and say so explicitly at the top of the report.

2. **Gather** in the order given in §2.2 — product itself, pricing, docs, changelog, status
   page, review sites, job postings, security page. Record the URL and access date for
   every claim as you go, not at the end.

3. **Write** `docs/research/competitor-analysis-<slug>-<YYYY-MM>.md` from the template.

Hard rules:

- Public sources only. No login walls you were not given, no ToS violations, no impersonation.
- Every feature-matrix cell has a source reference or is `❓ unknown`. Never guess a cell.
- Mark anything you could not verify as `[UNVERIFIED]` and keep it out of the recommendations.
- Separate **observed** (you actually used it) from **claimed** (their marketing says so).
- At least one recommendation must be uncomfortable. If everything confirms our current plan,
  you did not dig deep enough — go back to the review sites and complaint threads.

Finish by telling me the three findings most likely to change our roadmap, and which gaps
should become candidate features.
