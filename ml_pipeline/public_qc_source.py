# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Validates pinned public SNAP quality-control source archives, release manifests and expected months.
# @module ml_pipeline/public_qc_source
# @remarks
# Data handled: public source-file bytes, field names, year coverage and cryptographic hashes.
# Access: local validation library; reads source archives without extracting their contents or contacting agencies.

"""Validate the pinned public SNAP QC sources without extracting ZIP members."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
from pathlib import Path
from zipfile import ZipFile

REQUIRED_COLUMNS = {
    "YRMONTH",
    "STATE",
    "STATUS",
    "AMTERR",
    "RAWBEN",
    "FSBEN",
    "HWGT",
    "FYWGT",
    "CERTHHSZ",
    "LASTCERT",
}
DERIVED_COLUMNS = {
    "SOURCE_RELEASE",
    "SOURCE_YEAR",
    "SOURCE_RECORD",
    "SAMPLE_MONTH",
    "ANY_ERROR",
}


def safe_path(path: Path, base: Path | None = None) -> Path:
    """Resolve a command-line path and keep it inside the allowed directory.

    The allowed directory is the one the tool was started from, unless a base
    is given. Symbolic links and ``..`` are resolved before the check.
    """
    resolved = os.path.realpath(path)
    base_dir = os.path.realpath(base if base is not None else os.getcwd())
    if resolved != base_dir and not resolved.startswith(base_dir + os.sep):
        raise ValueError(f"Path {str(path)!r} is outside {base_dir!r}")
    return Path(resolved)


def sha256(path: Path) -> str:
    """Hash one file without loading it into memory."""
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def checked_file(root: Path, name: str, expected: str) -> Path:
    """Require the exact pinned bytes inside the supplied source directory."""
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", name) or name in {".", ".."}:
        raise ValueError("Source filenames must be basenames")
    path = (root / name).resolve(strict=True)
    if path.parent != root.resolve(strict=True):
        raise ValueError("Source file is outside the supplied source directory")
    if not re.fullmatch(r"[a-f0-9]{64}", expected) or sha256(path) != expected:
        raise ValueError(f"Checksum mismatch: {name}")
    return path


def load_manifest(path: Path) -> dict:
    """Read a SNAP reference manifest with non-overlapping source years."""
    manifest = json.loads(path.read_text(encoding="utf-8"))
    if manifest.get("schema_version") != 1 or manifest.get("program") != "SNAP":
        raise ValueError("Expected a version 1 SNAP public-source manifest")
    if not manifest.get("id") or not manifest.get("sources"):
        raise ValueError(
            "The reference release and its sources must be identified"
        )
    ids, years = set(), set()
    for source in manifest["sources"]:
        if source["id"] in ids or source["fiscal_year"] in years:
            raise ValueError(
                "A reference release cannot repeat a source or fiscal year"
            )
        ids.add(source["id"])
        years.add(source["fiscal_year"])
        year = source["fiscal_year"]
        if (
            source["first_month"] != f"{year - 1}10"
            or source["last_month"] != f"{year}09"
        ):
            raise ValueError(
                "This reference format requires an explicit full fiscal year"
            )
        if sum(source["status_counts"].values()) != source["rows"]:
            raise ValueError(
                "Manifest status counts do not sum to the source row count"
            )
    return manifest


def expected_months(source: dict) -> set[str]:
    """Enumerate the twelve explicitly declared fiscal-year sample months."""
    year = source["fiscal_year"]
    return {f"{year - 1}{m:02}" for m in range(10, 13)} | {
        f"{year}{m:02}" for m in range(1, 10)
    }


def inspect_source(root: Path, source: dict) -> tuple[Path, list[str]]:
    """Verify both source documents and the exact archived CSV before parsing."""
    archive = checked_file(
        root, source["archive_file"], source["archive_sha256"]
    )
    checked_file(root, source["document_file"], source["document_sha256"])
    with ZipFile(archive) as zipped:
        members = [
            member
            for member in zipped.infolist()
            if member.filename.lower().endswith(".csv")
        ]
        if len(members) != 1 or members[0].filename != source["csv_member"]:
            raise ValueError(
                f"{source['id']}: expected exactly the pinned CSV member"
            )
        member = members[0]
        if member.file_size != source["csv_bytes"]:
            raise ValueError(f"{source['id']}: uncompressed size mismatch")
        with zipped.open(member) as stream:
            if (
                hashlib.file_digest(stream, "sha256").hexdigest()
                != source["csv_sha256"]
            ):
                raise ValueError(f"{source['id']}: CSV checksum mismatch")
        with zipped.open(member) as stream:
            reader = csv.reader(
                io.TextIOWrapper(stream, encoding="utf-8-sig", newline="")
            )
            columns = next(reader)
    if len(columns) != source["column_count"] or len(set(columns)) != len(
        columns
    ):
        raise ValueError(f"{source['id']}: unexpected or duplicate columns")
    if any(not re.fullmatch(r"[A-Z][A-Z0-9_]*", name) for name in columns):
        raise ValueError(f"{source['id']}: unsupported column name")
    if REQUIRED_COLUMNS - set(columns) or DERIVED_COLUMNS & set(columns):
        raise ValueError(
            f"{source['id']}: missing required or colliding derived columns"
        )
    return archive, columns
