# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Audits excluded project assets against the existing corpus manifest.
# @module tools/dev/audit_portable_assets
# Data handled: file paths, sizes and source-artifact digests; no account data.
# Access: developer-only offline audit; never opens database or platform secrets.

"""Report preservation coverage without creating another rules register."""

import argparse
import collections
import hashlib
import json
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[2]
CODE_SUFFIXES = {".py", ".ts", ".mjs", ".js", ".sh", ".sql"}
ADDITIONAL_CODE_SUFFIXES = {
    ".tsx",
    ".jsx",
    ".cjs",
    ".mts",
    ".cts",
    ".gs",
    ".smt2",
}


def digest(path):
    """Hash an artifact using bounded memory."""
    value = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(block)
    return value.hexdigest()


def category(name):
    """Separate known producers without treating excluded data as disposable."""
    parts = Path(name).parts
    if (
        Path(name).name.startswith(".env")
        or Path(name).suffix
        in {
            ".key",
            ".pem",
            ".p12",
            ".pfx",
        }
        or Path(name).name == "qcp-secrets.env"
    ):
        return "installed_dependency_or_private_tool_state"
    if parts[0] == "data":
        return "local_database_or_key_do_not_copy_live"
    if (
        "node_modules" in parts
        or parts[0]
        in {
            ".venv",
            ".pythonlibs",
            ".cache",
            ".config",
            ".upm",
            ".ruff_cache",
        }
        or "__pycache__" in parts
    ):
        return "installed_dependency_or_private_tool_state"
    if parts[0] == "public":
        return "compiled_frontend"
    if name.startswith(".local/outputs/"):
        return "historical_generated_analysis"
    if parts[0] == ".local":
        return "platform_managed_state"
    if parts[0] == "attached_assets":
        return "owner_supplied_attachment"
    if name.startswith("generated-artifacts/"):
        return "project_artifact_requires_preservation_assessment"
    return "unresolved_requires_content_review"


def verify_archive(archive, outputs):
    """Verify each declared payload, rejecting duplicate or missing members."""
    expected = {row["name"]: row for row in outputs}
    if len(expected) != len(outputs):
        raise ValueError("Duplicate output locators in the master index")
    with zipfile.ZipFile(archive) as saved:
        names = saved.namelist()
        if len(names) != len(set(names)):
            raise ValueError("Duplicate archive members")
        if not set(expected).issubset(names):
            raise ValueError("Archive is missing declared master outputs")
        for name, row in expected.items():
            value = hashlib.sha256()
            size = 0
            with saved.open(name) as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b""):
                    value.update(block)
                    size += len(block)
            if value.hexdigest() != row["sha256"] or size != row["bytes"]:
                raise ValueError("Archive payload mismatch: " + name)
    return len(expected)


def should_hash(name):
    """Include saved source locks; exclude only the live lock and this report."""
    return category(name) in {
        "historical_generated_analysis",
        "owner_supplied_attachment",
        "project_artifact_requires_preservation_assessment",
        "unresolved_requires_content_review",
    } and name not in {
        "generated-artifacts/reports/repository-portability-audit.json",
        "generated-artifacts/portable-rules-corpus.lock",
    }


def audit(root):
    """Read all excluded project artifacts, but never live DB/private state."""
    index_path = root / "research/rules-inventory/portable-corpus-index.json"
    index = json.loads(index_path.read_text())
    delivery_path = (
        root / "generated-artifacts/downloads/delivery-manifest.json"
    )
    delivery = json.loads(delivery_path.read_text())
    if delivery["masterIndexSha256"] != digest(index_path):
        raise ValueError("Delivery manifest points at a different master index")
    archive = (root / index["archiveLocator"]).resolve()
    if (
        not archive.is_relative_to((root / "generated-artifacts").resolve())
        or archive.suffix != ".zip"
    ):
        raise ValueError(
            "Master archive must be a generated ZIP in this project"
        )
    if (
        digest(archive) != delivery["archiveSha256"]
        or archive.stat().st_size != delivery["archiveBytes"]
    ):
        raise ValueError("Master archive differs from the delivered snapshot")
    payload_count = verify_archive(archive, index["outputFiles"])
    packaged = {row["sha256"] for row in index["outputFiles"]}
    captured_inputs = {row["sha256"] for row in index["inputFiles"]}
    paths = (
        subprocess.check_output(
            [
                "git",
                "ls-files",
                "--others",
                "--ignored",
                "--exclude-standard",
                "-z",
            ],
            cwd=root,
        )
        .decode()
        .split("\0")
    )
    groups = collections.defaultdict(lambda: {"files": 0, "bytes": 0})
    rows = []
    for name in sorted(filter(None, paths)):
        path = root / name
        if not path.is_file() or path.is_symlink():
            continue
        kind = category(name)
        groups[kind]["files"] += 1
        groups[kind]["bytes"] += path.stat().st_size
        if not should_hash(name):
            continue
        sha = digest(path)
        rows.append(
            {
                "path": name,
                "bytes": path.stat().st_size,
                "sha256": sha,
                "category": kind,
                "matchesPackagedPayload": sha in packaged,
                "matchesRecordedInput": sha in captured_inputs,
                "meaning": "Byte preservation only, not semantic or legal approval.",
            }
        )
    native = [
        row
        for row in rows
        if row["path"].startswith(
            "generated-artifacts/portable-rules-corpus/source-bodies/"
        )
    ]
    areas = collections.defaultdict(
        lambda: {"files": 0, "bytes": 0, "matchedPackagedPayloads": 0}
    )
    for row in rows:
        area = "/".join(Path(row["path"]).parts[:2])
        areas[area]["files"] += 1
        areas[area]["bytes"] += row["bytes"]
        areas[area]["matchedPackagedPayloads"] += row["matchesPackagedPayload"]
    return {
        "schemaVersion": 1,
        "role": "Repository preservation audit, not another rules register",
        "assessmentBasis": "byte_preservation_only",
        "contentInspectionComplete": None,
        "nationwideCoverageComplete": None,
        "backupRestoration": "not_checked",
        "inventoryCompletionGate": False,
        "authority": str(index_path.relative_to(root)),
        "masterIndexSha256": digest(index_path),
        "archiveSha256": delivery["archiveSha256"],
        "verifiedArchivePayloads": payload_count,
        "excludedGroups": dict(groups),
        "artifactAreas": dict(areas),
        "nativeBodies": len(native),
        "nativeBodyFormats": dict(
            collections.Counter(
                Path(row["path"]).suffix or "(no suffix)" for row in native
            )
        ),
        "sixSuffixNativeBodySubset": sum(
            Path(row["path"]).suffix in CODE_SUFFIXES for row in native
        ),
        "broaderCodeNativeBodySubset": sum(
            Path(row["path"]).suffix in CODE_SUFFIXES | ADDITIONAL_CODE_SUFFIXES
            for row in native
        ),
        "nativeBodiesNotMatchedToArchive": sum(
            not row["matchesPackagedPayload"] for row in native
        ),
        "projectArtifactsAudited": len(rows),
        "projectArtifactBytesRead": sum(row["bytes"] for row in rows),
        "notMatchedToSeparateArchivePayload": sum(
            not row["matchesPackagedPayload"] for row in rows
        ),
        "limits": [
            "A recorded input digest is not a portable backup.",
            "Unmatched files may be embedded in JSONL; no absence is inferred.",
            "Archive verification does not prove off-machine durable storage.",
            "Live databases, keys and private platform state were not opened.",
            "Current research claims are not certified by a byte-only audit.",
        ],
        "files": rows,
    }


def main():
    """Write the reproducible audit outside Git's application source."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    args = parser.parse_args()
    result = audit(args.root.resolve())
    report = (
        args.root
        / "generated-artifacts/reports/repository-portability-audit.json"
    )
    report.parent.mkdir(parents=True, exist_ok=True)
    report.write_text(json.dumps(result, indent=2) + "\n")
    print(
        json.dumps({k: v for k, v in result.items() if k != "files"}, indent=2)
    )
    print("Detailed audit:", report)


if __name__ == "__main__":
    main()
