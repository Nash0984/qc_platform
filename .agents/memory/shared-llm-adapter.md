---
name: Shared white-label LLM adapter
description: LLM-backed product features must use a provider-neutral, tenant-configurable adapter.
---

Every LLM-backed feature must call through the shared white-label provider adapter. Keep provider choice, model, endpoint, and credentials outside feature-specific code; prompts and deterministic output validation remain owned by each feature. Treat prompts and model responses as untrusted, enforce outbound host allowlists, and never give a model direct eligibility-decision authority.

**Why:** The owner expects the product's LLM services to support a configurable provider rather than binding that capability only to policy chat.

**How to apply:** Before adding or changing a model-backed feature, search for existing call sites and use `server/domain/llm/provider.ts`. Do not route deterministic rules, analytics, or conventional ML through an LLM unless the feature specifically requires one.
