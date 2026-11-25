---
name: Shared white-label LLM adapter
description: LLM-backed product features must use a provider-neutral, tenant-configurable adapter.
---

Every LLM-backed feature must call through the shared white-label provider adapter. Keep provider choice, model, endpoint, and credentials outside feature-specific code; prompts and deterministic output validation remain owned by each feature. Tenants should choose supported provider/model options without having to identify or manage credential ownership; the server-side adapter resolves credentials through trusted deployment or secret-management configuration, never through ordinary tenant data or browser input. For case chat, read state through the authorized case service and ground explanations in the shared rules engine's dated citations, computed results, and trace. Preserve the exact evidence and response in the audit record. Treat prompts and model responses as untrusted, enforce outbound host allowlists, and never give a model eligibility, finding, approval, or workflow-transition authority.

**Why:** The owner expects configurable LLM support across product features, with the living manual and case chat using the same neurosymbolic engine and auditable case state rather than operating as a detached chatbot.

**How to apply:** Before adding or changing a model-backed feature, search for existing call sites and use the shared adapter and LLM-assistance setting. Expose only provider/model choices to tenant administrators; keep credential ownership and resolution behind the server boundary. Keep deterministic calculations authoritative; record the specific evidence and case version that supported an explanation, not hidden chain-of-thought. Do not route deterministic rules, analytics, or conventional ML through an LLM unless the feature specifically requires one.
