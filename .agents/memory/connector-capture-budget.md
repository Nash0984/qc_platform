---
name: Connector capture memory budget
description: Stream large connector results to workspace artifacts rather than retaining raw pages in the execution notebook.
---

Keep only compact summaries and the current bounded source chunk in the execution notebook. Persist large connector response pages immediately to ignored workspace artifacts, retaining their provenance and hashes.

**Why:** Retaining large Drive listings and raw MCP responses exceeded the notebook's 32 MiB persistent-memory budget. The resulting reset discarded variables and cancelled pending jobs even though earlier external reads had succeeded.

**How to apply:** Process pagination one page at a time, save each page before advancing, return counts/identities rather than full response bodies, and release large temporary values. Never dump or persist credential values. Reuse saved source captures after a reset instead of repeating completed external discovery.

Keep impure calls inline in the current execution block, or define and invoke their wrapper in that same block. Do not assume a persisted wrapper containing an impure call can be reused in a later block.

**Why:** Reusing persisted wrappers failed with an internal `executeJs is not defined` error even though the notebook variables and authorized connections remained available. Running the impure call inline succeeded. This was an execution-context issue, not evidence of missing credentials.

**How to apply:** Resume from saved checkpoints with a fresh inline impure call; do not reconnect providers or repeat completed discovery to address this error.

Model-supplied citations can use wrapper-wide display line numbers even when
asked for lines within an embedded SQL definition. Valid-looking summaries
must not bypass source-relative citation checks or establish semantic review.

**Why:** A resumed review contained plausible SQL summaries with citations
outside their individual definitions. Accounting checks rejected them before
they could be accepted as review evidence.

**How to apply:** Bind evidence to exact source text programmatically when
possible, retain rejected attempts, and distinguish valid accounting from
substantive policy verification. Reuse unchanged source evidence without
relabeling it as an accepted review.
