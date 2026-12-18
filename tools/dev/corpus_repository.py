# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Imports saved repository text without selecting by program, title or extension.
# @module tools/dev/corpus_repository
# @remarks
# Data handled: saved code/policy text; matched credential spans are removed from derived views.
# Access: local read-only captures; no code, macros, SQL or source expressions executed.

"""Hash-bind every captured file and preserve readable bodies in the common corpus."""

import collections
import gzip
import hashlib
import io
import json
import re
import zlib
import zipfile

MAX_EXPANDED_BYTES = 512 * 1024 * 1024


def container_kind(raw):
    """Identify containers by bytes, including ZIPs renamed as ordinary files."""
    if raw.startswith(
        (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
    ) or zipfile.is_zipfile(io.BytesIO(raw)):
        return "zip"
    for signature, kind in [
        (b"\x1f\x8b", "gzip"),
        (b"BZh", "bzip2"),
        (b"\xfd7zXZ\x00", "xz"),
        (b"\x28\xb5\x2f\xfd", "zstd"),
        (b"7z\xbc\xaf\x27\x1c", "7z"),
        (b"Rar!\x1a\x07", "rar"),
        (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "ole"),
        (b"SQLite format 3\x00", "sqlite"),
    ]:
        if raw.startswith(signature):
            return kind
    if len(raw) > 262 and raw[257:262] == b"ustar":
        return "tar"
    return None


def decode_saved_body(raw, patterns, limit=MAX_EXPANDED_BYTES):
    """Decode saved gzip/text without executing sources or silently truncating them."""
    compression = {}
    if raw.startswith(b"\x1f\x8b"):
        try:
            with gzip.GzipFile(fileobj=io.BytesIO(raw)) as stream:
                expanded = stream.read(limit + 1)
        except (EOFError, OSError, zlib.error):
            return None, {"state": "invalid_compressed_source_pending"}
        if len(expanded) > limit:
            return None, {
                "state": "expanded_size_limit_pending",
                "limitBytes": limit,
            }
        compression = {
            "compression": "gzip",
            "compressedByteSha256": hashlib.sha256(raw).hexdigest(),
            "expandedByteSha256": hashlib.sha256(expanded).hexdigest(),
            "expandedBytes": len(expanded),
        }
        raw = expanded
    hits = [label for label, pattern in patterns if pattern.search(raw)]
    if hits:
        return None, {
            **compression,
            "state": "withheld_possible_credentials",
            "patternKinds": hits,
        }
    kind = container_kind(raw)
    if kind:
        return None, {
            **compression,
            "state": "archive_container_pending",
            "format": kind,
        }
    try:
        raw.decode("utf-8")
    except UnicodeDecodeError:
        return None, {
            **compression,
            "state": "undecoded_binary_reference",
            "format": None,
        }
    # TAR headers can be UTF-8-decodable; never mislabel the container as plain text.
    if len(raw) > 262 and raw[257:262] == b"ustar":
        return None, {
            **compression,
            "state": "archive_container_pending",
            "format": "application/x-tar",
        }
    return raw, compression


PATTERNS = [
    (
        "private_key",
        re.compile(
            rb"-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----"
        ),
    ),
    ("cloud_access_key", re.compile(rb"\bAKIA[0-9A-Z]{16}\b")),
    (
        "api_token",
        re.compile(rb"\b(?:ghp|gho|ghs|sk|xox[abp])[-_][A-Za-z0-9_-]{20,}\b"),
    ),
    (
        "credential_connection_string",
        re.compile(
            rb"\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis)://[^:\s/]+:[^@\s]{3,}@"
        ),
    ),
    (
        "credential_assignment",
        re.compile(
            rb"""\b(?:password|passwd|secret|api[_-]?key|token|private[_-]?key)\b["']?\s*[:=]\s*["'][A-Za-z0-9+/=_-]{16,}["']""",
            re.I,
        ),
    ),
]


def redact_source_credentials(raw):
    """Retain surrounding source logic while never exporting matched credential bytes."""
    ranges = []
    for label, pattern in PATTERNS:
        for match in pattern.finditer(raw):
            start = match.start()
            end = match.end()
            if label == "private_key":
                closing = re.search(
                    rb"-----END (?:[A-Z ]+)?PRIVATE KEY-----", raw[end:]
                )
                end = end + closing.end() if closing else len(raw)
            elif label == "credential_assignment":
                literal = re.search(
                    rb"""(["'])[A-Za-z0-9+/=_-]{16,}\1$""", match.group()
                )
                if literal:
                    start = match.start() + literal.start() + 1
                    end = match.start() + literal.end() - 1
            elif label == "credential_connection_string":
                credentials = re.search(
                    rb"(?<=://)[^:\s/@]+:[^@\s/]+(?=@)", match.group()
                )
                if credentials:
                    start = match.start() + credentials.start()
                    end = match.start() + credentials.end()
            ranges.append((start, end, label))
    if not ranges:
        return raw, []
    merged = []
    for start, end, label in sorted(ranges):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(end, merged[-1][1])
            merged[-1][2].add(label)
        else:
            merged.append([start, end, {label}])
    pieces = []
    cursor = 0
    for start, end, _ in merged:
        pieces.extend([raw[cursor:start], b"__REDACTED__"])
        cursor = end
    pieces.append(raw[cursor:])
    redacted = b"".join(pieces)
    if any(pattern.search(redacted) for _, pattern in PATTERNS):
        raise ValueError("Credential redaction did not pass the source gate.")
    return redacted, [
        {"startByte": start, "endByte": end, "patternKinds": sorted(labels)}
        for start, end, labels in merged
    ]


def scan_saved_repositories(ledger, _root, repositories, bind, _safe_path, sha):
    """Treat every file as a source candidate; preserve undecoded/withheld status."""
    counts = collections.Counter()
    seen = {}
    verified_hashes = {}
    details = []
    native_by_hash = {
        entry["sha256"]: name for name, entry in ledger.body_files.items()
    }
    for repo in repositories:
        _, raw, manifest_identity = bind(repo["manifest"])
        manifest = json.loads(raw)
        if manifest["revision"] != repo["revision"]:
            raise ValueError("A repository capture revision no longer matches.")
        for entry in manifest["entries"]:
            counts["fileOccurrences"] += 1
            source = {
                "repository": manifest["repository"],
                "revision": manifest["revision"],
                "locator": entry["blob"],
                "sha256": entry["sha256"],
            }
            metadata = {**entry, "sourcePath": entry["path"]}
            if entry.get("captureStatus") != "complete":
                details.append(
                    {
                        **source,
                        "sourcePath": entry["path"],
                        "state": "incomplete_capture_not_excluded",
                    }
                )
                continue
            cached = seen.get(entry["gitBlob"])
            if cached is None:
                path, body_bytes, identity = bind(entry["blob"])
                if identity["sha256"] != entry["sha256"]:
                    raise ValueError(
                        "A saved repository body differs from its captured hash."
                    )
                git_hash = hashlib.sha1(
                    b"blob "
                    + str(len(body_bytes)).encode()
                    + b"\0"
                    + body_bytes,
                    usedforsecurity=False,
                ).hexdigest()
                if git_hash != entry["gitBlob"]:
                    raise ValueError(
                        "A saved repository body differs from its Git blob identity."
                    )
                verified_hashes[entry["gitBlob"]] = identity["sha256"]
                counts["uniqueByteVerifiedBlobs"] += 1
                counts["uniqueBytesVerified"] += len(body_bytes)
                decoded_bytes, decoding = decode_saved_body(
                    body_bytes, PATTERNS
                )
                if decoded_bytes is None:
                    cached = decoding
                    if cached["state"] == "withheld_possible_credentials":
                        counts["uniqueWithheldBlobs"] += 1
                        expanded = (
                            gzip.decompress(body_bytes)
                            if decoding.get("compression") == "gzip"
                            else body_bytes
                        )
                        container = (
                            len(expanded) > 262
                            and expanded[257:262] == b"ustar"
                        ) or zipfile.is_zipfile(io.BytesIO(expanded))
                        if not container:
                            redacted, spans = redact_source_credentials(
                                expanded
                            )
                            suffix = entry["path"].rsplit(".", 1)[-1].lower()
                            suffix = (
                                suffix
                                if re.fullmatch(r"[a-z0-9]{1,8}", suffix)
                                else "txt"
                            )
                            name = f"source-bodies/{sha(redacted)}.{suffix}"
                            target = ledger.directory / name
                            target.parent.mkdir(parents=True, exist_ok=True)
                            target.write_bytes(redacted)
                            ledger.body_files[name] = {
                                "name": name,
                                "sha256": sha(redacted),
                                "bytes": len(redacted),
                                "mediaType": "credential_redacted_source",
                            }
                            native_by_hash[sha(redacted)] = name
                            cached = {
                                **cached,
                                "state": "credential_redacted_body_preserved",
                                "bodyFile": name,
                                "originalByteSha256": sha(body_bytes),
                                "bodyByteSha256": sha(redacted),
                                "redactions": spans,
                                "transformation": "credential_redaction",
                            }
                            counts["uniqueRedactedBodiesPreserved"] += 1
                    else:
                        counts["uniqueBinaryBlobs"] += 1
                        if (
                            cached["state"] == "undecoded_binary_reference"
                            and not zipfile.is_zipfile(io.BytesIO(body_bytes))
                        ):
                            # Ordinary binary data remains reusable as exact bytes.
                            # Containers are opened member-by-member through the credential gate.
                            suffix = entry["path"].rsplit(".", 1)[-1].lower()
                            suffix = (
                                suffix
                                if re.fullmatch(r"[a-z0-9]{1,8}", suffix)
                                else "bin"
                            )
                            name = native_by_hash.get(
                                sha(body_bytes),
                                f"source-bodies/{sha(body_bytes)}.{suffix}",
                            )
                            target = ledger.directory / name
                            target.parent.mkdir(parents=True, exist_ok=True)
                            target.write_bytes(body_bytes)
                            ledger.body_files[name] = {
                                "name": name,
                                "sha256": sha(body_bytes),
                                "bytes": len(body_bytes),
                                "mediaType": "application/octet-stream",
                            }
                            native_by_hash[sha(body_bytes)] = name
                            cached = {
                                **cached,
                                "state": "binary_body_preserved_interpretation_separate",
                                "bodyFile": name,
                                "originalByteSha256": sha(body_bytes),
                            }
                else:
                    text = decoded_bytes.decode("utf-8")
                    format_name, extension = "source_text", "txt"
                    try:
                        value = json.loads(text)
                    except (json.JSONDecodeError, RecursionError):
                        if decoding:
                            # Parse every line before declaring JSONL. Native bytes
                            # retain all fields and ordering, not just a file list.
                            parsed_rows = 0
                            try:
                                for line in io.StringIO(text):
                                    if line.strip():
                                        ledger.vocabulary(json.loads(line))
                                        parsed_rows += 1
                            except (json.JSONDecodeError, RecursionError):
                                pass
                            else:
                                if parsed_rows:
                                    format_name, extension = (
                                        "application/x-ndjson",
                                        "jsonl",
                                    )
                                    decoding["structuredRecordCount"] = (
                                        parsed_rows
                                    )
                                    counts["compressedJsonlRecords"] += (
                                        parsed_rows
                                    )
                        counts["uniqueOtherTextBlobs"] += 1
                    else:
                        ledger.vocabulary(value)
                        format_name, extension = "application/json", "json"
                        counts["uniqueJsonBlobs"] += 1
                        counts["uniqueJsonBytes"] += len(decoded_bytes)
                    # The cache filename has no original source extension.
                    original_suffix = entry["path"].rsplit(".", 1)[-1].lower()
                    if format_name == "source_text" and not decoding:
                        extension = (
                            original_suffix
                            if re.fullmatch(r"[a-z0-9]{1,8}", original_suffix)
                            else "txt"
                        )
                    body_path = (
                        "source-bodies/" + sha(decoded_bytes) + "." + extension
                    )
                    reused_body = native_by_hash.get(sha(decoded_bytes))
                    if reused_body:
                        body_path = reused_body
                        counts["existingNativeBodiesReused"] += 1
                    target = ledger.directory / body_path
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(decoded_bytes)
                    ledger.body_files[body_path] = {
                        "name": body_path,
                        "sha256": sha(decoded_bytes),
                        "bytes": len(decoded_bytes),
                        "mediaType": format_name,
                    }
                    native_by_hash[sha(decoded_bytes)] = body_path
                    cached = {
                        "state": "body_preserved_not_semantically_reviewed",
                        "format": format_name,
                        "bodyFile": body_path,
                        "originalByteSha256": sha(body_bytes),
                        **decoding,
                    }
                    if decoding:
                        cached["reconciliation"] = (
                            "exact_native_content_already_in_master"
                            if reused_body
                            else "previously_unrepresented_decoded_source_not_a_new_rule_claim"
                        )
                    counts["uniquePreservedTextBlobs"] += 1
                    if decoding:
                        counts["uniqueCompressedDecodedBlobs"] += 1
                        counts["expandedCompressedBytes"] += len(decoded_bytes)
                seen[entry["gitBlob"]] = cached
            elif verified_hashes[entry["gitBlob"]] != entry["sha256"]:
                raise ValueError(
                    "Repeated Git blob has conflicting source-byte metadata."
                )
            counts[cached["state"] + "Occurrences"] += 1
            observation = ledger.add(
                "repository_source_body"
                if "bodyFile" in cached
                else "repository_body_pending",
                source,
                entry["path"],
                cached,
                metadata,
            )
            ledger.add(
                "repository_file_reference",
                {
                    "repository": manifest["repository"],
                    "revision": manifest["revision"],
                    **manifest_identity,
                },
                entry["path"],
                entry,
                {
                    "bodyLocation": entry["blob"],
                    "bodyEmbedded": "bodyFile" in cached,
                    "bodyEvidenceId": observation,
                    "inspection": entry.get("inspection", "discovered_unread"),
                },
            )
            if "bodyFile" not in cached:
                details.append(
                    {**source, "sourcePath": entry["path"], **cached}
                )
    return {
        "counts": dict(counts),
        "pendingBodies": details,
        "inspection": "Mechanical decoding and byte verification, not semantic rule inspection.",
        "credentialScan": (
            "Conservative pattern gate; matched values are never exported or logged. "
            "Not a complete secret-detection guarantee; pending originals remain in place."
        ),
    }
