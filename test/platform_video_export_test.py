# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

#
# @file Tests caption timestamp formatting and text escaping.
# @module platform_video_export_test
# @remarks
# Data handled: none; tests fixed in-memory timestamps and strings.
# Access: none - isolated unit test.
#

import unittest

from scripts.render_platform_videos import (
    ass_time,
    caption_end,
    safe_text,
    vtt_time,
)


class CaptionExportTest(unittest.TestCase):
    """Keep caption timing and text safe for browser-produced recordings."""

    def test_caption_times_roll_over(self):
        """Carry fractional seconds without producing invalid timestamps."""
        self.assertEqual(ass_time(59.999), "0:01:00.00")
        self.assertEqual(ass_time(3661.25), "1:01:01.25")
        self.assertEqual(vtt_time(59.999), "00:00:59.999")
        self.assertEqual(vtt_time(3600), "01:00:00.000")

    def test_caption_text_cannot_inject_ass_commands(self):
        """Treat backslashes and braces as text rather than ASS markup."""
        self.assertEqual(safe_text(r"{\pos(0,0)}"), "( pos(0,0))")
        self.assertEqual(safe_text("Read the source"), "Read the source")

    def test_caption_ends_at_its_own_time_never_after_the_next_step(self):
        """End a caption at `until`, not at the next step, and never past the next step."""
        self.assertEqual(caption_end({"at": 5.0, "until": 9.0}, 12.0), 9.0)
        self.assertEqual(caption_end({"at": 5.0, "until": 9.0}, 8.0), 8.0)
        self.assertEqual(caption_end({"at": 5.0}, 12.0), 12.0)


if __name__ == "__main__":
    unittest.main()
