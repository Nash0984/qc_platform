# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Captures every blob from the existing revision-bound repository census, preserving overlaps without claiming semantic review.
# @module tools/dev/capture_repository_sources
# @remarks
# Data handled: authorized source snapshots and provenance; no environment credentials are read or exported.
# Access: developer command; existing gh authentication is used only for read-only GitHub requests.

"""Capture and verify known repository contents without executing source code."""

import argparse
import base64
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]
CENSUS = ROOT / "research/rules-mining/github-census-summary.json"
CACHE = ROOT / "generated-artifacts/source-census"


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
        actual = hashlib.sha1(b"tree " + str(len(body)).encode() + b"\0" + body)
        if actual.hexdigest() != expected:
            raise ValueError(
                f"Git directory contents do not match: {path or '/'}"
            )


def github(path: str, target: Path) -> None:
    """Download one immutable GitHub resource without exposing credentials."""
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("wb") as output:
        subprocess.run(
            ["gh", "api", path],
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


def capture_repository(source: dict, download: bool) -> dict:
    """Reconcile every source blob against the already-saved recursive census."""
    repository = source["repository"]
    revision = source["revision"]
    if not re.fullmatch(r"Nash0984/[A-Za-z0-9_.-]+", repository):
        raise ValueError("Repository is not in the authorized owner namespace")
    if not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("An immutable commit is required")
    name = repository.split("/")[1]
    tree = json.loads((CACHE / f"github/{name}-tree.json").read_text())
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
            captured[item["sha"]] = check_cached_blob(item, blobs)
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


def main() -> None:
    """Resume known immutable source captures; never enumerate a replacement scope."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture", action="store_true")
    args = parser.parse_args()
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
