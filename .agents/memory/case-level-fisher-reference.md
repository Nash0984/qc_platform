---
name: Case-level Fisher reference
description: The independent reference method for two-sided Fisher tests in case-randomized impact studies.
---

For case-randomized studies with complete outcomes and fixed arm counts, validate the two-sided Fisher p-value by enumerating all valid fixed-size assignments, counting allocations by treatment-arm errors, and summing the probabilities no greater than the observed allocation's probability. Do not substitute the absolute-risk-difference extremeness rule used by assignment-unit permutation tests.

**Why:** The owner asked that case-level Fisher inference be checked separately from assignment-unit permutation inference, especially with unequal arm counts and sparse outcomes. The two methods define two-sided extremeness differently.

**How to apply:** Use a small independent enumeration in evaluator tests, and include sparse outcomes with unequal arm sizes. Keep larger cluster-randomized studies on their assignment-unit permutation reference.
