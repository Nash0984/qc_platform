---
name: Source review evidence guards
description: Keep model-assisted content review separate from mechanically verified source identity, counts and inspection scope.
---

Treat model classifications, counts and citations as proposals, not evidence of completeness or governing policy.

**Why:** Reviews have returned wrapper-relative citations outside their embedded definitions, omitted or duplicated indices despite claiming complete coverage, and miscounted parameter arrays. A cryptographic audit verifier was also labeled eligibility logic even though the accompanying explanation said otherwise.

**How to apply:** Bind each proposal to exact source bytes and pointers; verify one-to-one coverage and source-relative citation bounds mechanically. Compute counts from actual arrays, not model summaries or source-declared totals. Use small keyed review batches, retain rejected attempts, and inspect the actual behavior of ambiguous computations before accepting a category. Complete input delivery or valid accounting does not establish policy correctness, whole-file inspection or jurisdiction coverage. Reuse existing hash-matched reviews rather than rereading unchanged content.

When policy resolutions in one collection are reviewed at different times, keep review dates on each resolution and use the collection date only for older records without their own date.

**Why:** Changing a shared review date for one new resolution would falsely claim that unchanged older sources were rechecked.

**How to apply:** Preserve prior review metadata when adding source-bound corrections; set the per-resolution date only when its cited evidence was actually read again.

Reconcile earlier material against the app's rule format before declaring a rollout complete. Use file size, extension, and naming/content patterns to find older material at scale, but keep exact content matches, same-key variants, and unresolved candidates separate.

**Why:** The owner requires a backward pass so existing evidence is not lost as new rule records are created. The same size or format can conceal different content, and the original program label can conflict with the rule itself.

**How to apply:** Reuse the existing evidence register; retain source pointers and the reason a candidate is linked, replaced, or still unresolved. A search hit is not approval to activate an eligibility rule.

For owner-supplied materials with a completed evidence pass, carry that review forward after tracing the exact source version into current code and runtime. Do not repeat the same evidentiary review merely because the rules are not yet installed.

**Why:** The owner clarified that internally located materials have already been discussed and reviewed; the implementation gap should not trigger duplicate research.

**How to apply:** Reuse the saved review and tests when source identity, version, and scope match. Reopen only when the traced version differs, evidence conflicts, or the saved review marks a real unresolved boundary. Keep installation and runtime verification distinct from source review.

Decode capture storage and the original document format separately. An original compressed JSON document can still contain compressed bytes after its capture-storage layer has been decoded.

**Why:** A saved repository-source manifest required both layers to be decompressed before JSON parsing; treating every decoded capture as UTF-8 interrupted an otherwise valid source search.

**How to apply:** Follow the body index's storage encoding, then the original source format. Use indexed archive members for source-content searches and report unreadable inputs explicitly rather than omitting them or repeating source intake.
