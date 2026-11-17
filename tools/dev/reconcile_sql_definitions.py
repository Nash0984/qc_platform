# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Reconciles exact captured SQL text without merging policy identities.
# @module tools/dev/reconcile_sql_definitions
# @remarks
# Data handled: saved SQL definitions, proposals and source provenance only.
# Access: local developer command; no network calls, execution of SQL or source writes.

"""Produce a portable SQL-text register and flag conflicting model proposals."""

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AUDIT = "research/rules-inventory/sql-proposal-accounting.json"
SUMMARY = "research/rules-inventory/sql-reconciliation.json"
EXPORT = "generated-artifacts/sql-definition-register.json"
CATEGORIES = {
    "policy_logic",
    "policy_vocabulary",
    "workflow_logic",
    "access_control",
    "storage_integrity",
    "storage_structure",
    "external_implementation",
    "needs_context",
}


def digest(body: bytes) -> str:
    """Return the SHA-256 hexadecimal digest of a byte string."""
    return hashlib.sha256(body).hexdigest()


def source_path(root: Path, locator: str) -> Path:
    """Resolve a validated research locator under the repository root."""
    path = Path(locator)
    if (
        path.is_absolute()
        or ".." in path.parts
        or path.parts[:1] != ("research",)
    ):
        raise ValueError("Source locator must remain within research")
    resolved = (root / path).resolve()
    if not resolved.is_relative_to(root.resolve()):
        raise ValueError("Source locator escapes the workspace")
    return resolved


def reconcile(root: Path) -> tuple[dict, dict]:
    """Build the SQL reconciliation summary and full portable register."""
    audit_bytes = source_path(root, AUDIT).read_bytes()
    audit = json.loads(audit_bytes)
    if (
        audit.get("schemaVersion") != 1
        or audit.get("accountingVerified") is not True
        or audit.get("completeSemanticInspectionAccepted") is not False
    ):
        raise ValueError(
            "Require an accounted, explicitly unaccepted proposal audit"
        )
    groups, sources, seen, categories = {}, [], set(), {}
    for source in audit["sources"]:
        locator = source["locator"]
        if locator in seen:
            raise ValueError("Duplicate source occurrence in audit")
        seen.add(locator)
        body = source_path(root, locator).read_bytes()
        if digest(body) != source["sha256"]:
            raise ValueError("Source bytes changed after proposal accounting")
        envelope = json.loads(body)
        objects = envelope["objects"]
        if len(objects) != source["objectCount"]:
            raise ValueError("Source object count changed")
        citations = source["citations"]
        if (
            len(citations) != len(objects)
            or any(
                not isinstance(c, list) or len(c) != 4 or type(c[0]) is not int
                for c in citations
            )
            or sorted(c[0] for c in citations) != list(range(len(objects)))
        ):
            raise ValueError(
                "Citations must account for every object exactly once"
            )
        sources.append({"locator": locator, "sha256": source["sha256"]})
        for index, category, first, last in sorted(citations):
            obj = objects[index]
            definition = obj["definition"]
            if not isinstance(definition, str) or category not in CATEGORIES:
                raise ValueError("Invalid SQL text or proposal category")
            lines = definition.splitlines() or [""]
            if (
                type(first) is not int
                or type(last) is not int
                or not 1 <= first <= last <= len(lines)
            ):
                raise ValueError("Citation lies outside its source definition")
            sha = digest(definition.encode())
            if obj.get("definitionSha256", sha) != sha:
                raise ValueError(
                    "Definition hash does not match its complete text"
                )
            group = groups.setdefault(
                sha,
                {
                    "key": f"qcp:sql-definition:{sha}",
                    "definitionSha256": sha,
                    "definition": definition,
                    "occurrences": [],
                },
            )
            group["occurrences"].append(
                {
                    "locator": locator,
                    "sourceSha256": source["sha256"],
                    "jsonPointer": f"/objects/{index}",
                    "sourceContext": {
                        key: envelope[key]
                        for key in ("source", "sourceDatabase")
                        if key in envelope
                    },
                    "objectMetadata": {
                        key: value
                        for key, value in obj.items()
                        if key != "definition"
                    },
                    "proposedCategory": category,
                    "citation": {"firstLine": first, "lastLine": last},
                }
            )
            categories[category] = categories.get(category, 0) + 1
    definitions = []
    conflicts = conflict_occurrences = 0
    for _, group in sorted(groups.items()):
        group["proposedCategories"] = sorted(
            {row["proposedCategory"] for row in group["occurrences"]}
        )
        group["conflictingProposals"] = len(group["proposedCategories"]) > 1
        if group["conflictingProposals"]:
            conflicts += 1
            conflict_occurrences += len(group["occurrences"])
        definitions.append(group)
    summary = {
        "sourceFiles": len(sources),
        "definitionOccurrences": sum(categories.values()),
        "distinctDefinitionTexts": len(definitions),
        "textsWithConflictingProposals": conflicts,
        "occurrencesWithConflictingProposals": conflict_occurrences,
        "proposedCategoryOccurrences": dict(sorted(categories.items())),
    }
    common = {
        "schemaVersion": 1,
        "completeSemanticInspectionAccepted": False,
        "scope": (
            "Exact SQL-text groups only, not unique policy rules or jurisdiction "
            "coverage. All source occurrences and metadata are preserved. "
            "Model categories remain proposals; disagreements require adjudication. "
            "No definition is executed, installed, legally approved or activated."
        ),
        "inputAudit": {"locator": AUDIT, "sha256": digest(audit_bytes)},
        "inputSources": sorted(sources, key=lambda row: row["locator"]),
        "counts": summary,
    }
    full = {**common, "definitions": definitions}
    full_bytes = encode(full)
    compact = {
        **common,
        "downloadableRegister": {
            "locator": EXPORT,
            "sha256": digest(full_bytes),
            "bytes": len(full_bytes),
        },
    }
    return compact, full


def encode(value: dict) -> bytes:
    """Serialize a register as readable UTF-8 JSON with a final newline."""
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def main() -> None:
    """Run the SQL-definition reconciliation command."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    compact, full = reconcile(ROOT)
    for locator, value in ((SUMMARY, compact), (EXPORT, full)):
        path = ROOT / locator
        body = encode(value)
        if args.check:
            if not path.exists() or path.read_bytes() != body:
                raise ValueError(f"SQL reconciliation is stale: {locator}")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(body)
    print(json.dumps(compact["counts"]))


if __name__ == "__main__":
    main()
