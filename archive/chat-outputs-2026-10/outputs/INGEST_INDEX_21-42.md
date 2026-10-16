# Mechanical ingest index (batches 21-42)

Raw files are kept byte-for-byte in each batch folder. EXTRACT.json beside them holds the structured extraction (sha256, line counts, imports, exports, route registrations, table/column definitions, UPPER_CASE constants, TODO markers, regulatory citations with line numbers). PDFs have full text (.txt), xlsx sheets are dumped to CSV, zips are unzipped, the gz is decompressed. NOT yet analyzed or judged.

| Batch | Files | Bytes | Lines | Routes | Tables | Constants | Citations |
|---|---|---|---|---|---|---|---|
| batch-21-routes-1 | 20 | 392878 | 10897 | 142 | 0 | 42 | 41 |
| batch-22-routes-2 | 20 | 279610 | 7862 | 83 | 0 | 29 | 98 |
| batch-23-routes-3 | 20 | 542172 | 15513 | 214 | 0 | 34 | 123 |
| batch-24-routes-4 | 20 | 241787 | 6458 | 71 | 0 | 14 | 112 |
| batch-25-seeds-1 | 20 | 153491 | 4595 | 0 | 0 | 25 | 130 |
| batch-26-seeds-2 | 20 | 226440 | 6114 | 0 | 0 | 21 | 118 |
| batch-27-seeds-3 | 20 | 283832 | 8616 | 0 | 0 | 38 | 195 |
| batch-28-seeds-4 | 20 | 434688 | 10755 | 0 | 0 | 77 | 460 |
| batch-29-seeds-5 | 15 | 135689 | 3570 | 0 | 0 | 10 | 293 |
| batch-30-tests-1 | 20 | 204575 | 6574 | 3 | 17 | 0 | 4 |
| batch-31-tests-2 | 13 | 66864 | 2026 | 8 | 0 | 1 | 2 |
| batch-32-misc-ts | 12 | 143335 | 4323 | 0 | 0 | 15 | 64 |
| batch-33-schemas | 1 | 4998 | 133 | 0 | 2 | 0 | 0 |
| batch-34-rules-tm-mjs | 13 | 41244 | 922 | 0 | 0 | 34 | 17 |
| batch-35-sql | 1 | 8830 | 170 | 0 | 0 | 0 | 1 |
| batch-36-json | 5 | 1000337 | 11707 | 0 | 0 | 0 | 395 |
| batch-37-docs | 1 | 5048 | 40 | 0 | 0 | 0 | 2 |
| batch-38-maps | 1 | 93 | 8 | 0 | 0 | 0 | 0 |
| batch-39-tables | 1 | 116752 | 0 | 0 | 0 | 0 | 0 |
| batch-40-pdf | 3 | 6994007 | 18227 | 0 | 0 | 0 | 186 |
| batch-41-archives | 139 | 6967847 | 39862 | 0 | 0 | 129 | 2440 |
| batch-42-data | 2 | 91934626 | 932479 | 0 | 0 | 0 | 0 |
