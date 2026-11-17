# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Reconciles full captured-record review proposals into the existing SHA-bound ledger.
# @module tools/dev/reconcile_workbook_reviews
# Data handled: saved workbook-derived rule records, proposals, evidence pointers and review metadata.
# Access: developer-only offline tool; updates the review ledger only with --apply.
"""Adjudicate complete captured-record reads into the existing review ledger."""

import argparse
import ast
import hashlib
import json
from pathlib import Path

SOURCE = "research/rules-mining/recovered-jawnarch/workbook-payloads.json"
SOURCE_SHA = "ab1e26b87680c30c5dc34a088ff96d33c06d0e21a35afae3bb54e1ca1285bb6e"
LEDGER = "research/rules-inventory/reviews.json"


def value_hash(value):
    """Hash one complete JSON value using the review ledger's canonical encoding."""
    return hashlib.sha256(
        json.dumps(
            value,
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
        ).encode()
    ).hexdigest()


def resolve_pointer(value, pointer):
    """Resolve an escaped, record-relative evidence pointer without evaluation."""
    if not pointer.startswith("/"):
        raise ValueError("Evidence must use record-relative JSON pointers")
    for part in pointer[1:].split("/"):
        part = part.replace("~1", "/").replace("~0", "~")
        value = value[int(part)] if isinstance(value, list) else value[part]
    return value


def logic_dependencies(payload):
    """Read syntax, not evaluate expressions or infer unseen input contracts."""
    try:
        syntax = ast.parse(payload["hasLogic"])
    except (SyntaxError, ValueError):
        return {"state": "complete_text_retained_syntax_not_python"}
    calls = {
        node.func.id
        for node in ast.walk(syntax)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
    }
    loads = {
        node.id
        for node in ast.walk(syntax)
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load)
    } - calls
    stores = {
        node.id
        for node in ast.walk(syntax)
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store)
    }
    declared = set(payload["appliesTo"]) | set(payload["determines"])
    return {
        "state": "complete_nonexecuting_ast_read",
        "readIdentifiers": sorted(loads),
        "assignedIdentifiers": sorted(stores),
        "calledSymbols": sorted(calls),
        "identifiersNotListedInRecordInterface": sorted(
            (loads | stores) - declared
        ),
        "limitation": "An interface difference is not proof a binding is missing elsewhere.",
    }


def adjudicate(root):
    """Validate the frozen payload and reconcile its record-bound review evidence."""
    raw = (root / SOURCE).read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCE_SHA:
        raise ValueError(
            "Captured workbook bytes changed; reviews must not carry forward"
        )
    envelope = json.loads(raw)
    records = envelope["records"]
    ledger = json.loads((root / LEDGER).read_text())
    entry = next(row for row in ledger["reviews"] if row["locator"] == SOURCE)
    if entry["sha256"] != SOURCE_SHA or len(records) != 389:
        raise ValueError("Unexpected captured-record population")
    prior = entry["boundedRecordReviews"]
    existing = {row["jsonPointer"]: row for row in prior["records"]}
    if len(existing) != len(prior["records"]):
        raise ValueError("Duplicate prior bounded review")
    retained = {
        key: row
        for key, row in existing.items()
        if key in {f"/records/{n}" for n in range(370, 389)}
    }
    if set(retained) != {f"/records/{n}" for n in range(370, 389)}:
        raise ValueError(
            "Expected exactly the previously completed nineteen reads"
        )
    proposals = {}
    inputs = []
    for path in sorted(
        (root / "generated-artifacts/source-census/workbook-review").glob(
            "batch-*.json"
        )
    ):
        data = path.read_bytes()
        batch = json.loads(data)
        if batch["sourceSha256"] != SOURCE_SHA:
            raise ValueError("Proposal source changed")
        rows = batch["proposal"]["reviews"]
        indices = [row["index"] for row in rows]
        if len(set(indices)) != len(indices) or set(indices) != set(
            batch["indices"]
        ):
            raise ValueError("Incomplete or duplicate model review partition")
        for row in rows:
            i = row["index"]
            if (
                i in proposals
                or not 0 <= i < 370
                or not row["evidencePointers"]
            ):
                raise ValueError("Duplicate, unbounded or unsupported proposal")
            if (
                row["representation"] != "logical_rule"
                or not records[i]["payload"]["hasLogic"]
            ):
                raise ValueError("Representation needs direct adjudication")
            evidence = [
                {
                    "jsonPointer": p,
                    "valueSha256": value_hash(resolve_pointer(records[i], p)),
                }
                for p in row["evidencePointers"]
            ]
            proposals[i] = {
                "jsonPointer": f"/records/{i}",
                "recordSha256": value_hash(records[i]),
                "canonicalization": "sorted-key compact UTF-8 JSON; Unicode retained",
                "reviewKind": "complete_captured_record_read_with_agent_adjudication",
                "representation": "logical_rule",
                "summary": "Captured encoding: " + row["summary"],
                "evidence": evidence,
                "modelConcerns": row["concerns"],
                "logicDependencies": logic_dependencies(records[i]["payload"]),
                "policyAuthorityVerified": False,
                "runtimeActivation": False,
                "scope": "Complete captured record only; original source-file and runtime inspection remain separate.",
            }
        inputs.append(
            {
                "locator": str(path.relative_to(root)),
                "sha256": hashlib.sha256(data).hexdigest(),
            }
        )
    if set(proposals) != set(range(370)):
        raise ValueError(
            "Every remaining captured record must be accounted for"
        )
    # Reject the model's ungrounded currency-error assumptions. The explicit
    # *_cents names prove that 200000 cents is $2000, not a contradictory limit.
    for i in (181, 182, 186):
        proposals[i]["concernAdjudication"] = (
            "Currency/period inconsistency not established by this record. Values can be cents; "
            "resolve the original variable/unit and effective-period contracts before conversion. "
            "Do not accept a guessed current dollar threshold."
        )
    for i in (187, 188):
        proposals[i]["concernAdjudication"] = (
            "Rejected the model's numeric currency mismatch: countable_resources_cents "
            "200000 equals $2000. This does not validate all household branches or current law."
        )
    proposals[113]["summary"] = (
        "Implication uses ownership/residency, reassessment-increase conditions and "
        "assessed_value_cents <= 3500000; its prose instead states a $350000 ceiling."
    )
    proposals[113]["concernAdjudication"] = (
        "Confirmed within-record interface difference and code/prose amount discrepancy: "
        "3500000 cents is $35000, not $350000. Neither source branch was silently corrected."
    )
    for i in (119, 127, 128, 132, 134):
        proposals[i]["concernAdjudication"] = (
            "Confirmed identifier/interface difference in this captured record only. "
            "Dependency bindings, child/effective-date gates and other policy conditions "
            "may exist in enclosing or sibling logic; their absence is not established here."
        )
    proposals[189]["concernAdjudication"] = (
        "Visual-acuity encoding contract is not stated here. Numeric 20200 is not enough "
        "to prove the encoding is a typo; retain the expression and resolve its input representation."
    )
    proposals[193]["concernAdjudication"] = (
        "Confirmed record-level code/prose difference: the formula lacks the employment-month "
        "branch described in its prose and uses 0.667. This is not a portfolio-wide omission finding."
    )
    prior["records"] = [proposals[i] for i in range(370)] + [
        retained[f"/records/{i}"] for i in range(370, 389)
    ]
    for row in prior["records"]:
        original = resolve_pointer(envelope, row["jsonPointer"])
        unicode_hash = value_hash(original)
        legacy_ascii_hash = hashlib.sha256(
            json.dumps(
                original,
                ensure_ascii=True,
                sort_keys=True,
                separators=(",", ":"),
            ).encode()
        ).hexdigest()
        if row["recordSha256"] not in (unicode_hash, legacy_ascii_hash):
            raise ValueError(
                "Inherited or new record review no longer matches its complete source"
            )
        for evidence in row.get("evidence", []):
            actual = resolve_pointer(original, evidence["jsonPointer"])
            if value_hash(actual) != evidence["valueSha256"]:
                raise ValueError("Record evidence no longer matches source")
    if prior.get("reviewOutputDigestVersion") != 2:
        prior["previousReviewOutputSha256"] = prior["reviewOutputSha256"]
        prior["previousInputSha256"] = prior["inputSha256"]
    prior["inputSha256"] = SOURCE_SHA
    prior["inputDigestScope"] = "Whole captured source file bytes"
    prior["reviewOutputDigestVersion"] = 2
    prior["reviewOutputSha256"] = value_hash(prior["records"])
    prior["reviewOutputDigestScope"] = (
        "Sorted-key compact UTF-8 JSON of boundedRecordReviews.records"
    )
    prior["sourceWholeFileInspected"] = True
    prior["originalSourceFilesInspected"] = False
    prior["capturedRecordsRead"] = 389
    prior["modelProposalInputs"] = inputs
    prior["recordHashMethodForNewReads"] = (
        "SHA-256 of sorted-key compact UTF-8 JSON"
    )
    entry["inspection"] = "classified_after_review"
    entry["classification"] = (
        "complete_captured_workbook_payload_content_review"
    )
    entry["note"] = (
        "All 389 captured records and the capture envelope were read: 370 additional complete "
        "ontology records with hash-bound, pointer-checked model assistance and agent adjudication, "
        "plus the 19 previously reviewed records reused unchanged. All source fields remain preserved. "
        "This classifies the complete captured JSON file, not its referenced original files, execution, "
        "current law or national completeness. Model counts were not used. Prior parameter/decision "
        "counts and limitations remain attached. Currency assumptions were adjudicated separately "
        "from actual code/prose and interface differences. No rule was activated or original body altered."
    )
    return ledger


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    result = adjudicate(root)
    if args.apply:
        (root / LEDGER).write_text(
            json.dumps(result, indent=2, ensure_ascii=False) + "\n"
        )
    print(
        json.dumps(
            {
                "capturedRecordsRead": 389,
                "previousReadsReused": 19,
                "additionalCompleteReads": 370,
                "runtimeActivation": False,
            }
        )
    )
