#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

#
# @file Fails when a platform video shows portal files that changed after it was recorded, or is older than the age limit.
# @module scripts/check_platform_video_freshness
# @remarks
# Data handled: none; reads two JSON files and git history.
# Access: none - read-only developer and CI check.
#

import json
import subprocess
import sys
from datetime import date
from fnmatch import fnmatch
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "scripts" / "platform_video_sources.json"
RECORDINGS = ROOT / "docs" / "platform-video-recordings.json"


def matching_files(changed: list[str], patterns: list[str]) -> list[str]:
    """Return the changed files that any pattern matches; `*` also crosses folders."""
    return [path for path in changed if any(fnmatch(path, p) for p in patterns)]


def stale_reasons(
    clip_id: str,
    changed: list[str],
    recorded_on: str,
    today: date,
    sources: dict,
) -> list[str]:
    """List why a clip is out of date: files it shows that changed, and its age."""
    patterns = sources["shared"] + sources["clips"][clip_id]
    reasons = [f"changed: {path}" for path in matching_files(changed, patterns)]
    age = (today - date.fromisoformat(recorded_on)).days
    if age > sources["maxAgeDays"]:
        reasons.append(
            f"recorded {age} days ago, over the {sources['maxAgeDays']} day limit"
        )
    return reasons


def changed_since(commit: str) -> list[str]:
    """Files that differ between a recording commit and the current commit."""
    result = subprocess.run(
        ["git", "diff", "--name-only", commit, "HEAD"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(
            f"Cannot compare with recording commit {commit}: {result.stderr.strip()}. "
            "Fetch full history (git fetch --unshallow) and run again."
        )
    return result.stdout.split()


def main() -> int:
    """Check every recorded clip; print each stale one loudly and return 1 if any is."""
    sources = json.loads(SOURCES.read_text())
    recordings = json.loads(RECORDINGS.read_text())["clips"]
    problems = []
    missing = sorted(set(sources["clips"]) ^ set(recordings))
    if missing:
        problems.append(
            "Clips in only one of scripts/platform_video_sources.json and "
            f"docs/platform-video-recordings.json: {', '.join(missing)}"
        )
    for clip_id in sorted(set(sources["clips"]) & set(recordings)):
        record = recordings[clip_id]
        reasons = stale_reasons(
            clip_id,
            changed_since(record["recordedFrom"]),
            record["recordedOn"],
            date.today(),
            sources,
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
