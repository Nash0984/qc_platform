# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
#
# @file Link captured renewal policy material to a resumable review queue without treating candidates as installed rules.
# @module tools/dev/reconcile_renewal_sources
# @remarks
# Data handled: captured corpus paths, Drive index pages, proposal summaries and source fingerprints.
# Access: developer command reads supplied captures and writes explicitly named local outputs.

"""Build a resumable, pointer-only renewal review queue from the existing captures."""

import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re


PROGRAM = re.compile(
    rb"(?<![a-z])(?:medicaid|chip|schip|peachcare|all kids|ma-fca|"
    rb"medical assistance|children.s health insurance program)(?![a-z])",
    re.I,
)
PROGRAM_PREFILTER = (
    b"medicaid",
    b"chip",
    b"peachcare",
    b"all kids",
    b"ma-fca",
    b"medical assistance",
    b"health insurance program",
)
TOPIC_TERMS = {
    "income_and_coverage": (
        "eligib",
        "income",
        "magi",
        "fpl",
        "fpg",
        "poverty",
        "coverage group",
    ),
    "renewal": (
        "renew",
        "redetermination",
        "exparte",
        "ex parte",
        "continuous eligibility",
    ),
    "notice_and_appeal": (
        "adverse",
        "appeal",
        "hearing",
        "due process",
        "disenroll",
        "continuation",
    ),
    "roles_and_authority": (
        "delegat",
        "impartial",
        "servicing agency",
        "state plan",
        "tribal agency",
        "county agency",
    ),
}
TOPICS = {
    topic: tuple(
        term.replace(" ", sep).encode()
        for term in terms
        for sep in ((" ", "_", "-") if " " in term else ("",))
    )
    for topic, terms in TOPIC_TERMS.items()
}
HEX_HASH = re.compile(r"[a-f0-9]{64}\Z")
ARCHIVES = (
    ".tar.gz",
    ".tar.bz2",
    ".tar.xz",
    ".tar.zst",
    ".jsonl.gz",
    ".csv.gz",
    ".sql.gz",
)


def extension(name):
    """Keep compound archive formats together; native/missing formats stay visible."""
    name = name.lower()
    return next(
        (ext for ext in ARCHIVES if name.endswith(ext)),
        Path(name).suffix or "(no extension)",
    )


def jsonl(path):
    """Read every JSONL row and report malformed input with its exact location."""
    with path.open("rb") as stream:
        for number, line in enumerate(stream, start=1):
            try:
                yield number, json.loads(line)
            except ValueError as error:
                raise ValueError(f"{path}:{number}: invalid JSONL") from error


def topics(text):
    """Find candidates, not proof of scope or governing authority."""
    lowered = text.lower()
    if not any(part in lowered for part in PROGRAM_PREFILTER):
        return []
    labels = [
        name
        for name, terms in TOPICS.items()
        if any(term in lowered for term in terms)
    ]
    return labels if labels and PROGRAM.search(text) else []


def fingerprints(paths):
    """List the exact input bytes, without copying originals to the output."""
    for path in paths:
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        yield {
            "input": str(path),
            "bytes": path.stat().st_size,
            "sha256": digest,
        }


def load_provider_rows(paths):
    """Preserve distinct identities and versions; do not trust title and size alone."""
    rows = {}
    for path in paths:
        page = json.loads(path.read_text())
        if page.get("incompleteSearch"):
            raise ValueError(f"Provider reported incomplete search in {path}")
        for row in page["files"]:
            rows[row["id"], row.get("version"), row.get("modifiedTime")] = row
    return rows.values()


def provider_queue(rows, captured_hashes):
    """Separate byte matches, size/format leads, and native/body-pending identities."""
    cohorts = defaultdict(set)
    for row in rows:
        if row.get("size") is not None:
            cohorts[
                row["size"], extension(row["name"]), row.get("mimeType")
            ].add(row["id"])
    for row in rows:
        labels = topics(row["name"].encode())
        if not labels and not PROGRAM.search(row["name"].encode()):
            continue
        if row.get("mimeType") in {
            "application/vnd.google-apps.folder",
            "application/vnd.google-apps.shortcut",
        }:
            continue
        sha = row.get("sha256Checksum")
        matches = (
            captured_hashes.get(sha, [])
            if sha and HEX_HASH.fullmatch(sha)
            else []
        )
        cohort = cohorts.get(
            (row.get("size"), extension(row["name"]), row.get("mimeType")),
            set(),
        )
        status = (
            "exact_captured_bytes"
            if matches
            else "similar_size_and_format_only"
            if len(cohort) > 1
            else "metadata_only_body_not_verified"
        )
        yield {
            "providerFileId": row["id"],
            "providerVersion": row.get("version"),
            "modifiedTime": row.get("modifiedTime"),
            "extension": extension(row["name"]),
            "mimeType": row.get("mimeType"),
            "bytes": int(row["size"]) if row.get("size") is not None else None,
            "topicsFromName": labels,
            "sha256": sha,
            "sizeAndFormatCohort": len(cohort),
            "capturedSourceIds": matches,
            "state": status,
        }


def explicit_fields(metadata):
    """Do not derive legal scope from a filename, repository, or nearby rows."""
    source = metadata.get("sourceRecord")
    if not isinstance(source, dict):
        source = metadata
    keys = {
        "program": ("programCode", "programNamespace", "program"),
        "jurisdiction": ("jurisdictionCode", "jurisdiction"),
        "effectiveFrom": ("effectiveDate", "effectiveFrom"),
        "effectiveTo": ("expirationDate", "effectiveTo"),
        "sourceRuleId": ("id", "name"),
    }
    return {
        field: next(
            (
                source[k]
                for k in aliases
                if isinstance(source.get(k), str) and source[k]
            ),
            None,
        )
        for field, aliases in keys.items()
    }


def encode(record):
    """Keep references in a stable machine-readable format without source bodies."""
    return json.dumps(record, sort_keys=True, ensure_ascii=False) + "\n"


def record_digest(record):
    """Match the evidence register's full-value digest, not an inferred rule key."""
    return hashlib.sha256(
        json.dumps(
            record, sort_keys=True, ensure_ascii=False, separators=(",", ":")
        ).encode()
    ).hexdigest()


def load_rule_targets(rule_bundles):
    """Index actual import records and preserve their path, edition, and status."""
    full_records = defaultdict(list)
    keys = defaultdict(list)
    for bundle in rule_bundles:
        for index, record in enumerate(json.loads(bundle.read_text())["rules"]):
            scope = (
                record["id"],
                record["jurisdiction"],
                record["effective"]["from"],
            )
            target = {
                "bundle": str(bundle),
                "pointer": f"/rules/{index}",
                "id": scope[0],
                "jurisdiction": scope[1],
                "effectiveFrom": scope[2],
                "statusIfApproved": record["status"],
            }
            full_records[record_digest(record)].append(target)
            keys[scope].append(target)
    return full_records, keys


def rule_links(content_id, metadata, scope, targets):
    """Separate exact serialized records from keys requiring body comparison."""
    full_records, keys = targets
    digests = {content_id.rsplit(":", 1)[-1]} if content_id else set()
    for key in ("capturedValue", "sourceRecord"):
        value = metadata.get(key)
        if (
            isinstance(value, dict)
            and {"id", "jurisdiction", "effective", "source"} <= value.keys()
        ):
            digests.add(record_digest(value))
    exact = [
        record
        for digest in sorted(digests)
        for record in full_records.get(digest, ())
    ]
    if exact:
        return {"state": "exact_app_import_record", "records": exact}
    same_key = keys.get(
        (scope["sourceRuleId"], scope["jurisdiction"], scope["effectiveFrom"]),
        [],
    )
    if same_key:
        return {
            "state": "same_rule_key_content_not_verified",
            "records": same_key,
        }
    return {"state": "not_linked_to_checked_bundles", "records": []}


def reconcile(corpus, drive_pages, rule_bundles, output):
    """Traverse the saved projections without re-extracting or executing any source."""
    source_path = corpus / "sources.jsonl"
    content_path = corpus / "contents.jsonl"
    evidence_path = corpus / "evidence.jsonl"
    sources = {}
    captured_hashes = defaultdict(list)
    for _, source in jsonl(source_path):
        sources[source["id"]] = source
        if source.get("sha256"):
            captured_hashes[source["sha256"]].append(source["id"])

    # Complete newline traversal. Parse content bodies only when the lexical
    # pass finds search terms, and never emit that raw text.
    content_matches = {}
    content_count = 0
    with content_path.open("rb") as stream:
        for content_count, raw in enumerate(stream, start=1):
            labels = topics(raw)
            if labels:
                node = json.loads(raw)
                content_matches[node["id"]] = {
                    "topics": labels,
                    "line": content_count,
                }

    output.mkdir(parents=True, exist_ok=True)
    targets = load_rule_targets(rule_bundles)
    by_kind = Counter()
    by_format = Counter()
    by_rule_link = Counter()
    review_ids = set()
    evidence_ids = set()
    count = 0
    with (output / "captured-candidates.jsonl").open(
        "w", encoding="utf-8"
    ) as stream:
        for count, evidence in jsonl(evidence_path):
            content_id = evidence.get("contentId")
            hit = content_matches.get(content_id)
            metadata = evidence.get("originalMetadata") or {}
            source_id = evidence["sourceId"]
            source = sources[source_id]
            locator = (
                metadata.get("sourcePath")
                or metadata.get("locator")
                or source["locator"]
            )
            label_hits = topics(locator.encode())
            if not hit and not label_hits:
                continue
            evidence_id = evidence["id"]
            if evidence_id in evidence_ids:
                raise ValueError(
                    f"Duplicate candidate identity on evidence line {count}"
                )
            evidence_ids.add(evidence_id)
            review_ids.add(source_id)
            fmt = extension(locator)
            by_kind[evidence["kind"]] += 1
            by_format[fmt] += 1
            scope = explicit_fields(metadata)
            link = rule_links(content_id, metadata, scope, targets)
            by_rule_link[link["state"]] += 1
            stream.write(
                encode(
                    {
                        "evidenceId": evidence_id,
                        "sourceId": source_id,
                        "contentId": content_id,
                        "contentLine": hit["line"] if hit else None,
                        "sourceSha256": source.get("sha256"),
                        "sourceLocator": locator,
                        "sourcePointer": evidence.get("sourcePointer"),
                        "sourceExtension": fmt,
                        "sourceBytes": metadata.get("bytes"),
                        "evidenceLine": count,
                        "kind": evidence["kind"],
                        "inspection": evidence.get("inspection"),
                        "candidateTopicsFromContent": hit["topics"]
                        if hit
                        else [],
                        "candidateTopicsFromLocator": label_hits,
                        "recordFields": scope,
                        "checkedImportBundles": link,
                        "state": "candidate_content_and_authority_review_required",
                    }
                )
            )

    by_provider_state = Counter()
    by_provider_format = Counter()
    with (output / "drive-candidates.jsonl").open(
        "w", encoding="utf-8"
    ) as stream:
        for candidate in provider_queue(
            load_provider_rows(drive_pages), captured_hashes
        ):
            by_provider_state[candidate["state"]] += 1
            by_provider_format[candidate["extension"]] += 1
            stream.write(encode(candidate))
    return {
        "inputFingerprints": list(
            fingerprints(
                [
                    source_path,
                    content_path,
                    evidence_path,
                    *drive_pages,
                    *rule_bundles,
                ]
            )
        ),
        "sourcesTraversed": len(sources),
        "contentsTraversed": content_count,
        "evidenceTraversed": count,
        "candidateContentNodes": len(content_matches),
        "candidateEvidenceOccurrences": len(evidence_ids),
        "candidateSourceIds": len(review_ids),
        "candidateOccurrencesByKind": dict(by_kind),
        "candidateOccurrencesByExtension": dict(by_format),
        "candidateOccurrencesByImportLink": dict(by_rule_link),
        "checkedImportRecords": sum(len(rows) for rows in targets[0].values()),
        "providerCandidatesByState": dict(by_provider_state),
        "providerCandidatesByExtension": dict(by_provider_format),
        "limitations": [
            "This is a lexical pass over saved representations, not complete semantic inspection or current-law proof.",
            "An unmatched file or candidate does not establish absence, novelty, or missing runtime functionality.",
            "Equal size and extension are leads only; an exact byte match is not proof of rule equivalence.",
            "Candidate output references sources; it does not replace the evidence register or create approved rules.",
        ],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--corpus", type=Path, required=True)
    parser.add_argument("--drive-page", type=Path, action="append", default=[])
    parser.add_argument(
        "--rule-bundle", type=Path, action="append", required=True
    )
    parser.add_argument(
        "--output",
        type=Path,
        required=True,
        help="Fresh directory for generated pointers",
    )
    args = parser.parse_args()
    if (args.output / "summary.json").exists():
        parser.error(
            "Use a fresh output directory to keep the previously completed run."
        )
    result = reconcile(
        args.corpus, args.drive_page, args.rule_bundle, args.output
    )
    with (args.output / "summary.json").open("x", encoding="utf-8") as handle:
        handle.write(json.dumps(result, indent=2, sort_keys=True) + "\n")
    print(
        json.dumps(
            {k: v for k, v in result.items() if k != "inputFingerprints"},
            indent=2,
        )
    )
