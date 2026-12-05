# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

#
# @file Tests which file differences and which ages make a platform video stale, and that the check needs no git history.
# @module platform_video_freshness_test
# @remarks
# Data handled: none; tests fixed in-memory paths and dates and a temporary folder.
# Access: none - isolated unit test.
#

import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

from scripts.check_platform_video_freshness import (
    RECORDINGS,
    SOURCES,
    hash_files,
    matching_files,
    shown_files,
    stale_reasons,
)

SAMPLE = {
    "maxAgeDays": 90,
    "ignore": ["portal/lib/manifest.json"],
    "shared": ["portal/design-systems/*"],
    "clips": {
        "04-casework": ["portal/pages/cases.tsx", "portal/pages/rules/*"]
    },
}


def stale(recorded, current, recorded_on="2026-12-05", today=date(2026, 12, 6)):
    """Reasons for a clip with these recorded and current hashes."""
    return stale_reasons(recorded, current, recorded_on, today, 90)


class VideoFreshnessTest(unittest.TestCase):
    """A video is stale when a file it shows differs, or it is too old."""

    def test_changed_new_and_removed_files_make_it_stale(self):
        """List each difference once, in a fixed order."""
        self.assertEqual(
            stale(
                {"a": "1", "b": "1", "c": "1"}, {"a": "1", "b": "2", "d": "1"}
            ),
            ["changed: b", "new: d", "removed: c"],
        )

    def test_identical_files_leave_it_current(self):
        """No differences and a young recording means no reasons."""
        self.assertEqual(stale({"a": "1", "b": "2"}, {"b": "2", "a": "1"}), [])

    def test_age_over_the_limit_makes_it_stale(self):
        """91 days old fails; exactly 90 days passes."""
        old = stale({}, {}, "2026-01-01", date(2026, 4, 2))
        self.assertEqual(old, ["recorded 91 days ago, over the 90 day limit"])
        self.assertEqual(stale({}, {}, "2026-01-01", date(2026, 4, 1)), [])

    def test_nested_folders_match_and_the_ignore_list_is_left_out(self):
        """`*` crosses folders; ignored files never count as shown."""
        tracked = [
            "portal/design-systems/a/b.css",
            "portal/pages/rules/x/y.tsx",
            "portal/lib/manifest.json",
            "server/app.ts",
        ]
        self.assertEqual(
            matching_files(
                tracked, SAMPLE["shared"] + SAMPLE["clips"]["04-casework"]
            ),
            ["portal/design-systems/a/b.css", "portal/pages/rules/x/y.tsx"],
        )
        sources = dict(SAMPLE, shared=SAMPLE["shared"] + ["portal/lib/*"])
        self.assertEqual(
            shown_files("04-casework", tracked, sources),
            ["portal/design-systems/a/b.css", "portal/pages/rules/x/y.tsx"],
        )

    def test_hashes_come_from_files_on_disk_with_no_git_history(self):
        """Change a file's content and its hash changes, with no repository at all."""
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "a.css").write_text("one")
            before = hash_files(root, ["a.css"])
            (root / "a.css").write_text("two")
            after = hash_files(root, ["a.css"])
        self.assertEqual(stale(before, after), ["changed: a.css"])

    def test_every_recorded_clip_has_a_source_list_and_recorded_files(self):
        """The two JSON files name the same clips, and each clip has hashes."""
        sources = json.loads(SOURCES.read_text())["clips"]
        recordings = json.loads(RECORDINGS.read_text())["clips"]
        self.assertEqual(sorted(sources), sorted(recordings))
        for clip_id, record in recordings.items():
            self.assertTrue(record["files"], clip_id)


if __name__ == "__main__":
    unittest.main()
