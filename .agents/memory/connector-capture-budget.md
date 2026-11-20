---
name: Capture and delivery size budgets
description: Keep large connector pages out of the notebook and deliver oversized master archives without creating another dataset.
---

Keep only compact summaries and the current bounded source chunk in the execution notebook. Persist large connector response pages immediately to ignored workspace artifacts, retaining their provenance and hashes.

**Why:** Retaining large Drive listings and raw MCP responses exceeded the notebook's 32 MiB persistent-memory budget. The resulting reset discarded variables and cancelled pending jobs even though earlier external reads had succeeded.

**How to apply:** Process pagination one page at a time, save each page before advancing, return counts/identities rather than full response bodies, and release large temporary values. Never dump or persist credential values. Reuse saved source captures after a reset instead of repeating completed external discovery.

Keep impure calls inline in the current execution block, or define and invoke their wrapper in that same block. Do not assume a persisted wrapper containing an impure call can be reused in a later block.

**Why:** A wrapper can lose its execution context across blocks even though its notebook variables and authorized connections remain available. This produced `executeJs is not defined` while a fresh inline call to the same connector worked. It is not evidence that provider credentials are missing.

**How to apply:** Resume from saved checkpoints with a fresh inline impure call; do not reconnect providers or repeat completed discovery to address an execution-context error.

Library asset registration enforced a 104,857,600-byte (100 MiB) per-file upload limit on 2026-11-13. Retain a larger verified master archive intact; delivery-only byte parts are not independent datasets.

**Why:** An otherwise verified corpus archive exceeded that limit. Splitting its bytes solved delivery without re-fetching source material, changing records or recompressing the corpus.

**How to apply:** Make parts smaller than the observed limit, verify their concatenation against the intact archive's SHA-256, and provide ordered reassembly instructions. Reuse existing parts when the archive hash is unchanged. Treat any later callback-reported limit as current evidence.

Use freshly fetched Drive MIME metadata to choose between exporting a native Google file and downloading an uploaded file.

**Why:** A saved census labeled a presentation as native Google Slides, but the live record was an Office PowerPoint file. Both native export attempts returned `fileNotExportable`; Drive media download succeeded.

**How to apply:** If a native export reports `fileNotExportable`, check the same Drive ID's current MIME type and download permission before treating the source as inaccessible. For Office files, fetch the media rather than calling native export.
