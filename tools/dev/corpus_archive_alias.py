# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Proves a ZIP has exactly the captured Git tree's file bytes.
# @module tools/dev/corpus_archive_alias
# Data handled: saved archive bytes, member paths and captured Git metadata.
# Access: developer-only offline helper; never executes archive members.
"""Verify a complete ZIP copy against captured Git blobs; never execute members."""

import hashlib
import io
import stat
import zipfile


def verify_git_archive(raw, tree):
    """Verify a ZIP archive has exactly the captured Git tree's bytes."""
    if tree.get("truncated") is not False:
        raise ValueError(
            "A truncated tree cannot prove complete source equivalence"
        )
    blobs = [row for row in tree["tree"] if row["type"] == "blob"]
    by_path = {row["path"]: row for row in blobs}
    if len(by_path) != len(blobs):
        raise ValueError("Duplicate captured Git paths")
    rows, directories, total = [], 0, 0
    roots, relative_paths = set(), set()
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        entries = archive.infolist()
        if len(entries) > 100_000 or len({e.filename for e in entries}) != len(
            entries
        ):
            raise ValueError("Archive entry limit or duplicate member")
        if sum(e.file_size for e in entries) > 512 * 1024 * 1024:
            raise ValueError("Archive expansion budget exceeded")
        for entry in entries:
            mode = stat.S_IFMT(entry.external_attr >> 16)
            if mode not in (0, stat.S_IFREG, stat.S_IFDIR):
                raise ValueError(
                    "Special archive entry cannot inherit a regular Git-source alias"
                )
            path_parts = entry.filename.split("/", 1)
            if (
                len(path_parts) != 2
                or not path_parts[0]
                or path_parts[0] in (".", "..")
            ):
                raise ValueError(
                    "Archive does not have a single enclosing source root"
                )
            roots.add(path_parts[0])
            if len(roots) != 1:
                raise ValueError("Archive has mixed enclosing roots")
            if entry.is_dir():
                if mode == stat.S_IFREG:
                    raise ValueError("Conflicting directory entry metadata")
                directories += 1
                continue
            if mode == stat.S_IFDIR:
                raise ValueError("Directory mode on a file entry")
            if entry.file_size > 64 * 1024 * 1024:
                raise ValueError("Archive member budget exceeded")
            body = archive.read(
                entry
            )  # ZIP CRC is checked by the standard reader.
            if len(body) != entry.file_size:
                raise ValueError("Incomplete archive member")
            path = path_parts[1]
            if path in relative_paths:
                raise ValueError("Duplicate relative archive path")
            relative_paths.add(path)
            git_sha = hashlib.sha1(
                b"blob " + str(len(body)).encode() + b"\0" + body,
                usedforsecurity=False,
            ).hexdigest()
            if by_path.get(path, {}).get("sha") != git_sha:
                raise ValueError(
                    "Archive member differs from captured Git source"
                )
            total += len(body)
            rows.append(
                {
                    "member": entry.filename,
                    "path": path,
                    "bytes": len(body),
                    "sha256": hashlib.sha256(body).hexdigest(),
                    "gitBlobSha": git_sha,
                    "matchesCapturedTree": True,
                }
            )
    if not rows or relative_paths != set(by_path):
        raise ValueError(
            "Archive must cover every captured Git blob exactly once"
        )
    return {
        "state": "complete_archive_byte_comparison_not_semantic_review",
        "archiveSha256": hashlib.sha256(raw).hexdigest(),
        "capturedRevision": tree["sha"],
        "counts": {
            "directoryEntries": directories,
            "matchedCapturedGitBlob": len(rows),
            "memberBytesRead": total,
        },
        "members": rows,
        "inspection": "Every ZIP member read and matched; reuse original source review states.",
        "ruleCount": None,
        "runtimeActivation": False,
    }
