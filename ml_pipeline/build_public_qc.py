# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Builds the checksummed public SNAP quality-control reference release without losing source columns.
# @module ml_pipeline/build_public_qc
# @remarks
# Data handled: published SNAP quality-control records, source manifests, checksums and derived local Parquet output.
# Access: explicit local builder command; requires verified source files and a new output directory, never a tenant database.

"""Build a checksummed, public-only SNAP QC reference table in bounded memory.

Run: python3 -I ml_pipeline/build_public_qc.py RAW_DIR NEW_OUTPUT_DIR
      [--manifest ml_pipeline/public_qc_sources.json]

Retains the union of source columns, not their intersection. Raw fields remain
strings so a missing value or changed source code cannot become an invented
number. Empty fields and the documented "." marker become null. ANY_ERROR is
a sample profiling label, never an official rate or an operational prediction.
No tenant database, external evaluation service, or model activation is used.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import importlib.metadata
import json
from pathlib import Path
import sys
import tempfile
from zipfile import ZipFile

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as pacsv
import pyarrow.parquet as pq

# Isolated Python excludes the script directory. This imports only the adjacent,
# checked-in source validator, never anything from the input directory.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from public_qc_source import (  # noqa: E402
    DERIVED_COLUMNS,
    expected_months,
    inspect_source,
    load_manifest,
    safe_path,
    sha256,
)


def json_bytes(value: object) -> bytes:
    """Serialize evidence deterministically without non-finite JSON numbers."""
    return (
        json.dumps(value, sort_keys=True, indent=2, allow_nan=False) + "\n"
    ).encode()


def build(raw: Path, output: Path, manifest_path: Path) -> dict:
    """Publish a complete public reference release only after all checks pass."""
    manifest = load_manifest(manifest_path)
    if output.exists():
        raise FileExistsError(
            "Output already exists; use a new versioned output directory"
        )
    sources = sorted(
        manifest["sources"], key=lambda source: source["fiscal_year"]
    )
    inspected = [inspect_source(raw, source) for source in sources]
    columns = sorted(set().union(*(set(names) for _, names in inspected)))
    schema = pa.schema(
        [
            pa.field("SOURCE_RELEASE", pa.string(), nullable=False),
            pa.field("SOURCE_YEAR", pa.int16(), nullable=False),
            pa.field("SOURCE_RECORD", pa.int32(), nullable=False),
            pa.field("SAMPLE_MONTH", pa.date32(), nullable=False),
            pa.field("ANY_ERROR", pa.uint8(), nullable=False),
        ]
        + [pa.field(name, pa.string()) for name in columns],
        metadata={
            b"population": b"USDA edited SNAP public-use reference records; no tenant data",
            b"ANY_ERROR": b"STATUS 2/3, any reported variance; not an official error rate",
            b"release": manifest["id"].encode(),
        },
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(
        prefix=".public-qc-build-", dir=output.parent
    ) as temp:
        stage = Path(temp) / "release"
        stage.mkdir()
        dataset = stage / "reference.parquet"
        summaries = []
        with pq.ParquetWriter(dataset, schema, compression="zstd") as writer:
            for source, (archive, names) in zip(
                sources, inspected, strict=True
            ):
                count = 0
                statuses: Counter[str] = Counter()
                month_counts: Counter[str] = Counter()
                geography_months: dict[str, Counter[str]] = defaultdict(Counter)
                missing: Counter[str] = Counter()
                months = expected_months(source)
                with (
                    ZipFile(archive) as zipped,
                    zipped.open(source["csv_member"]) as stream,
                ):
                    reader = pacsv.open_csv(
                        stream,
                        read_options=pacsv.ReadOptions(
                            block_size=8 * 1024 * 1024, use_threads=False
                        ),
                        convert_options=pacsv.ConvertOptions(
                            column_types={name: pa.string() for name in names},
                            null_values=["", "."],
                            strings_can_be_null=True,
                        ),
                    )
                    for batch in reader:
                        size = batch.num_rows
                        if count + size > source["rows"]:
                            raise ValueError(
                                f"{source['id']}: too many source records"
                            )
                        raw_columns = dict(
                            zip(batch.schema.names, batch.columns, strict=True)
                        )
                        for required, allowed in [
                            ("STATUS", {"1", "2", "3"}),
                            ("YRMONTH", months),
                        ]:
                            values = raw_columns[required]
                            if (
                                values.null_count
                                or not pc.all(
                                    pc.is_in(
                                        values,
                                        value_set=pa.array(sorted(allowed)),
                                    )
                                ).as_py()
                            ):
                                raise ValueError(
                                    f"{source['id']}: invalid {required}"
                                )
                        states = raw_columns["STATE"].to_pylist()
                        month_values = raw_columns["YRMONTH"].to_pylist()
                        if any(
                            state is None or not state.isdecimal()
                            for state in states
                        ):
                            raise ValueError(
                                f"{source['id']}: missing or invalid state code"
                            )
                        statuses.update(raw_columns["STATUS"].to_pylist())
                        month_counts.update(month_values)
                        for state, month in zip(
                            states, month_values, strict=True
                        ):
                            geography_months[state][month] += 1
                        missing.update(
                            {
                                name: values.null_count
                                for name, values in raw_columns.items()
                                if values.null_count
                            }
                        )
                        arrays = [
                            pa.array([source["id"]] * size),
                            pa.array(
                                [source["fiscal_year"]] * size, type=pa.int16()
                            ),
                            pa.array(
                                range(count + 1, count + size + 1),
                                type=pa.int32(),
                            ),
                            pc.cast(
                                pc.strptime(
                                    raw_columns["YRMONTH"],
                                    format="%Y%m",
                                    unit="s",
                                ),
                                pa.date32(),
                            ),
                            pc.cast(
                                pc.is_in(
                                    raw_columns["STATUS"],
                                    value_set=pa.array(["2", "3"]),
                                ),
                                pa.uint8(),
                            ),
                        ] + [
                            raw_columns[name]
                            if name in raw_columns
                            else pa.nulls(size, pa.string())
                            for name in columns
                        ]
                        writer.write_batch(
                            pa.RecordBatch.from_arrays(arrays, schema=schema)
                        )
                        count += size
                if (
                    count != source["rows"]
                    or dict(statuses) != source["status_counts"]
                ):
                    raise ValueError(
                        f"{source['id']}: source record/status counts differ"
                    )
                if set(month_counts) != months:
                    raise ValueError(
                        f"{source['id']}: source does not cover its declared months"
                    )
                summaries.append(
                    {
                        **source,
                        "columns": names,
                        "rows": count,
                        "missing_columns": sorted(set(columns) - set(names)),
                        "missing_value_counts": dict(sorted(missing.items())),
                        "month_counts": dict(sorted(month_counts.items())),
                        "geography_month_counts": {
                            state: dict(sorted(counts.items()))
                            for state, counts in sorted(
                                geography_months.items()
                            )
                        },
                        "geography_missing_months": {
                            state: sorted(months - set(counts))
                            for state, counts in sorted(
                                geography_months.items()
                            )
                            if months - set(counts)
                        },
                    }
                )
        result = {
            **manifest,
            "builder": {
                "version": 1,
                "sha256": sha256(Path(__file__)),
                "source_validator_sha256": sha256(
                    Path(__file__).with_name("public_qc_source.py")
                ),
                "pyarrow_version": importlib.metadata.version("pyarrow"),
            },
            "input_manifest_sha256": sha256(manifest_path),
            "dataset": {
                "file": dataset.name,
                "sha256": sha256(dataset),
                "rows": sum(summary["rows"] for summary in summaries),
                "columns": schema.names,
                "derived_columns": sorted(DERIVED_COLUMNS),
                "raw_field_type": "string; documented '.' and observed empty CSV missing fields become null; no zero imputation",
                "excluded_by_builder": 0,
                "role": "public-reference-data-only",
            },
            "sources": summaries,
            "scope": {
                "tenant_records": 0,
                "models_activated": 0,
                "agency_validation": False,
                "real_world_impact_measured": False,
                "population_estimates_produced": False,
            },
        }
        (stage / "manifest.json").write_bytes(json_bytes(result))
        stage.rename(output)
    return result


def main() -> None:
    """Build the explicitly requested release and print aggregate evidence."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw_dir", type=Path)
    parser.add_argument("output_dir", type=Path)
    parser.add_argument(
        "--manifest",
        type=Path,
        default=Path(__file__).with_name("public_qc_sources.json"),
    )
    args = parser.parse_args()
    result = build(
        safe_path(args.raw_dir),
        safe_path(args.output_dir),
        args.manifest,
    )
    print(
        json.dumps(
            {
                "release": result["id"],
                "rows": result["dataset"]["rows"],
                "dataset_sha256": result["dataset"]["sha256"],
                "manifest_sha256": sha256(args.output_dir / "manifest.json"),
                "output": str(args.output_dir),
            },
            sort_keys=True,
        )
    )


if __name__ == "__main__":
    main()
