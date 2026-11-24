---
name: Living policy manual experience
description: Product scope for modernization of the living policy manual.
---

Modernize the actual QC Platform manual experience, including a streaming chat interface. Mockups can support review but are not the deliverable.

The manual and chat are one product experience, not separate destinations. The shared neurosymbolic rules engine is authoritative for policy information, calculations and citations, not just numerical answers. Its rule records, effective-date/jurisdiction resolution, derivation traces and registered primary sources must ground the manual and chat. A model may explain supported results, not invent a parallel calculator or policy knowledge base.

**Why:** The user explicitly approved the newer visual direction, reiterated that it must be built into the application rather than only a mockup, and specified that manual/chat must be one experience using the same rules engine as everything else. The user identifies this unified neurosymbolic foundation as the product's true competitive advantage.

**How to apply:** Prioritize the actual application's screens and behavior. Trace policy statements and citations back to the shared engine's records, registered sources or computed trace; never substitute an independent citation dictionary or an LLM's unsupported knowledge for that authority. Verify the current code instead of assuming a disconnected manual from old reports. Preserve QC Platform's separate identity and authorization boundaries.

The user states that complete rule sets have been programmed for every jurisdiction in the United States for use in the neurosymbolic rules engines.

**Why:** This establishes the intended nationwide product scope, rather than a single-client or single-jurisdiction implementation. This is a user-reported scope statement, not an independent coverage or correctness audit.

**How to apply:** Preserve nationwide scope in future work. Verify actual jurisdiction coverage, effective dates and rule completeness against evidence before describing them as independently validated.

For all-program benefits guidance, the primary deliverable is the existing Rules-as-Code engine operating on gathered, program-distinct rules. Plain-language explanation is a supporting layer, not a substitute or the main deliverable; QC Platform is the delivery channel, not the guidance itself. Medicaid and CHIP remain distinct program identities even when they share a workflow or rules engine.

**Why:** The owner clarified that the rules-engine behavior is the need, with plain-language narrative secondary, and corrected the conflation of the platform with its guidance.

**How to apply:** Prioritize rule records, runtime loading, evaluation and provenance. Preserve each program's identity in records, citations, coverage summaries and examples; do not present narrative-only work as completion.

The intended neurosymbolic architecture combines deterministic eligibility, LLM-assisted natural-language explanations and a reconstructable case-level audit of decision-relevant AI activity.

**Why:** The user clarified that explainability and the case audit are core product requirements, intended to support federal compliance—not merely optional chat features.

**How to apply:** Keep approved rules authoritative. Assess bounded LLM/SMT orchestration and retain structured rationale, evidence, observable tool activity and verification/approval provenance under appropriate access and retention controls. Do not confuse inaccessible model-internal chain-of-thought with an audit record, or claim that formal verification alone establishes legal compliance.

Every eligibility decision, favorable or adverse, must have an authorized human in the loop who explicitly reviews and approves it. No engine, LLM, agent or background job may autonomously finalize or act on an eligibility decision.

**Why:** The user explicitly made human involvement mandatory for any eligibility decision, not only high-risk or adverse outcomes.

**How to apply:** Distinguish calculated/proposed results from final determinations. Enforce approval at the server-side decision boundary, bind approval to the reviewed evidence/result version and preserve the human action in the case audit. Authorized solo-owner approval is still human approval; it is not permission for autonomous decisions.

The owner wants the actual living manual to feel like a modern chat, not a pile of cards. The interface does not need to say “neurosymbolic”; the interaction should make the distinction between a case calculation, an explanation, a policy quote, and a human decision clear.

**Why:** Staff should be able to ask a question, follow the response, and inspect the evidence without losing their place in the manual or mistaking the assistant's wording for an authoritative decision.

**How to apply:** Start with the existing manual mockups and the saved JAWN architecture and living-policy research before doing more external research. Use a continuous transcript, an easy-to-reach composer, compact citation controls that open the exact quote, and a case context that stays visible when it applies. Relevant reference patterns already reviewed include [NotebookLM's jump to a quoted passage](https://support.google.com/notebooklm/answer/16179559), [Copilot's citations next to claims](https://support.microsoft.com/en-us/microsoft-365-copilot/control-review-sources-copilot-chat), and [Perplexity's source details on demand](https://www.perplexity.ai/help-center/en/articles/20260806-understanding-source-labels). These are interaction references, not evidence of equivalent regulatory or computational behavior. The saved JAWN architecture calls for structured interpretation, deterministic evaluation and formal checks, and a cited explanation with human control. Verify each layer in the product being changed; do not infer a direct LLM-to-solver loop or portfolio-wide deployment from an architecture note.

In the embedded mobile experience, keep the question field and send action available without scrolling through the manual; put optional case/date controls behind an accessible disclosure, and show “Rules only” when no model provider is configured. Show answer text progressively only after source/number checks and audit persistence; do not expose unverified provider tokens.

**Why:** Staff need a usable chat flow on phones, while this benefits application must not make provider availability or unchecked policy text look authoritative.

**How to apply:** Test the initial mobile composer, optional case/date context, section-to-question navigation, accurate provider state, and audited answer sequencing.

Preserve what was actually cited when the question was answered. Reopening a conversation must not substitute today's rule text or a newer citation for the excerpt and rule edition the user saw. For records that predate saved excerpts, do not imply the original evidence was reconstructed if it was not stored.

**Why:** A rule can be revised or withdrawn after a conversation. The saved conversation is a record of the evidence presented then, not a fresh evaluation.

**How to apply:** Bind the quote, citation and source link to the same selected rule version at retrieval time. Verify them both in stored history and in the browser after reopening a thread. For version-selection tests, use a query unique to the fixture so general search ranking does not obscure the result being tested.

Treat a chat advisory and the human QC decision that cites it as separate records. Only the decision's calculation evidence belongs in its case record; the conversation still follows chat retention.

**Why:** A later review must be able to reproduce the basis of a human decision after the live rules change or the chat expires. That does not require retaining the chat wording or granting chat decision authority.

**How to apply:** Re-run from saved, verified inputs and the original rule versions. Require a current match before linking an advisory to a new decision; do not replace historical evidence with today's calculation.
