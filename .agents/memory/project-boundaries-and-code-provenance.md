---
name: Project boundaries and code provenance
description: Distinguish QC Platform from sibling products and evaluate existing predictive analytics before reuse.
---

The application under analysis is QC Platform in `Nash0984/qc_platform`. A registered mockup artifact may live in the same checkout but is not the runtime app. Research notes or extracts about JAWN and public competitor claims are not QC Platform code, approved rules, or implemented behavior.

When sibling code may help, compare it with the current QC Platform implementation and identify specific beneficial candidates, redundant capabilities, and unsafe or unverified candidates. Label the evidence date and source access; do not present dated extracts as current live code.

The user states that QC Platform is a white-label service for public-benefit and tax-filing error prevention, with SNAP QC as a special focus. QC Platform and sibling products/repos already have predictive-analytics and machine-learning capabilities; treat BGL as one module, not the whole product. Map existing capabilities and complementary gaps before creating parallel systems or proposing transfers.

**Why:** The user describes a wider white-label public-benefit/tax-filing accuracy product with a dedicated SNAP QC focus, and requires existing/sibling capabilities to be considered without duplicating systems or crossing product boundaries.

**How to apply:** Design a shared white-label core with program- and jurisdiction-specific rules, data contracts, branding, and governance; keep SNAP QC specialized rather than assuming tax and benefit targets are interchangeable. Inspect QC Platform and available sibling capabilities first. Before transferring code, identify the exact source/revision, verify behavior and license, explain compatibility and required changes, and keep sessions/databases separate. Do not move code without explicit direction.
