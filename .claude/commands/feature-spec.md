---
description: Gate 1 — write a feature specification with testable acceptance criteria
argument-hint: <feature description>
allowed-tools: Read, Write, Glob, Grep
---

Write the Gate 1 specification (`AGENTS.md` §4.1) for: **$ARGUMENTS**

Use the template at @docs/features/_template.md and save to
`docs/features/<feature-slug>.md`.

Before writing, read enough of the codebase to know what already exists — do not spec a
feature against an imagined data model or an assumed API. Cite the files you checked.

Requirements for this spec:

- **Acceptance criteria must be Given/When/Then**, and each one must be testable as written.
  If you cannot express a criterion that way, the feature is not understood — tell me what
  is ambiguous instead of writing something vague.
- Always include an authorization criterion (a user who does not own the resource) and a
  validation criterion (invalid input rejected, nothing persisted).
- Fill in **Non-goals** and **Out of scope** properly. These prevent more waste than any
  other section — a spec with an empty non-goals list is not finished.
- All five UI states are required: loading, empty, error, success, permission-denied.
- Migration order and rollback behaviour must be spelled out if the data model changes.
- Open questions go in §9 with an owner. They must be resolved before the technical plan.

Do not write any code in this step. End by listing the open questions you need answered
before Gate 2, and flag anything in this feature that touches auth, billing, PII, or
destructive data operations — those need my sign-off per §11.
