---
name: Preview network boundary
description: Replit automatic port discovery and explicit local-only scanner declarations.
---

Keep explicit port declarations for internal preview listeners without an
external mapping. Do not merely delete their declarations.

**Why:** Restarting the workflow after removing scanner port declarations caused
Replit to recreate public mappings with `exposeLocalhost = true`. Explicit
local-only declarations survived restart. The configuration validator normalized
`exposeLocalhost = false` by omitting it; that omission is not renewed exposure.

**How to apply:** Verify the actual post-restart configuration, not only the
pre-restart edit. Treat absent external mappings and a missing or false
`exposeLocalhost` as private. Use the read-only network guard; do not fight the
platform with a continuous configuration-rewriting process.
