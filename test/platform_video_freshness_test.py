# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

#
# @file Tests which changed files and which ages make a platform video stale.
# @module platform_video_freshness_test
# @remarks
# Data handled: none; tests fixed in-memory paths and dates.
# Access: none - isolated unit test.
#

import json
import unittest
from datetime import date

from scripts.check_platform_video_freshness import (
    RECORDINGS,
    SOURCES,
    matching_files,
    stale_reasons,
)

SAMPLE = {
    "maxAgeDays": 90,
    "shared": ["portal/design-systems/*"],
    "clips": {
        "04-casework": ["portal/pages/cases.tsx", "portal/pages/rules/*"]
    },
}


class VideoFreshnessTest(unittest.TestCase):
    """A video is stale when a file it shows changed, or it is too old."""

    def test_a_changed_page_the_clip_shows_makes_it_stale(self):
        """Report the changed page and nothing else."""
        reasons = stale_reasons(
            "04-casework",
            ["portal/pages/cases.tsx", "server/app.ts"],
            "2026-12-05",
            date(2026, 12, 6),
            SAMPLE,
        )
        self.assertEqual(reasons, ["changed: portal/pages/cases.tsx"])

    def test_shared_design_files_and_nested_folders_match(self):
        """`*` crosses folders, so nested design-system and rules files count."""
        self.assertEqual(
            matching_files(
                ["portal/design-systems/a/b.css", "portal/pages/rules/x/y.tsx"],
                SAMPLE["shared"] + SAMPLE["clips"]["04-casework"],
            ),
            ["portal/design-systems/a/b.css", "portal/pages/rules/x/y.tsx"],
        )

    def test_a_change_to_a_page_it_does_not_show_leaves_it_current(self):
        """Server and unrelated page edits do not make the clip stale."""
        self.assertEqual(
            stale_reasons(
                "04-casework",
                ["portal/pages/qa_audits.tsx", "server/app.ts"],
                "2026-12-05",
                date(2026, 12, 6),
                SAMPLE,
            ),
            [],
        )

    def test_age_over_the_limit_makes_it_stale(self):
        """91 days old fails; exactly 90 days passes."""
        old = stale_reasons(
            "04-casework", [], "2026-01-01", date(2026, 4, 2), SAMPLE
        )
        self.assertEqual(old, ["recorded 91 days ago, over the 90 day limit"])
        edge = stale_reasons(
            "04-casework", [], "2026-01-01", date(2026, 4, 1), SAMPLE
        )
        self.assertEqual(edge, [])

    def test_every_recorded_clip_has_a_source_list(self):
        """The two JSON files name the same clips."""
        sources = json.loads(SOURCES.read_text())["clips"]
        recordings = json.loads(RECORDINGS.read_text())["clips"]
        self.assertEqual(sorted(sources), sorted(recordings))


if __name__ == "__main__":
    unittest.main()
