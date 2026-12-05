# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Mines readable candidate predicates using CPU-only XGBoost and random forests.
# @module ml_pipeline/bgl_candidate_mining
# @remarks
# Data handled: numeric training features and labels received on standard input; only candidate predicates are returned.
# Access: local subprocess of the explicitly requested research pipeline; no files, tenant database, identifiers or models are exported.
"""Mine readable SNAP candidates with CPU-only XGBoost and random forests.

Owner-approved Python adaptation of BGL snap_qc v2.7.0, not ranger parity.
The private stdin protocol contains numeric training inputs only. No case keys,
rows, predictions, fitted estimators, or training files leave this process.
"""

import json
import sys

import numpy as np
import sklearn
import xgboost as xgb
from sklearn.ensemble import RandomForestClassifier


def _rf_paths(tree, features, node=0, path=()):
    if tree.feature[node] < 0:
        return
    feature = features[tree.feature[node]]
    threshold = float(tree.threshold[node])
    for child, op in (
        (tree.children_left[node], "<="),
        (tree.children_right[node], ">"),
    ):
        branch = (*path, {"feature": feature, "op": op, "value": threshold})
        yield list(branch)
        yield from _rf_paths(tree, features, child, branch)


def _xgb_paths(node, path=()):
    if "leaf" in node:
        return
    for child in node["children"]:
        branch = (
            *path,
            {
                "feature": node["split"],
                "op": "<" if child["nodeid"] == node["yes"] else ">=",
                "value": float(node["split_condition"]),
            },
        )
        yield list(branch)
        yield from _xgb_paths(child, branch)


def _add(candidates, band, path, engine):
    key = (band, json.dumps(path, sort_keys=True))
    if key not in candidates:
        candidates[key] = {"stratum": band, "conditions": path, "engines": []}
    if engine not in candidates[key]["engines"]:
        candidates[key]["engines"].append(engine)


# Upstream snap_qc 2.7.0 model settings. The fits and the reported "parameters" block both read these, so the two cannot drift apart.
SEED = 117
TREES_PER_ENGINE = 1000
RF_MAX_FEATURES_CAP = 2
THREADS = 1
XGB_ETA = 0.02
XGB_SUBSAMPLE = 0.20
BANDS = ("1", "2-3", "4+")


def _check_excluded_share(group, limit):
    """Fail when a stratum lost more than ``limit`` of its rows to partly missing inputs.

    A stratum with no usable input at all is reported with zero eligible rows and mines nothing,
    so it is not checked here.
    """
    total = group["eligible"] + group["excluded"]
    if total and group["excluded"] / total > limit:
        raise ValueError(
            f"stratum {group['stratum']} excluded {group['excluded']} of {total} rows "
            f"(limit {limit:.0%}); fill the missing inputs or shorten the feature list"
        )


def mine(request):
    """Return root-to-node predicates and aggregate training provenance only."""
    if set(request) != {
        "features",
        "rows",
        "maxDepth",
        "minSupport",
        "maxExcludedShare",
    }:
        raise ValueError("unexpected candidate-mining input")
    names = request["features"]
    rows = request["rows"]
    depth, support = request["maxDepth"], request["minSupport"]
    max_excluded = request["maxExcludedShare"]
    if (
        not names
        or len(set(names)) != len(names)
        or len(names) > 19
        or depth not in range(1, 5)
        or support < 2
        or not 0 <= max_excluded <= 1
    ):
        raise ValueError("invalid candidate-mining configuration")
    unknown = {r["stratum"] for r in rows} - set(BANDS)
    if unknown:
        raise ValueError(f"unknown stratum in training rows: {sorted(unknown)}")
    candidates = {}
    groups = []
    for band in BANDS:
        selected = [r for r in rows if r["stratum"] == band]
        if not selected:
            continue
        matrix = np.array([r["values"] for r in selected], dtype=np.float64)
        labels = np.array([r["error"] for r in selected], dtype=np.int32)
        if matrix.shape != (len(selected), len(names)):
            raise ValueError("invalid feature dimensions")
        if not np.isin(labels, [0, 1]).all():
            raise ValueError("invalid target")
        # Entirely absent and constant predictors cannot help. No imputation.
        active = np.flatnonzero(
            [
                len(np.unique(matrix[np.isfinite(matrix[:, i]), i])) > 1
                for i in range(len(names))
            ]
        )
        if not len(active):
            groups.append(
                {"stratum": band, "eligible": 0, "excluded": len(selected)}
            )
            continue
        complete = np.isfinite(matrix[:, active]).all(axis=1)
        values = matrix[complete][:, active]
        y = labels[complete]
        groups.append(
            {
                "stratum": band,
                "eligible": int(complete.sum()),
                "excluded": int((~complete).sum()),
                "features": [names[i] for i in active],
            }
        )
        _check_excluded_share(groups[-1], max_excluded)
        if len(y) < support * 2 or len(np.unique(y)) != 2:
            continue
        features = [names[i] for i in active]

        rf = RandomForestClassifier(
            n_estimators=TREES_PER_ENGINE,
            max_depth=depth,
            max_features=min(RF_MAX_FEATURES_CAP, len(features)),
            min_samples_leaf=support,
            n_jobs=THREADS,
            random_state=SEED,
        ).fit(values, y)
        for estimator in rf.estimators_:
            # Shared normalization rounds thresholds; every exported predicate
            # is rescored rather than assumed equivalent to float32 tree tests.
            for path in _rf_paths(estimator.tree_, features):
                _add(candidates, band, path, "sklearn_random_forest")
        booster = xgb.train(
            {
                "objective": "binary:logistic",
                "max_depth": depth,
                "eta": XGB_ETA,
                "subsample": XGB_SUBSAMPLE,
                "seed": SEED,
                "nthread": THREADS,
                "device": "cpu",
                "tree_method": "hist",
            },
            xgb.DMatrix(values, label=y, feature_names=features),
            num_boost_round=TREES_PER_ENGINE,
        )
        for tree_text in booster.get_dump(dump_format="json"):
            for path in _xgb_paths(json.loads(tree_text)):
                _add(candidates, band, path, "xgboost")
    return {
        "schemaVersion": 1,
        "upstream": "snap_qc@2.7.0",
        "upstreamCommit": "eedb3f5027d1e22905c69734a96635c46d031033",
        "adaptation": "qc-python-ensemble-v1",
        "libraries": {
            "scikit-learn": sklearn.__version__,
            "xgboost-cpu": xgb.__version__,
        },
        "parameters": {
            "seed": SEED,
            "treesPerEngine": TREES_PER_ENGINE,
            "maxDepth": depth,
            "rfMinLeaf": support,
            "rfMaxFeaturesCap": RF_MAX_FEATURES_CAP,
            "xgbEta": XGB_ETA,
            "xgbSubsample": XGB_SUBSAMPLE,
            "threads": THREADS,
        },
        "groups": groups,
        "candidates": list(candidates.values()),
    }


if __name__ == "__main__":
    try:
        result = mine(json.load(sys.stdin))
        json.dump(result, sys.stdout, allow_nan=False, separators=(",", ":"))
    except Exception:
        # Never echo private rows, exception payloads, or subprocess internals.
        sys.stderr.write(
            "SNAP candidate mining failed; no model was published.\n"
        )
        sys.exit(1)
