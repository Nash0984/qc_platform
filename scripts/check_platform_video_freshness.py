#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

#
# @file Fails when a platform video shows portal files that differ from the copy it was recorded from, or is older than the age limit.
# @module scripts/check_platform_video_freshness
# @remarks
# Data handled: none; reads two JSON files and the tracked portal files. It compares file hashes, not git history, so it works in a shallow clone.
# Access: none - read-only developer and CI check.
#

import hashlib
import json
import subprocess
import sys
from datetime import date
from fnmatch import fnmatch
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "scripts" / "platform_video_sources.json"
RECORDINGS = ROOT / "docs" / "platform-video-recordings.json"


def matching_files(files: list[str], patterns: list[str]) -> list[str]:
    """Return the files that any pattern matches; `*` also crosses folders."""
    return [path for path in files if any(fnmatch(path, p) for p in patterns)]


def shown_files(clip_id: str, tracked: list[str], sources: dict) -> list[str]:
    """The tracked files a clip shows, leaving out the ignore list."""
    shown = matching_files(
        tracked, sources["shared"] + sources["clips"][clip_id]
    )
    ignored = set(matching_files(shown, sources.get("ignore", [])))
    return sorted(path for path in shown if path not in ignored)


def hash_files(root: Path, files: list[str]) -> dict[str, str]:
    """SHA-256 of each file, keyed by its path from the repository root."""
    return {
        path: hashlib.sha256((root / path).read_bytes()).hexdigest()
        for path in sorted(files)
    }


def tracked_files(root: Path = ROOT) -> list[str]:
    """Every file git tracks, with paths from the repository root."""
    result = subprocess.run(
        ["git", "-C", str(root), "ls-files"],
        capture_output=True,
        text=True,
        check=True,
    )
    return result.stdout.split()


def stale_reasons(
    recorded: dict[str, str],
    current: dict[str, str],
    recorded_on: str,
    today: date,
    max_age_days: int,
) -> list[str]:
    """List why a clip is out of date: files that changed, appeared or went, and its age."""
    reasons = [
        f"{'new' if path not in recorded else 'changed'}: {path}"
        for path in sorted(current)
        if recorded.get(path) != current[path]
    ]
    reasons += [
        f"removed: {path}" for path in sorted(recorded) if path not in current
    ]
    age = (today - date.fromisoformat(recorded_on)).days
    if age > max_age_days:
        reasons.append(
            f"recorded {age} days ago, over the {max_age_days} day limit"
        )
    return reasons


def main() -> int:
    """Check every recorded clip; print each stale one loudly and return 1 if any is."""
    sources = json.loads(SOURCES.read_text())
    recordings = json.loads(RECORDINGS.read_text())["clips"]
    tracked = tracked_files()
    problems = []
    missing = sorted(set(sources["clips"]) ^ set(recordings))
    if missing:
        problems.append(
            "Clips in only one of scripts/platform_video_sources.json and "
            f"docs/platform-video-recordings.json: {', '.join(missing)}"
        )
    for clip_id in sorted(set(sources["clips"]) & set(recordings)):
        record = recordings[clip_id]
        files = shown_files(clip_id, tracked, sources)
        if not files or not record.get("files"):
            problems.append(
                f"{clip_id}: no source files matched scripts/platform_video_sources.json, "
                "or none were recorded, so freshness cannot be checked."
            )
            continue
        reasons = stale_reasons(
            record["files"],
            hash_files(ROOT, files),
            record["recordedOn"],
            date.today(),
            sources["maxAgeDays"],
        )
        if reasons:
            shown = reasons[:8]
            more = len(reasons) - len(shown)
            problems.append(
                f"{clip_id} is STALE (recorded {record['recordedOn']} from {record['recordedFrom'][:8]}):\n"
                + "\n".join(f"    {reason}" for reason in shown)
                + (f"\n    ...and {more} more" if more > 0 else "")
            )
    if not problems:
        print(f"All {len(recordings)} platform videos are current.")
        return 0
    bar = "!" * 72
    print(bar, file=sys.stderr)
    print("PLATFORM VIDEOS ARE OUT OF DATE", file=sys.stderr)
    print(bar, file=sys.stderr)
    print("\n\n".join(problems), file=sys.stderr)
    print(
        "\nRe-record with: bash scripts/browser_tests.sh test/platform_video_recording.browser.ts"
        " && npm run videos:render-platform, then commit docs/platform-video-recordings.json"
        " and copy the videos to both site repositories.",
        file=sys.stderr,
    )
    print(bar, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
