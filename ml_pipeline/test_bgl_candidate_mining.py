# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Tests candidate-rule extraction from isolated training-only model fixtures.
# @module ml_pipeline/test_bgl_candidate_mining
# @remarks
# Data handled: in-memory feature names, numeric thresholds and invented labels only.
# Access: test runner; no records, saved model, tenant data or external service.

"""Independent checks of predicate export and the local mining protocol."""

from types import SimpleNamespace

import pytest

from bgl_candidate_mining import _rf_paths, _xgb_paths, mine


def test_tree_paths_preserve_engine_boundary_directions():
    """A split threshold belongs to opposite branches in the two engines."""
    tree = SimpleNamespace(
        feature=[0, -2, -2],
        threshold=[10.0, -2.0, -2.0],
        children_left=[1, -1, -1],
        children_right=[2, -1, -1],
    )
    assert list(_rf_paths(tree, ["income"])) == [
        [{"feature": "income", "op": "<=", "value": 10.0}],
        [{"feature": "income", "op": ">", "value": 10.0}],
    ]
    xgb_tree = {
        "split": "income",
        "split_condition": 10.0,
        "yes": 1,
        "no": 2,
        "children": [{"nodeid": 1, "leaf": -0.1}, {"nodeid": 2, "leaf": 0.1}],
    }
    assert list(_xgb_paths(xgb_tree)) == [
        [{"feature": "income", "op": "<", "value": 10.0}],
        [{"feature": "income", "op": ">=", "value": 10.0}],
    ]


def test_ensembles_mine_training_only_and_return_no_rows_or_fitted_models():
    """Both real engines recover a fixed input threshold; absent inputs stay absent."""
    request = {
        "features": ["HH_size_n", "earned_by_hh_size", "unearned_by_hh_size"],
        "rows": [
            {"stratum": "2-3", "values": [2, i, None], "error": int(i >= 120)}
            for i in range(240)
        ],
        "maxDepth": 4,
        "minSupport": 30,
    }
    result = mine(request)
    assert result["parameters"]["treesPerEngine"] == 1000
    assert result["parameters"]["seed"] == 117
    assert result["groups"][0]["eligible"] == 240
    assert result["groups"][0]["excluded"] == 0
    assert result["candidates"]
    assert {
        engine for c in result["candidates"] for engine in c["engines"]
    } == {"xgboost", "sklearn_random_forest"}
    assert all(
        condition["feature"] == "earned_by_hh_size"
        for c in result["candidates"]
        for condition in c["conditions"]
    )
    assert not {"rows", "predictions", "estimators", "model"} & result.keys()
    assert all(
        set(c) == {"stratum", "conditions", "engines"}
        for c in result["candidates"]
    )
    assert result == mine(request)


def test_unrecognized_input_is_refused():
    """Unrecognized metadata is rejected rather than used as an input feature."""
    with pytest.raises(ValueError, match="unexpected"):
        mine({"caseKeys": ["must-not-be-sent"]})
