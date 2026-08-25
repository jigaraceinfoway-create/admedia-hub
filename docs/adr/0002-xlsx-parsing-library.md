# ADR-0002: Use `exceljs` to read and write rate-card workbooks

**Status:** Accepted
**Date:** 2026-08-25
**Deciders:** Portal engineering (proposed by Claude, approved in-session by the requester)
**Informed by:** SRS FR-PRC-04

---

## Context

FR-PRC-04 requires "Excel upload for rate cards". This is the only requirement in the
system that names a file format, and it is not optional: rate cards arrive from
publications as spreadsheets today, and re-keying them into a form is exactly the manual
step the portal exists to remove.

- **Functional scope:** read a two-sheet workbook (rates, premium rules) into a grid of
  cells; generate a pre-filled template workbook for download.
- **Volume:** 10,000 outlets at target scale (NFR-SCALE-01), but one import is bounded at
  2,000 rows by policy. Files are single-digit MB. This is not a throughput problem.
- **Latency:** interactive — an admin waits for the preview. Sub-second on a realistic file.
- **Compliance:** the workbook carries `procurement_rate`, so the whole surface is
  Admin/Owner only (I-2). No PII.
- **Team reality:** small team, no existing spreadsheet expertise, no appetite for owning a
  file-format parser.
- **What we already have:** nothing. Node ships `zlib` (raw inflate) but no ZIP reader.

`.xlsx` is a ZIP of XML parts. Reading one means walking the ZIP, inflating
`xl/worksheets/sheet1.xml` and `xl/sharedStrings.xml`, and reconciling shared strings,
inline strings, styles, cached formula results and date serials. Real files vary by
producer: Excel, LibreOffice and Google Sheets each write valid but different output.

---

## Decision drivers

| Criterion | Weight | Why it matters here |
|---|---|---|
| Fit for requirement | 25% | Must read files the *publisher* produces, not files we produce |
| Team familiarity | 15% | Nobody here wants to debug a ZIP central directory at 3am |
| Operational burden | 15% | Runs in-process; no new service, no new runtime |
| Ecosystem maturity | 10% | Format edge cases are found by users, not by us |
| Community health | 10% | An unmaintained parser in the money path is a liability |
| Cost at target scale | 10% | Zero either way — it is a library |
| Exit cost if wrong | 10% | Confined behind `rate-import.service.ts`; the grammar is separate |
| License compatibility | 5% | Must be permissive |

---

## Options considered

### Option A — `exceljs`

**Summary:** Maintained MIT library for reading and writing XLSX, with a streaming reader.

**Pros:**
- Handles the producer variation we do not control: shared vs inline strings, styles,
  cached formula results, date serials.
- Writes as well as reads, which the pre-filled template download needs. Without a writer
  we would ship a static template and lose the "editions already spelled correctly" property
  that prevents the most common import failure.
- MIT. No high or critical advisory on its dependency path (checked with `pnpm audit`).

**Cons:**
- ~1 MB plus transitive dependencies, and it pulls `fast-xml-parser` and `jszip`.
- Its API is stateful and object-heavy; we wrap it rather than let it spread.

**Cost at target scale:** none. **Operational burden:** none — in-process.
**Exit cost:** low. It is used in one file; the sheet grammar is pure and separate.
**Score:** 4.4 / 5

### Option B — SheetJS `xlsx`

**Summary:** The most widely used option.

**Pros:** Ubiquitous, well documented, very broad format support.

**Cons:**
- The build published to npm is stale (0.18.5, 2022) and carries unpatched
  prototype-pollution and ReDoS advisories. Fixes ship only from SheetJS's own CDN, which
  means either accepting a known-vulnerable package or adding a non-npm registry to the
  install path.
- AGENTS.md §8 bars a new dependency with an unpatched high or critical CVE. This is that.

**Score:** 2.0 / 5 — disqualified on the security rule rather than on merit.

### Option C — Extend what we already have: hand-rolled reader on Node's `zlib`

**Summary:** ~250 lines to walk the ZIP and parse the two XML parts we need.

**Pros:**
- No new dependency and no supply-chain surface in the pricing path.
- Pure and exhaustively testable, like the pricing and column-centimetre engines.
- We would understand every line of it.

**Cons:**
- We control our test fixtures but not the publisher's export. The failure mode is not "it
  crashes" — it is reading a value wrong and publishing a rate nobody chose.
- Does not solve the writing half, so the pre-filled template needs a second answer.
- It is a format parser, which is the definition of "novelty paid for in incidents"
  (AGENTS.md §3.3).

**Score:** 3.2 / 5

---

## Decision

We will **use `exceljs`**, because the input is produced by third parties whose tooling we
do not control, and because the template download needs a writer as well as a reader.

Rejected alternatives and the specific reason each lost:

- **SheetJS `xlsx`** — rejected on AGENTS.md §8: its npm build has unpatched high-severity
  advisories, and the patched build is not on npm.
- **Hand-rolled reader** — rejected because its failure mode is a silently misread rate
  rather than a crash, and because it answers only half the requirement. It remains the
  right answer if `exceljs` ever becomes unmaintained; the boundary is drawn so that swap
  costs one file.

The blast radius is deliberately small: `rate-workbook.ts` holds the sheet grammar and is
pure with no knowledge of exceljs, and `rate-import.service.ts` is the only file that
imports the library.

---

## Consequences

**Positive**
- FR-PRC-04 is satisfied for real publisher files, not just files we generate.
- The template download makes the format self-documenting, which removes the most common
  cause of a failed import.

**Negative**
- One more dependency in the API image, ~1 MB plus transitives, on the path that handles
  money.
- `exceljs` releases infrequently. If a format bug bites us we may be waiting, or patching.
- It parses the whole workbook into memory. Mitigated by the existing upload size cap and a
  2,000-row limit per import, both enforced before parsing.

**Neutral / follow-up work required**
- [x] No Docker, compose or `.env` change — it is an in-process library
- [x] Upload size cap reused from `config/upload-limits.ts`; row cap added
- [x] Magic-byte check before parsing, so a renamed CSV fails fast
- [ ] Add `exceljs` to whatever dependency-review cadence the team adopts

---

## Revisit when

`exceljs` goes twelve months without a release while an open advisory affects it, or a
real publisher file fails to parse in a way the library will not fix. At that point the
hand-rolled reader (Option C) becomes the likely answer, and `rate-workbook.ts` is already
shaped to accept a different reader underneath it.

---

## References

- SRS §4, FR-PRC-04 — `docs/requirements/SRS.txt` line 245
- `pnpm audit --json`, filtered for paths containing `exceljs` — no high or critical
  advisories, accessed 2026-08-25
