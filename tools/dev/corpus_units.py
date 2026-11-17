# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Adds whole-body structural code/data extraction to the existing shared corpus.
# @module tools/dev/corpus_units
# @remarks
# Data handled: original source bodies, static syntax units and exact parent provenance.
# Access: local files and trusted parsers only; never executes captured code or SQL.

"""Index all preserved bodies without treating syntax units as verified legal rules."""

import ast
import base64
import collections
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess


def python_units(raw):
    """Python AST columns are UTF-8 byte offsets, not Unicode character offsets."""
    try:
        text = raw.decode("utf-8")
        tree = ast.parse(text)
    except (UnicodeDecodeError, SyntaxError, ValueError) as error:
        return {
            "state": "python_syntax_unresolved",
            "units": [],
            "diagnostics": [{"kind": type(error).__name__}],
        }
    offsets = [0]
    for line in raw.splitlines(keepends=True):
        offsets.append(offsets[-1] + len(line))
    kinds = {
        ast.FunctionDef: "python_function",
        ast.AsyncFunctionDef: "python_async_function",
        ast.ClassDef: "python_class",
        ast.Assign: "python_assignment",
        ast.AnnAssign: "python_annotated_assignment",
        ast.Import: "python_import",
        ast.ImportFrom: "python_import",
        ast.Lambda: "python_lambda",
    }
    units = []
    for node in ast.walk(tree):
        if type(node) not in kinds:
            continue
        start = offsets[node.lineno - 1] + node.col_offset
        end = offsets[node.end_lineno - 1] + node.end_col_offset
        body = raw[start:end]
        units.append(
            {
                "syntax": kinds[type(node)],
                "name": getattr(node, "name", None),
                "startByte": start,
                "endByte": end,
                "firstLine": node.lineno,
                "lastLine": node.end_lineno,
                "sourceText": body.decode("utf-8"),
                "sourceTextSha256": hashlib.sha256(body).hexdigest(),
            }
        )
    return {
        "state": "complete_python_syntax_traversal_not_semantic_review",
        "visitedNodes": sum(1 for _ in ast.walk(tree)),
        "units": units,
    }


def index_units(ledger, root, population, bind, sha):
    """Reuse hash-keyed extraction caches and attach units to every native parent."""
    out = ledger.directory
    ledger.contents.flush()
    ledger.evidence.flush()
    body_contents = {}
    prior_texts = collections.defaultdict(list)
    for line in (out / "contents.jsonl").open(encoding="utf-8"):
        content = json.loads(line)
        value = content["value"]
        if isinstance(value, dict):
            if isinstance(value.get("bodyFile"), str):
                body_contents[content["id"]] = value["bodyFile"]
            if isinstance(value.get("sourceText"), str):
                prior_texts[sha(value["sourceText"].encode())].append(
                    content["id"]
                )
    parents = collections.defaultdict(list)
    prior_content_ids = set()
    for line in (out / "evidence.jsonl").open(encoding="utf-8"):
        evidence = json.loads(line)
        if evidence["kind"] != "reusable_source_unit":
            prior_content_ids.add(evidence["contentId"])
        name = body_contents.get(evidence["contentId"])
        if name:
            parents[name].append(
                {
                    "evidenceId": evidence["id"],
                    "sourceId": evidence["sourceId"],
                    "sourcePointer": evidence["sourcePointer"],
                }
            )
    prior_texts = {
        key: [value for value in values if value in prior_content_ids]
        for key, values in prior_texts.items()
    }
    prior_captures = {
        d["nativeBody"]: {
            "sha256": d["sha256"],
            "classes": d.get("classes"),
            "arrayRecords": d.get("arrayRecords"),
            "tableRecordCounts": d.get("tableRecordCounts"),
        }
        for d in (population or {}).get("datasets", [])
    }
    descriptors = []
    for name, entry in sorted(ledger.body_files.items()):
        descriptor = dict(entry)
        if name in prior_captures:
            if prior_captures[name]["sha256"] != entry["sha256"]:
                raise ValueError(
                    "Prior extraction refers to changed native bytes."
                )
            descriptor["priorCapture"] = prior_captures[name]
        descriptors.append(descriptor)
    _, analyzer_raw, _ = bind("tools/dev/extract_corpus_units.mjs")
    bind("tools/dev/corpus_units.py")
    analyzer_hash = sha(analyzer_raw)
    spec = importlib.util.spec_from_file_location(
        "unit_formats", root / "tools/dev/corpus_formats.py"
    )
    format_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(format_module)
    manifest = out / "unit-extraction-input.json"
    manifest.write_text(json.dumps(descriptors), encoding="utf-8")
    results = out / "unit-extraction-results.jsonl"
    subprocess.run(
        [
            "node",
            str(root / "tools/dev/extract_corpus_units.mjs"),
            str(manifest),
            str(out),
            str(root / "generated-artifacts/corpus-unit-cache"),
            str(results),
        ],
        check=True,
    )
    expected = {d["name"]: d for d in descriptors}
    seen = set()
    states, syntaxes = collections.Counter(), collections.Counter()
    matched_prior = 0
    cache_reused = 0
    audit_path = out / "unit-extraction-audit.jsonl"
    with audit_path.open("w", encoding="utf-8") as audit:
        for line in results.open(encoding="utf-8"):
            result = json.loads(line)
            descriptor = result.pop("body")
            name = descriptor["name"]
            if name in seen or descriptor != expected.get(name):
                raise ValueError(
                    "Unit extraction omitted, duplicated or changed a source descriptor."
                )
            if result["analyzerSha256"] != analyzer_hash:
                raise ValueError(
                    "Unit extraction analyzer changed during the run."
                )
            seen.add(name)
            raw = (out / name).read_bytes()
            if (
                sha(raw) != descriptor["sha256"]
                or len(raw) != descriptor["bytes"]
            ):
                raise ValueError(
                    "A native source body changed during extraction."
                )
            if Path(name).suffix == ".py":
                # Small Python population uses the standard library, never exec/eval.
                result.update(python_units(raw))
            if (
                not result["units"]
                and result["state"] != "existing_capture_accounting_reused"
            ):
                diagnostics = result.get("diagnostics")
                previous_state = result["state"]
                result.update(
                    format_module.read_data_body(raw, Path(name).suffix, sha)
                )
                result["syntaxProcessingState"] = previous_state
                if diagnostics:
                    result["diagnostics"] = diagnostics
            states[result["state"]] += 1
            cache_reused += int(result["reused"])
            units = result.pop("units")
            for unit in units:
                start, end = unit["startByte"], unit["endByte"]
                if not (
                    isinstance(start, int)
                    and isinstance(end, int)
                    and 0 <= start <= end <= len(raw)
                ):
                    raise ValueError("Source-unit byte bounds are invalid.")
                exact = raw[start:end]
                if sha(exact) != unit["sourceTextSha256"]:
                    raise ValueError(
                        "Source-unit checksum is not its exact parent byte range."
                    )
                if (
                    "sourceText" in unit
                    and unit["sourceText"].encode() != exact
                ):
                    raise ValueError(
                        "A source-unit text was transformed or truncated."
                    )
                if (
                    unit["syntax"] == "json_document"
                    and json.loads(exact) != unit["value"]
                ):
                    raise ValueError(
                        "A structured source unit differs from its parent."
                    )
                if (
                    unit["syntax"] == "binary_payload"
                    and base64.b64decode(unit["value"]["data"], validate=True)
                    != exact
                ):
                    raise ValueError(
                        "A binary source unit differs from its parent bytes."
                    )
                prior = prior_texts.get(unit["sourceTextSha256"], [])
                matched_prior += bool(prior)
                syntaxes[unit["syntax"]] += 1
                body = {
                    k: v
                    for k, v in unit.items()
                    if k
                    not in [
                        "startByte",
                        "endByte",
                        "firstLine",
                        "lastLine",
                        "pointer",
                    ]
                }
                ledger.add(
                    "reusable_source_unit",
                    {
                        "locator": name,
                        "sha256": descriptor["sha256"],
                    },
                    f"syntax/{start}:{end}/{unit['syntax']}",
                    body,
                    {
                        "parentNativeBody": name,
                        "parentSha256": descriptor["sha256"],
                        "sourceByteRange": [start, end],
                        "sourceLines": [
                            unit.get("firstLine"),
                            unit.get("lastLine"),
                        ],
                        "structuralPointer": unit.get("pointer"),
                        "parentEvidence": parents.get(name, []),
                        "priorExactTextContentIds": prior,
                        "method": result["state"],
                        "runtimeActivation": False,
                        "interpretation": "Reusable source unit, not a unique or validated legal rule.",
                    },
                )
            audit.write(
                json.dumps(
                    {
                        **result,
                        "body": descriptor,
                        "unitOccurrences": len(units),
                        "parentEvidence": parents.get(name, []),
                    },
                    ensure_ascii=False,
                    sort_keys=True,
                )
                + "\n"
            )
    if seen != set(expected):
        raise ValueError(
            "Not every native body has an explicit extraction disposition."
        )
    return {
        "bodyFilesAccounted": len(seen),
        "byState": dict(sorted(states.items())),
        "unitOccurrences": sum(syntaxes.values()),
        "bySyntax": dict(sorted(syntaxes.items())),
        "unitOccurrencesWithPriorExactText": matched_prior,
        "unchangedBodyCachesReused": cache_reused,
        "auditLocator": "unit-extraction-audit.jsonl",
        "inspection": "Complete structural processing where supported, not full semantic/legal inspection.",
        "ruleCount": None,
        "runtimeActivation": False,
    }
