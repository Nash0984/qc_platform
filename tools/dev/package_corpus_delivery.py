# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Makes verified download parts of an already built master corpus.
# @module tools/dev/package_corpus_delivery
# Data handled: master archive bytes, provenance hashes and delivery instructions.
# Access: developer-only offline tool; writes generated delivery files, never source records.
"""Create verified, delivery-only byte parts of the already built master ZIP."""

import argparse
import hashlib
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[2]


def digest_file(path):
    """Hash a file without loading its complete body into memory."""
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def package(root=ROOT, part_bytes=90 * 1024 * 1024):
    """Split the master and verify the saved parts reconstruct its exact bytes."""
    root = root.resolve()
    index_path = root / "research/rules-inventory/portable-corpus-index.json"
    index_raw = index_path.read_bytes()
    index = json.loads(index_raw)
    archive = (root / index["archiveLocator"]).resolve()
    if not archive.is_relative_to(root / "generated-artifacts"):
        raise ValueError("Delivery source must be a generated master archive.")
    if not 0 < part_bytes < 100 * 1024 * 1024:
        raise ValueError("Parts must be below the observed Library file limit.")
    with zipfile.ZipFile(archive) as bundle:
        if json.loads(bundle.read("manifest.json")) != index:
            raise ValueError("Master archive and index disagree.")
    before = archive.stat()
    directory = (root / "generated-artifacts/downloads").resolve()
    expected_base = (root / "generated-artifacts").resolve()
    if not directory.is_relative_to(expected_base):
        raise ValueError("Invalid file path")
    directory.mkdir(parents=True, exist_ok=True)
    archive_hash = digest_file(archive)
    prefix = "portable-rules-corpus." + archive_hash[:16] + ".zip"
    prior_path = directory / "delivery-manifest.json"
    prior = json.loads(prior_path.read_text()) if prior_path.exists() else {}
    reusable = (
        prior.get("archiveSha256") == archive_hash
        and prior.get("partBytes") == part_bytes
    )
    prior_parts = (
        {part["filename"]: part for part in prior.get("parts", [])}
        if reusable
        else {}
    )
    parts = []
    with archive.open("rb") as source:
        ordinal = 1
        while source.tell() < before.st_size:
            name = prefix + f".part-{ordinal:03d}"
            target = directory / name
            size = min(part_bytes, before.st_size - source.tell())
            if (
                reusable
                and name in prior_parts
                and target.is_file()
                and target.stat().st_size == size
                and digest_file(target) == prior_parts[name]["sha256"]
            ):
                source.seek(size, 1)
                parts.append(prior_parts[name])
                ordinal += 1
                continue
            h = hashlib.sha256()
            with target.open("wb") as output:
                remaining = size
                while remaining:
                    block = source.read(min(1024 * 1024, remaining))
                    if not block:
                        raise ValueError(
                            "Archive ended before the recorded size."
                        )
                    output.write(block)
                    h.update(block)
                    remaining -= len(block)
            parts.append(
                {"filename": name, "bytes": size, "sha256": h.hexdigest()}
            )
            ordinal += 1
    joined, joined_bytes = hashlib.sha256(), 0
    for part in parts:
        h = hashlib.sha256()
        with (directory / part["filename"]).open("rb") as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                joined.update(block)
                h.update(block)
                joined_bytes += len(block)
        if h.hexdigest() != part["sha256"]:
            raise ValueError("A saved delivery part failed verification.")
    after = archive.stat()
    if (
        (before.st_ino, before.st_size, before.st_mtime_ns)
        != (after.st_ino, after.st_size, after.st_mtime_ns)
        or joined_bytes != before.st_size
        or joined.hexdigest() != archive_hash
        or index_path.read_bytes() != index_raw
    ):
        raise ValueError(
            "Delivery bytes do not match one unchanged master snapshot."
        )
    manifest = {
        "schemaVersion": 1,
        "role": "Exact byte delivery, not a separate rules register",
        "masterIndex": str(index_path.relative_to(root)),
        "masterIndexSha256": hashlib.sha256(index_raw).hexdigest(),
        "archive": str(archive.relative_to(root)),
        "archiveBytes": before.st_size,
        "archiveSha256": archive_hash,
        "reassembledBytesVerified": True,
        "partBytes": part_bytes,
        "parts": parts,
        "counts": {
            key: index[key]
            for key in [
                "evidenceOccurrences",
                "distinctContentNodes",
                "sourceSnapshots",
                "sharedDefinitions",
                "sourceBodyFiles",
            ]
        },
        "sourceFrontier": index.get("sourceFrontier"),
        "fullKnownSourceInspectionComplete": False,
    }
    (directory / "delivery-manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n"
    )
    guide = (
        "CURRENT MASTER CORPUS — VERIFIED BYTE DELIVERY\n\n"
        "Use only parts carrying this exact hash prefix: " + prefix + "\n"
        "These supersede earlier delivery parts. Do not mix snapshots.\n"
        "Archive SHA-256: " + archive_hash + "\n"
        "Index SHA-256: " + manifest["masterIndexSha256"] + "\n\n"
        "Download delivery-manifest.json and every listed part into one folder.\n"
        "Join and verify with Python 3 (no extra packages):\n\n"
        "import hashlib, json, pathlib\n"
        "p = pathlib.Path('.')\n"
        "m = json.loads((p / 'delivery-manifest.json').read_text())\n"
        "h = hashlib.sha256()\n"
        "with (p / 'portable-rules-corpus.zip').open('wb') as out:\n"
        "    for part in m['parts']:\n"
        "        part_hash = hashlib.sha256()\n"
        "        with (p / part['filename']).open('rb') as src:\n"
        "            for b in iter(lambda: src.read(1048576), b''):\n"
        "                out.write(b); h.update(b); part_hash.update(b)\n"
        "        assert part_hash.hexdigest() == part['sha256'], part['filename']\n"
        "assert h.hexdigest() == m['archiveSha256'], 'Joined ZIP mismatch'\n"
        "print('Verified. Unzip portable-rules-corpus.zip.')\n\n"
        "Inside the ZIP, start with DATASET-OVERVIEW.md, CLOSEOUT.json and manifest.json.\n"
        "RESUME-QUEUE.json preserves unfinished source work; SECURITY-SCAN.json keeps findings.\n"
        "The JSONL graph and native bodies are the corpus, not a master spreadsheet.\n"
        "Full known-source inspection and nationwide completeness are not certified.\n\n"
        + "\n".join(
            f"{p['filename']}  {p['bytes']} bytes  {p['sha256']}" for p in parts
        )
        + "\n"
    )
    (directory / "README.txt").write_text(guide)
    return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    args = parser.parse_args()
    print(json.dumps(package(args.root), indent=2))
