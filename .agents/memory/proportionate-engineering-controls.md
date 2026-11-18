---
name: Proportionate engineering controls
description: Avoid arbitrary process gates while maintaining senior-engineer quality and controls tied to real risk.
---

Use the strongest fit-for-purpose implementation and remove or avoid artificial gates, checks, approvals, and prerequisites that are not justified by a concrete technical, security, legal, data-integrity, or operational risk. The sole project owner can approve their own software work; do not invent external stakeholder sign-off.

**Why:** The owner explicitly asked for highest technical quality without unnecessary process constraints that slow or block correct work.

**How to apply:** For each proposed gate, identify the specific failure it prevents and the evidence it checks. Keep controls that protect safety, security, correctness, or required compliance; make optional conveniences non-blocking and report genuine limitations plainly. Do not confuse software review gates with the product's human eligibility-decision requirement.
