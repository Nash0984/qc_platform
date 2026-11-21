# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
#
# @file Assemble dated public CMS observations into candidate Rules imports.
# @module tools/dev/assemble_cms_renewal_evidence
# @remarks
# Data handled: public CMS materials, jurisdiction references and cited thresholds.
# Access: developer command reads public sources and writes the explicitly named output; no rule installation.

"""Assemble dated CMS observations in the Rules import format, never as active case rules."""

from __future__ import annotations

import argparse
import json
import re
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parents[2]
CMS = "https://www.medicaid.gov"
LEVELS = f"{CMS}/medicaid/national-medicaid-chip-program-information/medicaid-childrens-health-insurance-program-basic-health-program-eligibility-levels"
PROFILES = f"{CMS}/state-overviews/state-profiles"
AS_OF = "2023-12-01"
FIELDS = (
    "medicaid_infants",
    "medicaid_children_1_to_5",
    "medicaid_children_6_to_18",
    "separate_chip_children",
    "medicaid_pregnancy",
    "chip_pregnancy",
    "medicaid_parent_caretaker",
    "medicaid_adult_expansion",
)


class CmsPage(HTMLParser):
    """Collect published table rows, footnote markers, and profile options."""

    def __init__(self, text: str) -> None:
        """Parse the complete page."""
        super().__init__()
        self.rows: list[list[str]] = []
        self.options: dict[str, str] = {}
        self.content: list[str] = []
        self.row: list[str] | None = None
        self.cell: list[str] | None = None
        self.option: str | None = None
        self.label: list[str] = []
        self.feed(text)

    def handle_starttag(
        self, tag: str, attrs: list[tuple[str, str | None]]
    ) -> None:
        """Track relevant structural markers."""
        if tag == "tr":
            self.row = []
        if tag in ("th", "td") and self.row is not None:
            self.cell = []
        if tag == "sup" and self.cell is not None:
            self.cell.append(" [")
        if tag == "option":
            self.option = dict(attrs).get("value")
            self.label = []

    def handle_endtag(self, tag: str) -> None:
        """Store each completed row and profile option."""
        if tag == "sup" and self.cell is not None:
            self.cell.append("]")
        if (
            tag in ("th", "td")
            and self.cell is not None
            and self.row is not None
        ):
            self.row.append(" ".join("".join(self.cell).split()))
            self.cell = None
        if tag == "tr" and self.row:
            self.rows.append(self.row)
            self.row = None
        if (
            tag == "option"
            and self.option
            and self.option.startswith("/state-overviews/")
        ):
            self.options[" ".join("".join(self.label).split())] = urljoin(
                CMS, self.option
            )
            self.option = None

    def handle_data(self, data: str) -> None:
        """Preserve text and collect the current field."""
        self.content.append(data)
        if self.cell is not None:
            self.cell.append(data)
        if self.option:
            self.label.append(data)


def load(url: str) -> CmsPage:
    """Fetch and parse one CMS page."""
    with urlopen(url, timeout=20) as response:
        return CmsPage(response.read().decode("utf-8"))


def assemble(retrieved_on: str) -> dict:
    """Validate complete roster coverage and generate non-operative observations."""
    levels, profiles = load(LEVELS), load(PROFILES)
    if "as of December 1, 2023" not in " ".join(
        " ".join(levels.content).split()
    ):
        raise ValueError(
            "CMS changed the observation date; verify before generating another edition"
        )
    roster = json.loads(
        (ROOT / "reference_data/jurisdictions.json").read_text()
    )["jurisdictions"]
    by_name = {
        r["name"]: r["id"]
        for r in roster
        if r["type"] in {"state", "federal district", "territory"}
    }
    by_name["US Virgin Islands"] = by_name["U.S. Virgin Islands"]
    urls = {by_name[name]: url for name, url in profiles.options.items()}
    if set(urls) != set(by_name.values()) or len(urls) != 56:
        raise ValueError(
            f"Expected all 56 jurisdictions in CMS profiles; got {len(urls)}"
        )
    header, *rows = levels.rows
    if len(header) != 9 or header[0] != "State":
        raise ValueError("CMS eligibility table columns changed")
    if len(rows) != 51 or any(len(row) != 9 for row in rows):
        raise ValueError(
            "CMS eligibility table must include 51 nine-column state/DC rows"
        )
    rules = []
    seen = set()
    for name_label, *cells in rows:
        name = re.sub(r" \[\d+\]$", "", name_label)
        jurisdiction = by_name[name]
        if jurisdiction in seen or any(
            not re.search(r"\d|N/A|No|Yes", c, re.I) for c in cells
        ):
            raise ValueError(f"Unexpected CMS row: {name} {cells}")
        seen.add(jurisdiction)
        rules.append(
            {
                "id": "medicaid_chip.evidence.cms_magi_income",
                "jurisdiction": jurisdiction,
                "program": "Medicaid and CHIP",
                "kind": "parameter",
                "unit": "json",
                "status": "draft",
                "title": f"CMS reported MAGI income standards — {name}",
                "effective": {"from": AS_OF, "to": AS_OF},
                "value": dict(zip(FIELDS, cells, strict=True)),
                "notes": "Dated CMS observed values only, not a state policy effective date. Use the table's footnotes and state plan: the table omits some groups, includes CHIP-funded Medicaid in child rows, can include Basic Health Program or waiver figures in the adult column, and may convert parent dollar limits to percentages. N/A does not rule out other coverage.",
                "source": {
                    "citation": f"CMS Medicaid and CHIP Eligibility Levels, {name} row (December 1, 2023)",
                    "snippet": " | ".join([name_label, *cells]),
                    "url": LEVELS,
                    "tier": 0,
                    "verifiedBy": "Replit Agent",
                    "verifiedAt": retrieved_on,
                    "governing": [
                        {
                            "identity": "cms-2023-12-01-magi",
                            "citation": "CMS Medicaid and CHIP Eligibility Levels, December 1, 2023",
                            "documentType": "other",
                            "url": LEVELS,
                            "readOnline": True,
                            "retrievedAt": retrieved_on,
                            "reviewedBy": "Replit Agent",
                            "role": "interprets_requirement",
                            "roleExplanation": "Reports principal MAGI coverage groups on one date; does not establish current eligibility law.",
                        }
                    ],
                },
            }
        )
    expected = {
        r["id"] for r in roster if r["type"] in {"state", "federal district"}
    }
    if seen != expected:
        raise ValueError("CMS rows do not match the state/DC roster")
    return {
        "profiles": dict(sorted(urls.items())),
        "rules": sorted(rules, key=lambda r: r["jurisdiction"]),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--retrieved-on", type=date.fromisoformat, required=True
    )
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    data = assemble(str(args.retrieved_on))
    args.output.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
