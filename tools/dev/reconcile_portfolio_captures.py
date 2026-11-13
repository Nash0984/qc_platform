# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Reconciles existing immutable source captures into the application's source register without activating policy.
# @module tools/dev/reconcile_portfolio_captures
# @remarks
# Data handled: source identities, hashes, SQL definitions and capture/review boundaries; no credential values.
# Access: developer-only local reconciliation; no network requests or database writes.

"""Reuse captured contents while keeping extraction distinct from semantic review."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "generated-artifacts/source-census"
OUTPUT = ROOT / "research/rules-mining"
SQL_REVIEW = CACHE / "sql-review"
REVIEW_CATEGORIES = {
    "policy_logic",
    "policy_vocabulary",
    "workflow_logic",
    "access_control",
    "storage_integrity",
    "storage_structure",
    "external_implementation",
    "needs_context",
}


def load(path: Path) -> dict:
    """Read a complete structured capture, failing on malformed inputs."""
    return json.loads(path.read_text())


def sha256(body: bytes) -> str:
    """Bind provenance to exact captured bytes."""
    return hashlib.sha256(body).hexdigest()


def emit(path: Path, value: dict, check: bool) -> None:
    """Write deterministic derived data or check it without replacing sources."""
    body = (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()
    if check:
        if not path.exists() or path.read_bytes() != body:
            raise ValueError(
                f"Derived capture is stale: {path.relative_to(ROOT)}"
            )
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)


def reconcile_neon(check: bool) -> list[dict]:
    """Require contiguous definition pages and retain every database occurrence."""
    result = []
    for source in load(OUTPUT / "neon-catalog.json")["entries"]:
        project, database = source["projectId"], source["database"]
        if not all(
            re.fullmatch(r"[A-Za-z0-9_-]+", x) for x in (project, database)
        ):
            raise ValueError(
                "Unexpected source identifier; do not construct a path"
            )
        pages = []
        coherent_path = CACHE / "neon/coherent" / project / f"{database}.json"
        coherent = load(coherent_path) if coherent_path.exists() else None
        if coherent:
            capture_hash = sha256(coherent_path.read_bytes())
            immutable_path = coherent_path.with_name(
                f"{database}-{capture_hash}.json"
            )
            if (
                not immutable_path.exists()
                or immutable_path.read_bytes() != coherent_path.read_bytes()
            ):
                raise ValueError(
                    "Single-statement capture lacks immutable evidence"
                )
            coherent_path = immutable_path
            if (
                coherent["statementCount"] != 1
                or sha256(coherent["sql"].encode()) != coherent["querySha256"]
            ):
                raise ValueError("Single-statement query provenance is invalid")
            provider = coherent["providerResponse"]
            if (
                provider.get("isError")
                or provider.get("securityWarnings")
                or json.loads(provider["content"][0]["text"])
                != [coherent["observation"]]
            ):
                raise ValueError(
                    "Snapshot does not match its native provider response"
                )
            if any(
                coherent["source"][key] != source[key]
                for key in ("projectId", "branchId", "database")
            ):
                raise ValueError("Single-statement capture identity changed")
            observation = coherent["observation"]
            rows = [
                dict(
                    zip(
                        ("kind", "namespace", "name", "identity", "definition"),
                        item,
                        strict=True,
                    )
                )
                | {
                    "source_object_count": observation["source_object_count"],
                    "observed_at": observation["observed_at"],
                    "transaction_snapshot": observation["transaction_snapshot"],
                }
                for item in observation["objects"]
            ]
            pages.append(
                (
                    0,
                    coherent_path,
                    {
                        "source": source,
                        "offset": 0,
                        "total": observation["source_object_count"],
                        "rows": rows,
                    },
                )
            )
        for path in (CACHE / "neon/definitions" / project).glob(
            f"{database}-*.json"
        ):
            if coherent:
                break
            value = load(path)
            if value["source"]["database"] != database:
                raise ValueError("Database identity changed inside a capture")
            pages.append((value["offset"], path, value))
        if not pages:
            raise ValueError(
                f"Definition capture missing: {project}/{database}"
            )
        expected_offset = 0
        total = pages[0][2]["total"]
        identities = set()
        kinds = {}
        snapshots = set()
        for offset, path, value in sorted(pages):
            if offset != expected_offset or value["total"] != total:
                raise ValueError(
                    "Definition pages have a gap or changing row counts"
                )
            objects = []
            for row in value["rows"]:
                snapshots.add(row["transaction_snapshot"])
                identity = (
                    row["kind"],
                    row["namespace"],
                    row["name"],
                    row["identity"],
                )
                if (
                    identity in identities
                    or row["source_object_count"] != total
                ):
                    raise ValueError(
                        "Repeated definition or inconsistent source count"
                    )
                identities.add(identity)
                kinds[row["kind"]] = kinds.get(row["kind"], 0) + 1
                objects.append(
                    {
                        "object_kind": row["kind"],
                        "schema_name": row["namespace"],
                        "object_name": row["name"],
                        "signature": row["identity"],
                        "definition": row["definition"],
                        "definitionSha256": sha256(row["definition"].encode()),
                        "observedAt": row["observed_at"],
                        "transactionSnapshot": row["transaction_snapshot"],
                    }
                )
            expected_offset += len(objects)
            capture_hash = sha256(path.read_bytes())
            # A changed capture creates another immutable occurrence, not an
            # overwrite of historical SQL or an automatic runtime migration.
            destination = (
                OUTPUT
                / "portfolio-captures/neon"
                / project
                / database
                / f"{capture_hash}.json"
            )
            emit(
                destination,
                {
                    "schemaVersion": 1,
                    "source": {
                        "connector": "Neon",
                        "projectId": project,
                        "branchId": source["branchId"],
                        "database": database,
                    },
                    "rawCapture": str(path.relative_to(ROOT)),
                    "rawCaptureSha256": capture_hash,
                    "sourceObjectCount": total,
                    "offset": offset,
                    "inspection": "discovered_unread",
                    "captureConsistency": "single_statement_snapshot"
                    if coherent
                    else "separate_statement_observations",
                    "completeDatabaseInspection": False,
                    "scope": "Full definition text for queried routines, constraints, views, triggers, column defaults, indexes, row-security policies and enums. Semantic review, authority verification, other object kinds and table rows remain pending. "
                    + (
                        "One read-only statement snapshot."
                        if coherent
                        else "Separate read-only statement observations; not a coherent database snapshot."
                    ),
                    "objects": objects,
                },
                check,
            )
        if expected_offset != total:
            raise ValueError(
                "Definition capture does not cover its complete source count"
            )
        result.append(
            {
                "projectId": project,
                "branchId": source["branchId"],
                "database": database,
                "capturedDefinitions": expected_offset,
                "expectedDefinitions": total,
                "pages": len(pages),
                "kinds": kinds,
                "inspection": "discovered_unread",
                "captureConsistency": "single_statement_snapshot"
                if coherent
                else "separate_statement_observations",
                "observedSnapshots": 1 if coherent else len(snapshots),
                "completeDatabaseInspection": False,
            }
        )
    return result


def summarize_repositories() -> list[dict]:
    """Expose verified capture coverage without promoting bytes to reviewed code."""
    result = []
    for source in load(OUTPUT / "github-census-summary.json")["repositories"]:
        name = source["repository"].split("/")[-1]
        path = CACHE / f"repository-content/{name}-{source['revision']}.json"
        capture = load(path)
        if (
            capture["revision"] != source["revision"]
            or capture["repository"] != source["repository"]
            or not capture.get("treeMerkleVerified")
            or capture["filesCaptured"] != capture["filesExpected"]
            or capture["errors"]
        ):
            raise ValueError(
                "Repository content capture is incomplete or unbound"
            )
        result.append(
            {
                key: capture[key]
                for key in (
                    "repository",
                    "revision",
                    "commitTree",
                    "filesCaptured",
                    "filesExpected",
                    "bytesCaptured",
                    "treeMerkleVerified",
                )
            }
            | {
                "manifest": str(path.relative_to(ROOT)),
                "manifestSha256": sha256(path.read_bytes()),
                "verifiedAt": capture.get("verifiedAt"),
                "inspection": "discovered_unread",
                "scope": "All files at this saved revision; semantic decoding/review, other refs and historical versions remain separate.",
            }
        )
    return result


def summarize_workbooks() -> dict:
    """Verify stored full-grid payloads while keeping unknown freshness explicit."""
    queue = CACHE / "sheets/portfolio/index.json"
    sources = load(queue)["sources"] if queue.exists() else []
    captured = set()
    version_bound = set()
    for path in (CACHE / "sheets").glob("*.json"):
        value = load(path)
        if "spreadsheetId" in value and "sheets" in value:
            captured.add(value["spreadsheetId"])
    for path in (CACHE / "sheets/portfolio").glob("*/manifest.json"):
        manifest = load(path)
        for observation in manifest["observations"]:
            if observation.get("captureStatus") != "full_grid_captured":
                continue
            body = gzip.decompress(
                (path.parent / f"{observation['sha256']}.json.gz").read_bytes()
            )
            if (
                sha256(body) != observation["sha256"]
                or json.loads(body)["spreadsheetId"] != manifest["sourceId"]
            ):
                raise ValueError("Workbook capture hash or identity mismatch")
            captured.add(manifest["sourceId"])
            if observation["coherent"]:
                version_bound.add(manifest["sourceId"])
    return {
        "knownNativeWorkbooks": len({x["id"] for x in sources} | captured),
        "capturedNativeWorkbooks": len(captured),
        "versionBoundNativeWorkbooks": len(version_bound),
        "inspection": "discovered_unread",
        "scope": "Full-grid capture is not semantic review; legacy captures have no before/after version witness. Other Drive file types remain in the original census.",
    }


def prepare_sql_reviews() -> None:
    """Package full source contents into bounded, resumable review inputs."""
    reviews = load(ROOT / "research/rules-inventory/reviews.json")["reviews"]
    reviewed = {
        (r["locator"], r["sha256"])
        for r in reviews
        if r["inspection"] in ("content_reviewed", "classified_after_review")
    }
    files, units, skipped = [], [], []
    for base in (
        OUTPUT / "portfolio-captures/neon",
        OUTPUT / "recovered-jawnarch/database-logic-definitions",
    ):
        for path in sorted(base.rglob("*.json")):
            raw = path.read_bytes()
            locator, digest = str(path.relative_to(ROOT)), sha256(raw)
            if (locator, digest) in reviewed:
                skipped.append(locator)
                continue
            value = json.loads(raw)
            objects = value["objects"]
            file_index = len(files)
            files.append(
                {
                    "index": file_index,
                    "locator": locator,
                    "sha256": digest,
                    "objectCount": len(objects),
                    "context": {
                        k: v for k, v in value.items() if k != "objects"
                    },
                }
            )
            for index, obj in enumerate(objects):
                if not isinstance(obj.get("definition"), str):
                    raise ValueError("A definition cannot be silently omitted")
                units.append(
                    {
                        "fileIndex": file_index,
                        "objectIndex": index,
                        "object": obj,
                        "definitionLines": obj["definition"].splitlines()
                        or [""],
                    }
                )
    if not files:
        print("All matching source hashes already have bound reviews")
        return
    run = sha256(json.dumps(files, sort_keys=True).encode())
    directory = SQL_REVIEW / run
    directory.mkdir(parents=True, exist_ok=True)
    batches = []
    empty = [f for f in files if not f["objectCount"]]
    if empty:
        batches.append({"files": empty, "units": []})
    batch = []
    for unit in units:
        candidate = batch + [unit]
        indices = {u["fileIndex"] for u in candidate}
        body = {
            "files": [files[i] for i in sorted(indices)],
            "units": candidate,
        }
        if batch and (len(candidate) > 100 or len(json.dumps(body)) > 350_000):
            indices = {u["fileIndex"] for u in batch}
            batches.append(
                {"files": [files[i] for i in sorted(indices)], "units": batch}
            )
            batch = []
        batch.append(unit)
    if batch:
        indices = {u["fileIndex"] for u in batch}
        batches.append(
            {"files": [files[i] for i in sorted(indices)], "units": batch}
        )
    for index, batch in enumerate(batches):
        for unit_index, unit in enumerate(batch["units"]):
            unit["index"] = unit_index
        emit(directory / f"input-{index:03}.json", batch, False)
    manifest = {
        "schemaVersion": 1,
        "run": run,
        "files": files,
        "batches": len(batches),
        "units": len(units),
        "previouslyReviewedSourcesReused": skipped,
    }
    emit(directory / "manifest.json", manifest, False)
    emit(SQL_REVIEW / "current.json", {"run": run}, False)
    print(
        json.dumps(
            {
                "run": run,
                "batches": len(batches),
                "objects": len(units),
                "files": len(files),
                "previouslyReviewedFilesReused": len(skipped),
            }
        )
    )


def verify_sql_reviews() -> None:
    """Validate model proposals without certifying complete semantic inspection."""
    run = load(SQL_REVIEW / "current.json")["run"]
    if not re.fullmatch(r"[a-f0-9]{64}", run):
        raise ValueError("Invalid review-run identifier")
    directory = SQL_REVIEW / run
    manifest = load(directory / "manifest.json")
    review_path = ROOT / "research/rules-inventory/reviews.json"
    register = load(review_path)
    prepared = {source["locator"] for source in manifest["files"]}
    for base in (
        OUTPUT / "portfolio-captures/neon",
        OUTPUT / "recovered-jawnarch/database-logic-definitions",
    ):
        for path in base.rglob("*.json"):
            locator = str(path.relative_to(ROOT))
            if locator in prepared:
                continue
            digest = sha256(path.read_bytes())
            if not any(
                r["locator"] == locator
                and r["sha256"] == digest
                and r["inspection"]
                in (
                    "content_reviewed",
                    "classified_after_review",
                    "content_read_complete",
                )
                for r in register["reviews"]
            ):
                raise ValueError(
                    "A current SQL source was omitted; prepare a fresh review run"
                )
    actual_files = {}
    for source in manifest["files"]:
        path = (ROOT / source["locator"]).resolve()
        if not any(
            path.is_relative_to(base.resolve())
            for base in (
                OUTPUT / "portfolio-captures/neon",
                OUTPUT / "recovered-jawnarch/database-logic-definitions",
            )
        ):
            raise ValueError("Review source escapes the known capture roots")
        if sha256(path.read_bytes()) != source["sha256"]:
            raise ValueError("Source changed after review input was prepared")
        actual = load(path)
        if source["objectCount"] != len(actual["objects"]) or source[
            "context"
        ] != {k: v for k, v in actual.items() if k != "objects"}:
            raise ValueError(
                "Review envelope does not match the complete source"
            )
        actual_files[source["index"]] = actual
    covered, audit, seen_files = set(), [], set()
    for index in range(manifest["batches"]):
        source = load(directory / f"input-{index:03}.json")
        response = load(directory / f"output-{index:03}.json")
        expected_files = {f["index"] for f in source["files"]}
        if (
            len(response["fileIndices"]) != len(expected_files)
            or any(type(i) is not int for i in response["fileIndices"])
            or set(response["fileIndices"]) != expected_files
            or len(response["units"]) != len(source["units"])
            or any(f != manifest["files"][f["index"]] for f in source["files"])
        ):
            raise ValueError("Review omitted or repeated source content")
        seen_files.update(expected_files)
        seen_units = set()
        for review in response["units"]:
            unit_index = review["index"]
            if (
                type(unit_index) is not int
                or unit_index in seen_units
                or not 0 <= unit_index < len(source["units"])
                or review["category"] not in REVIEW_CATEGORIES
            ):
                raise ValueError(
                    "Invalid review unit identity or classification"
                )
            seen_units.add(unit_index)
            unit = source["units"][unit_index]
            actual = actual_files[unit["fileIndex"]]["objects"][
                unit["objectIndex"]
            ]
            if (
                unit["object"] != actual
                or unit["definitionLines"]
                != (actual["definition"].splitlines() or [""])
                or not isinstance(review.get("summary"), str)
                or not review["summary"].strip()
                or not isinstance(review.get("limitations"), str)
            ):
                raise ValueError(
                    "Review input or explanation does not match its source"
                )
            first, last = review["firstLine"], review["lastLine"]
            lines = unit["definitionLines"]
            if (
                type(first) is not int
                or type(last) is not int
                or not 1 <= first <= last <= len(lines)
            ):
                raise ValueError(
                    "Review cites lines outside the complete definition"
                )
            evidence = "\n".join(lines[first - 1 : last])
            if not evidence.strip() or all(
                line.strip().startswith("--") or not line.strip()
                for line in lines[first - 1 : last]
            ):
                raise ValueError(
                    "Evidence must include actual SQL, not only comments"
                )
            key = (unit["fileIndex"], unit["objectIndex"])
            if key in covered:
                raise ValueError("Source object was counted twice")
            covered.add(key)
            audit.append(
                {
                    "fileIndex": key[0],
                    "objectIndex": key[1],
                    **review,
                    "evidence": evidence,
                }
            )
    expected_units = {
        (f["index"], i)
        for f in manifest["files"]
        for i in range(f["objectCount"])
    }
    if covered != expected_units or seen_files != {
        f["index"] for f in manifest["files"]
    }:
        raise ValueError("Full file-content review has not been accounted for")
    for source in manifest["files"]:
        if sha256((ROOT / source["locator"]).read_bytes()) != source["sha256"]:
            raise ValueError("Source changed after review input was prepared")
    for source in manifest["files"]:
        if any(
            r["locator"] == source["locator"]
            and r["sha256"] == source["sha256"]
            for r in register["reviews"]
        ):
            continue
        register["reviews"].append(
            {
                "locator": source["locator"],
                "sha256": source["sha256"],
                "inspection": "content_read_partial",
                "classification": "model_assisted_sql_review_proposals",
                "note": f"Proposals account for {source['objectCount']} definition identities with hash-bound inputs and SQL citations. Accounting and citations do not prove substantive review of every line. Complete semantic inspection has not been accepted. No policy correctness, legal authority, database completeness or installation is certified.",
            }
        )
    emit(
        directory / "verified.json",
        {
            "schemaVersion": 1,
            "accountingVerified": True,
            "completeSemanticInspectionAccepted": False,
            "files": manifest["files"],
            "reviewedObjects": len(covered),
            "reviews": audit,
            "scope": "Source-text classification only; no policy approval or activation.",
        },
        False,
    )
    emit(review_path, register, False)
    print(
        json.dumps(
            {
                "proposalFiles": len(manifest["files"]),
                "proposalObjects": len(covered),
                "completeSemanticInspectionAccepted": False,
            }
        )
    )


def main() -> None:
    """Build the same application register from saved, not rediscovered, sources."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--prepare-sql-reviews", action="store_true")
    mode.add_argument("--verify-sql-reviews", action="store_true")
    args = parser.parse_args()
    if args.prepare_sql_reviews:
        prepare_sql_reviews()
        return
    if args.verify_sql_reviews:
        verify_sql_reviews()
        return
    definitions = reconcile_neon(args.check)
    notion = load(OUTPUT / "notion-content-capture.json")
    review = load(OUTPUT / "notion-content-review-verified.json")
    if (
        review.get("inputCaptureSha256")
        != sha256((OUTPUT / "notion-content-capture.json").read_bytes())
        or not review["verification"]["accepted"]
        or review["verification"]["returned"] != len(notion["records"])
    ):
        raise ValueError(
            "Notion review is incomplete or does not match captured contents"
        )
    summary = {
        "schemaVersion": 1,
        "repositories": summarize_repositories(),
        "databases": definitions,
        "workbooks": summarize_workbooks(),
        "notion": {
            "capturedRepresentations": len(notion["records"]),
            "reviewedRepresentations": (
                review["verification"]["returned"]
                if review["verification"]["accepted"]
                else 0
            ),
            "scope": "Returned representations only; linked code, archived rows and unreturned discussions remain separate. Historical claims are not current functionality.",
        },
        "completePortfolioInspection": False,
        "scope": "Nationwide US benefits and tax. Counts describe source occurrences, not unique validated policy or installed eligibility coverage. No policy was activated.",
    }
    emit(OUTPUT / "portfolio-capture-summary.json", summary, args.check)
    print(
        json.dumps(
            {
                "repositories": len(summary["repositories"]),
                "capturedFiles": sum(
                    x["filesCaptured"] for x in summary["repositories"]
                ),
                "databaseSources": len(definitions),
                "sqlDefinitionOccurrences": sum(
                    x["capturedDefinitions"] for x in definitions
                ),
                "notionRepresentations": summary["notion"][
                    "capturedRepresentations"
                ],
                "completePortfolioInspection": False,
            }
        )
    )


if __name__ == "__main__":
    main()
