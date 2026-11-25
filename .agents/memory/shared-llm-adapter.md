---
name: Shared white-label LLM adapter
description: LLM-backed product features must use a provider-neutral, tenant-configurable adapter.
---

Every LLM-backed feature must call through the shared white-label provider adapter. Keep provider choice, model, endpoint, and credentials outside feature-specific code; prompts and deterministic output validation remain owned by each feature. Tenants should choose supported provider/model options without having to identify or manage credential ownership; the server-side adapter resolves credentials through trusted deployment or secret-management configuration, never through ordinary tenant data or browser input. For case chat, read state through the authorized case service and ground explanations in the shared rules engine's dated citations, computed results, and trace. Preserve the exact evidence and response in the audit record. Treat prompts and model responses as untrusted, enforce outbound host allowlists, and never give a model eligibility, finding, approval, or workflow-transition authority.

**Why:** The owner expects configurable LLM support across product features, with the living manual and case chat using the same neurosymbolic engine and auditable case state rather than operating as a detached chatbot.

**How to apply:** Before adding or changing a model-backed feature, search for existing call sites and use the shared adapter and LLM-assistance setting. Expose only provider/model choices to tenant administrators; keep credential ownership and resolution behind the server boundary. Keep deterministic calculations authoritative; record the specific evidence and case version that supported an explanation, not hidden chain-of-thought. Do not route deterministic rules, analytics, or conventional ML through an LLM unless the feature specifically requires one.

The owner expects one deployment per agency, operated by the product team, while preserving a possible shared multi-agency deployment later. For separate deployments, provider selection may remain deployment configuration and credentials belong in that deployment's secret store; the agency need not own a separate hosting account. Do not add tenant secret storage or a second model gateway just to support this current deployment shape. A shared runtime would need agency-scoped provider resolution and a separately designed secret boundary before it is supported.

**Why:** The owner wants the product team to deploy and operate a distinct white-label instance for each agency, with that agency's approved hosted or locally served model, while preserving a future shared-runtime option.

**How to apply:** Keep the existing provider interface extensible; use per-deployment configuration and secrets for the current model. Treat a user-facing provider selector as a separate capability decision, not as a reason to duplicate OpenAPI or LLM adapter layers.
