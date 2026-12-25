---
name: BGL Python adaptation
description: Owner-approved choice of Python modeling engines rather than the original R stack.
---

Use a clearly identified Python adaptation for the BGL SNAP integration, rather than treating engine parity with the R implementation as a requirement. The owner explicitly authorized keeping both XGBoost and scikit-learn model engines, including SciPy's bundled `libquadmath` library under LGPL-2.1-or-later and `libgfortran` under GPL-3.0-or-later WITH GCC-exception-3.1.

The owner says the project has fabricated example data but no agency-approved historical holdout, and state-certified inputs are unavailable because the owner is not a state.

**Why:** The owner selected “Use Python libraries” after being told that replacing ranger with scikit-learn changes the implementation and requires independent validation. On 2026-12-23, the owner also explicitly authorized retaining both production engines and their SciPy-linked runtime after its LGPL and GCC runtime exception licenses were disclosed. On 2026-12-25, the owner clarified that fabricated examples are available for functionality checks, but agency-approved or state-certified holdout data are not.

**How to apply:** Preserve BGL attribution and all dependency license notices, identify deliberate algorithm and feature differences, and do not describe the result as an identical reproduction. Use the available examples to test software behavior without presenting them as evidence of real-world predictive accuracy or requiring state certification to test functionality. Do not substitute public-reference results for agency-local evidence.
