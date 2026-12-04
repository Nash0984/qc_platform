---
name: BGL Python adaptation
description: Owner-approved choice of Python modeling engines rather than the original R stack.
---

Use a clearly identified Python adaptation for the BGL SNAP integration, rather than treating engine parity with the R implementation as a requirement.

**Why:** The owner selected “Use Python libraries” after being told that replacing ranger with scikit-learn changes the implementation and requires independent validation. The alternative presented was adding the upstream R engines and their dependencies.

**How to apply:** Preserve BGL attribution, identify deliberate algorithm and feature differences, and do not describe the result as an identical reproduction. This choice does not establish predictive accuracy, approve a model for agency use, or justify substituting public-reference results for agency-local evidence.
