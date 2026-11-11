---
name: Project boundaries and code provenance
description: Distinguish QC Platform code from sibling products and assess whether outside code fills a verified gap.
---

The application under analysis is QC Platform in `Nash0984/qc_platform`. A registered mockup artifact may live in the same checkout but is not the runtime app. Research notes or extracts about JAWN and public competitor claims are not QC Platform code, approved rules, or implemented behavior.

When sibling code may help, compare it with the current QC Platform implementation and identify specific beneficial candidates, redundant capabilities, and unsafe or unverified candidates. Label the evidence date and source access; do not present dated extracts as current live code.

**Why:** The user explicitly requires clear project boundaries and wants analysis of where sibling code would benefit QC Platform, along with the consequences of any transfer.

**How to apply:** Before proposing a transfer, identify the exact source project/revision and files, verify current behavior and ownership/license, compare against target code, explain compatibility and required changes to dependencies, rules, data, auth, database, tests, and maintenance, and keep sessions/databases separate. Do not move code without explicit direction.
