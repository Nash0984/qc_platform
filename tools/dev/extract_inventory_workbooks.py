# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Captures full workbook grids and reconstructs segmented JSON payloads.
# @module tools/dev/extract_inventory_workbooks
# @remarks
# Data handled: owner-authorized historical inventories; original bytes and scalar types retained.
# Access: local source files only; no database, external link, macro or formula execution.

"""Extract every sheet and cell from recovered inventories without executing formulas."""

import argparse
import csv
import hashlib
import json
from pathlib import Path
import posixpath
import re
import tempfile
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path("generated-artifacts/source-census/jawnarch-prior-inventory")
OUT = Path("generated-artifacts/source-census/workbook-grids")
CAPTURE = Path("research/rules-mining/recovered-jawnarch")
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def sha(content: bytes) -> str:
    """Return the SHA-256 identity of exact source bytes."""
    return hashlib.sha256(content).hexdigest()


def xml(content: bytes) -> ET.Element:
    """Parse workbook XML while refusing entity declarations."""
    if b"<!DOCTYPE" in content.upper() or b"<!ENTITY" in content.upper():
        raise ValueError(
            "DTD/entity declarations are not allowed in workbook XML."
        )
    return ET.fromstring(content)


def cell_value(cell: ET.Element, shared: list[str]) -> dict:
    """Preserve a cell's type, raw value, formula and style without execution."""
    kind = cell.get("t", "n")
    value = cell.find("x:v", NS)
    formula = cell.find("x:f", NS)
    raw = value.text if value is not None else None
    if kind == "inlineStr":
        raw = "".join(t.text or "" for t in cell.findall(".//x:t", NS))
    elif kind == "s":
        raw = shared[int(raw)] if raw is not None else None
    return {
        "cell": cell.get("r"),
        "type": kind,
        "value": raw,
        "formula": formula.text if formula is not None else None,
        "style": cell.get("s"),
    }


def sheets(path: Path):
    """Read every worksheet, including hidden sheets, from a bounded archive."""
    with zipfile.ZipFile(path) as book:
        members = book.infolist()
        if (
            len(members) > 500
            or sum(m.file_size for m in members) > 150_000_000
        ):
            raise ValueError("Workbook exceeds the bounded extraction limit.")
        if book.testzip() is not None:
            raise ValueError("Workbook ZIP integrity failed.")
        names = set(book.namelist())
        if len(names) != len(members):
            raise ValueError(
                "Duplicate ZIP member names make the workbook ambiguous."
            )
        workbook = xml(book.read("xl/workbook.xml"))
        rels = xml(book.read("xl/_rels/workbook.xml.rels"))
        targets = {r.get("Id"): r for r in rels}
        shared = []
        if "xl/sharedStrings.xml" in names:
            shared = [
                "".join(t.text or "" for t in si.findall(".//x:t", NS))
                for si in xml(book.read("xl/sharedStrings.xml"))
            ]
        metadata = {
            "members": [
                {
                    "path": m.filename,
                    "bytes": m.file_size,
                    "sha256": sha(book.read(m)),
                }
                for m in members
            ],
            "workbookMetadataXml": ET.tostring(workbook, encoding="unicode"),
        }
        for sheet in workbook.findall("x:sheets/x:sheet", NS):
            relationship = targets[sheet.get(REL)]
            if relationship.get("TargetMode") == "External":
                raise ValueError("A worksheet cannot be an external link.")
            target = relationship.get("Target", "")
            member = posixpath.normpath(
                target.lstrip("/") if target.startswith("/") else "xl/" + target
            )
            if not member.startswith("xl/") or ".." in Path(member).parts:
                raise ValueError("Unsafe worksheet member path.")
            grid = xml(book.read(member))
            rows = [
                {
                    "row": int(row.get("r", "0")),
                    "attributes": row.attrib,
                    "cells": [cell_value(c, shared) for c in row],
                }
                for row in grid.findall("x:sheetData/x:row", NS)
            ]
            extras = [
                ET.tostring(child, encoding="unicode")
                for child in grid
                if child.tag != f"{{{NS['x']}}}sheetData"
            ]
            yield {
                "name": sheet.get("name"),
                "state": sheet.get("state", "visible"),
                "sheetId": sheet.get("sheetId"),
                "member": member,
                "rows": rows,
                "nonGridXml": extras,
                "bookMetadata": metadata,
            }


def values(row: dict) -> dict[str, str]:
    """Index captured text by its original spreadsheet column reference."""
    return {
        re.sub(r"\d+$", "", c["cell"]): c["value"] or "" for c in row["cells"]
    }


def structured_payloads(sheet: dict, workbook: dict) -> list[dict]:
    """Reconstruct all segmented JSON records with exact workbook anchors."""
    rows = sheet["rows"]
    if not rows or values(rows[0]).get("D") != "Complete parsed payload":
        raise ValueError("The prior structured-payload sheet schema changed.")
    result = []
    index = 1
    while index < len(rows):
        first = values(rows[index])
        match = re.fullmatch(r"1/([1-9]\d*)", first.get("G", ""))
        if not match:
            raise ValueError("Payload segment does not start at 1.")
        count = int(match[1])
        chunks = rows[index : index + count]
        if len(chunks) != count:
            raise ValueError("Payload segments are incomplete.")
        text = []
        for part, row in enumerate(chunks, 1):
            current = values(row)
            if current.get("G") != f"{part}/{count}" or any(
                current.get(k) != first.get(k)
                for k in ["A", "B", "C", "E", "F"]
            ):
                raise ValueError(
                    "Payload segments disagree on their source identity."
                )
            text.append(current.get("D", ""))
        payload = json.loads("".join(text))
        result.append(
            {
                "sourcePath": first["A"],
                "sourcePointer": first["B"],
                "sourceSha256": first["E"],
                "claimedRepresentation": first["C"],
                "sourceEvidenceLimit": first["F"],
                "workbook": {
                    **workbook,
                    "sheet": sheet["name"],
                    "rows": [r["row"] for r in chunks],
                },
                "payload": payload,
            }
        )
        index += count
    return result


def schema_capture(path: Path, register_date: str | None) -> dict:
    """Summarize every schema row, without inferring policy scope from names."""
    with path.open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        rows = list(reader)
        if not {
            "table_schema",
            "table_name",
            "column_name",
            "data_type",
        }.issubset(reader.fieldnames or []):
            raise ValueError("Historical schema CSV fields changed.")
    tables = {}
    identities = set()
    for row in rows:
        key = (row["table_schema"], row["table_name"])
        tables[key] = tables.get(key, 0) + 1
        identities.add((*key, row["column_name"]))
    schemas = []
    for name in sorted({schema for schema, _ in tables}):
        scoped = [
            (key, count) for key, count in tables.items() if key[0] == name
        ]
        schemas.append(
            {
                "schema": name,
                "tableCount": len(scoped),
                "columnRows": sum(count for _, count in scoped),
            }
        )
    return {
        "schemaVersion": 1,
        "sourceLocator": str(path),
        "sourceSha256": sha(path.read_bytes()),
        "registerDate": register_date,
        "queryObservedAt": None,
        "inspection": "metadata_read",
        "tableCount": len(tables),
        "columnRows": len(rows),
        "distinctColumnIdentities": len(identities),
        "duplicateColumnOccurrences": len(rows) - len(identities),
        "schemas": schemas,
        "tables": [
            {"schema": key[0], "table": key[1], "columnRows": count}
            for key, count in sorted(tables.items())
        ],
        "limitation": "Historical schema metadata, not current database contents, table-row inspection, rule counts or policy coverage. No table was excluded by name.",
    }


def extract(check: bool) -> None:
    """Rebuild or verify the complete workbook and historical schema captures."""
    prior = json.loads((CAPTURE / "processing-manifest.json").read_text())
    books = []
    payloads = []
    for report in prior["reports"]:
        name = Path(report["path"]).name
        if not name.endswith(".xlsx"):
            continue
        path = ROOT / name
        content = path.read_bytes()
        if sha(content) != report["sha256"] or len(content) != report["bytes"]:
            raise ValueError(
                "Recovered workbook does not match the prior manifest."
            )
        identity = {"name": name, "sha256": sha(content)}
        captured_sheets = []
        grid_path = OUT / (name + ".jsonl")
        grid_lines = []
        for sheet in sheets(path):
            data_rows = max(0, len(sheet["rows"]) - 1)
            if data_rows != report["sheetRows"][sheet["name"]]:
                raise ValueError(
                    f"Prior row-count mismatch: {name}/{sheet['name']}"
                )
            captured_sheets.append(
                {
                    "name": sheet["name"],
                    "state": sheet["state"],
                    "sheetId": sheet["sheetId"],
                    "dataRows": data_rows,
                    "cells": sum(len(r["cells"]) for r in sheet["rows"]),
                    "formulaCells": sum(
                        c["formula"] is not None
                        for r in sheet["rows"]
                        for c in r["cells"]
                    ),
                    "nonGridXml": sheet["nonGridXml"],
                }
            )
            for row in sheet["rows"]:
                grid_lines.append(
                    json.dumps(
                        {**identity, "sheet": sheet["name"], **row},
                        ensure_ascii=False,
                    )
                )
            if sheet["name"] == "Structured rule payloads":
                payloads.extend(structured_payloads(sheet, identity))
            metadata = sheet["bookMetadata"]
        grid_bytes = ("\n".join(grid_lines) + "\n").encode("utf-8")
        books.append(
            {
                **identity,
                "rawLocator": str(path),
                "completeGridLocator": str(grid_path),
                "gridSha256": sha(grid_bytes),
                "sheets": captured_sheets,
                "parts": metadata["members"],
                "workbookMetadataXml": metadata["workbookMetadataXml"],
                "inspection": "extracted_not_semantically_reviewed",
            }
        )
        if not check:
            OUT.mkdir(parents=True, exist_ok=True)
            grid_path.write_bytes(grid_bytes)
        elif not grid_path.exists() or sha(grid_path.read_bytes()) != sha(
            grid_bytes
        ):
            raise ValueError(
                "Complete workbook grid export is missing or stale."
            )
    outputs = {
        CAPTURE / "database-schema-capture.json": schema_capture(
            CAPTURE / "helium-schema-columns.csv",
            json.loads((CAPTURE / "findings.json").read_text())["date"],
        ),
        CAPTURE / "workbook-capture.json": {
            "schemaVersion": 1,
            "workbooks": books,
            "limitation": "Complete cell extraction and manifest agreement are not semantic inspection, source authority, approval or installation.",
        },
        CAPTURE / "workbook-payloads.json": {
            "schemaVersion": 1,
            "records": payloads,
            "inspection": "extracted_not_semantically_reviewed",
            "limitation": "All segmented JSON payloads were reconstructed. Prior source labels and approval claims are not current policy validation.",
        },
    }
    for path, value in outputs.items():
        text = json.dumps(value, indent=2, ensure_ascii=False) + "\n"
        if check:
            if not path.exists() or path.read_text() != text:
                raise ValueError(f"Workbook-derived register is stale: {path}")
        else:
            path.write_text(text)
    print(
        f"Verified {len(books)} workbooks, {sum(len(b['sheets']) for b in books)} sheets and {len(payloads)} reconstructed payloads. No policy activated."
    )


def self_test() -> None:
    """Exercise synthetic extraction, reconstruction and input-safety fixtures."""
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "synthetic.xlsx"
        with zipfile.ZipFile(path, "w") as book:
            book.writestr(
                "xl/workbook.xml",
                f'<workbook xmlns="{NS["x"]}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Tax" sheetId="1" state="hidden" r:id="rId1"/></sheets></workbook>',
            )
            book.writestr(
                "xl/_rels/workbook.xml.rels",
                '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
            )
            book.writestr(
                "xl/worksheets/sheet1.xml",
                f'<worksheet xmlns="{NS["x"]}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>synthetic tax year</t></is></c><c r="B1"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>',
            )
        result = list(sheets(path))
        assert result[0]["state"] == "hidden"
        assert result[0]["rows"][0]["cells"][0]["value"] == "synthetic tax year"
        assert result[0]["rows"][0]["cells"][1]["formula"] == "1+1"
        assert result[0]["rows"][0]["cells"][1]["value"] == "2"
        catalog = Path(directory) / "synthetic.csv"
        catalog.write_text(
            "table_schema,table_name,column_name,data_type\n"
            "synthetic_benefits,rules,id,text\n"
            "synthetic_tax,rules,id,text\n"
            "synthetic_tax,rules,id,text\n"
        )
        summary = schema_capture(catalog, None)
        assert summary["tableCount"] == 2
        assert summary["columnRows"] == 3
        assert summary["duplicateColumnOccurrences"] == 1
        assert summary["queryObservedAt"] is None
    text = '{"program":"synthetic_tax","taxYear":2025}'

    def row(number: int, payload: str, segment: str) -> dict:
        fields = {
            "A": "synthetic/source.json",
            "B": "$",
            "C": "Synthetic fixture",
            "D": payload,
            "E": "a" * 64,
            "F": "Synthetic only",
            "G": segment,
        }
        return {
            "row": number,
            "cells": [
                {"cell": f"{k}{number}", "value": v} for k, v in fields.items()
            ],
        }

    fixture = {
        "name": "Structured rule payloads",
        "rows": [
            row(1, "Complete parsed payload", "segment"),
            row(2, text[:20], "1/2"),
            row(3, text[20:], "2/2"),
        ],
    }
    reconstructed = structured_payloads(
        fixture, {"name": "synthetic.xlsx", "sha256": "b" * 64}
    )
    assert reconstructed[0]["payload"]["taxYear"] == 2025
    assert reconstructed[0]["workbook"]["rows"] == [2, 3]
    fixture["rows"][2]["cells"][-1]["value"] = "1/2"
    try:
        structured_payloads(fixture, {"name": "synthetic.xlsx"})
    except ValueError:
        pass
    else:
        raise AssertionError("Inconsistent segments were not refused.")
    try:
        xml(b'<!DOCTYPE a [<!ENTITY x "unsafe">]><a>&x;</a>')
    except ValueError:
        pass
    else:
        raise AssertionError("DTD input was not refused.")
    print(
        "Synthetic hidden-sheet, raw-value, formula, segmented-payload and XML safety checks passed."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    options = parser.parse_args()
    if options.self_test:
        self_test()
    else:
        extract(options.check)
