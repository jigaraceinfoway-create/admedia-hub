# ADR-0001: Record architecture decisions

**Status:** Accepted
**Date:** 2026-08-24
**Deciders:** Engineering

---

## Context

Architectural choices in this project are made by a mix of humans and AI agents, often
weeks apart and often by someone who was not present for the original discussion. Without
a record, three failures repeat:

1. Decisions get silently re-litigated, costing time and producing inconsistency.
2. Agents pick technologies by popularity or training-data familiarity rather than by fit,
   because no written constraint tells them otherwise.
3. Nobody knows when a past decision has expired, so obsolete choices persist by inertia.

`AGENTS.md` §3 requires a written ADR for any non-default technology choice. This ADR
establishes the mechanism.

---

## Decision

We will record every significant architectural decision as an ADR in `docs/adr/`, using
the format in `docs/adr/0000-template.md`.

**Significant** means any decision that is expensive to reverse:

- Adding, removing, or replacing a datastore, broker, runtime, or hosting platform
- Choosing a framework or a dependency that would be painful to remove
- Defining or changing a service boundary or module contract
- Choosing an authentication, authorization, or multi-tenancy model
- Adopting a data-consistency, caching, or eventing strategy
- Any deliberate deviation from the default stack in `AGENTS.md` §0

Routine choices — a utility library, a naming convention, a lint rule — do not need an ADR.

**Rules**

- ADRs are numbered sequentially and never renumbered.
- ADRs are immutable once Accepted. To change a decision, write a new ADR and set the old
  one's status to `Superseded by ADR-XXXX`.
- An ADR is written *before* the implementation PR, and linked from it.
- Every ADR names a concrete "Revisit when" trigger.
- Agents must read `docs/adr/` before proposing an architectural change, and must cite the
  relevant ADR when a proposal touches ground already covered.

---

## Consequences

**Positive**

- New contributors and agents can reconstruct the reasoning behind the system from the repo alone.
- Technology choices become arguable on their merits rather than on who is in the room.
- Expired decisions surface via their revisit triggers instead of lingering unnoticed.

**Negative**

- Writing an ADR costs 30–60 minutes and adds friction to moving fast.
- Poorly written ADRs (no honest downsides, no revisit trigger) are worse than none, because
  they lend false authority. Reviewers must hold the bar.
- The set will drift out of date if superseding is not enforced in review.

**Neutral**

- ADR review is part of normal PR review; no separate process.

---

## Revisit when

The directory exceeds ~50 ADRs and navigation becomes the bottleneck, or the team adopts a
dedicated decision-tracking tool.

---

## References

- Michael Nygard, *Documenting Architecture Decisions* (2011) — the original ADR pattern
- `AGENTS.md` §3 — Architecture & Technology Selection
