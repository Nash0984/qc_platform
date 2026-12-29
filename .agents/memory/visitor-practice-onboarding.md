---
name: Visitor practice onboarding
description: Owner decisions about public registration, product orientation, and isolated case practice.
---

The owner wants visitors to self-register in the real QC Platform, receive a guided orientation, and work with isolated practice cases. There is no separate demo-only deployment.

**Why:** the owner explicitly said the practice experience belongs in the real system, not a separate demo-only environment.

**How to apply:** build the experience inside the existing QC Platform and prove practice data is isolated from agency records and other visitors. Do not create another service or treat the training configuration label as proof of data isolation.

The owner also requires the training environment to match the live environment. For training-only scanner traffic, the owner approved Railway's WireGuard private network. This does not replace trusted TLS for real-data production or permit real records in training.

**Why:** the owner explicitly chose the provider-encrypted private path for the training service after reviewing the TLS requirement.

**How to apply:** Keep the training scanner running and private, keep service workflows aligned with live, and preserve the production TLS gate.
