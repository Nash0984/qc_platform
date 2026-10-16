# Stage 3 notes: data objects, routes, coverage, fns310, Drive digests, software model (2026-10-07)

## Read status
Read in full: DATA_OBJECTS.md, BUSINESS_RULES_ROUTES.md, ROUTE_INVENTORY.md, SECURITY_FINDINGS.md, route-inventory.csv, capability-coverage-matrix.md, CODE_VS_HANDBOOK.md, FNS310_WORKFLOW.md, state_coverage_matrix.csv, verification-evidence.json, apply_migrations.py, INGEST_INDEX_21-42.md, five Drive digests, SOFTWARE_MODEL.md (808 lines).
Tabulated only (not read line by line): rule-index.csv, content-manifest.json.
Not read: software-model.json, .mermaid, build_model.py.

## rule-index.csv (161 rules)
- Category: Validation 76, Calculation 70, Policy 12, Lifecycle 3.
- Priority: P0 85, P1 76.
- Confidence: High 122, Medium 28, Low 11.
- needs_sme: 150 of 161. Almost nothing is validated, so the rule set is candidate material for SME review, not a spec.

## content-manifest.json (569 entries, 35.2 MB)
- 509 .ts, 15 .tm, 15 .mjs, 6 .zip, 6 .json, 4 .map, 3 .md, 3 .pdf.
- Tags: up1 422, up2 186, ingest 159, staged 20. 241 groups are duplicates.
- Only 159 entries have ingest output. 410 have none, and these are the "never judged" files.

## Stage 3 conclusions
1. Read-status gap: ingest batches 21-42 (about 3,000 files) were extracted mechanically and never judged. 410 manifest entries have no ingest output.
2. Route rules (162-185) and the 160-endpoint inventory list the inbound surface an IEE exposes. The QC system reads from it and ports none of it.
3. The coverage matrix was written against the JAWN review. Re-scope it for qc-platform in Stage 4.
4. Unread cards: qcPredictionBase, fnsElementLookup, qcOutcomeLabeler, qcModelConfig, snapQcFeatureVector, medicaidPermElements, qcRegressionTrees.routes. These stay open until read against the cards.
