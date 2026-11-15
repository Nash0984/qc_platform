---
name: Document-intelligence OCR requirement
description: Runtime upload OCR must feed QC Platform's shared rules engine.
---

QC Platform needs an OCR reader in its actual document-intelligence upload workflow, connected to the same shared neurosymbolic rules engine. Offline source-inventory OCR alone does not fulfill this requirement.

**Why:** The owner explicitly requested that the application's document-intelligence uploads be readable by the engine and asked that this need be recorded.

**How to apply:** When implementing upload document intelligence, reuse suitable existing OCR components rather than building a separate policy system. Preserve original-document and extraction provenance for review and audit. OCR-derived facts are evidence for the shared engine, not new governing rules or autonomous eligibility determinations; the existing human-approval requirement still applies. Do not describe offline extraction tooling as an implemented upload feature.
