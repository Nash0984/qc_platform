---
name: Owner decision authority
description: The project owner is the only human decision-maker for software development and approvals.
---

The owner is the sole human involved in this project and the sole decision-maker for project direction and software approvals. Do not seek approval from another stakeholder or ask the owner to obtain it. The owner may approve their own software work in the solo project.

The owner is the top-level role in QC Platform.

**Why:** The user explicitly asked to remember this.

**How to apply:** Treat the owner role as above staff roles when designing or explaining account access.

The owner says this is a greenfield project with no active users and does not want a legacy compatibility layer maintained for existing users.

**Why:** The owner confirmed there are no active users whose existing workflow depends on legacy behavior.

**How to apply:** Fix confirmed defects in the intended workflow directly. Do not add compatibility paths merely to preserve old behavior. Keep regulatory, authorization, and data-governance requirements intact.

**Why:** The owner explicitly stated this is a solo project and that they alone make project decisions.

**How to apply:** Apply this to development planning and software approval workflows. Keep it distinct from the product requirement that an authorized human makes each real-world eligibility decision; an LLM or rules engine must not decide eligibility.

The owner says they are the solo developer and have already approved the rule bodies.

**Why:** The owner stated this directly while clarifying that a second approver is not required.

**How to apply:** Do not add a separate human approver for those bodies. Continue to distinguish owner approval from source provenance, installation, effective dates, runtime tests, and final staff eligibility decisions.

Treat project materials the owner supplied as owner-provided; do not repeatedly ask who supplied them. Verify the material's actual content and implementation behavior rather than challenging its provenance.

**Why:** The owner explicitly said the project is a solo operation and the materials in question came from them.

**How to apply:** Use owner-supplied materials as authorized inputs. Check their contents, citations, and behavior where relevant, but do not make the owner re-establish authorship.

The owner authorized the work already in the project task scope. Do not ask for a new approval simply to inspect, verify, or carry out that work.

**Why:** The owner confirmed that the tasks are there because they directed the work, not because another person needs to authorize it.

**How to apply:** Distinguish permission to work from proof of completion and from the order in which work is scheduled. Keep explicit holds visible; ask only when a real decision remains, such as changing access, expanding scope, or resolving conflicting instructions.
