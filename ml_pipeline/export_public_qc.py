# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Streams only the verified public SNAP reference fields to the local candidate builder.
# @module ml_pipeline/export_public_qc
# @remarks
# Data handled: published SNAP quality-control covariates, outcome labels and release provenance.
# Access: explicit local analysis command; rejects a release that does not match its pinned receipt.

"""Stream the pinned public reference projection to the local candidate builder.

This is public-data IPC, not a tenant-data export. Reported unit size and the
USDA-constructed certification age stay separate from outcome labels. No
financial inputs are reconstructed.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

import pyarrow.parquet as pq

sys.path.insert(0, str(Path(__file__).resolve().parent))
from public_qc_source import checked_file, safe_path, sha256  # noqa: E402

FIELDS = [
    "SOURCE_RELEASE",
    "SOURCE_YEAR",
    "SOURCE_RECORD",
    "YRMONTH",
    "STATE",
    "CERTHHSZ",
    "LASTCERT",
    "STATUS",
    "AMTERR",
]


def export_reference(directory: Path, receipt_path: Path) -> None:
    """Export only the exact release whose bytes were independently verified."""
    receipt = json.loads(receipt_path.read_text())
    if (
        receipt["schema_version"] != 1
        or receipt["kind"] != "verified_usda_public_reference"
        or receipt["program"] != "SNAP"
    ):
        raise ValueError("Not a verified SNAP public-reference receipt")
    manifest_path = checked_file(
        directory, "manifest.json", receipt["build_manifest_sha256"]
    )
    manifest = json.loads(manifest_path.read_text())
    if (
        manifest["id"] != receipt["id"]
        or manifest["input_manifest_sha256"] != receipt["input_manifest_sha256"]
        or manifest["dataset"]["sha256"] != receipt["dataset_sha256"]
        or manifest["scope"]["tenant_records"] != 0
        or manifest["dataset"]["role"] != "public-reference-data-only"
    ):
        raise ValueError(
            "Reference evidence does not match its verified receipt"
        )
    dataset = checked_file(
        directory, "reference.parquet", receipt["dataset_sha256"]
    )
    parquet = pq.ParquetFile(dataset)
    if parquet.metadata.num_rows != receipt["rows"]:
        raise ValueError(
            "Reference row count does not match the verified release"
        )
    print(
        json.dumps(
            {
                "type": "manifest",
                "receipt": receipt,
                "receipt_sha256": sha256(receipt_path),
                "population": manifest["population"],
                "source_exclusions": manifest["source_exclusions"],
                "scope": manifest["scope"],
                "sources": [
                    {
                        key: source[key]
                        for key in [
                            "id",
                            "fiscal_year",
                            "rows",
                            "archive_url",
                            "archive_sha256",
                            "csv_sha256",
                            "document_url",
                            "document_sha256",
                            "document_cover_date",
                            "version_notes",
                        ]
                    }
                    | {
                        "feature_missing": {
                            field: source["missing_value_counts"].get(field, 0)
                            for field in ["CERTHHSZ", "LASTCERT"]
                        }
                    }
                    for source in manifest["sources"]
                ],
            },
            separators=(",", ":"),
        )
    )
    for batch in parquet.iter_batches(
        batch_size=4096, columns=FIELDS, use_threads=False
    ):
        for row in batch.to_pylist():
            print(
                json.dumps(
                    {"type": "row", **row},
                    separators=(",", ":"),
                    allow_nan=False,
                )
            )


def main() -> None:
    """Stream a verified public release to the local TypeScript consumer."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("release_dir", type=Path)
    parser.add_argument(
        "--receipt",
        type=Path,
        default=Path(__file__).with_name("public_qc_reference_release.json"),
    )
    args = parser.parse_args()
    export_reference(
        args.release_dir,
        safe_path(args.receipt, base=Path(__file__).resolve().parent),
    )


if __name__ == "__main__":
    main()
