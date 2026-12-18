# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Tests public SNAP source validation, lossless ingestion and checksummed local output.
# @module ml_pipeline/test_public_qc_build
# @remarks
# Data handled: invented source-format rows and temporary checksummed files only.
# Access: isolated test runner and temporary directories; no external source or tenant database.

"""Exercise source integrity and lossless ingestion using invented public-format rows."""

import csv
import hashlib
import io
import json
from pathlib import Path
import sys
from zipfile import ZipFile, ZipInfo

import pyarrow.parquet as pq
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_public_qc import build  # noqa: E402
from public_qc_source import (  # noqa: E402
    REQUIRED_COLUMNS,
    expected_months,
    safe_path,
)


def fixture(root: Path, *, invalid_month: bool = False) -> tuple[Path, Path]:
    """Create explicitly invented, independently countable source releases."""
    raw = root / "raw"
    raw.mkdir()
    sources = []
    for year in [2022, 2023]:
        extra = f"ONLY_FY{year}"
        fields = sorted(REQUIRED_COLUMNS | {extra})
        text = io.StringIO(newline="")
        writer = csv.DictWriter(text, fieldnames=fields)
        writer.writeheader()
        months = sorted(expected_months({"fiscal_year": year}))
        for index, month in enumerate(months):
            status = str(index % 3 + 1)
            writer.writerow(
                {
                    "YRMONTH": "202213"
                    if invalid_month and index == 0
                    else month,
                    "STATE": "24",
                    "STATUS": status,
                    "RAWBEN": {"1": "100", "2": "120", "3": "80"}[status],
                    "FSBEN": "100",
                    "AMTERR": "0" if status == "1" else "20",
                    "HWGT": "12",
                    "FYWGT": "1",
                    "CERTHHSZ": "2",
                    "LASTCERT": "."
                    if index == 0
                    else ""
                    if index == 1
                    else str(index),
                    extra: "7",
                }
            )
        data = text.getvalue().encode()
        member = f"qc_pub_fy{year}.csv"
        archive = raw / f"fy{year}.zip"
        with ZipFile(archive, "w") as zipped:
            zipped.writestr(
                ZipInfo(member, date_time=(2026, 1, 1, 0, 0, 0)), data
            )
        document = raw / f"fy{year}.pdf"
        document.write_bytes(
            b"Invented opaque documentation bytes for checksum testing"
        )
        sources.append(
            {
                "id": f"fixture-fy{year}",
                "fiscal_year": year,
                "first_month": f"{year - 1}10",
                "last_month": f"{year}09",
                "archive_file": archive.name,
                "archive_sha256": hashlib.sha256(
                    archive.read_bytes()
                ).hexdigest(),
                "csv_member": member,
                "csv_bytes": len(data),
                "csv_sha256": hashlib.sha256(data).hexdigest(),
                "column_count": len(fields),
                "rows": 12,
                "status_counts": {"1": 4, "2": 4, "3": 4},
                "document_file": document.name,
                "document_sha256": hashlib.sha256(
                    document.read_bytes()
                ).hexdigest(),
            }
        )
    manifest = root / "sources.json"
    manifest.write_text(
        json.dumps(
            {
                "schema_version": 1,
                "id": "invented-reference-fixture",
                "program": "SNAP",
                "sources": sources,
            }
        )
    )
    return raw, manifest


def test_reproducible_build_keeps_union_and_missing_values(tmp_path):
    """Keep year-specific fields, missing facts, source lineage and exact labels."""
    raw, manifest = fixture(tmp_path)
    first = build(raw, tmp_path / "first", manifest)
    second = build(raw, tmp_path / "second", manifest)
    assert first == second
    assert first["dataset"]["rows"] == 24
    table = pq.read_table(tmp_path / "first/reference.parquet")
    assert set(table.column_names) == REQUIRED_COLUMNS | {
        "ONLY_FY2022",
        "ONLY_FY2023",
        "SOURCE_RELEASE",
        "SOURCE_YEAR",
        "SOURCE_RECORD",
        "SAMPLE_MONTH",
        "ANY_ERROR",
    }
    assert table["ONLY_FY2022"].null_count == 12
    assert table["ONLY_FY2023"].null_count == 12
    assert table["LASTCERT"].null_count == 4
    assert table["LASTCERT"].to_pylist()[:3] == [None, None, "2"]
    assert all(
        source["missing_value_counts"]["LASTCERT"] == 2
        for source in first["sources"]
    )
    assert sum(table["ANY_ERROR"].to_pylist()) == 16
    assert table["SOURCE_RECORD"].to_pylist() == list(range(1, 13)) * 2
    assert table["SOURCE_RELEASE"].to_pylist() == (
        ["fixture-fy2022"] * 12 + ["fixture-fy2023"] * 12
    )
    assert first["scope"]["agency_validation"] is False
    assert first["scope"]["population_estimates_produced"] is False
    assert (tmp_path / "first/reference.parquet").read_bytes() == (
        tmp_path / "second/reference.parquet"
    ).read_bytes()


@pytest.mark.parametrize("name", ["fy2022.zip", "fy2022.pdf"])
def test_changed_input_is_refused_before_output(tmp_path, name):
    """Reject altered archives and documentation, not just altered CSV columns."""
    raw, manifest = fixture(tmp_path)
    with (raw / name).open("ab") as stream:
        stream.write(b"changed")
    with pytest.raises(ValueError, match="Checksum mismatch"):
        build(raw, tmp_path / "result", manifest)
    assert not (tmp_path / "result").exists()


def test_bad_month_does_not_publish_partial_release(tmp_path):
    """Reject an impossible month even when all supplied byte checksums match."""
    raw, manifest = fixture(tmp_path, invalid_month=True)
    with pytest.raises(ValueError, match="invalid YRMONTH"):
        build(raw, tmp_path / "result", manifest)
    assert not (tmp_path / "result").exists()
    assert not list(tmp_path.glob(".public-qc-build-*"))


def test_repeated_year_is_not_pooled_twice(tmp_path):
    """Refuse overlapping source editions rather than doubling their records."""
    raw, manifest = fixture(tmp_path)
    value = json.loads(manifest.read_text())
    value["sources"].append(value["sources"][0])
    manifest.write_text(json.dumps(value))
    with pytest.raises(ValueError, match="cannot repeat"):
        build(raw, tmp_path / "result", manifest)
    assert not (tmp_path / "result").exists()


def test_source_path_cannot_escape_input_directory(tmp_path):
    """Reject path traversal before attempting to read another file."""
    raw, manifest = fixture(tmp_path)
    value = json.loads(manifest.read_text())
    value["sources"][0]["archive_file"] = "../outside.zip"
    manifest.write_text(json.dumps(value))
    with pytest.raises(ValueError, match="basenames"):
        build(raw, tmp_path / "result", manifest)


def test_existing_release_is_not_replaced(tmp_path):
    """Keep an earlier published dataset intact when a build is retried."""
    raw, manifest = fixture(tmp_path)
    output = tmp_path / "result"
    build(raw, output, manifest)
    before = (output / "manifest.json").read_bytes()
    with pytest.raises(FileExistsError, match="already exists"):
        build(raw, output, manifest)
    assert (output / "manifest.json").read_bytes() == before


def test_safe_path_keeps_command_line_paths_inside_the_start_directory(
    tmp_path, monkeypatch
):
    """A path outside the start directory, or a link out of it, is refused."""
    start = tmp_path / "work"
    start.mkdir()
    (tmp_path / "work-evil").mkdir()
    outside = tmp_path / "outside"
    outside.mkdir()
    (start / "link").symlink_to(outside)
    monkeypatch.chdir(start)
    assert safe_path(Path("new/release")) == start.resolve() / "new/release"
    assert safe_path(Path(".")) == start.resolve()
    for bad in [
        Path("../outside"),
        Path("../work-evil"),
        start / ".." / "outside",
        Path("link/inner"),
        Path("/etc/passwd"),
    ]:
        with pytest.raises(ValueError, match="outside"):
            safe_path(bad)
    assert safe_path(outside / "x", base=outside) == outside.resolve() / "x"
