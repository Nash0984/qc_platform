# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Recovers exact revision-bound source bytes without changing remote sources or installing rules.
# @module tools/dev/recover_prior_inventory
# @remarks
# Data handled: owner-authorized historical policy/source extracts; no credentials or live client data.
# Access: local developer command; read-only GitHub operations use existing gh authentication.

"""Recover every object in the already-discovered prior JAWNarch inventory."""

import argparse
import base64
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import subprocess

REPOSITORY = "Nash0984/jawnarch"
REVISION = "a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89"
PREFIX = "outputs/jawn-rule-source-inventory-2026-10-16/"
TREE = Path("generated-artifacts/source-census/github/jawnarch-tree.json")
RAW_ROOT = Path("generated-artifacts/source-census/jawnarch-prior-inventory")
CAPTURE_ROOT = Path("research/rules-mining/recovered-jawnarch")
PROVENANCE = CAPTURE_ROOT / "provenance.json"


def blob_sha(content: bytes) -> str:
    """Git's object identity, independently checked against the saved tree."""
    return hashlib.sha1(
        b"blob " + str(len(content)).encode("ascii") + b"\0" + content,
        usedforsecurity=False,
    ).hexdigest()


def keep_exact(path: Path, content: bytes) -> None:
    """Never silently replace source material that differs from this snapshot."""
    if path.exists():
        if path.read_bytes() != content:
            raise ValueError(
                f"Existing capture differs; reconcile before replacing: {path}"
            )
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)


def verify_tree(entries: list[dict], expected_root: str) -> None:
    """Reconstruct Git's Merkle tree, binding the saved census to the commit."""
    children: dict[str, list[dict]] = {}
    directories = {"": expected_root}
    seen = set()
    modes = {
        "100644": "blob",
        "100755": "blob",
        "120000": "blob",
        "040000": "tree",
        "40000": "tree",
        "160000": "commit",
    }
    for entry in entries:
        path = PurePosixPath(entry["path"])
        if (
            path.is_absolute()
            or ".." in path.parts
            or "\0" in str(path)
            or str(path) in seen
            or not re.fullmatch(r"[a-f0-9]{40}", entry["sha"])
            or modes.get(entry["mode"]) != entry["type"]
        ):
            raise ValueError("Invalid or duplicate Git tree entry.")
        seen.add(str(path))
        parent = str(path.parent)
        parent = "" if parent == "." else parent
        children.setdefault(parent, []).append(entry)
        if entry["type"] == "tree":
            directories[str(path)] = entry["sha"]
    if any(parent not in directories for parent in children):
        raise ValueError("Recursive tree is missing a parent directory.")
    for parent, expected in directories.items():
        ordered = sorted(
            children.get(parent, []),
            key=lambda e: (
                PurePosixPath(e["path"]).name.encode("utf-8")
                + (b"/" if e["type"] == "tree" else b"")
            ),
        )
        body = b"".join(
            e["mode"].lstrip("0").encode("ascii")
            + b" "
            + PurePosixPath(e["path"]).name.encode("utf-8")
            + b"\0"
            + bytes.fromhex(e["sha"])
            for e in ordered
        )
        actual = hashlib.sha1(
            b"tree " + str(len(body)).encode("ascii") + b"\0" + body,
            usedforsecurity=False,
        ).hexdigest()
        if actual != expected:
            raise ValueError(
                f"Saved tree does not match its immutable Git object: {parent or '/'}"
            )


def recover(capture: bool) -> None:
    """Verify or capture every known object under the prior inventory prefix."""
    tree = json.loads(TREE.read_text())
    commit = json.loads(
        subprocess.run(
            ["gh", "api", f"repos/{REPOSITORY}/git/commits/{REVISION}"],
            check=True,
            capture_output=True,
            text=True,
            timeout=90,
        ).stdout
    )
    if commit.get("sha") != REVISION or tree.get("truncated") is not False:
        raise ValueError(
            "The saved recursive tree is not the complete intended revision."
        )
    verify_tree(tree["tree"], commit["tree"]["sha"])
    prior = (
        json.loads(PROVENANCE.read_text())
        if PROVENANCE.exists()
        else {
            "schemaVersion": 1,
            "sources": [],
        }
    )
    by_path = {
        (r["repository"], r["revision"], r["path"]): r for r in prior["sources"]
    }
    objects = [
        r
        for r in tree["tree"]
        if r["type"] == "blob" and r["path"].startswith(PREFIX)
    ]
    if not objects:
        raise ValueError("No prior inventory objects found in the saved tree.")
    new_sources = 0
    for obj in objects:
        name = PurePosixPath(obj["path"].removeprefix(PREFIX))
        if name.is_absolute() or ".." in name.parts:
            raise ValueError("Unsafe source member path.")
        raw = RAW_ROOT / str(name)
        mirrored = CAPTURE_ROOT / str(name)
        # Immutable upstream code/report bytes are data snapshots here, not
        # active QC Platform source. Preserve the upstream path in provenance;
        # never inject our source headers into someone else's exact bytes.
        if mirrored.suffix in {
            ".html",
            ".htm",
            ".ts",
            ".tsx",
            ".js",
            ".jsx",
            ".py",
            ".sh",
            ".css",
            ".sql",
        }:
            mirrored = mirrored.with_name(mirrored.name + ".source")
        if raw.exists():
            content = raw.read_bytes()
        elif mirrored.exists():
            content = mirrored.read_bytes()
        elif capture:
            sha = obj["sha"]
            if (
                not isinstance(sha, str)
                or len(sha) != 40
                or any(ch not in "0123456789abcdef" for ch in sha)
            ):
                raise ValueError(f"Invalid Git blob SHA: {sha!r}")
            result = subprocess.run(
                ["gh", "api", "--", f"repos/{REPOSITORY}/git/blobs/{sha}"],
                check=True,
                capture_output=True,
                text=True,
                timeout=90,
            )
            response = json.loads(result.stdout)
            if response.get("encoding") != "base64":
                raise ValueError("Expected a base64 Git blob.")
            content = base64.b64decode(response["content"])
        else:
            raise ValueError(f"Uncaptured source: {obj['path']}")
        if len(content) != obj["size"] or blob_sha(content) != obj["sha"]:
            raise ValueError(f"Source size or Git blob mismatch: {obj['path']}")
        if capture:
            keep_exact(raw, content)
        # Storage choice, not a scope/classification decision: all objects are
        # captured above. Keep bounded text in the app's existing source roots;
        # large/binary originals remain in ignored artifacts with exact locators.
        bounded_text = len(content) <= 1_048_576 and b"\0" not in content
        try:
            content.decode("utf-8")
        except UnicodeDecodeError:
            bounded_text = False
        target = mirrored if bounded_text else raw
        if capture and bounded_text:
            keep_exact(mirrored, content)
        key = (REPOSITORY, REVISION, obj["path"])
        record = {
            "locator": str(target),
            "repository": REPOSITORY,
            "revision": REVISION,
            "path": obj["path"],
            "blobSha": obj["sha"],
            "sha256": hashlib.sha256(content).hexdigest(),
            "bytes": len(content),
            "inspection": "discovered_unread",
            "note": "Exact historical source capture. Reading, semantic review, policy validation and installation are separate.",
        }
        if key in by_path:
            # Existing review/provenance notes are preserved, never reset.
            old = by_path[key]
            if old["sha256"] != record["sha256"]:
                raise ValueError(
                    "Prior source digest does not match its immutable blob."
                )
            old.setdefault("bytes", len(content))
            if old["locator"] != str(target):
                if not capture:
                    raise ValueError(
                        "Source storage locator needs reconciliation."
                    )
                previous = old.setdefault("previousLocators", [])
                if old["locator"] not in previous:
                    previous.append(old["locator"])
                old["locator"] = str(target)
        else:
            if not capture:
                raise ValueError(
                    f"Source is absent from the provenance register: {obj['path']}"
                )
            by_path[key] = record
            new_sources += 1
    if capture:
        PROVENANCE.write_text(
            json.dumps(
                {
                    **prior,
                    "sources": sorted(
                        by_path.values(),
                        key=lambda r: (
                            r["repository"],
                            r["revision"],
                            r["path"],
                        ),
                    ),
                },
                indent=2,
            )
            + "\n"
        )
    print(
        f"Verified {len(objects)} prior inventory objects; added {new_sources} source locators. No rule activated; no remote source changed."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--capture",
        action="store_true",
        help="Read missing blobs and retain exact bytes.",
    )
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        entry = {
            "path": "synthetic.txt",
            "mode": "100644",
            "type": "blob",
            "sha": blob_sha(b"synthetic only"),
        }
        body = b"100644 synthetic.txt\0" + bytes.fromhex(entry["sha"])
        expected = hashlib.sha1(
            b"tree " + str(len(body)).encode() + b"\0" + body,
            usedforsecurity=False,
        ).hexdigest()
        verify_tree([entry], expected)
        try:
            verify_tree([{**entry, "sha": "0" * 40}], expected)
        except ValueError:
            pass
        else:
            raise AssertionError("Tampered tree was not rejected.")
        print("Synthetic Git tree identity and tampering checks passed.")
    else:
        recover(args.capture)
