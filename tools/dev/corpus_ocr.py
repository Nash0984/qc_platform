# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Reads text and word positions from captured images and raster-bearing PDF pages.
# @module tools/dev/corpus_ocr
# @remarks
# Data handled: synthetic/source document imagery and hash-bound derived OCR data.
# Access: fixed local parser commands; no external services, source execution or macros.

"""OCR supplements original byte bodies; recognized text is never governing policy."""

import csv
import io
import json
from pathlib import Path
import shutil
import subprocess
import tempfile


def parse_tsv(text):
    """Parse Tesseract TSV into word records and grouped plain text."""
    rows = list(
        csv.DictReader(
            io.StringIO(text), delimiter="\t", quoting=csv.QUOTE_NONE
        )
    )
    lines = {}
    for row in rows:
        if row.get("level") == "5" and row.get("text"):
            key = tuple(
                row.get(k)
                for k in ["page_num", "block_num", "par_num", "line_num"]
            )
            lines.setdefault(key, []).append(row["text"])
    return {
        "rawTsv": text,
        "wordRecords": rows,
        "plainText": "\n".join(" ".join(words) for words in lines.values()),
    }


def capture_ocr(ledger, root, sha, patterns):
    """Capture hash-bound OCR results for eligible images and PDF pages."""
    parser = shutil.which("tesseract")
    renderer = shutil.which("pdftoppm")
    inspector = shutil.which("pdfimages")
    if not all([parser, renderer, inspector]):
        raise RuntimeError(
            "Corpus OCR requires the configured Tesseract and Poppler tools."
        )
    parser_hash = sha(Path(parser).resolve().read_bytes())
    renderer_hash = sha(Path(renderer).resolve().read_bytes())
    cache = root / "generated-artifacts/corpus-ocr-cache"
    cache.mkdir(parents=True, exist_ok=True)
    counts = {
        "sourceImages": 0,
        "pdfImagePages": 0,
        "cacheReused": 0,
        "completed": 0,
        "noTextRecognized": 0,
        "parserFailures": 0,
    }

    def emit(source, pointer, prepare):
        key = sha(
            json.dumps(
                [
                    source["sha256"],
                    pointer,
                    parser_hash,
                    renderer_hash,
                    "eng",
                    "psm3",
                    "150dpi",
                ]
            ).encode()
        )
        destination = cache / (key + ".json")
        if destination.exists():
            entry = json.loads(destination.read_text())
            result = entry["result"]
            if entry["resultSha256"] != sha(
                json.dumps(result, sort_keys=True).encode()
            ):
                raise ValueError("OCR cache contents changed.")
            counts["cacheReused"] += 1
        else:
            try:
                with tempfile.TemporaryDirectory(prefix="corpus-ocr-") as tmp:
                    image = prepare(Path(tmp))
                    process = subprocess.run(
                        [
                            parser,
                            str(image),
                            "stdout",
                            "-l",
                            "eng",
                            "--psm",
                            "3",
                            "tsv",
                        ],
                        capture_output=True,
                        timeout=120,
                    )
                    if process.returncode:
                        result = {"state": "ocr_parser_error_original_retained"}
                    else:
                        result = {
                            "state": "ocr_completed_not_semantically_reviewed",
                            **parse_tsv(process.stdout.decode("utf-8")),
                        }
            except (
                subprocess.TimeoutExpired,
                subprocess.CalledProcessError,
                UnicodeDecodeError,
            ):
                result = {"state": "ocr_parser_error_original_retained"}
            if any(
                pattern.search(result.get("plainText", "").encode())
                for _, pattern in patterns
            ):
                raise ValueError(
                    "OCR produced credential-like content requiring protected review."
                )
            destination.write_text(
                json.dumps(
                    {
                        "resultSha256": sha(
                            json.dumps(result, sort_keys=True).encode()
                        ),
                        "result": result,
                    },
                    ensure_ascii=False,
                )
                + "\n"
            )
        if any(
            pattern.search(result.get("plainText", "").encode())
            for _, pattern in patterns
        ):
            raise ValueError(
                "A saved OCR capture requires protected credential review."
            )
        if result["state"] == "ocr_parser_error_original_retained":
            counts["parserFailures"] += 1
        else:
            counts["completed"] += 1
            if not result["plainText"].strip():
                counts["noTextRecognized"] += 1
        ledger.add(
            "document_ocr_capture",
            source,
            pointer,
            result,
            {
                "parserBinarySha256": parser_hash,
                "rendererBinarySha256": renderer_hash,
                "language": "eng",
                "runtimeActivation": False,
                "inspection": "Recognized words/positions only; original imagery retained. Not policy validation.",
            },
        )

    for name, descriptor in sorted(ledger.body_files.items()):
        path = ledger.directory / name
        with path.open("rb") as stream:
            signature = stream.read(16)
        source = {"locator": name, "sha256": descriptor["sha256"]}
        if signature.startswith(b"%PDF-"):
            process = subprocess.run(
                [inspector, "-list", str(path)], capture_output=True, timeout=60
            )
            if process.returncode:
                counts["parserFailures"] += 1
                ledger.add(
                    "document_ocr_capture",
                    source,
                    "pdf/image-census",
                    {
                        "state": "pdf_image_census_error_original_retained",
                    },
                )
                continue
            pages = sorted(
                {
                    int(line.split()[0])
                    for line in process.stdout.decode().splitlines()
                    if line.split() and line.split()[0].isdigit()
                }
            )
            for page in pages:
                counts["pdfImagePages"] += 1

                def prepare(tmp, page=page, path=path):
                    output = tmp / "page"
                    subprocess.run(
                        [
                            renderer,
                            "-f",
                            str(page),
                            "-l",
                            str(page),
                            "-r",
                            "150",
                            "-singlefile",
                            "-png",
                            str(path),
                            str(output),
                        ],
                        capture_output=True,
                        timeout=120,
                        check=True,
                    )
                    return output.with_suffix(".png")

                emit(source, "pdf/page/" + str(page) + "/ocr", prepare)
        elif signature.startswith(
            (
                b"\x89PNG",
                b"\xff\xd8\xff",
                b"GIF87a",
                b"GIF89a",
                b"II*\0",
                b"MM\0*",
                b"BM",
            )
        ) or (signature.startswith(b"RIFF") and signature[8:12] == b"WEBP"):
            counts["sourceImages"] += 1
            emit(source, "image/ocr", lambda _, path=path: path)
    return {
        "counts": counts,
        "parserBinarySha256": parser_hash,
        "language": "eng",
        "originalByteBodiesRetained": True,
        "semanticAccuracy": "not_established",
    }
