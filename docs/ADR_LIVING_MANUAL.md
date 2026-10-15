# ADR: The living policy manual

**Status:** Proposed. **Date:** 2026-10-14. **Deciders:** Graham.

## Context
Spec rows X-19.1 to X-19.4 want a manual page for each section of the policy documents, with the rules, tests and screens built from it. They want a comparison when a new edition arrives, rules that take effect on their stated date, and a way for staff to flag a page. The manual must serve every kind of policy document, not one handbook. It reads like a book, shows the rules as code beside the text, and works with chat. Policy chat already retrieves rules and stored sources and has a port for a vector index.

## Decision
- A **split profile** (kept in the database, edited in the admin screen) says how a kind of document is cut into pages: by heading pattern, by XML element, by size, or whole. No document type is in the code.
- Loading a document stores a **book** (one edition of a manual family), its **pages** and **passages**. An earlier edition stays, marked superseded.
- A page lists the **rule records** whose citations name its section. Rules that name no page are listed at the end.
- **Retrieval** is keyword (BM25) over passages, the same ranking policy chat uses. Chat adds manual passages to what it already retrieves and cites the section. The existing vector-index port stays the place for embeddings.
- **Flags** and **edition changes** share one table and one approval list, decided under gate HG-7 by someone other than the person who raised it.

## Options considered
| | Store pages at load (chosen) | Cut pages on every read |
|---|---|---|
| Edition comparison | Both editions are kept; cheap | Needs the old text again |
| Old cases | Keep the text they were read against | Can drift if a profile changes |
| Retrieval | Passages indexed once | Re-cut per question |
| Cost | Storage grows with editions | CPU on every read |

Staff-written pages were rejected: they drift from the source text.

## Consequences
- Easier: new document kinds need a profile, not code; edition comparison; chat that quotes sections.
- Harder: a changed profile does not re-cut a loaded book. Load a new edition (or reload) to apply it.
- To revisit: embeddings, a link from rules to the screens and tests built from them (the spec asks for it; only rules are linked so far), and caseworker-mode chat that records worker-confirmed facts in the case record.

## Action items
1. [x] Pure splitter and passages (`src/manual/pages.ts`).
2. [x] Tables and `ManualService`.
3. [ ] Routes, app wiring, book screen, flag from the case page.
4. [ ] Chat integration and caseworker-mode fact recording.
5. [ ] Link tests and screens to pages.
