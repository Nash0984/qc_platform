# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Tests candidate-rule extraction from isolated training-only model fixtures, including the refusal of unknown strata and of strata that lose too many rows to missing inputs.
# @module ml_pipeline/test_bgl_candidate_mining
# @remarks
# Data handled: in-memory feature names, numeric thresholds and invented labels only.
# Access: test runner; no records, saved model, tenant data or external service.

"""Independent checks of predicate export and the local mining protocol."""

from types import SimpleNamespace

import pytest

import bgl_candidate_mining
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
        "maxExcludedShare": 0.5,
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


def _request(rows, share=0.5):
    """A mining request over three features with the usual limits."""
    return {
        "features": ["HH_size_n", "earned_by_hh_size", "unearned_by_hh_size"],
        "rows": rows,
        "maxDepth": 2,
        "minSupport": 5,
        "maxExcludedShare": share,
    }


def test_unknown_stratum_is_refused_instead_of_dropped():
    """A row in a band the miner does not know stops the run."""
    rows = [
        {"stratum": "2-3", "values": [2, i, i], "error": i % 2}
        for i in range(20)
    ] + [{"stratum": "5", "values": [5, 1, 1], "error": 0}]
    with pytest.raises(ValueError, match="unknown stratum"):
        mine(_request(rows))


def test_stratum_that_loses_too_many_rows_to_missing_values_is_refused():
    """With 12 of 20 rows missing an input, a 50 percent limit stops the run."""
    rows = [
        {
            "stratum": "2-3",
            "values": [2, i, i if i < 8 else None],
            "error": i % 2,
        }
        for i in range(20)
    ]
    with pytest.raises(ValueError, match="excluded 12 of 20"):
        mine(_request(rows))
    result = mine(_request(rows, share=0.7))
    assert result["groups"][0]["excluded"] == 12


def test_stratum_with_no_usable_input_is_reported_not_refused():
    """A stratum whose inputs are all absent has zero eligible rows and mines nothing."""
    rows = [
        {"stratum": "1", "values": [1, None, None], "error": i % 2}
        for i in range(20)
    ]
    result = mine(_request(rows))
    assert result["groups"] == [{"stratum": "1", "eligible": 0, "excluded": 20}]
    assert result["candidates"] == []


def test_fits_and_report_read_the_same_settings(monkeypatch):
    """A changed setting reaches both fits and the report, so they cannot disagree."""
    seen = {}
    real_forest = bgl_candidate_mining.RandomForestClassifier
    real_train = bgl_candidate_mining.xgb.train

    def forest(**kwargs):
        seen["forest"] = kwargs
        return real_forest(**kwargs)

    def train(params, data, num_boost_round):
        seen["xgb"] = (params, num_boost_round)
        return real_train(params, data, num_boost_round=num_boost_round)

    monkeypatch.setattr(bgl_candidate_mining, "RandomForestClassifier", forest)
    monkeypatch.setattr(bgl_candidate_mining.xgb, "train", train)
    monkeypatch.setattr(bgl_candidate_mining, "SEED", 5)
    monkeypatch.setattr(bgl_candidate_mining, "TREES_PER_ENGINE", 3)
    monkeypatch.setattr(bgl_candidate_mining, "THREADS", 2)
    monkeypatch.setattr(bgl_candidate_mining, "XGB_ETA", 0.5)
    monkeypatch.setattr(bgl_candidate_mining, "XGB_SUBSAMPLE", 0.6)
    monkeypatch.setattr(bgl_candidate_mining, "RF_MAX_FEATURES_CAP", 1)
    rows = [
        {"stratum": "2-3", "values": [2, i, None], "error": int(i >= 120)}
        for i in range(240)
    ]
    result = mine(_request(rows))
    reported = result["parameters"]
    assert seen["forest"]["random_state"] == reported["seed"] == 5
    assert seen["forest"]["n_estimators"] == reported["treesPerEngine"] == 3
    assert seen["forest"]["n_jobs"] == reported["threads"] == 2
    assert seen["forest"]["max_features"] == reported["rfMaxFeaturesCap"] == 1
    params, rounds = seen["xgb"]
    assert params["seed"] == 5 and params["nthread"] == 2
    assert params["eta"] == reported["xgbEta"] == 0.5
    assert params["subsample"] == reported["xgbSubsample"] == 0.6
    assert rounds == 3
