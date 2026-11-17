# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Consolidates existing rule evidence into a portable, content-addressed register.
# @module tools/dev/unify_rules_corpus
# @remarks
# Data handled: saved policy sources and source catalogs; no client records or credentials.
# Access: local captures only. No network, source execution, database writes or activation.

"""Build one portable evidence graph without imposing a program/jurisdiction schema."""

import argparse
import base64
import collections
import fcntl
import hashlib
import html
import importlib.util
import json
from pathlib import Path
import re
import unicodedata
import zipfile

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = "generated-artifacts/portable-rules-corpus"
INDEX = "research/rules-inventory/portable-corpus-index.json"
SCOPE = (
    "All United States social safety-net benefits and tax programs, at every "
    "applicable federal, state, DC, territorial, tribal, county, city, special "
    "district and other jurisdictional level, including historical rules, "
    "cross-program interactions, policy parameters, axioms and process logic. "
    "No fixed program list or application schema determines inclusion."
)


def canonical(value):
    """Hash original scalar/object content without flattening or evaluating it."""
    return json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )


def sha(value):
    """Return an exact-byte SHA-256 digest."""
    return hashlib.sha256(value).hexdigest()


def safe_path(root, locator):
    """Refuse path traversal and symlinks resolving outside the workspace."""
    path = (root / locator).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError("A source locator escapes the workspace.")
    return path


def term_key(domain, label):
    """Product-neutral common key; original labels remain unchanged."""
    normalized = unicodedata.normalize("NFKC", label).strip().lower()
    return "urn:us-rules:term:" + domain + ":" + sha(normalized.encode())


def projection_hash(inventory):
    """Ignore only volatile/derived fields, preventing recursive index dependencies."""
    return sha(
        canonical(
            {
                k: v
                for k, v in inventory.items()
                if k not in ["generatedAt", "portableCorpus"]
            }
        ).encode()
    )


def native_body_digest(value):
    """Distinguish original compressed bytes from the preserved expanded body."""
    if value.get("transformation") == "credential_redaction":
        digest = value.get("bodyByteSha256")
        if not isinstance(digest, str) or not re.fullmatch(
            r"[a-f0-9]{64}", digest
        ):
            raise ValueError(
                "A credential-redacted view requires an exact native-body hash."
            )
        return digest
    if value.get("compression") == "gzip":
        if value.get("compressedByteSha256") != value.get("originalByteSha256"):
            raise ValueError(
                "Compressed source identity differs from its original bytes."
            )
        digest = value.get("expandedByteSha256")
        if not isinstance(digest, str) or not re.fullmatch(
            r"[a-f0-9]{64}", digest
        ):
            raise ValueError(
                "An expanded body requires an exact byte identity."
            )
        return digest
    return value.get("originalByteSha256")


class Ledger:
    """Deduplicate content nodes, never collapse distinct source observations."""

    def __init__(self, directory):
        """Open the output streams and initialize deduplication indexes."""
        self.directory = directory
        directory.mkdir(parents=True, exist_ok=True)
        self.contents = (directory / "contents.jsonl").open(
            "w", encoding="utf-8"
        )
        self.evidence = (directory / "evidence.jsonl").open(
            "w", encoding="utf-8"
        )
        self.content_ids = set()
        self.evidence_ids = set()
        self.kinds = collections.Counter()
        self.fields = {}
        self.sources = {}
        self.body_files = {}
        self.container_detector = None
        self.container_guard = None

    def inherit(self, archive, summary):
        """Keep historical evidence and native bodies when refreshing the one register."""
        with zipfile.ZipFile(archive) as bundle:
            if json.loads(bundle.read("manifest.json")) != summary:
                raise ValueError(
                    "Previous archive and authoritative index disagree."
                )
            for name, stream, identities in [
                ("contents.jsonl", self.contents, self.content_ids),
                ("evidence.jsonl", self.evidence, self.evidence_ids),
            ]:
                with bundle.open(name) as source:
                    for line in source:
                        value = json.loads(line)
                        if value["id"] in identities:
                            raise ValueError(
                                "Previous register contains duplicate identities."
                            )
                        identities.add(value["id"])
                        if name == "evidence.jsonl":
                            self.kinds[value["kind"]] += 1
                        stream.write(line.decode("utf-8"))
            with bundle.open("sources.jsonl") as source:
                for line in source:
                    value = json.loads(line)
                    key = value.pop("id")
                    self.sources[key] = value
            with bundle.open("glossary.jsonl") as source:
                for line in source:
                    value = json.loads(line)
                    value["labels"] = set(value["labels"])
                    if "legacyKeys" in value:
                        value["legacyKeys"] = set(value["legacyKeys"])
                    self.fields[value["key"]] = value
            for entry in summary["outputFiles"]:
                if not entry["name"].startswith("source-bodies/"):
                    continue
                path = safe_path(self.directory, entry["name"])
                path.parent.mkdir(parents=True, exist_ok=True)
                data = bundle.read(entry["name"])
                if sha(data) != entry["sha256"]:
                    raise ValueError("A previous source body is corrupted.")
                container = (
                    self.container_detector(data)
                    if self.container_detector
                    else (
                        data.startswith(
                            (
                                b"PK\x03\x04",
                                b"\x1f\x8b",
                                b"BZh",
                                b"\xfd7zXZ\x00",
                            )
                        )
                        or data[257:262] == b"ustar"
                    )
                )
                if container and (
                    not self.container_guard or not self.container_guard(data)
                ):
                    raise ValueError(
                        "A historical raw container requires safe member inspection before export."
                    )
                path.write_bytes(data)
                self.body_files[entry["name"]] = entry

    def vocabulary(self, value):
        """Capture every structured field, including previously unknown fields."""
        pending = [value]
        while pending:
            current = pending.pop()
            if isinstance(current, dict):
                for name, item in current.items():
                    key = term_key("field", name)
                    entry = self.fields.setdefault(
                        key,
                        {
                            "key": key,
                            "domain": "field",
                            "labels": set(),
                            "definition": (
                                "Original source field; its meaning and units are preserved "
                                "in the original record and must not be inferred from its label."
                            ),
                            "definitionBasis": "source_label_only",
                        },
                    )
                    entry["labels"].add(name)
                    pending.append(item)
            elif isinstance(current, list):
                pending.extend(current)

    def add(self, kind, source, pointer, body, metadata=None):
        """Retain every body field and bind its observation to exact source bytes."""
        self.vocabulary(body)
        content_hash = sha(canonical(body).encode())
        content_id = "urn:us-rules:content:" + content_hash
        if content_id not in self.content_ids:
            self.contents.write(
                canonical(
                    {
                        "id": content_id,
                        "sha256": content_hash,
                        "value": body,
                    }
                )
                + "\n"
            )
            self.content_ids.add(content_id)
        source_identity = {
            k: source[k]
            for k in ["locator", "sha256", "repository", "revision"]
            if k in source
        }
        if "locator" not in source_identity or "sha256" not in source_identity:
            raise ValueError(
                "Every evidence source must have a locator and exact byte hash."
            )
        source_id = "urn:us-rules:source:" + sha(
            canonical(source_identity).encode()
        )
        source_node = self.sources.setdefault(
            source_id,
            {
                **source_identity,
                "originalSourceMetadata": [],
            },
        )
        if source not in source_node["originalSourceMetadata"]:
            source_node["originalSourceMetadata"].append(source)
        evidence_id = "urn:us-rules:evidence:" + sha(
            canonical(
                [
                    source_id,
                    pointer,
                    kind,
                    content_id,
                ]
            ).encode()
        )
        if evidence_id in self.evidence_ids:
            return evidence_id
        self.evidence.write(
            canonical(
                {
                    "id": evidence_id,
                    "kind": kind,
                    "sourceId": source_id,
                    "sourcePointer": pointer,
                    "contentId": content_id,
                    "inspection": "captured_not_semantically_reviewed",
                    "originalMetadata": metadata or {},
                    "applicability": {
                        "basis": "Use explicit original fields; no scope inferred from path or title.",
                        "federalAndJurisdictionLayers": "Preserved separately; not automatically substituted or inherited.",
                        "unspecifiedFields": "unknown_not_excluded",
                    },
                    "runtimeActivation": False,
                }
            )
            + "\n"
        )
        self.evidence_ids.add(evidence_id)
        self.kinds[kind] += 1
        return evidence_id

    def finish(self, inherited_glossary):
        """Emit shared definitions with aliases to the existing glossary keys."""
        for entry in inherited_glossary:
            for label in entry.get("aliases", [entry["term"]]):
                key = term_key(entry["domain"], label)
                existing = self.fields.setdefault(
                    key,
                    {
                        "key": key,
                        "domain": entry["domain"],
                        "labels": set(),
                        "definition": entry["definition"],
                        "definitionBasis": entry["definitionBasis"],
                    },
                )
                existing["labels"].add(label)
                existing["definition"] = entry["definition"]
                existing["definitionBasis"] = entry["definitionBasis"]
                existing.setdefault("legacyKeys", set()).add(entry["key"])
        for stream in [self.contents, self.evidence]:
            stream.close()
        with (self.directory / "sources.jsonl").open(
            "w", encoding="utf-8"
        ) as stream:
            for key, value in sorted(self.sources.items()):
                stream.write(canonical({"id": key, **value}) + "\n")
        with (self.directory / "glossary.jsonl").open(
            "w", encoding="utf-8"
        ) as stream:
            for _, value in sorted(self.fields.items()):
                stream.write(
                    canonical(
                        {
                            **value,
                            "labels": sorted(value["labels"]),
                            **(
                                {"legacyKeys": sorted(value["legacyKeys"])}
                                if "legacyKeys" in value
                                else {}
                            ),
                        }
                    )
                    + "\n"
                )


def workbook_observations(ledger, path, expected_hash, extractor):
    """Read every sheet; reconstruct complete single-body segments losslessly."""
    raw = path.read_bytes()
    if sha(raw) != expected_hash:
        raise ValueError("A saved workbook differs from its bound source hash.")
    source = {"locator": str(path.relative_to(ROOT)), "sha256": expected_hash}
    totals = collections.Counter()
    body_documents = []
    for sheet in extractor.sheets(path):
        rows = sheet["rows"]
        if not rows:
            continue
        header = extractor.values(rows[0])
        ledger.add(
            "workbook_sheet",
            source,
            sheet["member"],
            {
                "name": sheet["name"],
                "state": sheet["state"],
                "header": rows[0],
                "nonGridXml": sheet["nonGridXml"],
            },
        )
        body_column = next(
            (
                column
                for column, label in header.items()
                if label
                in ["Complete original YAML source", "Complete parsed payload"]
            ),
            None,
        )
        segment_column = next(
            (c for c, label in header.items() if label == "segment"), None
        )
        pending = []
        for row in rows[1:]:
            ledger.add(
                "workbook_row",
                source,
                sheet["member"] + ":" + str(row["row"]),
                row,
                {
                    "sheet": sheet["name"],
                    "header": header,
                },
            )
            totals["rows"] += 1
            if not body_column:
                continue
            fields = extractor.values(row)
            marker = re.fullmatch(
                r"([1-9]\d*)/([1-9]\d*)", fields.get(segment_column, "")
            )
            if not marker:
                raise ValueError(
                    "A complete-body worksheet has invalid segment markers."
                )
            part, count = map(int, marker.groups())
            identity = {
                k: v
                for k, v in fields.items()
                if k not in [body_column, segment_column]
            }
            if part != len(pending) + 1 or (
                pending
                and (pending[0][2] != count or pending[0][3] != identity)
            ):
                raise ValueError(
                    "Body segments are missing, reordered or have conflicting identity."
                )
            pending.append((row["row"], fields[body_column], count, identity))
            if part == count:
                text = "".join(item[1] for item in pending)
                body = {
                    "sourceFields": identity,
                    "originalBody": text,
                    "header": header,
                }
                source_hash_column = next(
                    (
                        column
                        for column, label in header.items()
                        if label == "Source SHA256"
                    ),
                    None,
                )
                if (
                    header[body_column] == "Complete original YAML source"
                    and source_hash_column
                ):
                    if sha(text.encode()) != identity.get(source_hash_column):
                        raise ValueError(
                            "Reconstructed YAML differs from its recorded original byte hash."
                        )
                    body["originalSourceHashVerified"] = True
                    totals["originalSourceHashesVerified"] += 1
                if header[body_column] == "Complete parsed payload":
                    body["parsedPayload"] = json.loads(text)
                extension = (
                    "yaml"
                    if header[body_column] == "Complete original YAML source"
                    else "json"
                )
                media_type = (
                    "application/yaml"
                    if extension == "yaml"
                    else "application/json"
                )
                body_bytes = text.encode("utf-8")
                body_path = "source-bodies/" + sha(body_bytes) + "." + extension
                target = ledger.directory / body_path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(body_bytes)
                ledger.body_files[body_path] = {
                    "name": body_path,
                    "sha256": sha(body_bytes),
                    "bytes": len(body_bytes),
                    "mediaType": media_type,
                }
                body["captureFormat"] = media_type
                body["bodyFile"] = body_path
                evidence_id = ledger.add(
                    "reconstructed_source_body",
                    source,
                    sheet["member"]
                    + ":rows:"
                    + ",".join(str(p[0]) for p in pending),
                    body,
                    {
                        "sheet": sheet["name"],
                        "segmentRows": [p[0] for p in pending],
                    },
                )
                body_documents.append(
                    {
                        "evidenceId": evidence_id,
                        "sheet": sheet["name"],
                        "sourcePath": identity.get("A"),
                        "originalBodySha256": sha(text.encode()),
                        "bodyFile": body_path,
                        "mediaType": media_type,
                        "captureSemantics": "Exact original YAML source"
                        if extension == "yaml"
                        else "Reconstructed parsed JSON payload; may be a fragment of the original referenced source file.",
                    }
                )
                totals["reconstructedBodies"] += 1
                pending = []
        if pending:
            raise ValueError(
                "A complete source body ends before its final segment."
            )
    return {**dict(totals), "bodyDocuments": body_documents}


def index_compressed_units(ledger, root, out, dataset):
    """Index already inspected record shapes, retaining their complete native fields."""
    classes = dataset.get("classes", {})
    rule_rows = classes.get("stored_rule_row", 0) > 0
    objects = "sourceObjectCandidates" in dataset
    table_rows = dataset.get("arrayRecords", 0) > 0 and bool(
        dataset.get("tableRecordCounts")
    )
    if not (rule_rows or objects or table_rows):
        return collections.Counter()
    raw = safe_path(out, dataset["nativeBody"]).read_bytes()
    if sha(raw) != dataset["sha256"] or len(raw) != dataset["bytes"]:
        raise ValueError(
            "A source-unit parent differs from its captured identity."
        )
    source = {
        "locator": str((out / dataset["nativeBody"]).relative_to(root)),
        "sha256": dataset["sha256"],
        "archiveMember": dataset["nativeBody"],
        "originalCompressedSha256": dataset["originalCompressedSha256"],
        "originalSourceAliases": dataset["sourceAliases"],
    }
    if rule_rows:
        records = [
            ("jsonl/line/" + str(i), json.loads(line))
            for i, line in enumerate(raw.decode("utf-8").splitlines(), 1)
            if line.strip()
        ]
    else:
        data = json.loads(raw)
        values = data["objects"] if objects else data
        records = [
            (("/objects/" if objects else "/") + str(i), row)
            for i, row in enumerate(values)
        ]
    counts = collections.Counter()
    for pointer, value in records:
        if not isinstance(value, dict):
            raise ValueError("An inspected source-unit shape changed.")
        if objects:
            if not isinstance(value.get("sourceText"), str):
                raise ValueError(
                    "A source object no longer contains its original text."
                )
            kind = "source_object_capture"
        else:
            if not isinstance(value.get("source"), dict) or not isinstance(
                value.get("record"), dict
            ):
                raise ValueError(
                    "A table-row capture lost its original source or record."
                )
            kind = "source_table_row_capture"
        ledger.add(
            kind,
            source,
            pointer,
            value,
            {
                "parentNativeBody": dataset["nativeBody"],
                "parentSha256": dataset["sha256"],
                "role": "Full original source unit, not an additional verified legal rule.",
                "runtimeActivation": False,
            },
        )
        counts[kind] += 1
    return counts


def dataset_overview(summary, inventory, population):
    """Analyze bound evidence without creating another recording authority."""

    def cell(value):
        return (
            str(value)
            .replace("\\", "\\\\")
            .replace("|", "\\|")
            .replace("\n", " ")
        )

    def table(headers, rows):
        return (
            "\n".join(
                [
                    "| " + " | ".join(map(cell, headers)) + " |",
                    "| " + " | ".join("---" for _ in headers) + " |",
                    *("| " + " | ".join(map(cell, row)) + " |" for row in rows),
                ]
            )
            + "\n"
        )

    kinds = summary["byEvidenceKind"]
    captured = inventory.get("captured", {})
    records = captured.get("records", [])
    pairs = collections.defaultdict(collections.Counter)
    for record in records:
        j, p = record.get("jurisdiction"), record.get("program")
        pairs["[unrecorded]" if j is None else str(j)][
            "[unrecorded]" if p is None else str(p)
        ] += 1
    lines = [
        "# United States tax and benefits rules corpus — holistic overview",
        "",
        "**Generated from the shared master and bound source projection. "
        "This is a derived reading guide, not a separate register.**",
        "",
        "## Scope and overall assessment",
        summary["scope"],
        "",
        "This product-neutral evidence graph brings together policy candidates, "
        "parameters, solver expressions, decision/workflow logic, database definitions, "
        "tests, source code, workbook cells and provenance. It is not limited to SNAP "
        "or QC Platform. These representations overlap; their counts cannot be added "
        "into a legal-rule total.",
        "",
        "The captured material is reusable now for source-backed development and review. "
        "National completeness, current legal validity, full semantic inspection and "
        "runtime readiness are not established by capture counts. Unknown coverage "
        "does not mean the underlying rules or programs are absent.",
        "",
        "## Whole-dataset accounting",
        table(
            ["Measure", "Count", "Meaning"],
            [
                (label, f"{summary[key]:,}", meaning)
                for key, label, meaning in [
                    (
                        "evidenceOccurrences",
                        "Evidence occurrences",
                        "Source-specific observations",
                    ),
                    (
                        "distinctContentNodes",
                        "Distinct content nodes",
                        "Exact payloads, not unique laws",
                    ),
                    (
                        "sourceSnapshots",
                        "Source snapshots",
                        "Source identities and versions",
                    ),
                    (
                        "sourceBodyFiles",
                        "Native source bodies",
                        "Bodies, not semantic reviews",
                    ),
                    (
                        "sharedDefinitions",
                        "Shared definition entries",
                        "Field keys and aliases",
                    ),
                ]
            ]
            + [
                (
                    "Canonical-candidate observations",
                    kinds.get("canonical_candidate", 0),
                    "One normalized subset only",
                ),
                (
                    "Unique legal rules",
                    "Not established",
                    "Requires scoped identity/version reconciliation",
                ),
            ],
        ),
        "### Every evidence representation",
        table(["Representation", "Occurrences"], sorted(kinds.items())),
        "Embedded source rows can also occur in workbook rows, whole-source captures "
        "or canonical candidates. Preserving both retains provenance; it does not "
        "establish additional unique rules.",
        "",
        "## Sources, product boundaries and inspection depth",
        table(
            ["Saved repository", "Exact saved revision", "Captured files"],
            [
                (r["repository"], r["revision"], r["filesCaptured"])
                for r in inventory.get("portfolioCapture", {}).get(
                    "repositories", []
                )
            ],
        ),
        "These are saved revisions, not today's GitHub main. Sibling-product code "
        "retains its provenance; capture does not mean installation in QC Platform, "
        "shared databases or shared sessions.",
        "",
        table(
            ["Source-document inspection state", "Documents"],
            sorted(
                collections.Counter(
                    s.get("inspection", "unknown")
                    for s in inventory.get("sources", [])
                ).items()
            ),
        ),
        "This inspection table covers the original source-document projection, not "
        "every graph node. Byte capture, parsing, partial reading and complete semantic "
        "inspection are different states. Read bodies before classifying scope; "
        "comments and filenames do not override actual code.",
        "",
        "### Workbook evidence",
        table(
            ["Workbook", "Rows", "Reconstructed bodies"],
            [
                (w["name"], w["rows"], w["reconstructedBodies"])
                for w in summary["workbooks"]
            ],
        ),
        "Rows include cells, code segments, tests and metadata; verified reconstructed "
        "bodies permit review without re-fetching unchanged sources.",
        "",
        "### Database evidence",
    ]
    schema = inventory.get("databaseSchemaCapture", {})
    sql = inventory.get("sqlReconciliation", {}).get("counts", {})
    lines += [
        table(
            ["Saved measure", "Count"],
            [
                (
                    "Historical schema tables",
                    schema.get("tableCount", "unknown"),
                ),
                ("Historical column rows", schema.get("columnRows", "unknown")),
                *[
                    (key, sql.get(key, "unknown"))
                    for key in [
                        "sourceFiles",
                        "definitionOccurrences",
                        "distinctDefinitionTexts",
                        "textsWithConflictingProposals",
                    ]
                ],
            ],
        ),
        "SQL includes policy, workflow, vocabulary, storage and access controls; "
        "definitions are not all eligibility rules. Saved database/schema descriptors "
        "do not establish live contents or a complete row census.",
        "",
        "## Programs and jurisdictions",
        f"The canonical-candidate subset contains {len(records):,} observations across "
        f"{len(pairs):,} raw jurisdiction labels. The exhaustive breakdown below covers "
        "that subset only, not all source-body, SQL, parameter or workbook evidence.",
        "Raw case aliases, blanks and placeholders remain separate. No program "
        "equivalence, complete jurisdiction coverage or coverage percentage is inferred.",
        "",
        table(
            ["Raw jurisdiction", "Observations", "Raw programs and counts"],
            [
                (
                    j,
                    sum(ps.values()),
                    "; ".join(f"{p}: {n}" for p, n in sorted(ps.items())),
                )
                for j, ps in sorted(pairs.items())
            ],
        ),
        f"The projection flags {captured.get('identitiesWithDifferentPayloads', 'unknown')} "
        "candidate identities with differing payloads: review candidates, not automatically "
        "legal contradictions or additional rules.",
        "",
    ]
    if population is not None:
        ts = population["typescript"]
        lines += [
            "## Compressed-source and solver analysis",
            table(
                ["Population", "Count"],
                [
                    ("Recovered JSONL rows", population["totalJsonlRows"]),
                    *[
                        (key, population["counts"].get(key, 0))
                        for key in [
                            "path_metadata",
                            "search_log_event",
                            "stored_rule_row",
                        ]
                    ],
                    *[
                        (key, ts[key])
                        for key in [
                            "objects",
                            "distinctExactSourceBodies",
                            "nonemptyLiteralSolverBodies",
                            "distinctExactLiteralSolverBodies",
                        ]
                    ],
                ],
            ),
            "The historical approximately 600,000-row population was mostly file metadata "
            "and search events, not hundreds of thousands of verified rules. The QC rows "
            "are only one collection, not the portfolio ceiling. Exact solver strings "
            "can be reused with different parameters, periods, programs and jurisdictions; "
            "string deduplication does not determine legal-rule identity.",
            "",
            "### Additional labels observed in TypeScript objects",
            "These are separate raw label marginals, not a joint coverage matrix "
            "and not limited to the canonical-candidate projection.",
            table(
                ["Raw program label", "Literal observations"],
                sorted(ts["literalProgramLabels"].items()),
            ),
            table(
                ["Raw jurisdiction label", "Literal observations"],
                sorted(ts["literalJurisdictionLabels"].items()),
            ),
        ]
    units = summary.get("unitExtraction")
    if units:
        lines += [
            "## Whole-body software logic and rule-shape extraction",
            f"The extractor accounted for **{units['bodyFilesAccounted']:,} native bodies** "
            "in the existing master. Parsing supported a source format and complete "
            "byte-range checksums before indexing complete declarations, objects, "
            "parameters, statements or document structures as reusable source units. "
            "Each unit links to its original body, exact byte range and parent evidence. "
            "Unchanged bodies reuse parser caches; exact previously indexed text is linked "
            "instead of counted as a new rule.",
            table(
                ["Structural processing state", "Native body files"],
                sorted(units["byState"].items()),
            ),
            table(
                ["Syntax-unit shape", "Occurrences"],
                sorted(units["bySyntax"].items()),
            ),
            f"**{units['unitOccurrencesWithPriorExactText']:,}** unit occurrences match "
            "an exact text already present in the previous master. These matches are "
            "provenance/overlap links, not new logic or rules.",
            "This extracts reusable software units across tax filing, VITA, integrated "
            "eligibility, program administration and quality control. It does not filter "
            "by product, program, jurisdiction, comments or filename. Parsing and linking "
            "do not by themselves prove policy meaning, legal currentness, correctness, "
            "approval or complete program coverage. Native readers retain complete text, "
            "tables, markup, TOML, SMT-LIB and exact binary payloads; structural diagnostics "
            "remain separate from content capture.",
            "",
        ]
    if "archiveExpansion" in summary:
        lines += [
            "## Nested archives and document text",
            table(
                ["Archive-member result", "Occurrences"],
                sorted(summary["archiveExpansion"]["counts"].items()),
            ),
            table(
                ["PDF extraction result", "Occurrences"],
                sorted(summary["documentExtraction"]["counts"].items()),
            ),
            table(
                ["Image/PDF OCR result", "Occurrences"],
                sorted(
                    summary.get("ocrExtraction", {}).get("counts", {}).items()
                ),
            ),
            "Archive members are read without extracting their original paths or "
            "running source/macros. Identical bodies reuse the existing native hash. "
            "Original paths are metadata, never filesystem extraction targets. Link targets "
            "are captured without being followed. Credential spans are removed from "
            "explicitly transformed views while retaining surrounding source logic. "
            "Binary data is preserved as exact bytes, not excluded for its type. Resource "
            "limits and actual parser errors remain explicit. PDF/OCR text and word positions "
            "stay checksum-linked to originals; recognition does not certify policy "
            "meaning, diagrams or visual inspection.",
            "",
        ]
    lines += [
        "## Holistic implications and remaining work",
        "- Reuse complete original fields: logic, citations, parameters, units, axioms, "
        "exceptions, effective periods, tests and unknown fields. The evidence graph "
        "is broader than a normalized rule table.",
        "- Resolve scoped identities using program, jurisdictional layer, version, "
        "dates, parameters and provenance. Matching bytes do not prove matching legal "
        "scope; differing bytes do not necessarily mean separate laws.",
        "- Preserve federal, jurisdiction-specific and cross-program layers. A raw "
        "label is evidence of representation, not end-to-end program completeness.",
        "- Reuse saved inspection/extraction records before reading or fetching again. "
        "Keep partial/full inspection separate from legal approval or currentness.",
        "- Resolve pending formats, withheld bodies and classification disagreements "
        "from actual source evidence. Reuse authorization preserves attribution; it "
        "does not establish current policy validity. No captured item activates policy "
        "or replaces human eligibility decisions.",
        "",
        "### Repository-body accounting",
        table(
            ["Audit measure", "Count"],
            sorted(summary["repositoryBodyAudit"]["counts"].items()),
        ),
        f"Explicit unavailable-source entries: {len(summary['unavailableSources'])}. "
        "Zero here does not clear the separate pending-body states above.",
        "",
        "## How to use and maintain the single source of truth",
        f"Master: `{INDEX}`. Join `evidence.jsonl.contentId` to `contents.jsonl.id` "
        "and `evidence.jsonl.sourceId` to `sources.jsonl.id`. `glossary.jsonl` supplies "
        "common plain-language definitions and legacy aliases; `register-catalog.jsonl` "
        "links prior registers; `body-index.json` locates reconstructed source bodies.",
        "Refresh: `npm run rules:register:refresh`. Verify: `npm run rules:corpus:check`. "
        "The corpus builder regenerates this overview at archive root as "
        "`DATASET-OVERVIEW.md`, mirrored at `research/rules-inventory/README.md`. "
        "`manifest.json` binds checksums; `overview.html` is the compact visual guide. "
        "The ZIP is a snapshot of the same master. Delivery byte parts are portions "
        "of that ZIP, never separate datasets.",
        "",
    ]
    if summary.get("closeout"):
        closeout = summary["closeout"]
        frontier = summary["sourceFrontier"]
        lines[4:4] = [
            "## Closeout decision and findings",
            closeout["completionBoundary"],
            "",
            "**Delivered:** the consolidated captured corpus, source/review history, "
            "full-dataset accounting, shared keys, findings and a resumable frontier. "
            "**Not claimed:** complete nationwide inspection, a unique legal-rule total, "
            "activation of captured policies or production readiness.",
            "",
            table(
                ["Bounded completed read", "Population"],
                [
                    (
                        "Complete captured SQL definitions, technically reviewed",
                        1856,
                    ),
                    ("Complete captured workbook payload records", 389),
                    (
                        "Archive members read and matched to the exact Git tree",
                        5343,
                    ),
                ],
            ),
            "### Adjudicated findings",
            table(
                ["Finding", "Disposition", "Meaning"],
                [
                    (row["id"], row["state"], row["finding"])
                    for row in closeout["findings"]
                ],
            ),
            "These are source-record findings, not portfolio-wide deficiency or "
            "current-law conclusions. Original logic/prose and rejected model warnings "
            "remain separately attributable in the review ledgers.",
            "",
            "### Explicit source-content frontier",
            table(
                ["Measure", "Current captured accounting"],
                [
                    (
                        "Latest listed Drive identities",
                        frontier["latestListedDriveIdentities"],
                    ),
                    (
                        "Earlier identities absent from latest listing; unresolved, not excluded",
                        len(frontier["previousIdsNotReturnedByLatestListing"]),
                    ),
                    (
                        "Distinct provider hashes not matched to source/native-body hashes",
                        frontier["unmatchedDistinctProviderByteHashes"],
                    ),
                    (
                        "Bytes represented by unmatched provider hashes",
                        frontier["unmatchedProviderBytes"],
                    ),
                    (
                        "Unmatched provider bodies above 512 MiB",
                        frontier["unmatchedProviderBodiesAbove512MiB"],
                    ),
                ],
            ),
            "Unmatched bytes are **not** a count of new rules or proof that no matching "
            "logic exists in another representation. Native documents/workbooks lack "
            "these binary checksums and need separate content review. The next workbook's "
            "full response exceeded 128 MiB; no completed capture was claimed. "
            "Use bounded ranges rather than repeating that full-response request.",
            "",
            "### Security and release decision",
            "**No-go for a production-readiness claim.** The scan returned zero dataflow "
            "findings, two high dependency findings for the same Zod issue in the separate "
            "mockup sandbox's two lockfiles, and four medium legacy federated-auth redirect "
            "findings. Callback return paths are same-origin fragments; provider destinations "
            "come from configured identity providers. Raw findings remain in the verification "
            "report; this is not advertised as a clean security scan. Nothing was deployed.",
            "",
            "Machine handoff: `CLOSEOUT.json`, `RESUME-QUEUE.json` and "
            "`manifest.json.sourceFrontier`. These are findings/checkpoints within the "
            "same master snapshot, not additional rules registers.",
            "",
        ]
    return "\n".join(lines)


def build(root=ROOT):
    """Consolidate known evidence in-place without searching or mutating external sources."""
    global ROOT
    ROOT = root
    export_path = safe_path(root, "generated-artifacts/rules-inventory.json")
    raw_export = export_path.read_bytes()
    inventory = json.loads(raw_export)
    out = safe_path(root, OUTPUT)
    ledger = Ledger(out)
    inputs = []
    issues = []
    prior = None
    prior_index_path = safe_path(root, INDEX)
    if prior_index_path.exists():
        prior = json.loads(prior_index_path.read_text())
    register_catalog = []

    def bind(locator):
        path = safe_path(root, locator)
        raw = path.read_bytes()
        identity = {"locator": locator, "sha256": sha(raw), "bytes": len(raw)}
        inputs.append(identity)
        return path, raw, identity

    bind("tools/dev/unify_rules_corpus.py")
    bind("tools/dev/extract_inventory_workbooks.py")
    bind("tools/dev/corpus_repository.py")
    spec = importlib.util.spec_from_file_location(
        "repository_corpus", root / "tools/dev/corpus_repository.py"
    )
    repository_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(repository_module)
    bind("tools/dev/corpus_formats.py")
    format_spec = importlib.util.spec_from_file_location(
        "corpus_formats", root / "tools/dev/corpus_formats.py"
    )
    format_module = importlib.util.module_from_spec(format_spec)
    format_spec.loader.exec_module(format_module)
    ledger.container_detector = repository_module.container_kind
    ledger.container_guard = lambda raw: format_module.scan_container(
        raw, repository_module
    )["rawExportPermitted"]
    ledger.inherit(safe_path(root, prior["archiveLocator"]), prior)
    withheld_sources = set()
    local_archive_sources = []

    # Preserve the original authoritative registers, not only their projections.
    for source in inventory["sources"]:
        locator = source["locator"]
        if locator == INDEX:
            continue  # This derived index must not recursively become its own source.
        path = safe_path(root, locator)
        if not path.exists():
            issues.append(
                {"locator": locator, "state": "unavailable_original_source"}
            )
            continue
        path, raw, identity = bind(locator)
        if identity["sha256"] != source["sha256"]:
            raise ValueError(
                "The inventory export is stale against an original source."
            )
        container = repository_module.container_kind(raw)
        container_scan = (
            format_module.scan_container(raw, repository_module)
            if container
            else None
        )
        if container:
            local_archive_sources.append(
                {
                    **identity,
                    "sourcePath": locator,
                    "state": "archive_container_pending",
                }
            )
        hits = [
            kind
            for kind, pattern in repository_module.PATTERNS
            if pattern.search(raw)
        ]
        embedded = not hits
        if container_scan and not container_scan["rawExportPermitted"]:
            embedded = False
            withheld_sources.add(locator)
            evidence_kind = "source_register_pending"
            source_value = {
                "state": "container_member_inspection_required",
                "originalByteSha256": identity["sha256"],
                "format": container,
                "containerCredentialInspection": container_scan,
            }
        elif hits:
            withheld_sources.add(locator)
            redacted, spans = repository_module.redact_source_credentials(raw)
            suffix = path.suffix.lstrip(".").lower()
            suffix = suffix if re.fullmatch(r"[a-z0-9]{1,8}", suffix) else "txt"
            name = f"source-bodies/{sha(redacted)}.{suffix}"
            destination = out / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(redacted)
            ledger.body_files[name] = {
                "name": name,
                "sha256": sha(redacted),
                "bytes": len(redacted),
                "mediaType": "credential_redacted_source",
            }
            source_value = {
                "state": "credential_redacted_body_preserved",
                "patternKinds": hits,
                "bodyFile": name,
                "originalByteSha256": identity["sha256"],
                "bodyByteSha256": sha(redacted),
                "redactions": spans,
                "transformation": "credential_redaction",
            }
            evidence_kind = "source_register_pending"
        else:
            evidence_kind = "original_register_or_source"
            try:
                text = raw.decode("utf-8")
            except UnicodeDecodeError:
                extension = path.suffix.lstrip(".").lower()
                if not re.fullmatch(r"[a-z0-9]{1,8}", extension):
                    extension = "bin"
                body_path = (
                    "source-bodies/" + identity["sha256"] + "." + extension
                )
                target = out / body_path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(raw)
                ledger.body_files[body_path] = {
                    "name": body_path,
                    "sha256": identity["sha256"],
                    "bytes": len(raw),
                    "mediaType": "original_binary_source",
                }
                source_value = {
                    "bodyFile": body_path,
                    "originalByteSha256": identity["sha256"],
                    "decoding": "original_bytes_preserved_not_decoded",
                }
            else:
                source_value = {"originalText": text}
                try:
                    ledger.vocabulary(json.loads(text))
                except json.JSONDecodeError:
                    pass
        evidence_id = ledger.add(
            evidence_kind, identity, "", source_value, source
        )
        register_catalog.append(
            {
                **identity,
                "evidenceId": evidence_id,
                "originalBytesEmbedded": embedded,
                "operationalRole": "immutable_source_evidence_not_an_independent_master",
                "authoritativeEntryPoint": INDEX,
                "oldInspectionMetadata": source,
            }
        )
    for record in inventory["sourceRecords"]:
        if record["locator"] in withheld_sources:
            continue
        ledger.add(
            "canonical_candidate",
            {
                "locator": record["locator"],
                "sha256": record["sourceSha256"],
            },
            record["jsonPointer"],
            record["sourceRecord"],
            record,
        )
    for record in inventory["supplemental"]["records"]:
        if record["locator"] in withheld_sources:
            continue
        if "capturedValue" not in record:
            raise ValueError(
                "A full export with original captured values is required."
            )
        ledger.add(
            "source_asset:" + record["kind"],
            {
                "locator": record["locator"],
                "sha256": next(
                    s["sha256"]
                    for s in inventory["sources"]
                    if s["id"] == record["sourceId"]
                ),
            },
            record["jsonPointer"],
            record["capturedValue"],
            {k: v for k, v in record.items() if k != "capturedValue"},
        )
    repository_audit = repository_module.scan_saved_repositories(
        ledger,
        root,
        inventory["portfolioCapture"]["repositories"],
        bind,
        safe_path,
        sha,
    )
    # This is derived accounting evidence inside the same master, not another rule register.
    population = None
    population_unit_counts = collections.Counter()
    population_path = (
        root / "research/rules-inventory/compressed-source-reconciliation.json"
    )
    if population_path.exists():
        bind("tools/dev/reconcile_compressed_sources.mjs")
        _, raw, identity = bind(str(population_path.relative_to(root)))
        population = json.loads(raw)
        native_files = {
            entry["name"]: entry for entry in ledger.body_files.values()
        }
        for dataset in population["datasets"]:
            native = native_files.get(dataset["nativeBody"])
            if (
                not native
                or native["sha256"] != dataset["sha256"]
                or native["bytes"] != dataset["bytes"]
            ):
                raise ValueError(
                    "Compressed-population accounting refers to an unavailable native source."
                )
        ledger.add(
            "compressed_population_reconciliation", identity, "", population
        )
        for dataset in population["datasets"]:
            population_unit_counts.update(
                index_compressed_units(ledger, root, out, dataset)
            )
    # Include all three previous workbooks, all sheets and every original field.
    spec = importlib.util.spec_from_file_location(
        "workbooks", root / "tools/dev/extract_inventory_workbooks.py"
    )
    extractor = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(extractor)
    # Public workbook summary is intentionally compact; exact original manifest owns locators.
    _, raw, _ = bind(
        "research/rules-mining/recovered-jawnarch/workbook-capture.json"
    )
    books = json.loads(raw)["workbooks"]
    workbook_totals = []
    for book in books:
        path, _, _ = bind(book["rawLocator"])
        workbook_totals.append(
            {
                "name": book["name"],
                **workbook_observations(
                    ledger, path, book["sha256"], extractor
                ),
            }
        )
    bind("tools/dev/corpus_archive_alias.py")
    alias_spec = importlib.util.spec_from_file_location(
        "corpus_archive_alias",
        root / "tools/dev/corpus_archive_alias.py",
    )
    alias_module = importlib.util.module_from_spec(alias_spec)
    alias_spec.loader.exec_module(alias_module)
    external_archive_sources = []
    remote_files_by_id = {}
    earlier_drive_ids = set()
    known_source_ids_by_sha = {}
    for source_id, source_value in sorted(ledger.sources.items()):
        known_source_ids_by_sha.setdefault(source_value["sha256"], source_id)
    # All additional native grid captures are already preserved in original register
    # references. Include their saved returned data, not just the count of workbooks.
    for directory, kind in [
        ("sheets", "native_workbook_capture"),
        ("drive", "drive_metadata_page"),
        ("drive-identities", "remote_source_identity_capture"),
        ("drive-content", "drive_content_capture"),
        ("neon-catalog-confirmation", "database_catalog_confirmation"),
        ("workbook-review", "bounded_record_review_proposal"),
        ("replit", "database_catalog_confirmation"),
        ("notion", "notion_returned_representation"),
        ("notion-harvest", "notion_search_capture"),
    ]:
        capture_root = root / "generated-artifacts/source-census" / directory
        for path in (
            sorted(capture_root.rglob("*")) if capture_root.exists() else []
        ):
            if not path.is_file():
                continue
            _, raw, identity = bind(str(path.relative_to(root)))
            if directory == "drive-content":
                # Containers cannot be credential-scanned/exported as opaque bytes:
                # their members must be matched to captured sources or read separately.
                container = repository_module.container_kind(raw)
                if container:
                    proof_path = path.parent / "archive-reconciliation.json"
                    if container == "zip" and proof_path.is_file():
                        _, proof_raw, _ = bind(
                            str(proof_path.relative_to(root))
                        )
                        proof = json.loads(proof_raw)
                        _, tree_raw, tree_identity = bind(
                            proof["capturedGitIndex"]
                        )
                        result = alias_module.verify_git_archive(
                            raw, json.loads(tree_raw)
                        )
                        if (
                            result["archiveSha256"] != proof["archiveSha256"]
                            or tree_identity["sha256"]
                            != proof["capturedGitIndexSha256"]
                        ):
                            raise ValueError(
                                "Source archive equivalence evidence changed."
                            )
                        ledger.add(
                            "archive_source_alias",
                            identity,
                            "",
                            {
                                **result,
                                "capturedGitIndex": proof["capturedGitIndex"],
                                "capturedGitIndexSha256": tree_identity[
                                    "sha256"
                                ],
                            },
                        )
                    else:
                        external_archive_sources.append(
                            {
                                **identity,
                                "sourcePath": str(path.relative_to(root)),
                                "state": "archive_container_pending",
                            }
                        )
                    continue
                hits = [
                    label
                    for label, pattern in repository_module.PATTERNS
                    if pattern.search(raw)
                ]
                if hits:
                    ledger.add(
                        "external_capture_pending",
                        identity,
                        "",
                        {
                            "state": "withheld_possible_credentials",
                            "patternKinds": hits,
                        },
                    )
                    continue
                suffix = path.suffix.lstrip(".").lower()
                if not suffix.isalnum() or len(suffix) > 8:
                    suffix = "txt"
                native_name = f"source-bodies/{sha(raw)}.{suffix}"
                native_path = out / native_name
                native_path.parent.mkdir(parents=True, exist_ok=True)
                native_path.write_bytes(raw)
                ledger.body_files[native_name] = {
                    "name": native_name,
                    "sha256": sha(raw),
                    "bytes": len(raw),
                    "mediaType": "captured_external_source",
                }
                ledger.add(
                    "external_source_body",
                    identity,
                    "",
                    {
                        "bodyFile": native_name,
                        "originalByteSha256": sha(raw),
                        "inspection": "Captured complete bytes; source-specific review remains separate.",
                    },
                )
            try:
                text = raw.decode("utf-8")
            except UnicodeDecodeError:
                body = {
                    "encoding": "base64",
                    "originalBytes": base64.b64encode(raw).decode(),
                }
            else:
                try:
                    body = json.loads(text)
                except json.JSONDecodeError:
                    body = {"encoding": "utf-8", "originalText": text}
            ledger.add(kind, identity, "", body)
            if directory in ("drive", "drive-identities") and isinstance(
                body, dict
            ):
                for remote in body.get("files", []):
                    if directory == "drive":
                        earlier_drive_ids.add(remote["id"])
                    else:
                        remote_files_by_id[remote["id"]] = remote
            if directory == "drive-identities" and isinstance(body, dict):
                # A checksum match reuses bytes, not an unearned semantic review.
                for position, remote in enumerate(body.get("files", [])):
                    digest = remote.get("sha256Checksum")
                    if not isinstance(digest, str) or not re.fullmatch(
                        r"[a-f0-9]{64}", digest
                    ):
                        continue
                    target = known_source_ids_by_sha.get(digest)
                    if target:
                        ledger.add(
                            "remote_source_byte_alias",
                            identity,
                            f"/files/{position}",
                            {
                                "providerFile": remote,
                                "originalByteSha256": digest,
                                "existingSourceId": target,
                                "scope": "Provider checksum matches captured bytes; no new semantic inspection or policy activation.",
                                "remoteBodyFetched": False,
                                "runtimeActivation": False,
                            },
                        )
    archive_expansion = format_module.expand_saved_archives(
        ledger,
        root,
        {
            **repository_audit,
            "pendingBodies": repository_audit["pendingBodies"]
            + local_archive_sources
            + external_archive_sources,
        },
        bind,
        sha,
        repository_module,
    )
    document_extraction = format_module.capture_pdf_text(
        ledger,
        root,
        sha,
        repository_module.PATTERNS,
    )
    bind("tools/dev/corpus_ocr.py")
    ocr_spec = importlib.util.spec_from_file_location(
        "corpus_ocr", root / "tools/dev/corpus_ocr.py"
    )
    ocr_module = importlib.util.module_from_spec(ocr_spec)
    ocr_spec.loader.exec_module(ocr_module)
    ocr_extraction = ocr_module.capture_ocr(
        ledger, root, sha, repository_module.PATTERNS
    )
    unit_spec = importlib.util.spec_from_file_location(
        "corpus_units", root / "tools/dev/corpus_units.py"
    )
    unit_module = importlib.util.module_from_spec(unit_spec)
    unit_spec.loader.exec_module(unit_module)
    unit_extraction = unit_module.index_units(
        ledger, root, population, bind, sha
    )
    ledger.finish(inventory["glossary"])
    source_aliases = collections.defaultdict(list)
    for record in register_catalog:
        source_aliases[record["sha256"]].append(record["locator"])
    for record in register_catalog:
        aliases = sorted(source_aliases[record["sha256"]])
        record["exactContentAliases"] = aliases
        record["canonicalEvidenceLocator"] = aliases[0]
        record["disposition"] = (
            "retained_source_evidence"
            if len(aliases) == 1
            else "duplicate_content_linked_not_a_separate_master"
        )
    (out / "register-catalog.jsonl").write_text(
        "".join(canonical(record) + "\n" for record in register_catalog),
        encoding="utf-8",
    )
    files = []
    for name in [
        "contents.jsonl",
        "evidence.jsonl",
        "sources.jsonl",
        "glossary.jsonl",
        "register-catalog.jsonl",
        "unit-extraction-audit.jsonl",
    ]:
        raw = (out / name).read_bytes()
        files.append({"name": name, "sha256": sha(raw), "bytes": len(raw)})
    files.extend(ledger.body_files[key] for key in sorted(ledger.body_files))
    closeout = None
    closeout_locator = "research/rules-inventory/task-closeout.json"
    if safe_path(root, closeout_locator).is_file():
        _, closeout_raw, _ = bind(closeout_locator)
        closeout = json.loads(closeout_raw)
        (out / "CLOSEOUT.json").write_bytes(closeout_raw)
        files.append(
            {
                "name": "CLOSEOUT.json",
                "sha256": sha(closeout_raw),
                "bytes": len(closeout_raw),
            }
        )
    queue_snapshot = {}
    for label, locator in [
        (
            "nativeWorkbooks",
            "generated-artifacts/queues/sheets-known-source-ids.json",
        ),
        (
            "workbookCaptureState",
            "generated-artifacts/queues/sheets-capture-state.json",
        ),
        (
            "driveIdentityDifferences",
            "generated-artifacts/queues/drive-known-identity-gaps.json",
        ),
    ]:
        if safe_path(root, locator).is_file():
            _, raw_queue, _ = bind(locator)
            queue_snapshot[label] = json.loads(raw_queue)
    if queue_snapshot:
        raw_queue = canonical(queue_snapshot).encode("utf-8")
        (out / "RESUME-QUEUE.json").write_bytes(raw_queue)
        files.append(
            {
                "name": "RESUME-QUEUE.json",
                "sha256": sha(raw_queue),
                "bytes": len(raw_queue),
            }
        )
    scan_locator = (
        "generated-artifacts/reports/verification/task41-security-scan.json"
    )
    if safe_path(root, scan_locator).is_file():
        _, scan_raw, _ = bind(scan_locator)
        (out / "SECURITY-SCAN.json").write_bytes(scan_raw)
        files.append(
            {
                "name": "SECURITY-SCAN.json",
                "sha256": sha(scan_raw),
                "bytes": len(scan_raw),
            }
        )
    known_byte_hashes = {source["sha256"] for source in ledger.sources.values()}
    known_byte_hashes.update(
        entry["sha256"] for entry in ledger.body_files.values()
    )
    unmatched_remote = {
        item["sha256Checksum"]: int(item.get("size", 0))
        for item in remote_files_by_id.values()
        if re.fullmatch(r"[a-f0-9]{64}", str(item.get("sha256Checksum", "")))
        and item["sha256Checksum"] not in known_byte_hashes
    }
    summary = {
        "schemaVersion": 1,
        "scope": SCOPE,
        "productNeutral": True,
        "closeout": closeout,
        "sourceFrontier": {
            "scope": "Checksum accounting of saved remote identity observations, not a semantic inspection or rule count.",
            "latestListedDriveIdentities": len(remote_files_by_id),
            "previouslyListedDriveIdentities": len(earlier_drive_ids),
            "previousIdsNotReturnedByLatestListing": sorted(
                earlier_drive_ids - remote_files_by_id.keys()
            ),
            "newIdsInLatestListing": sorted(
                remote_files_by_id.keys() - earlier_drive_ids
            ),
            "unmatchedDistinctProviderByteHashes": len(unmatched_remote),
            "unmatchedProviderBytes": sum(unmatched_remote.values()),
            "unmatchedProviderBodiesAbove512MiB": sum(
                size > 512 * 1024 * 1024 for size in unmatched_remote.values()
            ),
            "knownSourceInspectionComplete": None,
            "assessmentBasis": "byte_equivalence_only",
            "uninspectedSourceCount": None,
            "additionalRuleCount": None,
            "selection": "Group provider sha256Checksum values from remote_source_identity_capture pages; anti-join source snapshot sha256 and native body sha256. Metadata-only/native documents require their own content inspection.",
        },
        "projectionLocator": str(export_path.relative_to(root)),
        "projectionSha256": projection_hash(inventory),
        "authoritativeRole": "Shared evidence index over original registers; not a replacement policy authority.",
        "singleWriter": "npm run rules:register:refresh",
        "registerConsolidation": {
            "activeMaster": INDEX,
            "sourceRegisterDocuments": len(register_catalog),
            "bytePreservedDocuments": sum(
                entry["originalBytesEmbedded"] for entry in register_catalog
            ),
            "withheldDocuments": sorted(withheld_sources),
            "exactDuplicateContentGroups": sum(
                len(v) > 1 for v in source_aliases.values()
            ),
            "catalog": "register-catalog.jsonl",
            "formerRegisters": "Source evidence only; no independent completeness totals or write authority.",
            "legacyExports": "Derived compatibility views, not master registers.",
            "destructiveDeletion": "Not performed; source aliases are retained until consumer-safe retirement is proven.",
            "derivedViewLocators": [
                {
                    "locator": "generated-artifacts/rules-inventory.json",
                    "role": "compatibility_projection_not_master",
                },
                {
                    "locator": "generated-artifacts/rules-inventory-snapshot.zip",
                    "role": "historical_download_not_master",
                },
                {
                    "locator": "generated-artifacts/sql-definition-register.json",
                    "role": "technical_subset_not_master",
                },
            ],
        },
        "historicalEvidenceRetention": "Previous evidence/content/source nodes and native body files are inherited on refresh; unchanged observations are not duplicated.",
        "previousIndexSha256": sha(canonical(prior).encode())
        if prior
        else None,
        "evidenceOccurrences": len(ledger.evidence_ids),
        "distinctContentNodes": len(ledger.content_ids),
        "sourceSnapshots": len(ledger.sources),
        "sharedDefinitions": len(ledger.fields),
        "sourceBodyFiles": len(ledger.body_files),
        "repositoryBodyAudit": repository_audit,
        "unitExtraction": unit_extraction,
        "archiveExpansion": archive_expansion,
        "documentExtraction": document_extraction,
        "ocrExtraction": ocr_extraction,
        "compressedPopulationAccounting": None
        if population is None
        else {
            "sourceLocator": str(population_path.relative_to(root)),
            "scope": population["scope"],
            "totalJsonlRows": population["totalJsonlRows"],
            "counts": population["counts"],
            "typescriptObjects": population["typescript"]["objects"],
            "distinctObjectSourceBodies": population["typescript"][
                "distinctExactSourceBodies"
            ],
            "priorObjectLocationMatches": population["typescript"][
                "priorLocationMatches"
            ],
            "previousCompressedAccountingMatches": population[
                "priorWorkReused"
            ]["previousCompressedRecordAccountingMatches"],
            "indexedSourceUnits": dict(population_unit_counts),
        },
        "byEvidenceKind": dict(sorted(ledger.kinds.items())),
        "workbooks": [
            {k: v for k, v in b.items() if k != "bodyDocuments"}
            for b in workbook_totals
        ],
        "inputFiles": inputs,
        "outputFiles": files,
        "unavailableSources": issues,
        "ruleCompleteness": "not_established",
        "uniqueLegalRuleCount": None,
        "schemaContract": {
            "originalFields": "All original fields/bodies retained in content nodes, including unknown fields.",
            "programsAndJurisdictions": "Open labels; no allowlist or required program/jurisdiction fields.",
            "layers": "Federal, jurisdiction-specific and cross-program rules retained separately.",
            "overlap": "Identical content shares a content key; distinct source observations remain linked.",
            "review": "Capture is not semantic inspection. Existing review metadata is retained without promotion.",
            "reuse": "Any rules-engine software may consume this portable graph; legal provenance stays source-specific.",
            "references": "Readable repository bodies are included as exact native source files. Undecoded binary or credential-flagged bodies remain explicit pending references; no source is executed.",
            "formats": "Exact original YAML is stored as .yaml; reconstructed parsed JSON payloads as .json; linked graph records as JSONL. SQL/code remains data text. Native workbook cells/formulas remain structured source records.",
        },
        "archiveLocator": "generated-artifacts/portable-rules-corpus.zip",
    }
    rows = "".join(
        '<tr><th scope="row">'
        + html.escape(kind)
        + "</th><td>"
        + format(count, ",")
        + "</td></tr>"
        for kind, count in sorted(ledger.kinds.items())
    )
    population_html = ""
    if population is not None:
        metrics = [
            (
                "Path/format observations, not rules",
                population["counts"].get("path_metadata", 0),
            ),
            (
                "Search-log events, not individual rules",
                population["counts"].get("search_log_event", 0),
            ),
            (
                "QC rule rows: one already captured source collection",
                population["counts"].get("stored_rule_row", 0),
            ),
            (
                "TypeScript object captures, including overlap",
                population["typescript"]["objects"],
            ),
            (
                "Distinct exact TypeScript object bodies",
                population["typescript"]["distinctExactSourceBodies"],
            ),
            (
                "Object captures at previously recorded source locations",
                population["typescript"]["priorLocationMatches"],
            ),
        ]
        population_html = (
            "<h2>Recovered compressed-source accounting</h2><p>"
            "These measures concern saved compressed captures, not the portfolio-wide rule total. "
            "The earlier 638,221-row population reconciles to file/path observations and search logs. "
            "The QC collection is only one source. Complete native captures remain preserved; "
            "matching text, solver fields and source locations are not certified eligibility coverage.</p>"
            "<table><caption>Separate, overlapping populations—do not add as rules</caption>"
            '<thead><tr><th scope="col">Measure</th><th scope="col">Count</th></tr></thead><tbody>'
            + "".join(
                '<tr><th scope="row">'
                + html.escape(label)
                + "</th><td>"
                + format(count, ",")
                + "</td></tr>"
                for label, count in metrics
            )
            + "</tbody></table>"
        )
    (out / "overview.html").write_text(
        '<!doctype html><html lang="en"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        "<title>United States portable rules corpus</title>"
        "<style>body{font:17px/1.6 system-ui;margin:auto;padding:24px;max-width:960px;color:#152b3c}"
        "table{border-collapse:collapse;width:100%}th,td{text-align:left;border-bottom:1px solid #ccd4da;"
        "padding:10px;overflow-wrap:anywhere}code{overflow-wrap:anywhere}aside{padding:16px;background:#fff4d6}"
        "@media(max-width:600px){body{padding:16px;font-size:15px}th,td{padding:7px}}</style>"
        "<main><h1>United States portable rules corpus</h1><p>"
        + html.escape(SCOPE)
        + "</p><aside><strong>This is a source-evidence register, "
        "not a count of unique validated legal rules.</strong> Captured bodies, tests, "
        "source locations and metadata remain distinct. No policy was activated.</aside>"
        "<h2>What is preserved</h2><p>Every original field in the consolidated records, "
        "complete reconstructed source bodies, original source documents, workbook cells, "
        "formulas as text, citations, units and unknown fields. Federal and jurisdiction-specific "
        "layers are not substituted for each other.</p><table><caption>Evidence by representation</caption>"
        '<thead><tr><th scope="col">Representation</th><th scope="col">Occurrences</th></tr></thead><tbody>'
        + rows
        + "</tbody></table>"
        + population_html
        + "<h2>Use with any rules engine</h2><p>Join "
        "<code>evidence.jsonl.contentId</code> to <code>contents.jsonl.id</code>, "
        "and <code>evidence.jsonl.sourceId</code> to <code>sources.jsonl.id</code>. "
        "Keys use the product-neutral <code>urn:us-rules:</code> namespace. "
        "<code>glossary.jsonl</code> carries shared definitions and legacy-key aliases. "
        "<code>body-index.json</code> locates reconstructed source bodies. "
        "Each reconstructed body also has a checksum-named file under <code>source-bodies/</code>: "
        "original YAML as <code>.yaml</code>, parsed JSON payloads as <code>.json</code>. "
        "<code>manifest.json</code> binds input/output checksums and states limitations.</p>"
        "<h2>One recording authority</h2><p><code>portable-corpus-index.json</code> is the entry point. "
        "<code>register-catalog.jsonl</code> binds each prior register to preserved source evidence. "
        "Prior files are evidence, not competing masters; compatibility exports are derived views. "
        "Refreshes retain historical nodes and reuse unchanged keys.</p>"
        "<h2>What remains unresolved</h2><p>This consolidates saved evidence; it does not "
        "certify nationwide completeness, semantic correctness, freshness, legal authority "
        "or installation in any product. Readable repository bodies are included; "
        "undecoded binaries and credential-flagged bodies remain explicit pending references. Source reuse "
        "and third-party provenance remain specific to each original source.</p></main></html>"
    )
    raw_overview = (out / "overview.html").read_bytes()
    files.append(
        {
            "name": "overview.html",
            "sha256": sha(raw_overview),
            "bytes": len(raw_overview),
        }
    )
    overview = dataset_overview(summary, inventory, population)
    (out / "DATASET-OVERVIEW.md").write_text(overview, encoding="utf-8")
    overview_bytes = (out / "DATASET-OVERVIEW.md").read_bytes()
    files.append(
        {
            "name": "DATASET-OVERVIEW.md",
            "sha256": sha(overview_bytes),
            "bytes": len(overview_bytes),
        }
    )
    (out / "body-index.json").write_text(
        json.dumps(workbook_totals, ensure_ascii=False) + "\n"
    )
    (out / "README.txt").write_text(
        SCOPE
        + "\n\nStart at manifest.json. Join evidence.contentId to contents.id "
        "and evidence.sourceId to sources.id. Every JSONL line is one JSON object. "
        "Original bodies are data, never executable instructions. Unknown program, "
        "jurisdiction, units or dates remain unknown. OriginalMetadata preserves prior "
        "identities and review states. Consult glossary.jsonl for common field keys. "
        "body-index.json locates reconstructed workbook bodies. Repository text is included, "
        "source-bodies/ preserves exact YAML and reconstructed JSON in their native capture formats, "
        "while undecoded binary and credential-flagged bodies stay pending. "
        "register-catalog.jsonl demotes former registers to source evidence; "
        "use npm run rules:register:refresh as the sole master refresh command. "
        "Start with DATASET-OVERVIEW.md for full-dataset analysis; "
        "open overview.html for a compact summary. No new source search, "
        "legal validation or policy activation is implied.\n"
    )
    for name in ["body-index.json", "README.txt"]:
        raw = (out / name).read_bytes()
        files.append({"name": name, "sha256": sha(raw), "bytes": len(raw)})
    (out / "manifest.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n"
    )
    archive = safe_path(root, summary["archiveLocator"])
    temporary_archive = archive.with_suffix(".zip.tmp")
    with zipfile.ZipFile(
        temporary_archive,
        "w",
        compression=zipfile.ZIP_DEFLATED,
        compresslevel=6,
    ) as bundle:
        names = {entry["name"] for entry in files} | {
            "manifest.json",
            "body-index.json",
            "README.txt",
        }
        for name in sorted(names):
            bundle.write(out / name, name)
    with zipfile.ZipFile(temporary_archive) as bundle:
        if bundle.testzip() is not None:
            raise ValueError(
                "The portable corpus archive failed CRC verification."
            )
    index = safe_path(root, INDEX)
    temporary_index = index.with_suffix(".json.tmp")
    temporary_index.write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n"
    )
    temporary_archive.replace(archive)
    temporary_index.replace(index)
    (root / "research/rules-inventory/README.md").write_bytes(overview_bytes)
    print(
        json.dumps(
            {
                k: summary[k]
                for k in [
                    "evidenceOccurrences",
                    "distinctContentNodes",
                    "sourceSnapshots",
                    "sharedDefinitions",
                    "byEvidenceKind",
                    "workbooks",
                    "archiveLocator",
                ]
            },
            indent=2,
        )
    )
    return summary


def snapshot_freshness(root, summary):
    """Report checkout drift independently of the saved corpus's validity."""
    changed = []
    missing = []
    projection = safe_path(root, summary["projectionLocator"])
    if not projection.is_file():
        missing.append(summary["projectionLocator"])
    elif (
        projection_hash(json.loads(projection.read_text()))
        != summary["projectionSha256"]
    ):
        changed.append(summary["projectionLocator"])
    for entry in summary["inputFiles"]:
        path = safe_path(root, entry["locator"])
        if not path.is_file():
            missing.append(entry["locator"])
        elif (
            sha(path.read_bytes()) != entry["sha256"]
            or path.stat().st_size != entry["bytes"]
        ):
            changed.append(entry["locator"])
    with zipfile.ZipFile(safe_path(root, summary["archiveLocator"])) as bundle:
        overview = safe_path(root, "research/rules-inventory/README.md")
        if not overview.is_file():
            missing.append("research/rules-inventory/README.md")
        elif overview.read_bytes() != bundle.read("DATASET-OVERVIEW.md"):
            changed.append("research/rules-inventory/README.md")
    return {
        "status": "stale" if changed or missing else "current",
        "changedLocators": sorted(set(changed)),
        "missingLocators": sorted(set(missing)),
        "contentInspectionComplete": None,
        "requiresContentReinspection": None,
    }


def frontier_assessment(summary):
    """Keep byte-equivalence observations out of semantic completion counts."""
    frontier = summary.get("sourceFrontier", {})
    return {
        "basis": "byte_equivalence_only",
        "unmatchedProviderHashes": frontier.get(
            "unmatchedDistinctProviderByteHashes"
        ),
        "additionalRuleCount": None,
        "uninspectedSourceCount": None,
        "contentInspectionComplete": None,
        "requiresProvenanceReconciliation": True,
    }


def check(root=ROOT):
    """Validate saved graph and evidence integrity, independently of checkout drift."""
    summary = json.loads(safe_path(root, INDEX).read_text())
    with zipfile.ZipFile(safe_path(root, summary["archiveLocator"])) as bundle:
        for entry in summary["outputFiles"]:
            raw = bundle.read(entry["name"])
            if sha(raw) != entry["sha256"] or len(raw) != entry["bytes"]:
                raise ValueError("A packaged output differs from the index.")
        if (
            json.loads(bundle.read("manifest.json")) != summary
            or bundle.testzip()
        ):
            raise ValueError("Archive and index disagree.")
        contents = set()
        original_text_hashes = {}
        outputs_by_name = {
            entry["name"]: entry for entry in summary["outputFiles"]
        }
        with bundle.open("contents.jsonl") as stream:
            for line in stream:
                node = json.loads(line)
                digest = sha(canonical(node["value"]).encode())
                if (
                    node["sha256"] != digest
                    or node["id"] != "urn:us-rules:content:" + digest
                    or node["id"] in contents
                ):
                    raise ValueError(
                        "A content node is corrupted or duplicated."
                    )
                contents.add(node["id"])
                value = node["value"]
                if isinstance(value, dict):
                    if isinstance(value.get("originalText"), str):
                        original_text_hashes[node["id"]] = sha(
                            value["originalText"].encode()
                        )
                    if "bodyFile" in value:
                        member = outputs_by_name.get(value["bodyFile"])
                        expected_body_hash = native_body_digest(value)
                        if "originalBody" in value:
                            expected_body_hash = sha(
                                value["originalBody"].encode()
                            )
                        if not member or (
                            expected_body_hash
                            and member["sha256"] != expected_body_hash
                        ):
                            raise ValueError(
                                "A preserved body is missing or differs from its evidence node."
                            )
                        original_text_hashes[node["id"]] = member["sha256"]
        sources = set()
        with bundle.open("sources.jsonl") as stream:
            for line in stream:
                node = json.loads(line)
                expected_source_id = "urn:us-rules:source:" + sha(
                    canonical(
                        {
                            key: node[key]
                            for key in [
                                "locator",
                                "sha256",
                                "repository",
                                "revision",
                            ]
                            if key in node
                        }
                    ).encode()
                )
                if node["id"] != expected_source_id:
                    raise ValueError(
                        "A source snapshot identity does not bind its original metadata."
                    )
                if node["id"] in sources:
                    raise ValueError("A source snapshot is duplicated.")
                sources.add(node["id"])
        evidence = set()
        evidence_nodes = {}
        kinds = collections.Counter()
        with bundle.open("evidence.jsonl") as stream:
            for line in stream:
                node = json.loads(line)
                expected = "urn:us-rules:evidence:" + sha(
                    canonical(
                        [
                            node["sourceId"],
                            node["sourcePointer"],
                            node["kind"],
                            node["contentId"],
                        ]
                    ).encode()
                )
                if (
                    node["id"] != expected
                    or node["id"] in evidence
                    or node["sourceId"] not in sources
                    or node["contentId"] not in contents
                    or node["runtimeActivation"] is not False
                ):
                    raise ValueError(
                        "An evidence link is broken, duplicated or improperly activated."
                    )
                evidence.add(node["id"])
                if node["kind"] in [
                    "original_register_or_source",
                    "source_register_pending",
                ]:
                    evidence_nodes[node["id"]] = node
                kinds[node["kind"]] += 1
        if (
            len(contents) != summary["distinctContentNodes"]
            or len(sources) != summary["sourceSnapshots"]
            or len(evidence) != summary["evidenceOccurrences"]
            or dict(kinds) != summary["byEvidenceKind"]
        ):
            raise ValueError("The manifest totals differ from the full graph.")
        catalog = [
            json.loads(line)
            for line in bundle.read("register-catalog.jsonl").splitlines()
        ]
        if (
            len(catalog)
            != summary["registerConsolidation"]["sourceRegisterDocuments"]
        ):
            raise ValueError(
                "The source-register consolidation catalog is incomplete."
            )
        for entry in catalog:
            if (
                entry["evidenceId"] not in evidence_nodes
                or entry["operationalRole"]
                != "immutable_source_evidence_not_an_independent_master"
                or entry["authoritativeEntryPoint"] != INDEX
            ):
                raise ValueError(
                    "A former register is missing its common-master binding."
                )
            node = evidence_nodes[entry["evidenceId"]]
            if (
                entry.get("originalBytesEmbedded", True)
                and original_text_hashes.get(node["contentId"])
                != entry["sha256"]
            ):
                raise ValueError(
                    "A former register was not preserved byte-for-byte."
                )
            if (
                not entry.get("originalBytesEmbedded", True)
                and node["kind"] != "source_register_pending"
            ):
                raise ValueError(
                    "A withheld register body is not marked pending."
                )
    result = {
        "schemaVersion": 1,
        "evidenceIntegrity": "passed",
        "graphConsistency": "passed",
        "contentInspectionComplete": None,
        "nationwideCoverageComplete": None,
        "snapshotFreshness": "not_checked",
        "backupRestoration": "not_checked",
        "sourceFrontierAssessment": frontier_assessment(summary),
    }
    print(json.dumps(result, indent=2))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--check-freshness", action="store_true")
    args = parser.parse_args()
    # One writer at a time; readers continue using the last verified archive.
    lock = safe_path(ROOT, "generated-artifacts/portable-rules-corpus.lock")
    lock.parent.mkdir(parents=True, exist_ok=True)
    with lock.open("a") as handle:
        fcntl.flock(
            handle,
            fcntl.LOCK_SH
            if args.check or args.check_freshness
            else fcntl.LOCK_EX,
        )
        if args.check_freshness:
            summary = json.loads(safe_path(ROOT, INDEX).read_text())
            result = snapshot_freshness(ROOT, summary)
            print(json.dumps(result, indent=2))
            raise SystemExit(0 if result["status"] == "current" else 1)
        check() if args.check else build()
