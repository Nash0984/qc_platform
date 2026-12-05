# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Tests the ml-pipeline guard: the leakage check flags coded and outlier-hidden label columns without flagging a rare outcome, a split after the final test is refused, the time and group splits (no timestamp or group in two splits, missing times refused, missing groups kept whole) and the single-use test set (a line that says no override was agreed blocks a second final test).
# @module ml_pipeline/test_guard
# @remarks
# Data handled: none - synthetic frames built in the test, written to a temporary folder.
# Access: none - pure computation on temporary files.
"""Tests for ml_pipeline/guard.py: the split and the single-use test set."""

import numpy as np
import pandas as pd
import pytest

import guard


def _monthly_frame(rows_per_month):
    """Frame with one timestamp per month and a unique x, so no row is a duplicate."""
    months = pd.date_range("2024-01-01", periods=len(rows_per_month), freq="MS")
    dates = np.repeat(months.to_numpy(), rows_per_month)
    n = len(dates)
    return pd.DataFrame(
        {
            "date": dates,
            "x": np.arange(n),
            "y": np.arange(n) % 2,
        }
    )


def _accuracy(y_true, y_pred):
    """Share of predictions that match the labels."""
    return float((y_true == y_pred).mean())


def test_override_line_saying_no_is_refused(tmp_path):
    """A line that says no override was agreed does not permit a second test."""
    notes = tmp_path / "PIPELINE.md"
    notes.write_text("- No override of final test agreed\n")
    assert guard._override_allows(notes, "final test") is False


def test_override_line_saying_none_or_never_is_refused(tmp_path):
    """The words none and never also negate an override line."""
    notes = tmp_path / "PIPELINE.md"
    notes.write_text(
        "- None override final test\n- Never override the final test\n"
    )
    assert guard._override_allows(notes, "final test") is False


def test_agreed_override_line_is_accepted(tmp_path):
    """An override line without a negation permits the second test."""
    notes = tmp_path / "PIPELINE.md"
    notes.write_text(
        "- Override: final test - agreed with the user on 2026-11-09\n"
    )
    assert guard._override_allows(notes, "final test") is True


def test_second_final_test_is_blocked_by_no_override_line(tmp_path):
    """final_test refuses a second evaluation while the notes say no override was agreed."""
    frame = _monthly_frame([10, 10, 10, 10, 10])
    notes = tmp_path / "PIPELINE.md"
    notes.write_text("")
    _, _, frozen = guard.split(
        frame, target="y", time_col="date", state_dir=tmp_path
    )

    def predict(features):
        """Predict the parity of x, a fixed rule for the test."""
        return features["x"].to_numpy() % 2

    guard.final_test(
        predict,
        frozen,
        target="y",
        metric_fn=_accuracy,
        state_dir=tmp_path,
        pipeline_md=notes,
    )
    notes.write_text("- No override of final test agreed\n")
    with pytest.raises(guard.TestSetAlreadyUsed):
        guard.final_test(
            predict,
            frozen,
            target="y",
            metric_fn=_accuracy,
            state_dir=tmp_path,
            pipeline_md=notes,
        )


def test_split_after_final_test_cannot_reset_the_touch_count(tmp_path):
    """A second split is refused once the frozen test set has been scored."""
    frame = _monthly_frame([10, 10, 10, 10, 10])
    notes = tmp_path / "PIPELINE.md"
    notes.write_text("")
    _, _, frozen = guard.split(
        frame, target="y", time_col="date", state_dir=tmp_path
    )
    guard.split(frame, target="y", time_col="date", state_dir=tmp_path)
    guard.final_test(
        lambda features: features["x"].to_numpy() % 2,
        frozen,
        target="y",
        metric_fn=_accuracy,
        state_dir=tmp_path,
        pipeline_md=notes,
    )
    with pytest.raises(guard.TestSetAlreadyUsed):
        guard.split(frame, target="y", time_col="date", state_dir=tmp_path)
    state = (tmp_path / ".guard_state.json").read_text()
    assert '"test_touches": 1' in state


def test_time_split_never_puts_one_timestamp_in_two_splits(tmp_path):
    """Rows that share a timestamp stay in one split, so no month spans two splits."""
    frame = _monthly_frame([50, 50, 50, 50])
    train, val, test = guard.split(
        frame, target="y", time_col="date", state_dir=tmp_path
    )
    seen = [set(part["date"]) for part in (train, val, test)]
    assert not (seen[0] & seen[1])
    assert not (seen[1] & seen[2])
    assert not (seen[0] & seen[2])
    assert len(train) + len(val) + len(test) == len(frame)


def test_time_split_is_chronological(tmp_path):
    """Each split holds only times before the next split's times."""
    frame = _monthly_frame([50, 50, 50, 50])
    train, val, test = guard.split(
        frame, target="y", time_col="date", state_dir=tmp_path
    )
    assert train["date"].max() < val["date"].min()
    assert val["date"].max() < test["date"].min()


def test_time_split_refuses_missing_timestamps(tmp_path):
    """A missing time is refused, not sorted silently into the test set."""
    frame = _monthly_frame([10, 10, 10, 10, 10])
    frame.loc[3, "date"] = pd.NaT
    with pytest.raises(ValueError, match="missing"):
        guard.split(frame, target="y", time_col="date", state_dir=tmp_path)


def test_time_split_refuses_group_column(tmp_path):
    """A time split and a group split cannot be asked for together."""
    frame = _monthly_frame([10, 10, 10, 10, 10])
    frame["g"] = frame["x"] % 3
    with pytest.raises(ValueError, match="not both"):
        guard.split(
            frame,
            target="y",
            time_col="date",
            group_col="g",
            state_dir=tmp_path,
        )


def test_tie_safe_cut_moves_to_nearest_change():
    """A cut inside a run of equal values moves to the nearest change."""
    values = np.array([1, 1, 1, 1, 2, 2, 3, 3])
    assert guard._tie_safe_cut(values, 2) == 4
    assert guard._tie_safe_cut(values, 6) == 6


def test_tie_safe_cut_refuses_one_distinct_value():
    """Every row with one time cannot be split by time."""
    with pytest.raises(ValueError, match="one distinct value"):
        guard._tie_safe_cut(np.array([5, 5, 5]), 1)


def test_group_split_accepts_missing_group_values(tmp_path):
    """A missing group is kept whole as one group, not a KeyError."""
    frame = pd.DataFrame(
        {
            "g": ["a"] * 10 + ["b"] * 10 + [np.nan] * 10 + ["c"] * 10,
            "x": np.arange(40),
            "y": np.arange(40) % 2,
        }
    )
    train, val, test = guard.split(
        frame, target="y", group_col="g", state_dir=tmp_path
    )
    parts = (train, val, test)
    assert sum(len(part) for part in parts) == 40
    holders = [int(part["g"].isna().sum() > 0) for part in parts]
    assert sum(holders) == 1
    for part in parts:
        missing = part["g"].isna().sum()
        assert missing in (0, 10)


def test_group_split_keeps_each_group_in_one_split(tmp_path):
    """Every group with a value lands in exactly one split."""
    frame = pd.DataFrame(
        {
            "g": np.repeat(["a", "b", "c", "d", "e"], 8),
            "x": np.arange(40),
            "y": np.arange(40) % 2,
        }
    )
    parts = guard.split(frame, target="y", group_col="g", state_dir=tmp_path)
    groups = [set(part["g"]) for part in parts]
    assert not (groups[0] & groups[1])
    assert not (groups[0] & groups[2])
    assert not (groups[1] & groups[2])


def _suspect_columns(frame, target="y"):
    """Column names that the leakage check flags in a frame, as the profile step would see them."""
    kinds = {c: guard._column_kind(frame[c]) for c in frame.columns}
    y = frame[target]
    task = guard._target_info(y)["task"]
    return {
        s["column"]
        for s in guard._leakage_suspects(frame, target, None, kinds, task)
    }


def test_coded_numeric_column_that_decides_the_label_is_flagged():
    """A column of codes 1, 2, 3 where 2 and 3 mean error is the label in disguise, like STATUS."""
    rng = np.random.default_rng(0)
    status = rng.integers(1, 4, size=600)
    frame = pd.DataFrame(
        {
            "status": status,
            "noise": rng.normal(size=600),
            "y": (status >= 2).astype(int),
        }
    )
    assert _suspect_columns(frame) == {"status"}


def test_numeric_column_with_outliers_is_flagged_by_one_feature_auc():
    """Outliers hide a perfect separator from the correlation, and the AUC still catches it."""
    rng = np.random.default_rng(1)
    y = rng.integers(0, 2, size=1000)
    x = np.where(y == 0, rng.uniform(0, 1, 1000), rng.uniform(1.5, 2, 1000))
    x[np.flatnonzero(y == 0)[:10]] = 1e6
    frame = pd.DataFrame({"x": x, "y": y})
    assert abs(np.corrcoef(x, y)[0, 1]) < guard.LEAK_CORR
    assert _suspect_columns(frame) == {"x"}


def test_rare_outcome_does_not_make_every_coded_column_a_leak():
    """With 99 percent of rows in one class, a column of random codes does not name the label."""
    rng = np.random.default_rng(2)
    y = (rng.random(2000) < 0.01).astype(int)
    frame = pd.DataFrame(
        {
            "code": rng.integers(0, 5, size=2000),
            "noise": rng.normal(size=2000),
            "y": y,
        }
    )
    assert _suspect_columns(frame) == set()
