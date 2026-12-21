# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Safely reads saved archive members and PDF page text into the shared evidence graph.
# @module tools/dev/corpus_formats
# @remarks
# Data handled: captured source archives/documents and hash-bound derived text.
# Access: local files and a fixed PDF parser; no source code or macros are executed.

"""Preserve nested source bodies and explicit limits without scope-by-filename rules."""

import collections
import base64
import bz2
import csv
import gzip
import html.parser
import io
import json
import lzma
import math
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import tarfile
import tomllib
import xml.etree.ElementTree as ET
import defusedxml.ElementTree as DefusedET
import zipfile

MEMBER_LIMIT = 64 * 1024 * 1024
ARCHIVE_LIMIT = 512 * 1024 * 1024
MEMBER_COUNT_LIMIT = 100000


def read_data_body(raw, suffix, sha):
    """Retain all content and add native structured readers; never a title-based exclusion."""
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        return {
            "state": "complete_binary_byte_capture_interpretation_separate",
            "units": [
                {
                    "syntax": "binary_payload",
                    "startByte": 0,
                    "endByte": len(raw),
                    "sourceTextSha256": sha(raw),
                    "value": {
                        "encoding": "base64",
                        "data": base64.b64encode(raw).decode(),
                    },
                }
            ],
        }
    unit = {
        "syntax": "text_document",
        "startByte": 0,
        "endByte": len(raw),
        "sourceText": text,
        "sourceTextSha256": sha(raw),
    }
    result = {
        "state": "complete_text_capture_interpretation_separate",
        "units": [unit],
    }
    try:
        if suffix in [".csv", ".tsv"]:
            # Arrays preserve duplicate/empty headers and every original cell.
            unit["syntax"] = "delimited_table_document"
            unit["parsedStructure"] = list(
                csv.reader(
                    io.StringIO(text, newline=""),
                    delimiter="\t" if suffix == ".tsv" else ",",
                    strict=True,
                )
            )
            result["state"] = (
                "complete_delimited_table_parse_not_semantic_review"
            )
        elif suffix == ".toml":

            def portable(value):
                if isinstance(value, dict):
                    return {k: portable(v) for k, v in value.items()}
                if isinstance(value, list):
                    return [portable(v) for v in value]
                if isinstance(value, float) and not math.isfinite(value):
                    return {"tomlNonFiniteFloat": str(value)}
                if hasattr(value, "isoformat"):
                    return {
                        "tomlDateTimeType": type(value).__name__,
                        "iso": value.isoformat(),
                    }
                return value

            unit["syntax"] = "toml_document"
            unit["parsedStructure"] = portable(tomllib.loads(text))
            result["state"] = "complete_toml_parse_not_semantic_review"
        elif suffix in [".xml", ".xsd", ".svg"]:

            def node(element):
                return {
                    "tag": element.tag,
                    "attributes": dict(element.attrib),
                    "text": element.text,
                    "tail": element.tail,
                    "children": [node(child) for child in element],
                }

            unit["syntax"] = "xml_document"
            unit["parsedStructure"] = node(DefusedET.fromstring(text))
            result["state"] = "complete_xml_parse_not_semantic_review"
        elif suffix in [".html", ".htm"]:

            class Reader(html.parser.HTMLParser):
                def __init__(self):
                    super().__init__(convert_charrefs=False)
                    self.events = []

                def handle_starttag(self, tag, attrs):
                    self.events.append(
                        {"kind": "start", "tag": tag, "attributes": attrs}
                    )

                def handle_endtag(self, tag):
                    self.events.append({"kind": "end", "tag": tag})

                def handle_data(self, data):
                    self.events.append({"kind": "text", "text": data})

                def handle_comment(self, data):
                    self.events.append({"kind": "comment", "text": data})

                def handle_entityref(self, name):
                    self.events.append({"kind": "entity", "name": name})

                def handle_charref(self, name):
                    self.events.append(
                        {"kind": "character_reference", "name": name}
                    )

            reader = Reader()
            reader.feed(text)
            reader.close()
            unit["syntax"] = "html_document"
            unit["parsedStructure"] = reader.events
            result["state"] = "complete_html_parse_not_semantic_review"
        elif suffix == ".jsonl":
            unit["syntax"] = "json_lines_document"
            unit["parsedStructure"] = [
                json.loads(line) for line in text.splitlines() if line.strip()
            ]
            result["state"] = "complete_json_lines_parse_not_semantic_review"
        elif suffix == ".smt2":
            # No solver is invoked; a complete source is retained even for malformed input.
            start = None
            depth = 0
            quoted = None
            comment = False
            forms = []
            index = 0
            while index < len(text):
                char = text[index]
                if comment:
                    if char == "\n":
                        comment = False
                elif quoted:
                    if char == quoted:
                        if (
                            quoted == '"'
                            and index + 1 < len(text)
                            and text[index + 1] == '"'
                        ):
                            index += 1
                        else:
                            quoted = None
                elif char == ";":
                    comment = True
                elif char in ['"', "|"]:
                    quoted = char
                elif char == "(":
                    if depth == 0:
                        start = index
                    depth += 1
                elif char == ")":
                    depth -= 1
                    if depth < 0:
                        raise ValueError("Unbalanced SMT-LIB form")
                    if depth == 0:
                        forms.append(text[start : index + 1])
                elif depth == 0 and not char.isspace():
                    raise ValueError("Unexpected SMT-LIB top-level token")
                index += 1
            if depth or quoted:
                raise ValueError("Unterminated SMT-LIB form")
            unit["syntax"] = "smtlib_document"
            unit["parsedStructure"] = {"activeTopLevelForms": forms}
            result["state"] = "complete_smtlib_form_read_not_solver_validation"
    except (ValueError, csv.Error, ET.ParseError, RecursionError) as error:
        # Keep exact full source, not parser-recovered partial objects.
        result["state"] = (
            "complete_text_capture_structural_diagnostics_retained"
        )
        result["diagnostics"] = [{"kind": type(error).__name__}]
    return result


def archive_members(raw):
    """Yield archive metadata and full member bytes, never extracting archive paths."""
    compressed = raw.startswith((b"\x1f\x8b", b"BZh", b"\xfd7zXZ\x00"))
    if compressed:
        opener = (
            gzip.open
            if raw.startswith(b"\x1f\x8b")
            else bz2.BZ2File
            if raw.startswith(b"BZh")
            else lzma.LZMAFile
        )
        with opener(io.BytesIO(raw), "rb") as stream:
            raw = stream.read(ARCHIVE_LIMIT + 1)
        if len(raw) > ARCHIVE_LIMIT:
            yield {"state": "archive_expansion_limit_pending"}, None
            return
    stream = io.BytesIO(raw)
    is_zip = zipfile.is_zipfile(stream)
    stream.seek(0)
    try:
        archive = (
            zipfile.ZipFile(stream)
            if is_zip
            else tarfile.open(fileobj=stream, mode="r:")
        )
    except (tarfile.TarError, zipfile.BadZipFile):
        if compressed:
            if len(raw) <= MEMBER_LIMIT:
                yield (
                    {
                        "member": "expanded-payload",
                        "state": "complete_member_bytes",
                        "bytes": len(raw),
                    },
                    raw,
                )
            else:
                yield {"state": "member_size_limit_pending"}, None
        else:
            yield {"state": "container_reader_pending"}, None
        return
    with archive:
        entries = archive.infolist() if is_zip else archive.getmembers()
        total = 0
        for index, entry in enumerate(entries):
            if index >= MEMBER_COUNT_LIMIT:
                yield {"state": "member_count_limit_pending"}, None
                break
            name = entry.filename if is_zip else entry.name
            size = entry.file_size if is_zip else entry.size
            path = PurePosixPath(name)
            metadata = {
                "member": name,
                "entryIndex": index,
                "declaredBytes": size,
            }
            if path.is_absolute() or ".." in path.parts or "\\" in name:
                # Names are metadata only; all stored bodies use a content hash.
                metadata["originalPathUnsafeForExtraction"] = True
            directory = entry.is_dir() if is_zip else entry.isdir()
            if directory:
                yield {**metadata, "state": "directory_metadata"}, None
                continue
            symlink = (
                ((entry.external_attr >> 16) & 0o170000) == 0o120000
                if is_zip
                else not entry.isfile()
            )
            if symlink:
                if size > MEMBER_LIMIT or total + size > ARCHIVE_LIMIT:
                    yield (
                        {**metadata, "state": "member_size_limit_pending"},
                        None,
                    )
                    continue
                if not is_zip and (entry.issym() or entry.islnk()):
                    total += len(entry.linkname.encode())
                    yield (
                        {
                            **metadata,
                            "state": "link_reference_captured_without_following",
                            "linkTarget": entry.linkname,
                        },
                        entry.linkname.encode(),
                    )
                elif (
                    is_zip
                    and ((entry.external_attr >> 16) & 0o170000) == 0o120000
                ):
                    with archive.open(entry) as member:
                        data = member.read(MEMBER_LIMIT + 1)
                    if len(data) > MEMBER_LIMIT:
                        yield (
                            {**metadata, "state": "member_size_limit_pending"},
                            None,
                        )
                    else:
                        total += len(data)
                        yield (
                            {
                                **metadata,
                                "state": "link_reference_captured_without_following",
                            },
                            data,
                        )
                else:
                    yield (
                        {
                            **metadata,
                            "state": "special_entry_metadata_retained",
                            "entryType": repr(entry.type),
                        },
                        None,
                    )
                continue
            if size > MEMBER_LIMIT or total + size > ARCHIVE_LIMIT:
                yield {**metadata, "state": "member_size_limit_pending"}, None
                continue
            try:
                member = (
                    archive.open(entry)
                    if is_zip
                    else archive.extractfile(entry)
                )
                with member:
                    data = member.read(MEMBER_LIMIT + 1)
            except (
                RuntimeError,
                OSError,
                zipfile.BadZipFile,
                tarfile.TarError,
            ):
                yield {**metadata, "state": "unreadable_member_pending"}, None
                continue
            total += len(data)
            if len(data) != size or len(data) > MEMBER_LIMIT:
                yield (
                    {**metadata, "state": "member_length_mismatch_pending"},
                    None,
                )
                continue
            yield {**metadata, "state": "complete_member_bytes"}, data


def scan_container(raw, decoder):
    """Recursively gate raw container export without extracting or executing it."""
    budget = {"bytes": 0, "members": 0}
    kinds = set()

    def visit(body, depth):
        if depth > 8:
            return False
        if any(pattern.search(body) for _, pattern in decoder.PATTERNS):
            return False
        kind = decoder.container_kind(body)
        if not kind:
            return True
        kinds.add(kind)
        if kind not in {"zip", "gzip", "bzip2", "xz", "tar"}:
            return False
        observed = False
        try:
            for metadata, child in archive_members(body):
                observed = True
                if metadata["state"] == "directory_metadata":
                    continue
                budget["members"] += 1
                if budget["members"] > MEMBER_COUNT_LIMIT:
                    return False
                if child is None:
                    return False
                budget["bytes"] += len(child)
                if budget["bytes"] > ARCHIVE_LIMIT:
                    return False
                if not visit(
                    json.dumps(metadata).encode(), depth + 1
                ) or not visit(child, depth + 1):
                    return False
        except (
            OSError,
            EOFError,
            ValueError,
            zipfile.BadZipFile,
            tarfile.TarError,
        ):
            return False
        return observed

    permitted = visit(raw, 0)
    return {
        "rawExportPermitted": permitted,
        "containerKinds": sorted(kinds),
        "inspectedMembers": budget["members"],
        "expandedBytes": budget["bytes"],
        "scope": "Credential/format gate only; not semantic or policy validation.",
    }


def expand_saved_archives(ledger, _root, repository_audit, bind, sha, decoder):
    """Read previously pending containers; reuse existing native identities."""
    counts = collections.Counter()
    seen = set()
    parents = []
    by_hash = {
        entry["sha256"]: name for name, entry in ledger.body_files.items()
    }
    for source in repository_audit["pendingBodies"]:
        if source["state"] not in [
            "archive_container_pending",
            "undecoded_binary_reference",
            "withheld_possible_credentials",
        ]:
            continue
        _, raw, _ = bind(source["locator"])
        if sha(raw) != source["sha256"]:
            raise ValueError("A saved archive parent changed.")
        # Recognize formats by bytes, not title or alleged program.
        is_archive = decoder.container_kind(raw) is not None
        if not is_archive:
            continue
        if source["sha256"] in seen:
            # Same parent byte payload can have different repository provenance.
            counts["repeatedParentByteIdentity"] += 1
        seen.add(source["sha256"])
        member_states = collections.Counter()
        for metadata, body in archive_members(raw):

            def safe_metadata(value):
                if isinstance(value, str):
                    return decoder.redact_source_credentials(value.encode())[
                        0
                    ].decode()
                if isinstance(value, dict):
                    return {
                        key: safe_metadata(child)
                        for key, child in value.items()
                    }
                if isinstance(value, list):
                    return [safe_metadata(child) for child in value]
                return value

            cleaned = safe_metadata(metadata)
            if cleaned != metadata:
                cleaned["credentialMetadataRedacted"] = True
            metadata = cleaned
            if body is not None:
                nested_kind = decoder.container_kind(body)
                if nested_kind:
                    # Never preserve an opaque nested container as a binary payload.
                    # It must receive its own bounded member inspection first.
                    decoded, state = (
                        None,
                        {
                            "state": "nested_container_pending_member_inspection",
                            "format": nested_kind,
                        },
                    )
                else:
                    decoded, state = decoder.decode_saved_body(
                        body, decoder.PATTERNS
                    )
                if (
                    decoded is None
                    and state["state"] == "withheld_possible_credentials"
                ):
                    expanded = (
                        gzip.decompress(body)
                        if state.get("compression") == "gzip"
                        else body
                    )
                    decoded, spans = decoder.redact_source_credentials(expanded)
                    state = {
                        **state,
                        "state": "credential_redacted_member_body_preserved",
                        "transformation": "credential_redaction",
                        "redactions": spans,
                        "originalByteSha256": sha(body),
                        "bodyByteSha256": sha(decoded),
                    }
                elif (
                    decoded is None
                    and state["state"] == "undecoded_binary_reference"
                    and not zipfile.is_zipfile(io.BytesIO(body))
                ):
                    decoded = body
                    state = {
                        **state,
                        "state": "native_binary_member_body_preserved",
                    }
                if decoded is None:
                    metadata = {**metadata, **state, "memberSha256": sha(body)}
                else:
                    digest = sha(decoded)
                    suffix = (
                        PurePosixPath(metadata["member"])
                        .suffix.lower()
                        .lstrip(".")
                    )
                    if not suffix.isalnum() or len(suffix) > 8:
                        suffix = "txt"
                    name = by_hash.get(
                        digest, f"source-bodies/{digest}.{suffix}"
                    )
                    if digest in by_hash:
                        counts["existingNativeBodiesReused"] += 1
                    path = ledger.directory / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(decoded)
                    ledger.body_files[name] = {
                        "name": name,
                        "sha256": digest,
                        "bytes": len(decoded),
                        "mediaType": "source_text",
                    }
                    by_hash[digest] = name
                    metadata = {
                        **metadata,
                        "state": "native_member_body_preserved",
                        "bodyFile": name,
                        "memberSha256": sha(body),
                        "nativeSha256": digest,
                        **state,
                    }
            member_states[metadata["state"]] += 1
            counts[metadata["state"]] += 1
            ledger.add(
                "archive_member_capture",
                source,
                "archive/" + str(metadata.get("entryIndex", "limit")),
                metadata,
                {
                    "archiveSourcePath": source["sourcePath"],
                    "runtimeActivation": False,
                    "inspection": "Member bytes decoded, not semantically reviewed.",
                },
            )
        parents.append(
            {
                "locator": source["locator"],
                "sha256": source["sha256"],
                "sourcePath": source["sourcePath"],
                "memberStates": dict(member_states),
            }
        )
    return {
        "parents": parents,
        "counts": dict(counts),
        "scope": "Nested container contents, not additional unique legal rules.",
    }


def capture_pdf_text(ledger, root, sha, patterns):
    """Read every captured PDF page's text; graphics/scan review remains explicit."""
    parser = shutil.which("pdftotext")
    counts = collections.Counter()
    if not parser:
        return {"state": "pdf_parser_unavailable", "counts": {}}
    parser_hash = sha(Path(parser).resolve().read_bytes())
    cache = root / "generated-artifacts/pdf-text-cache"
    cache.mkdir(parents=True, exist_ok=True)
    for name, descriptor in sorted(ledger.body_files.items()):
        path = ledger.directory / name
        with path.open("rb") as stream:
            if stream.read(5) != b"%PDF-":
                continue
        raw = path.read_bytes()
        if sha(raw) != descriptor["sha256"]:
            raise ValueError("A captured PDF changed.")
        key = sha((descriptor["sha256"] + parser_hash).encode())
        cache_path = cache / (key + ".json")
        if cache_path.exists():
            cached = json.loads(cache_path.read_text())
            result = cached["result"]
            if (
                cached["bodySha256"] != descriptor["sha256"]
                or cached["parserSha256"] != parser_hash
                or cached["resultSha256"]
                != sha(json.dumps(result, sort_keys=True).encode())
            ):
                raise ValueError("PDF text cache identity no longer matches.")
        else:
            try:
                process = subprocess.run(
                    [parser, "-layout", str(path), "-"],
                    capture_output=True,
                    timeout=60,
                )
                if process.returncode:
                    result = {
                        "state": "pdf_text_parser_failed_pending",
                        "pages": [],
                    }
                else:
                    text = process.stdout.decode("utf-8")
                    if any(
                        pattern.search(text.encode()) for _, pattern in patterns
                    ):
                        result = {
                            "state": "pdf_extracted_text_withheld_possible_credentials",
                            "pages": [],
                        }
                    else:
                        pages = text.split("\f")
                        if pages and not pages[-1].strip():
                            pages.pop()
                        result = {
                            "state": "pdf_text_captured_visual_review_pending",
                            "pages": pages,
                        }
            except (subprocess.TimeoutExpired, UnicodeDecodeError):
                result = {
                    "state": "pdf_text_parser_failed_pending",
                    "pages": [],
                }
            cache_path.write_text(
                json.dumps(
                    {
                        "bodySha256": descriptor["sha256"],
                        "parserSha256": parser_hash,
                        "resultSha256": sha(
                            json.dumps(result, sort_keys=True).encode()
                        ),
                        "result": result,
                    },
                    ensure_ascii=False,
                )
                + "\n"
            )
        if any(
            pattern.search(text.encode())
            for text in result["pages"]
            for _, pattern in patterns
        ):
            raise ValueError(
                "A PDF text cache contains credential-flagged content."
            )
        counts[result["state"]] += 1
        source = {"locator": name, "sha256": descriptor["sha256"]}
        ledger.add(
            "document_text_extraction",
            source,
            "pdf",
            {
                "state": result["state"],
                "pages": len(result["pages"]),
                "parserBinarySha256": parser_hash,
                "originalBodyFile": name,
                "visualInspection": "not_established",
            },
        )
        for index, text in enumerate(result["pages"], 1):
            counts["pageTextOccurrences"] += 1
            if not text.strip():
                counts["emptyPageTextVisualInspectionPending"] += 1
            ledger.add(
                "document_page_text",
                source,
                "pdf/page/" + str(index),
                {
                    "text": text,
                },
                {
                    "page": index,
                    "parentNativeBody": name,
                    "runtimeActivation": False,
                    "inspection": "Derived page text only; diagrams, graphics and OCR not certified.",
                },
            )
    return {
        "state": "all_preserved_pdf_signatures_checked",
        "counts": dict(counts),
    }
