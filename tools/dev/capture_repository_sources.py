# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Captures every blob from the saved repository census or all explicitly requested branch tips, preserving source identities without claiming semantic review.
# @module tools/dev/capture_repository_sources
# @remarks
# Data handled: authorized source snapshots and provenance; no environment credentials are read or exported.
# Access: developer command; existing gh authentication is used only for read-only GitHub requests.

"""Capture and verify saved repositories or all branch tips without executing code."""

import argparse
import base64
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[2]
CENSUS = ROOT / "research/rules-mining/github-census-summary.json"
CACHE = ROOT / "generated-artifacts/source-census"
# The only GitHub API reads this tool makes: one Git blob, or one Git tree
# (optionally recursive), each named by a full 40-character object id.
GITHUB_API_PATH = re.compile(
    r"repos/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/git/"
    r"(?:blobs/[0-9a-f]{40}|trees/[0-9a-f]{40}(?:\?recursive=1)?)"
)


def verify_tree(tree: dict, expected_root: str) -> None:
    """Reconstruct every directory hash, detecting omitted or duplicated paths."""
    if tree.get("truncated"):
        raise ValueError("A truncated tree cannot establish complete capture")
    if not re.fullmatch(r"[a-f0-9]{40}", expected_root):
        raise ValueError("Invalid commit-bound root tree")
    directories = {"": expected_root}
    children = defaultdict(list)
    seen = set()
    for item in tree["tree"]:
        path = item["path"]
        if path in seen:
            raise ValueError("Repeated Git tree path")
        seen.add(path)
        parent, _, name = path.rpartition("/")
        children[parent].append((name, item))
        if item["type"] == "tree":
            directories[path] = item["sha"]
    if set(children) - set(directories):
        raise ValueError("Git tree has an undeclared parent")
    for path, expected in directories.items():
        ordered = sorted(
            children[path],
            key=lambda x: (
                x[0] + ("/" if x[1]["type"] == "tree" else "")
            ).encode(),
        )
        body = b"".join(
            f"{int(item['mode'], 8):o} {name}".encode()
            + b"\0"
            + bytes.fromhex(item["sha"])
            for name, item in ordered
        )
        actual = hashlib.sha1(
            b"tree " + str(len(body)).encode() + b"\0" + body,
            usedforsecurity=False,
        )
        if actual.hexdigest() != expected:
            raise ValueError(
                f"Git directory contents do not match: {path or '/'}"
            )


def github(path: str, target: Path) -> None:
    """Download one immutable GitHub resource without exposing credentials."""
    if not GITHUB_API_PATH.fullmatch(path):
        raise ValueError(f"Invalid GitHub API path: {path!r}")
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("wb") as output:
        subprocess.run(
            ["gh", "api", "--", path],
            stdout=output,
            check=True,
            timeout=240,
        )


def capture_blob(stream, expected: dict, blobs: Path) -> dict:
    """Read every byte and bind the captured body to its expected Git object."""
    size = expected["size"]
    git_hash = hashlib.sha1(f"blob {size}\0".encode(), usedforsecurity=False)
    sha256 = hashlib.sha256()
    blobs.mkdir(parents=True, exist_ok=True)
    target = blobs / expected["sha"]
    temporary = target.with_suffix(".incoming")
    total = 0
    try:
        with temporary.open("wb") as output:
            while chunk := stream.read(1024 * 1024):
                output.write(chunk)
                total += len(chunk)
                git_hash.update(chunk)
                sha256.update(chunk)
        if total != size or git_hash.hexdigest() != expected["sha"]:
            raise ValueError("Source bytes do not match the Git tree object")
        digest = sha256.hexdigest()
        if target.exists():
            with target.open("rb") as old:
                prior = hashlib.file_digest(old, "sha256").hexdigest()
            if prior != digest:
                raise ValueError("Cached object differs; refusing replacement")
            temporary.unlink()
        else:
            temporary.rename(target)
        return {
            "sha256": digest,
            "bytes": total,
            "blob": str(target.relative_to(ROOT)),
        }
    finally:
        temporary.unlink(missing_ok=True)


def check_cached_blob(expected: dict, blobs: Path) -> dict:
    """Verify the complete cached body without creating or changing any file."""
    path = blobs / expected["sha"]
    git_hash = hashlib.sha1(
        f"blob {expected['size']}\0".encode(), usedforsecurity=False
    )
    content_hash = hashlib.sha256()
    total = 0
    with path.open("rb") as body:
        while chunk := body.read(1024 * 1024):
            total += len(chunk)
            git_hash.update(chunk)
            content_hash.update(chunk)
    if total != expected["size"] or git_hash.hexdigest() != expected["sha"]:
        raise ValueError("Cached bytes do not match the intended Git object")
    return {
        "sha256": content_hash.hexdigest(),
        "bytes": total,
        "blob": str(path.relative_to(ROOT)),
    }


def graphql_blobs(repository: str, items: list[dict]) -> dict:
    """Read a bounded group of source texts using a query, never a mutation."""
    owner, name = repository.split("/")
    fields = " ".join(
        f'b{i}:object(oid:"{item["sha"]}")'
        "{...on Blob{oid byteSize isBinary isTruncated text}}"
        for i, item in enumerate(items)
    )
    query = f'query{{repository(owner:"{owner}",name:"{name}"){{{fields}}}}}'
    result = subprocess.run(
        ["gh", "api", "graphql", "-f", f"query={query}"],
        capture_output=True,
        text=True,
        check=True,
        timeout=180,
    )
    value = json.loads(result.stdout)
    if value.get("errors"):
        raise ValueError("GitHub GraphQL returned incomplete query results")
    return value["data"]["repository"]


def download_blob(repository: str, item: dict, blobs: Path) -> dict:
    """Read binary or truncated text through the nonredirecting Git blob API."""
    temporary = CACHE / f"repository-content/{item['sha']}.download"
    try:
        github(f"repos/{repository}/git/blobs/{item['sha']}", temporary)
        value = json.loads(temporary.read_text())
        if value.get("sha") != item["sha"] or value.get("encoding") != "base64":
            raise ValueError("Unexpected Git blob response")
        body = base64.b64decode(
            "".join(value["content"].split()), validate=True
        )
        return capture_blob(io.BytesIO(body), item, blobs)
    finally:
        temporary.unlink(missing_ok=True)


def capture_repository(
    source: dict,
    download: bool,
    tree_path: Path | None = None,
    verified_blobs: dict | None = None,
) -> dict:
    """Reconcile every source blob against the already-saved recursive census."""
    repository = source["repository"]
    revision = source["revision"]
    if not re.fullmatch(r"Nash0984/[A-Za-z0-9_.-]+", repository):
        raise ValueError("Repository is not in the authorized owner namespace")
    if not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("An immutable commit is required")
    name = repository.split("/")[1]
    tree = json.loads(
        (tree_path or CACHE / f"github/{name}-tree.json").read_text()
    )
    output = CACHE / f"repository-content/{name}-{revision}.json"
    previous = json.loads(output.read_text()) if output.exists() else {}
    if not download and not previous:
        raise ValueError("No capture manifest exists; run --capture first")
    # Both modes independently rebind the immutable commit using a read-only
    # request. Check mode never changes the manifest or blob cache.
    commit_tree = subprocess.check_output(
        [
            "gh",
            "api",
            f"repos/{repository}/git/commits/{revision}",
            "--jq",
            ".tree.sha",
        ],
        text=True,
        timeout=60,
    ).strip()
    if not commit_tree:
        raise ValueError(
            "Run --capture to establish the commit-bound tree proof"
        )
    # The trees endpoint can echo its input commit locator in `sha`. The
    # immutable commit object's tree ID, not that locator, anchors the proof.
    verify_tree(tree, commit_tree)
    if tree.get("truncated"):
        raise ValueError("The source tree census is truncated")
    expected = {x["path"]: x for x in tree["tree"] if x["type"] == "blob"}
    captured = {}
    errors = []
    blobs = CACHE / "git-blobs"
    unique = {item["sha"]: item for item in expected.values()}
    pending = []
    for item in unique.values():
        if not re.fullmatch(r"[a-f0-9]{40}", item["sha"]):
            raise ValueError("Invalid Git object identifier")
        cached = blobs / item["sha"]
        if cached.exists():
            prior = (
                verified_blobs.get(item["sha"])
                if verified_blobs is not None
                else None
            )
            if prior is not None and prior["bytes"] != item["size"]:
                raise ValueError("Repeated Git blob has conflicting byte sizes")
            captured[item["sha"]] = prior or check_cached_blob(item, blobs)
        elif download:
            pending.append(item)
        else:
            errors.append({"gitBlob": item["sha"], "reason": "Not captured"})
    batch = []
    batch_bytes = 0
    fallbacks = []

    def flush() -> None:
        """Validate every text returned by a bounded complete-content query."""
        if not batch:
            return
        values = graphql_blobs(repository, batch)
        for i, item in enumerate(batch):
            value = values.get(f"b{i}")
            if (
                value is None
                or value.get("isBinary")
                or value.get("isTruncated")
                or value.get("text") is None
            ):
                fallbacks.append(item)
                continue
            try:
                captured[item["sha"]] = capture_blob(
                    io.BytesIO(value["text"].encode()), item, blobs
                )
            except ValueError as error:
                fallbacks.append(item)
                errors.append({"gitBlob": item["sha"], "reason": str(error)})
        print(
            json.dumps(
                {"repository": repository, "verifiedBlobs": len(captured)}
            ),
            flush=True,
        )

    for item in pending:
        if item["size"] > 500_000:
            fallbacks.append(item)
            continue
        if len(batch) >= 80 or batch_bytes + item["size"] > 500_000:
            flush()
            batch = []
            batch_bytes = 0
        batch.append(item)
        batch_bytes += item["size"]
    flush()

    def fetch(item: dict) -> tuple:
        """Capture independent fallback blobs with bounded network concurrency."""
        try:
            return item["sha"], download_blob(repository, item, blobs), None
        except (ValueError, subprocess.SubprocessError) as error:
            return item["sha"], None, type(error).__name__

    with ThreadPoolExecutor(max_workers=3) as pool:
        for oid, result, error in pool.map(fetch, fallbacks):
            if error:
                errors.append({"gitBlob": oid, "reason": error})
            else:
                captured[oid] = result
    if verified_blobs is not None:
        verified_blobs.update(captured)
    entries = []
    for path, item in sorted(expected.items()):
        result = captured.get(item["sha"])
        entries.append(
            {
                "path": path,
                "gitBlob": item["sha"],
                "mode": item["mode"],
                **(result or {}),
                "inspection": "discovered_unread",
                "captureStatus": "complete" if result else "unavailable",
            }
        )
    report = {
        "schemaVersion": 1,
        "repository": repository,
        "revision": revision,
        "commitTree": commit_tree,
        "treeMerkleVerified": True,
        "verifiedAt": datetime.now(UTC).isoformat(),
        "filesExpected": len(expected),
        "filesCaptured": sum(x["captureStatus"] == "complete" for x in entries),
        "bytesCaptured": sum(x.get("bytes", 0) for x in entries),
        "entries": entries,
        "gitlinks": [x for x in tree["tree"] if x["type"] == "commit"],
        "errors": [x for x in errors if x["gitBlob"] not in captured],
        "transportObservations": list(
            {
                (x["gitBlob"], x["reason"]): x
                for x in (
                    previous.get("transportObservations", [])
                    + previous.get("errors", [])
                    + errors
                )
                if x["gitBlob"] in captured
            }.values()
        ),
        "note": "Only entries marked complete have captured, Git-hash-verified bytes. Capture alone does not establish decoding, semantic review, policy verification or installation.",
    }
    if download:
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n"
        )
    elif (
        previous.get("commitTree") != commit_tree
        or previous.get("entries") != entries
        or previous.get("filesCaptured") != report["filesCaptured"]
        or previous.get("filesExpected") != report["filesExpected"]
        or previous.get("repository") != repository
        or previous.get("revision") != revision
    ):
        raise ValueError(
            "Stored capture manifest does not match verified source evidence"
        )
    return {
        k: report[k]
        for k in (
            "repository",
            "revision",
            "filesExpected",
            "filesCaptured",
            "bytesCaptured",
        )
    }


def list_branches(repository: str) -> list[dict]:
    """Read every branch page; reject malformed or changing pagination."""
    if not re.fullmatch(r"Nash0984/[A-Za-z0-9_.-]+", repository):
        raise ValueError("Repository is not in the authorized owner namespace")
    branches = {}
    page = 1
    while True:
        rows = json.loads(
            subprocess.check_output(
                [
                    "gh",
                    "api",
                    f"repos/{repository}/branches?per_page=100&page={page}",
                ],
                text=True,
                timeout=60,
            )
        )
        if not isinstance(rows, list):
            raise ValueError("GitHub did not return a branch page")
        for row in rows:
            name = row.get("name")
            revision = row.get("commit", {}).get("sha", "")
            if (
                not isinstance(name, str)
                or not name
                or name in branches
                or not re.fullmatch(r"[a-f0-9]{40}", revision)
            ):
                raise ValueError(
                    "Invalid or repeated branch in GitHub pagination"
                )
            branches[name] = revision
        if len(rows) < 100:
            break
        page += 1
    if not branches:
        raise ValueError("No branch tips were returned")
    return [
        {"name": name, "revision": revision}
        for name, revision in sorted(branches.items())
    ]


def capture_branches(repository: str, download: bool) -> dict:
    """Reuse the blob verifier for each distinct tip, preserving every branch."""
    branches = list_branches(repository)
    name = repository.split("/")[1]
    register = ROOT / f"research/rules-mining/{name}-branch-capture.json"
    base_real = os.path.realpath(ROOT / "research/rules-mining")
    target_real = os.path.realpath(register)
    if os.path.commonpath([base_real, target_real]) != base_real:
        raise ValueError("Invalid file path")
    previous = json.loads(register.read_text()) if register.exists() else {}
    if not download and previous.get("branches") != branches:
        raise ValueError(
            "Branch tips differ from the saved capture; run --capture"
        )
    verified = {}
    revisions = []
    for revision in sorted({b["revision"] for b in branches}):
        tree_path = CACHE / f"{name}-branches/{revision}.json"
        if download and not tree_path.exists():
            github(
                f"repos/{repository}/git/trees/{revision}?recursive=1",
                tree_path,
            )
        summary = capture_repository(
            {"repository": repository, "revision": revision},
            download,
            tree_path,
            verified,
        )
        manifest = CACHE / f"repository-content/{name}-{revision}.json"
        revisions.append(
            {
                **summary,
                "manifest": str(manifest.relative_to(ROOT)),
                "manifestSha256": hashlib.sha256(
                    manifest.read_bytes()
                ).hexdigest(),
                "treeSha256": hashlib.sha256(
                    tree_path.read_bytes()
                ).hexdigest(),
            }
        )
        print(json.dumps(summary), flush=True)
    if list_branches(repository) != branches:
        raise ValueError(
            "Branch tips changed during capture; retained objects, rerun to reconcile"
        )
    report = {
        "schemaVersion": 1,
        "repository": repository,
        "observedAt": datetime.now(UTC).isoformat(),
        "branches": branches,
        "revisions": revisions,
        "uniqueBlobsCaptured": len(verified),
        "uniqueBytesCaptured": sum(x["bytes"] for x in verified.values()),
        "complete": all(
            r["filesCaptured"] == r["filesExpected"] for r in revisions
        ),
        "inspection": "bytes_verified_not_semantically_reviewed",
        "note": (
            "All branch tips were enumerated before and after capture. "
            "Identical Git objects share captured bytes, not additional rules. "
            "Binary files, archives and source bodies still require interpretation; "
            "capture does not establish applicability, approval or case execution."
        ),
    }
    if download:
        register.parent.mkdir(parents=True, exist_ok=True)
        register.write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n"
        )
    elif any(
        previous.get(key) != report[key]
        for key in (
            "repository",
            "revisions",
            "uniqueBlobsCaptured",
            "uniqueBytesCaptured",
            "complete",
        )
    ):
        raise ValueError("Saved branch capture differs from verified evidence")
    if not report["complete"]:
        raise ValueError("Some branch source blobs remain unavailable")
    return report


def jawnarch_rule_source(path: str) -> bool:
    """Select JAWN product sources and saved workbook evidence, not unrelated bulk data."""
    if path == "artifacts/jawn-iee/source/api/data/cejst_communities.csv":
        return False
    return (
        path.startswith("artifacts/jawn-iee/")
        or path.startswith("governance/workbook/")
        or path
        == "outputs/policy-content-capture-2026-10-19/"
        "repository-rule-source-manifest.json.gz"
    )


def store_source_body(
    body_sha: str,
    body_bytes: bytes,
    bodies: dict,
    body_contents: dict,
    source_path: str,
) -> tuple[dict, str]:
    """Store exact source bytes, compressing large text without changing its digest."""
    if body_sha in bodies:
        item = bodies[body_sha]
        return item, item["storageEncoding"]
    source_is_gzip = source_path.endswith(".gz")
    should_compress = len(body_bytes) > 64_000 and not source_is_gzip
    storage_encoding = "gzip" if should_compress else "identity"
    stored_bytes = (
        gzip.compress(body_bytes, mtime=0) if should_compress else body_bytes
    )
    if source_is_gzip:
        suffix = ".source.gz"
    elif should_compress:
        suffix = ".txt.gz"
    else:
        suffix = ".txt"
    item = {
        "sha256": body_sha,
        "bytes": len(body_bytes),
        "file": f"source-bodies/{body_sha}{suffix}",
        "storageEncoding": storage_encoding,
    }
    bodies[body_sha] = item
    body_contents[body_sha] = stored_bytes
    return item, storage_encoding


def export_jawnarch_rule_sources() -> dict:
    """Persist exact branch-version bodies and their immutable provenance."""
    repository = "Nash0984/jawnarch"
    register_path = ROOT / "research/rules-mining/jawnarch-branch-capture.json"
    register = json.loads(register_path.read_text())
    if register.get("repository") != repository or not register.get("complete"):
        raise ValueError("A complete jawnarch branch capture is required")
    source_root = ROOT / "research/rules-mining/jawnarch-axioms"
    body_root = source_root / "source-bodies"
    occurrence_groups = {}
    bodies = {}
    body_contents = {}
    archive_groups = {}
    branch_tip_occurrence_count = 0
    for revision in register.get("revisions", []):
        manifest_path = ROOT / revision["manifest"]
        raw_manifest = manifest_path.read_bytes()
        if (
            hashlib.sha256(raw_manifest).hexdigest()
            != revision["manifestSha256"]
        ):
            raise ValueError("A source manifest changed after branch capture")
        manifest = json.loads(raw_manifest)
        if (
            manifest.get("repository") != repository
            or manifest.get("revision") != revision["revision"]
            or manifest.get("filesCaptured") != manifest.get("filesExpected")
        ):
            raise ValueError(
                "An incomplete or mismatched source manifest was found"
            )
        branch_names = sorted(
            branch["name"]
            for branch in register["branches"]
            if branch["revision"] == revision["revision"]
        )
        for entry in manifest["entries"]:
            archive_path = (
                "outputs/policy-content-capture-2026-10-19/"
                "rule-seed-migration-and-axiom-source-bundle.tar.gz"
            )
            is_archive = entry["path"] == archive_path
            if not is_archive and not jawnarch_rule_source(entry["path"]):
                continue
            cached = check_cached_blob(
                {"sha": entry["gitBlob"], "size": entry["bytes"]},
                CACHE / "git-blobs",
            )
            body_path = ROOT / cached["blob"]
            body_bytes = body_path.read_bytes()
            if hashlib.sha256(body_bytes).hexdigest() != cached["sha256"]:
                raise ValueError("A verified source body changed before export")
            if is_archive:
                archive = archive_groups.setdefault(
                    cached["sha256"],
                    {
                        "path": archive_path,
                        "sha256": cached["sha256"],
                        "gitBlob": entry["gitBlob"],
                        "bytes": cached["bytes"],
                        "branches": set(),
                        "revisions": set(),
                        "cached": body_bytes,
                    },
                )
                archive["branches"].update(branch_names)
                archive["revisions"].add(revision["revision"])
                continue
            if not entry["path"].endswith(".gz"):
                try:
                    body_bytes.decode("utf-8")
                except UnicodeDecodeError as error:
                    raise ValueError(
                        f"Source body is not UTF-8 text: {entry['path']}"
                    ) from error
            body_sha = cached["sha256"]
            body_item, body_encoding = store_source_body(
                body_sha,
                body_bytes,
                bodies,
                body_contents,
                entry["path"],
            )
            group = occurrence_groups.setdefault(
                (entry["path"], body_sha),
                {
                    "branches": set(),
                    "revisions": set(),
                    "path": entry["path"],
                    "gitBlob": entry["gitBlob"],
                    "sha256": body_sha,
                    "bytes": cached["bytes"],
                    "body": body_item["file"],
                    "bodyEncoding": body_encoding,
                },
            )
            group["branches"].update(branch_names)
            group["revisions"].add(revision["revision"])
            branch_tip_occurrence_count += len(branch_names)
    if not occurrence_groups:
        raise ValueError("No rule-source files matched the approved paths")
    archive_exports = []
    embedded_occurrences = []
    for archive in archive_groups.values():
        seen_members = set()
        archive_members = []
        selected_bytes = 0
        with tarfile.open(
            fileobj=io.BytesIO(archive["cached"]), mode="r:gz"
        ) as source_archive:
            for member in source_archive.getmembers():
                if not member.isfile() or not jawnarch_rule_source(member.name):
                    continue
                if (
                    any(part in (".", "..") for part in Path(member.name).parts)
                    or member.name in seen_members
                ):
                    raise ValueError(
                        "The embedded source archive has an unsafe or repeated path"
                    )
                seen_members.add(member.name)
                selected_bytes += member.size
                if selected_bytes > 100_000_000:
                    raise ValueError(
                        "Selected embedded archive members exceed the size limit"
                    )
                stream = source_archive.extractfile(member)
                if stream is None:
                    raise ValueError("An embedded source file cannot be read")
                content = stream.read(member.size + 1)
                if len(content) != member.size:
                    raise ValueError(
                        "An embedded source member has an unexpected size"
                    )
                try:
                    content.decode("utf-8")
                except UnicodeDecodeError as error:
                    raise ValueError(
                        f"Embedded source body is not UTF-8 text: {member.name}"
                    ) from error
                body_sha = hashlib.sha256(content).hexdigest()
                body_item, body_encoding = store_source_body(
                    body_sha,
                    content,
                    bodies,
                    body_contents,
                    member.name,
                )
                archive_members.append(
                    {
                        "sourceKind": "embedded_archive_member",
                        "archivePath": archive["path"],
                        "archiveSha256": archive["sha256"],
                        "memberPath": member.name,
                        "sha256": body_sha,
                        "bytes": len(content),
                        "body": body_item["file"],
                        "bodyEncoding": body_encoding,
                    }
                )
        if not archive_members:
            raise ValueError(
                "The embedded source archive has no rule-source members"
            )
        embedded_occurrences.extend(
            [
                {
                    **row,
                    "branches": sorted(archive["branches"]),
                    "revisions": sorted(archive["revisions"]),
                }
                for row in archive_members
            ]
        )
        archive_exports.append(
            {
                "path": archive["path"],
                "sha256": archive["sha256"],
                "gitBlob": archive["gitBlob"],
                "bytes": archive["bytes"],
                "branches": sorted(archive["branches"]),
                "revisions": sorted(archive["revisions"]),
                "selectedMemberCount": len(archive_members),
                "selectedMemberBytes": sum(
                    row["bytes"] for row in archive_members
                ),
            }
        )
    if not archive_exports:
        raise ValueError(
            "The saved branch capture omitted the required source archive"
        )
    occurrences = [
        {
            **row,
            "branches": sorted(row["branches"]),
            "revisions": sorted(row["revisions"]),
        }
        for row in occurrence_groups.values()
    ]
    occurrences.extend(embedded_occurrences)
    body_root.mkdir(parents=True, exist_ok=True)
    for body_sha, item in sorted(bodies.items()):
        target = source_root / item["file"]
        content = body_contents[body_sha]
        uncompressed = (
            gzip.decompress(content)
            if item["storageEncoding"] == "gzip"
            else content
        )
        if hashlib.sha256(uncompressed).hexdigest() != body_sha:
            raise ValueError("A source body failed its final integrity check")
        if target.exists() and target.read_bytes() != content:
            existing = target.read_bytes()
            existing_uncompressed = (
                gzip.decompress(existing)
                if item["storageEncoding"] == "gzip"
                else existing
            )
            if hashlib.sha256(existing_uncompressed).hexdigest() != body_sha:
                raise ValueError(
                    "An existing source body differs; refusing replacement"
                )
        target.write_bytes(content)
    export = {
        "schemaVersion": 2,
        "repository": repository,
        "captureRegister": "research/rules-mining/jawnarch-branch-capture.json",
        "captureObservedAt": register["observedAt"],
        "branchCount": len(register["branches"]),
        "revisionCount": len(register["revisions"]),
        "completeBranchTipSnapshot": True,
        "selection": [
            "artifacts/jawn-iee/** except source/api/data/cejst_communities.csv",
            "governance/workbook/**",
            "outputs/policy-content-capture-2026-10-19/repository-rule-source-manifest.json.gz",
            "embedded members selected by the same path rules",
        ],
        "occurrenceCount": len(occurrences),
        "branchTipOccurrenceCount": branch_tip_occurrence_count,
        "distinctPathBodyVersionCount": len(occurrence_groups),
        "embeddedMemberOccurrenceCount": sum(
            item["selectedMemberCount"] * len(item["branches"])
            for item in archive_exports
        ),
        "distinctBodyCount": len(bodies),
        "distinctBodyBytes": sum(item["bytes"] for item in bodies.values()),
        "embeddedArchives": archive_exports,
        "occurrences": sorted(
            occurrences,
            key=lambda row: (
                row.get("revision", ",".join(row.get("revisions", []))),
                row.get("path", row.get("memberPath", "")),
            ),
        ),
        "bodies": [
            {
                key: value
                for key, value in bodies[key].items()
                if key != "gitBlob"
            }
            for key in sorted(bodies)
        ],
        "interpretation": "Exact source bytes and branch provenance; not a legal review or an activation record.",
    }
    destination = source_root / "source-occurrences.json"
    destination.write_text(
        json.dumps(export, ensure_ascii=False, indent=2) + "\n"
    )
    return export


def main() -> None:
    """Verify saved source censuses or explicitly capture/export rule sources."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture", action="store_true")
    parser.add_argument("--all-branches", metavar="OWNER/REPOSITORY")
    parser.add_argument("--export-jawnarch-rule-sources", action="store_true")
    args = parser.parse_args()
    if args.export_jawnarch_rule_sources:
        result = export_jawnarch_rule_sources()
        print(
            json.dumps(
                {
                    key: result[key]
                    for key in (
                        "branchCount",
                        "revisionCount",
                        "occurrenceCount",
                        "distinctBodyCount",
                        "distinctBodyBytes",
                    )
                }
            ),
            flush=True,
        )
        return
    if args.all_branches:
        report = capture_branches(args.all_branches, args.capture)
        print(
            json.dumps(
                {
                    key: report[key]
                    for key in (
                        "repository",
                        "uniqueBlobsCaptured",
                        "uniqueBytesCaptured",
                        "complete",
                    )
                }
            ),
            flush=True,
        )
        return
    sources = json.loads(CENSUS.read_text())["repositories"]
    incomplete = False
    for source in sources:
        result = capture_repository(source, args.capture)
        incomplete = (
            incomplete or result["filesCaptured"] != result["filesExpected"]
        )
        print(json.dumps(result), flush=True)
    if incomplete:
        raise SystemExit(
            "Some source blobs remain unavailable; see capture manifests"
        )


if __name__ == "__main__":
    main()
