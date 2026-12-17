# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Standard scipy.stats randomization inference for pilot impact studies.
# @module ml_pipeline/pilot_impact_stats
# @remarks
# Data handled: aggregate arm error/assigned counts or cluster-level error/assigned totals passed over stdin; no case numbers or personal data.
# Access: invoked locally by server/domain/pilot_impact_evaluation.ts.
"""Standard scipy.stats randomization inference for pilot impact studies."""

from __future__ import annotations

import inspect
import json
import math
import sys
from typing import Any

import numpy as np
from scipy.stats import fisher_exact, permutation_test

_PERMUTATION_RNG_PARAM = (
    "rng"
    if "rng" in inspect.signature(permutation_test).parameters
    else "random_state"
)


def _fisher_exact_p_value(payload: dict[str, Any]) -> dict[str, Any]:
    t_err = int(payload["treatmentErrors"])
    t_assigned = int(payload["treatmentAssigned"])
    c_err = int(payload["controlErrors"])
    c_assigned = int(payload["controlAssigned"])
    table = [
        [t_err, t_assigned - t_err],
        [c_err, c_assigned - c_err],
    ]
    result = fisher_exact(table, alternative="two-sided")
    pvalue = getattr(result, "pvalue", result[1])
    return {"pValue": float(min(1.0, float(pvalue)))}


def _cluster_permutation_p_value(payload: dict[str, Any]) -> dict[str, Any]:
    treatment = payload["treatmentClusters"]
    control = payload["controlClusters"]
    exact_limit = int(payload.get("exactLimit", 200_000))
    mc_resamples = int(payload.get("monteCarloResamples", 20_000))
    seed_hex = str(payload["seedHex"])

    all_clusters = [*treatment, *control]
    errors = np.array(
        [float(c["errors"]) for c in all_clusters], dtype=np.float64
    )
    assigned = np.array(
        [float(c["assigned"]) for c in all_clusters], dtype=np.float64
    )

    n_treat = len(treatment)
    n_total = len(all_clusters)
    treat_idx = np.arange(0, n_treat, dtype=np.int64)
    ctrl_idx = np.arange(n_treat, n_total, dtype=np.int64)

    def statistic(x: np.ndarray, y: np.ndarray, axis: int) -> np.ndarray:
        t_rate = errors[x].sum(axis=axis) / assigned[x].sum(axis=axis)
        c_rate = errors[y].sum(axis=axis) / assigned[y].sum(axis=axis)
        return t_rate - c_rate

    total_combos = math.comb(n_total, n_treat)
    if total_combos <= exact_limit:
        result = permutation_test(
            (treat_idx, ctrl_idx),
            statistic,
            permutation_type="independent",
            alternative="two-sided",
            n_resamples=exact_limit,
            batch=256,
            vectorized=True,
        )
        method = "exact"
    else:
        rng = np.random.default_rng(int(seed_hex[:32], 16))
        result = permutation_test(
            (treat_idx, ctrl_idx),
            statistic,
            permutation_type="independent",
            alternative="two-sided",
            n_resamples=mc_resamples,
            batch=256,
            vectorized=True,
            **{_PERMUTATION_RNG_PARAM: rng},
        )
        method = "monte_carlo"

    return {
        "pValue": float(min(1.0, float(result.pvalue))),
        "method": method,
        "permutations": int(result.null_distribution.size),
    }


def main() -> None:
    """Dispatch one aggregate statistical request from stdin."""
    payload = json.load(sys.stdin)
    mode = payload.get("mode")
    if mode == "fisher_exact":
        out = _fisher_exact_p_value(payload)
    elif mode == "cluster_permutation":
        out = _cluster_permutation_p_value(payload)
    else:
        raise ValueError(f"Unsupported pilot impact stats mode: {mode!r}")
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()
