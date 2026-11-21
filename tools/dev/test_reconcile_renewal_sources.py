# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
#
# @file Test exact source links and unresolved candidates in the renewal-source review queue.
# @module tools/dev/test_reconcile_renewal_sources
# @remarks
# Data handled: synthetic captures and temporary local outputs only.
# Access: local tests only.

"""Verify exact links and unresolved candidates survive renewal-source reconciliation."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from reconcile_renewal_sources import encode, reconcile, record_digest


class ReconciliationTest(unittest.TestCase):
    """Use only synthetic files to exercise the complete offline path."""

    def test_distinguishes_byte_matches_rule_versions_and_size_leads(self):
        """A shared size, rule key, or topic must not produce a false exact match."""
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            record = {
                "id": "medicaid.test.example",
                "jurisdiction": "XX",
                "effective": {"from": "2026-01-01"},
                "program": "Medicaid",
                "title": "Medicaid renewal income check example",
                "status": "draft",
                "source": {"citation": "Synthetic"},
                "value": 127,
            }
            bundle = root / "proposals.json"
            bundle.write_text(encode({"rules": [record]}))
            variants = [
                record,
                {**record, "value": 133},
                {"value": "Medicaid renewal hearing note"},
                {"value": "Report on computer chip manufacturing costs"},
                {"value": "Unrelated program material"},
            ]
            content_ids = [f"urn:content:{record_digest(v)}" for v in variants]
            content_file = root / "contents.jsonl"
            content_file.write_text(
                "".join(
                    encode({"id": ci, "value": value})
                    for ci, value in zip(content_ids, variants, strict=True)
                )
            )
            sha = "a" * 64
            (root / "sources.jsonl").write_text(
                encode({"id": "s1", "sha256": sha, "locator": "bundle.tar.gz"})
            )
            (root / "evidence.jsonl").write_text(
                "".join(
                    encode(
                        {
                            "id": f"e{i}",
                            "kind": "synthetic",
                            "contentId": ci,
                            "sourceId": "s1",
                            "sourcePointer": f"/rows/{i}",
                            "originalMetadata": {
                                "sourceRecord": {
                                    **value,
                                    "effectiveFrom": "2026-01-01",
                                }
                            }
                            if i < 2
                            else {},
                        }
                    )
                    for i, (ci, value) in enumerate(
                        zip(content_ids, variants, strict=True)
                    )
                )
            )
            fake = {
                "name": "Medicaid renewal workbook.xlsx",
                "size": "123",
                "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            }
            page = root / "drive-page.json"
            page.write_text(
                encode(
                    {
                        "files": [
                            {**fake, "id": "known", "sha256Checksum": sha},
                            {
                                **fake,
                                "id": "lookalike",
                                "sha256Checksum": "b" * 64,
                            },
                            {
                                "name": "CHIP appeal manual",
                                "mimeType": "application/vnd.google-apps.document",
                                "id": "native",
                            },
                        ]
                    }
                )
            )
            out = root / "out"
            result = reconcile(root, [page], [bundle], out)
            self.assertEqual(result["evidenceTraversed"], 5)
            self.assertEqual(result["contentsTraversed"], 5)
            # A general source mention stays a candidate, not a validated rule;
            # these unrelated computer-chip and other records are not selected.
            self.assertEqual(
                result["candidateOccurrencesByImportLink"],
                {
                    "exact_app_import_record": 1,
                    "same_rule_key_content_not_verified": 1,
                    "not_linked_to_checked_bundles": 1,
                },
            )
            self.assertEqual(
                result["candidateOccurrencesByExtension"], {".tar.gz": 3}
            )
            self.assertEqual(
                result["providerCandidatesByState"],
                {
                    "exact_captured_bytes": 1,
                    "similar_size_and_format_only": 1,
                    "metadata_only_body_not_verified": 1,
                },
            )
            first, second, third = map(
                json.loads,
                (out / "captured-candidates.jsonl").read_text().splitlines(),
            )
            self.assertEqual(
                first["checkedImportBundles"]["records"][0]["pointer"],
                "/rules/0",
            )
            self.assertEqual(second["sourcePointer"], "/rows/1")
            self.assertIsNone(third["recordFields"]["jurisdiction"])
            self.assertNotIn(
                "Synthetic", (out / "captured-candidates.jsonl").read_text()
            )


if __name__ == "__main__":
    unittest.main()
