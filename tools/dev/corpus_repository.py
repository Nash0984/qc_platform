# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Imports saved repository text without selecting by program, title or extension.
# @module tools/dev/corpus_repository
# @remarks
# Data handled: saved code/policy text; suspected credential-bearing bodies are withheld.
# Access: local read-only captures; no code, macros, SQL or source expressions executed.

"""Hash-bind every captured file and preserve readable bodies in the common corpus."""

import collections
import hashlib
import json
import re

PATTERNS = [
    ("private_key", re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----")),
    ("cloud_access_key", re.compile(rb"\bAKIA[0-9A-Z]{16}\b")),
    ("api_token", re.compile(rb"\b(?:ghp|gho|ghs|sk|xox[abp])[-_][A-Za-z0-9_-]{20,}\b")),
    ("credential_connection_string", re.compile(
        rb"\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis)://[^:\s/]+:[^@\s]{3,}@"
    )),
    ("credential_assignment", re.compile(
        rb"""\b(?:password|passwd|secret|api[_-]?key|token|private[_-]?key)\b["']?\s*[:=]\s*["'][A-Za-z0-9+/=_-]{16,}["']""",
        re.I,
    )),
]


def scan_saved_repositories(ledger, root, repositories, bind, safe_path, sha):
    """Treat every file as a source candidate; preserve undecoded/withheld status."""
    counts = collections.Counter()
    seen = {}
    verified_hashes = {}
    details = []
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
                details.append({
                    **source, "sourcePath": entry["path"],
                    "state": "incomplete_capture_not_excluded",
                })
                continue
            cached = seen.get(entry["gitBlob"])
            if cached is None:
                path, body_bytes, identity = bind(entry["blob"])
                if identity["sha256"] != entry["sha256"]:
                    raise ValueError("A saved repository body differs from its captured hash.")
                git_hash = hashlib.sha1(
                    b"blob " + str(len(body_bytes)).encode() + b"\0" + body_bytes,
                ).hexdigest()
                if git_hash != entry["gitBlob"]:
                    raise ValueError("A saved repository body differs from its Git blob identity.")
                verified_hashes[entry["gitBlob"]] = identity["sha256"]
                counts["uniqueByteVerifiedBlobs"] += 1
                counts["uniqueBytesVerified"] += len(body_bytes)
                hits = [label for label, pattern in PATTERNS if pattern.search(body_bytes)]
                try:
                    text = body_bytes.decode("utf-8")
                except UnicodeDecodeError:
                    cached = {"state": "undecoded_binary_reference", "format": None}
                    counts["uniqueBinaryBlobs"] += 1
                else:
                    if hits:
                        cached = {"state": "withheld_possible_credentials", "patternKinds": hits}
                        counts["uniqueWithheldBlobs"] += 1
                    else:
                        try:
                            value = json.loads(text)
                        except (json.JSONDecodeError, RecursionError):
                            format_name = "source_text"
                            extension = path.suffix.lstrip(".") if path.suffix else "txt"
                            counts["uniqueOtherTextBlobs"] += 1
                        else:
                            ledger.vocabulary(value)
                            format_name, extension = "application/json", "json"
                            counts["uniqueJsonBlobs"] += 1
                            counts["uniqueJsonBytes"] += len(body_bytes)
                        # Git-blob cache names have no source extension. Preserve
                        # original format where it is known from source metadata.
                        original_suffix = entry["path"].rsplit(".", 1)[-1].lower()
                        if format_name != "application/json":
                            extension = original_suffix if re.fullmatch(r"[a-z0-9]{1,8}", original_suffix) else "txt"
                        body_path = "source-bodies/" + sha(body_bytes) + "." + extension
                        target = ledger.directory / body_path
                        target.parent.mkdir(parents=True, exist_ok=True)
                        target.write_bytes(body_bytes)
                        ledger.body_files[body_path] = {
                            "name": body_path, "sha256": sha(body_bytes),
                            "bytes": len(body_bytes), "mediaType": format_name,
                        }
                        cached = {
                            "state": "body_preserved_not_semantically_reviewed",
                            "format": format_name, "bodyFile": body_path,
                            "originalByteSha256": sha(body_bytes),
                        }
                        counts["uniquePreservedTextBlobs"] += 1
                seen[entry["gitBlob"]] = cached
            elif verified_hashes[entry["gitBlob"]] != entry["sha256"]:
                raise ValueError("Repeated Git blob has conflicting source-byte metadata.")
            counts[cached["state"] + "Occurrences"] += 1
            observation = ledger.add(
                "repository_source_body" if "bodyFile" in cached else "repository_body_pending",
                source, entry["path"], cached, metadata,
            )
            ledger.add("repository_file_reference", {
                "repository": manifest["repository"], "revision": manifest["revision"],
                **manifest_identity,
            }, entry["path"], entry, {
                "bodyLocation": entry["blob"],
                "bodyEmbedded": "bodyFile" in cached,
                "bodyEvidenceId": observation,
                "inspection": entry.get("inspection", "discovered_unread"),
            })
            if "bodyFile" not in cached:
                details.append({**source, "sourcePath": entry["path"], **cached})
    return {
        "counts": dict(counts), "pendingBodies": details,
        "inspection": "Mechanical decoding and byte verification, not semantic rule inspection.",
        "credentialScan": (
            "Conservative pattern gate; matched values are never exported or logged. "
            "Not a complete secret-detection guarantee; pending originals remain in place."
        ),
    }
