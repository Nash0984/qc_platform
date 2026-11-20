---
name: Rule bodies as data
description: Owner-directed architecture for maintaining eligibility and QC rule bodies.
---

Policy and parameter bodies must be data loaded and maintained through the application UI, not program-specific constants embedded in server or runtime code. Generic engine code may parse, validate, trace, and execute versioned rule records. UI imports create inactive proposals that follow the existing owner review workflow.

**Why:** The owner explicitly requires uploadable, maintainable rule parameters and a shared rule-driven system across programs and jurisdictions.

**How to apply:** Store rule content as versioned data records with source and effective-period evidence. Keep official eligibility outcomes subject to staff confirmation; solver agreement and source capture alone do not establish legal authority or a complete decision.
