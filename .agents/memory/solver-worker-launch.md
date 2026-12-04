---
name: Solver worker launch flags
description: Node entry-point flags propagate into Z3's WebAssembly workers.
---

Launch checks that use the shared Z3 solver from a regular module or Node's default input handling, without `--input-type`.

**Why:** Z3's WebAssembly workers inherit the parent Node arguments. An entry-point flag valid for standard input can be invalid for a worker's file entry point and terminate the solver before evaluation.

**How to apply:** Keep command-line flags compatible with worker file entry points when running solver checks, including one-off database-backed verification.
