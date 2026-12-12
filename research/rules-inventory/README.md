# United States tax and benefits rules corpus — holistic overview

**Generated from the shared master and bound source projection. This is a derived reading guide, not a separate register.**

## Closeout decision and findings
Consolidated captured-corpus handoff with an explicit unfinished source frontier. This does not certify complete inspection of every known source or complete nationwide coverage.

**Delivered:** the consolidated captured corpus, source/review history, full-dataset accounting, shared keys, findings and a resumable frontier. **Not claimed:** complete nationwide inspection, a unique legal-rule total, activation of captured policies or production readiness.

| Bounded completed read | Population |
| --- | --- |
| Complete captured SQL definitions, technically reviewed | 1856 |
| Complete captured workbook payload records | 389 |
| Archive members read and matched to the exact Git tree | 5343 |

### Adjudicated findings
| Finding | Disposition | Meaning |
| --- | --- | --- |
| F001 | confirmed_within_record | The Philadelphia LOOP source record uses assessed_value_cents <= 3500000, which equals $35,000, while its prose says $350,000. Its code also references an identifier not listed in that record's input interface. |
| F002 | confirmed_within_record | The Texas TANF source expression lacks the employment-month branch described by its accompanying prose. |
| F003 | rejected_model_warning | 200000 cents correctly equals $2,000. The model's currency-mismatch warning was false. |
| F004 | context_needed | Record-level interface, unit, period or encoding context remains unresolved. External guards and bindings may exist elsewhere. |

These are source-record findings, not portfolio-wide deficiency or current-law conclusions. Original logic/prose and rejected model warnings remain separately attributable in the review ledgers.

### Explicit source-content frontier
| Measure | Current captured accounting |
| --- | --- |
| Latest listed Drive identities | 26585 |
| Earlier identities absent from latest listing; unresolved, not excluded | 24 |
| Distinct provider hashes not matched to source/native-body hashes | 13168 |
| Bytes represented by unmatched provider hashes | 100251763982 |
| Unmatched provider bodies above 512 MiB | 33 |

Unmatched bytes are **not** a count of new rules or proof that no matching logic exists in another representation. Native documents/workbooks lack these binary checksums and need separate content review. The next workbook's full response exceeded 128 MiB; no completed capture was claimed. Use bounded ranges rather than repeating that full-response request.

### Security and release decision
**No-go for a production-readiness claim.** The scan returned zero dataflow findings, two high dependency findings for the same Zod issue in the separate mockup sandbox's two lockfiles, and four medium legacy federated-auth redirect findings. Callback return paths are same-origin fragments; provider destinations come from configured identity providers. Raw findings remain in the verification report; this is not advertised as a clean security scan. Nothing was deployed.

Machine handoff: `CLOSEOUT.json`, `RESUME-QUEUE.json` and `manifest.json.sourceFrontier`. These are findings/checkpoints within the same master snapshot, not additional rules registers.

## Scope and overall assessment
All United States social safety-net benefits and tax programs, at every applicable federal, state, DC, territorial, tribal, county, city, special district and other jurisdictional level, including historical rules, cross-program interactions, policy parameters, axioms and process logic. No fixed program list or application schema determines inclusion.

This product-neutral evidence graph brings together policy candidates, parameters, solver expressions, decision/workflow logic, database definitions, tests, source code, workbook cells and provenance. It is not limited to SNAP or QC Platform. These representations overlap; their counts cannot be added into a legal-rule total.

The captured material is reusable now for source-backed development and review. National completeness, current legal validity, full semantic inspection and runtime readiness are not established by capture counts. Unknown coverage does not mean the underlying rules or programs are absent.

## Whole-dataset accounting
| Measure | Count | Meaning |
| --- | --- | --- |
| Evidence occurrences | 1,205,224 | Source-specific observations |
| Distinct content nodes | 714,508 | Exact payloads, not unique laws |
| Source snapshots | 36,489 | Source identities and versions |
| Native source bodies | 23,758 | Bodies, not semantic reviews |
| Shared definition entries | 38,927 | Field keys and aliases |
| Canonical-candidate observations | 3123 | One normalized subset only |
| Unique legal rules | Not established | Requires scoped identity/version reconciliation |

### Every evidence representation
| Representation | Occurrences |
| --- | --- |
| archive_member_capture | 3801 |
| archive_source_alias | 1 |
| bounded_record_review_proposal | 11 |
| canonical_candidate | 3123 |
| compressed_population_reconciliation | 1 |
| database_catalog_confirmation | 46 |
| document_ocr_capture | 201 |
| document_page_text | 2946 |
| document_text_extraction | 41 |
| drive_content_capture | 6 |
| drive_metadata_page | 58 |
| external_source_body | 6 |
| native_workbook_capture | 54 |
| notion_returned_representation | 92 |
| notion_search_capture | 2 |
| original_register_or_source | 584 |
| reconstructed_source_body | 10988 |
| remote_source_byte_alias | 1916 |
| remote_source_identity_capture | 59 |
| repository_body_pending | 230 |
| repository_file_reference | 12130 |
| repository_source_body | 12129 |
| reusable_source_unit | 1051315 |
| source_asset:database_definition | 7344 |
| source_asset:decision_graph_node | 2 |
| source_asset:decision_table_row | 34 |
| source_asset:parameter_value | 322 |
| source_asset:portfolio_architecture_model | 1 |
| source_asset:source_index_metadata | 1 |
| source_object_capture | 1744 |
| source_register_pending | 4 |
| source_table_row_capture | 1939 |
| workbook_row | 94070 |
| workbook_sheet | 23 |

Embedded source rows can also occur in workbook rows, whole-source captures or canonical candidates. Preserving both retains provenance; it does not establish additional unique rules.

## Sources, product boundaries and inspection depth
| Saved repository | Exact saved revision | Captured files |
| --- | --- | --- |
| Nash0984/qc_platform | d605b31cdedf801409908c7721b84c933fe98e2f | 1142 |
| Nash0984/jawnarch | a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89 | 5343 |
| Nash0984/JAWNmono1 | 09aaa591140bddbbc02ff50018860e80388f34c4 | 4713 |
| Nash0984/income-verification-screens | 0e00bf4b95c84a1f46c39fe9ca4471e2c8f2ed7b | 180 |
| Nash0984/ogqc1 | a34c03c635994bfea9819d8865ae0508f0827074 | 148 |
| Nash0984/apsllccode | 91acaaa52d2786cef8470c3fbe206a7fc71381b8 | 581 |
| Nash0984/og2 | 584310cb36bb774e987e2658d8c7f95f871de42f | 23 |

These are saved revisions, not today's GitHub main. Sibling-product code retains its provenance; capture does not mean installation in QC Platform, shared databases or shared sessions.

| Source-document inspection state | Documents |
| --- | --- |
| classified_after_review | 10 |
| content_read_partial | 137 |
| discovered_unread | 435 |

This inspection table covers the original source-document projection, not every graph node. Byte capture, parsing, partial reading and complete semantic inspection are different states. Read bodies before classifying scope; comments and filenames do not override actual code.

### Workbook evidence
| Workbook | Rows | Reconstructed bodies |
| --- | --- | --- |
| jawn-policy-rule-inventory.xlsx | 60274 | 389 |
| Outside rules-library U.S. candidate corpus | 29124 | 5964 |
| Outside rules-library U.S. policy tests | 4672 | 4635 |

Rows include cells, code segments, tests and metadata; verified reconstructed bodies permit review without re-fetching unchanged sources.

### Database evidence
| Saved measure | Count |
| --- | --- |
| Historical schema tables | 567 |
| Historical column rows | 9281 |
| sourceFiles | 137 |
| definitionOccurrences | 7324 |
| distinctDefinitionTexts | 1856 |
| textsWithConflictingProposals | 232 |

SQL includes policy, workflow, vocabulary, storage and access controls; definitions are not all eligibility rules. Saved database/schema descriptors do not establish live contents or a complete row census.

## Programs and jurisdictions
The canonical-candidate subset contains 3,123 observations across 114 raw jurisdiction labels. The exhaustive breakdown below covers that subset only, not all source-body, SQL, parameter or workbook evidence.
Raw case aliases, blanks and placeholders remain separate. No program equivalence, complete jurisdiction coverage or coverage percentage is inferred.

| Raw jurisdiction | Observations | Raw programs and counts |
| --- | --- | --- |
| AK | 4 | snap: 4 |
| AL | 4 | snap: 4 |
| AR | 4 | snap: 4 |
| AS | 4 | snap: 4 |
| AZ | 52 | SNAP: 48; snap: 4 |
| CA | 76 | SNAP: 72; snap: 4 |
| CO | 4 | snap: 4 |
| CT | 4 | snap: 4 |
| DC | 4 | snap: 4 |
| DE | 50 | SNAP: 46; snap: 4 |
| FL | 4 | snap: 4 |
| GA | 4 | snap: 4 |
| GU | 4 | snap: 4 |
| HI | 4 | snap: 4 |
| IA | 4 | snap: 4 |
| ID | 4 | snap: 4 |
| IL | 74 | SNAP: 70; snap: 4 |
| IN | 4 | snap: 4 |
| KS | 30 | SNAP: 26; snap: 4 |
| KY | 4 | snap: 4 |
| LA | 4 | snap: 4 |
| MA | 4 | snap: 4 |
| MD | 46 | SNAP: 42; snap: 4 |
| ME | 69 | SNAP: 65; snap: 4 |
| MI | 4 | snap: 4 |
| MN | 4 | snap: 4 |
| MO | 30 | SNAP: 26; snap: 4 |
| MP | 4 | snap: 4 |
| MS | 4 | snap: 4 |
| MT | 4 | snap: 4 |
| NC | 4 | snap: 4 |
| ND | 4 | snap: 4 |
| NE | 4 | snap: 4 |
| NH | 4 | snap: 4 |
| NJ | 52 | SNAP: 48; snap: 4 |
| NM | 4 | snap: 4 |
| NV | 4 | snap: 4 |
| NY | 89 | SNAP: 81; snap: 8 |
| NYC | 3 | SNAP: 3 |
| OH | 4 | snap: 4 |
| OK | 4 | snap: 4 |
| OR | 4 | snap: 4 |
| PA | 58 | SNAP: 54; snap: 4 |
| PR | 4 | snap: 4 |
| RI | 4 | snap: 4 |
| SC | 4 | snap: 4 |
| SD | 4 | snap: 4 |
| TN | 4 | snap: 4 |
| TX | 4 | snap: 4 |
| US | 1307 | SNAP: 1287; SNAP-QC: 20 |
| UT | 4 | snap: 4 |
| VA | 60 | SNAP: 56; snap: 4 |
| VI | 4 | snap: 4 |
| VT | 4 | snap: 4 |
| WA | 4 | snap: 4 |
| WI | 4 | snap: 4 |
| WV | 4 | snap: 4 |
| WY | 4 | snap: 4 |
| ak | 12 | ak_snap: 2; ak_tanf: 2; medicaid: 3; snap: 2; tanf: 3 |
| al | 5 | al_medicaid: 1; al_snap: 2; al_tanf: 2 |
| ar | 5 | ar_medicaid: 1; ar_snap: 2; ar_tanf: 2 |
| az | 21 | az_chip: 1; az_medicaid: 1; az_snap: 4; az_tanf: 4; ccdf: 1; ccdf_az: 1; liheap: 1; medicaid: 3; snap: 2; tanf: 3 |
| ca | 36 | ca_medicaid: 3; ca_snap: 7; ca_tanf: 8; ccdf_ca: 1; liheap: 3; medicaid: 6; snap: 4; tanf: 4 |
| chi | 9 | chi_citykey: 3; chi_emergency_aid: 3; chi_ubr: 3 |
| co | 21 | ccdf: 1; ccdf_co: 1; co_chip: 1; co_medicaid: 1; co_snap: 4; co_tanf: 4; liheap: 1; medicaid: 3; snap: 2; tanf: 3 |
| cook | 17 | cook_disability_exemption: 3; cook_homeowner_exemption: 3; cook_senior_exemption: 5; cook_senior_freeze: 6 |
| ct | 5 | ct_medicaid: 1; ct_snap: 2; ct_tanf: 2 |
| dc | 21 | ccdf_dc: 1; dc_medicaid: 1; dc_snap: 1; dc_tanf: 1; liheap: 2; medicaid: 5; snap: 4; tanf: 4; wic: 2 |
| de | 21 | ccdf: 1; ccdf_de: 1; de_chip: 1; de_medicaid: 1; de_snap: 4; de_tanf: 4; liheap: 1; medicaid: 3; snap: 2; tanf: 3 |
| fl | 26 | ccdf_fl: 1; fl_medicaid: 2; fl_snap: 6; fl_tanf: 11; liheap: 1; tanf: 5 |
| ga | 21 | ccdf: 1; ccdf_ga: 1; ga_chip: 1; ga_medicaid: 1; ga_snap: 4; ga_tanf: 4; liheap: 1; medicaid: 3; snap: 2; tanf: 3 |
| hi | 12 | hi_snap: 2; hi_tanf: 2; medicaid: 3; snap: 2; tanf: 3 |
| ia | 5 | ia_medicaid: 1; ia_snap: 2; ia_tanf: 2 |
| id | 12 | id_snap: 2; id_tanf: 2; medicaid: 3; snap: 2; tanf: 3 |
| il | 17 | ccdf_il: 1; il_snap: 2; il_tanf: 8; liheap: 1; tanf: 5 |
| in | 34 | ccdf_in: 1; in_medicaid: 1; in_snap: 2; in_tanf: 5; liheap: 2; medicaid: 7; snap: 11; tanf: 5 |
| ks | 5 | ks_medicaid: 1; ks_snap: 2; ks_tanf: 2 |
| ky | 5 | ky_medicaid: 1; ky_snap: 2; ky_tanf: 2 |
| la | 5 | la_medicaid: 1; la_snap: 2; la_tanf: 2 |
| ma | 21 | ccdf: 1; ccdf_ma: 1; liheap: 1; ma_chip: 1; ma_medicaid: 1; ma_snap: 4; ma_tanf: 4; medicaid: 3; snap: 2; tanf: 3 |
| md | 43 | ccdf_md: 1; liheap: 5; md_ccap: 1; md_liheap: 1; md_medassist: 3; md_ohep: 3; md_snap: 5; md_tanf: 5; medicaid: 7; snap: 6; tanf: 4; wic: 2 |
| me | 12 | me_snap: 2; me_tanf: 2; medicaid: 3; snap: 2; tanf: 3 |
| mi | 30 | ccdf_mi: 1; liheap: 2; medicaid: 7; mi_medicaid: 1; mi_snap: 1; snap: 13; tanf: 5 |
| mn | 5 | mn_medicaid: 1; mn_snap: 2; mn_tanf: 2 |
| mo | 5 | mo_medicaid: 1; mo_snap: 2; mo_tanf: 2 |
| ms | 5 | ms_medicaid: 1; ms_snap: 2; ms_tanf: 2 |
| mt | 12 | medicaid: 3; mt_snap: 2; mt_tanf: 2; snap: 2; tanf: 3 |
| nc | 21 | ccdf: 1; ccdf_nc: 1; liheap: 1; medicaid: 3; nc_chip: 1; nc_medicaid: 1; nc_snap: 4; nc_tanf: 4; snap: 2; tanf: 3 |
| nd | 12 | medicaid: 3; nd_snap: 2; nd_tanf: 2; snap: 2; tanf: 3 |
| ne | 5 | ne_medicaid: 1; ne_snap: 2; ne_tanf: 2 |
| nh | 12 | medicaid: 3; nh_snap: 2; nh_tanf: 2; snap: 2; tanf: 3 |
| nj | 21 | ccdf: 1; ccdf_nj: 1; liheap: 1; medicaid: 3; nj_chip: 1; nj_medicaid: 1; nj_snap: 4; nj_tanf: 4; snap: 2; tanf: 3 |
| nm | 20 | ccdf_nm: 1; liheap: 2; medicaid: 5; nm_medicaid: 1; nm_snap: 1; snap: 4; tanf: 4; wic: 2 |
| nv | 5 | nv_medicaid: 1; nv_snap: 2; nv_tanf: 2 |
| ny | 13 | ccdf_ny: 1; liheap: 1; ny_medicaid: 1; ny_snap: 4; ny_tanf: 6 |
| nyc | 4 | nyc_medicaid: 1; nyc_sna: 1; nyc_snap: 2 |
| oh | 26 | ccdf_oh: 1; liheap: 1; oh_medicaid: 2; oh_snap: 7; oh_tanf: 10; tanf: 5 |
| ok | 5 | ok_medicaid: 1; ok_snap: 2; ok_tanf: 2 |
| or | 5 | or_medicaid: 1; or_snap: 2; or_tanf: 2 |
| pa | 43 | ccdf_pa: 1; liheap: 4; medicaid: 6; pa_chip: 2; pa_liheap: 2; pa_medicaid: 3; pa_snap: 4; pa_tanf: 10; snap: 4; tanf: 5; wic: 2 |
| phl | 31 | phl_bsrp: 4; phl_city_id: 3; phl_homestead: 2; phl_loop: 5; phl_splash: 4; phl_tax_freeze: 4; phl_uesf: 3; phl_wage_tax_refund: 4; snap: 2 |
| ri | 12 | medicaid: 3; ri_snap: 2; ri_tanf: 2; snap: 2; tanf: 3 |
| sc | 5 | sc_medicaid: 1; sc_snap: 2; sc_tanf: 2 |
| sd | 12 | medicaid: 3; sd_snap: 2; sd_tanf: 2; snap: 2; tanf: 3 |
| tn | 21 | ccdf: 1; ccdf_tn: 1; liheap: 1; medicaid: 3; snap: 2; tanf: 3; tn_chip: 1; tn_medicaid: 1; tn_snap: 4; tn_tanf: 4 |
| tx | 26 | ccdf_tx: 1; liheap: 1; tanf: 5; tx_medicaid: 2; tx_snap: 6; tx_tanf: 11 |
| us | 95 | aotc: 1; ccdf: 1; cdcc: 1; chip: 1; cross_enrollment: 9; cross_enrollment_aca: 1; cross_enrollment_chip: 2; eitc: 1; lifeline: 2; liheap: 1; medicaid: 5; nslp: 4; sebt: 3; section_8: 4; snap: 17; ssi: 19; tanf: 3; tax_aoc: 2; tax_ctc: 2; tax_dependent_care: 2; tax_eitc: 4; tax_llc: 2; tax_savers_credit: 2; wic: 6 |
| ut | 28 | ccdf_ut: 1; liheap: 2; medicaid: 7; snap: 11; tanf: 5; ut_medicaid: 1; ut_snap: 1 |
| va | 21 | ccdf_va: 1; liheap: 3; medicaid: 5; snap: 4; tanf: 4; va_medicaid: 1; va_snap: 1; wic: 2 |
| vt | 12 | medicaid: 3; snap: 2; tanf: 3; vt_snap: 2; vt_tanf: 2 |
| wa | 26 | ccdf: 1; ccdf_wa: 1; liheap: 1; medicaid: 3; snap: 2; tanf: 3; wa_chip: 1; wa_medicaid: 1; wa_snap: 4; wa_tanf: 9 |
| wi | 5 | wi_medicaid: 1; wi_snap: 2; wi_tanf: 2 |
| wv | 5 | wv_medicaid: 1; wv_snap: 2; wv_tanf: 2 |
| wy | 12 | medicaid: 3; snap: 2; tanf: 3; wy_snap: 2; wy_tanf: 2 |

The projection flags ['["ca_snap","ca","fr_ca_snap_bbce_200fpl","2025-10-01",null,null]', '["ca_snap","ca","fr_ca_snap_net_100fpl","2025-10-01",null,null]', '["ca_snap","ca","fr_ca_snap_resource_waived_bbce","2025-10-01",null,null]', '["ca_tanf","ca","fr_ca_tanf_60_month_limit","2025-10-01",null,null]', '["ca_tanf","ca","fr_ca_tanf_income_gross","2025-10-01",null,null]', '["ca_medicaid","ca","fr_ca_medicaid_magi_138fpl","2025-10-01",null,null]', '["wic","us","fr_fed_wic_adjunct_eligibility",null,null,null]', '["wic","md","fr_md_wic_chip_adjunct_eligibility",null,null,null]', '["wic","pa","fr_pa_wic_chip_adjunct_eligibility",null,null,null]', '["wic","dc","fr_dc_wic_chip_adjunct_eligibility",null,null,null]', '["wic","nm","fr_nm_wic_chip_adjunct_eligibility",null,null,null]', '["wic","va","fr_va_wic_chip_adjunct_eligibility",null,null,null]', '["fl_snap","fl","fr_fl_snap_gross_130fpl","2025-10-01",null,null]', '["fl_snap","fl","fr_fl_snap_net_100fpl","2025-10-01",null,null]', '["fl_snap","fl","fr_fl_snap_resource_limit","2025-10-01",null,null]', '["fl_tanf","fl","fr_fl_tanf_48_month_limit","2025-10-01",null,null]', '["fl_tanf","fl","fr_fl_tanf_income_gross","2025-10-01",null,null]', '["fl_medicaid","fl","fr_fl_medicaid_non_expansion_parents_26fpl","2025-10-01",null,null]', '["md_snap","md","fr_md_snap_gross_income_200fpl_bbce","2025-10-01",null,null]', '["md_snap","md","fr_md_snap_resource_test_waived_bbce","2025-10-01",null,null]', '["md_tanf","md","fr_md_tanf_lifetime_limit","2025-10-01",null,null]', '["md_tanf","md","fr_md_tanf_income_185fpl","2025-10-01",null,null]', '["md_medassist","md","fr_md_medassist_magi_138fpl","2025-10-01",null,null]', '["md_ohep","md","fr_md_ohep_income_60smi","2025-10-01",null,null]', '["oh_snap","oh","fr_oh_snap_bbce_200fpl","2025-10-01",null,null]', '["oh_snap","oh","fr_oh_snap_net_100fpl","2025-10-01",null,null]', '["oh_snap","oh","fr_oh_snap_asset_test_waived","2025-10-01",null,null]', '["oh_tanf","oh","fr_oh_tanf_36_month_limit","2025-10-01",null,null]', '["oh_tanf","oh","fr_oh_tanf_income_gross","2025-10-01",null,null]', '["oh_medicaid","oh","fr_oh_medicaid_magi_138fpl","2025-10-01",null,null]', '["pa_snap","pa","fr_pa_snap_gross_income_160fpl",null,null,null]', '["pa_tanf","pa","fr_pa_tanf_income_185fpl",null,null,null]', '["pa_tanf","pa","fr_pa_tanf_lifetime_limit",null,null,null]', '["pa_medicaid","pa","fr_pa_medicaid_magi_138fpl",null,null,null]', '["pa_liheap","pa","fr_pa_liheap_60smi_pa_program",null,null,null]', '["pa_chip","pa","fr_pa_chip_income_300fpl",null,null,null]', '["tx_snap","tx","fr_tx_snap_gross_130fpl","2025-10-01",null,null]', '["tx_snap","tx","fr_tx_snap_net_100fpl","2025-10-01",null,null]', '["tx_snap","tx","fr_tx_snap_resource_limit","2025-10-01",null,null]', '["tx_tanf","tx","fr_tx_tanf_60_month_limit","2025-10-01",null,null]', '["tx_tanf","tx","fr_tx_tanf_income_gross","2025-10-01",null,null]', '["tx_medicaid","tx","fr_tx_medicaid_non_expansion_parents_15fpl","2025-10-01",null,null]', '["SNAP-QC","US","qc.amount","2000-01-01",null,null]', '["SNAP","US","qc.any_element_natures","2000-01-01",null,null]', '["SNAP","US","qc.appeal.federal_match_pct_new_investment_when_state_wins","2004-10-01",null,null]', '["SNAP","US","qc.arbitration_days","2000-01-01",null,null]', '["SNAP","US","qc.at_risk.payment_due_trigger","2004-10-01",null,null]', '["SNAP","US","qc.cap.negative_error_trigger_pct","2016-12-22",null,null]', '["SNAP","US","qc.cap.not_complete_trigger_pct","2016-12-22",null,null]', '["SNAP","US","qc.cap.payment_error_trigger_pct","2016-12-22",null,null]', '["SNAP","US","qc.cap.plan_content_complete","2016-12-22",null,null]', '["SNAP","US","qc.cap.priority_factors","2016-12-22",null,null]', '["SNAP","US","qc.cap.project_area_report_days","2016-12-22",null,null]', '["SNAP","US","qc.cap.reevaluate_ineffective_action","2016-12-22",null,null]', '["SNAP","US","qc.cap.state_level_action_required","2016-12-22",null,null]', '["SNAP","US","qc.cap.update_contents","2016-12-22",null,null]', '["SNAP","US","qc.cap.update_due_may","2016-12-22",null,null]', '["SNAP","US","qc.cap.update_due_nov","2016-12-22",null,null]', '["SNAP-QC","US","qc.chosen_allot","2000-01-01",null,null]', '["SNAP-QC","US","qc.chosen_elig","2000-01-01",null,null]', '["SNAP-QC","US","qc.cmp1_diff","2000-01-01",null,null]', '["SNAP-QC","US","qc.cmp2_diff","2000-01-01",null,null]', '["SNAP-QC","US","qc.cmp2_required","2000-01-01",null,null]', '["SNAP","US","qc.corrective_action.plan_days","2016-12-22",null,null]', '["SNAP-QC","US","qc.counts","2000-01-01",null,null]', '["SNAP-QC","US","qc.diff","2000-01-01",null,null]', '["SNAP","US","qc.disposition_days","2000-01-01",null,null]', '["SNAP","US","qc.fed.active_subsample_floor","2016-12-22",null,null]', '["SNAP","US","qc.fed.active_subsample_ii_formula","2016-12-22",null,null]', '["SNAP","US","qc.fed.active_subsample_iii_formula","2016-12-22",null,null]', '["SNAP","US","qc.fed.active_subsample_max","2016-12-22",null,null]', '["SNAP","US","qc.fed.me_review_interval_months","2016-12-22",null,null]', '["SNAP","US","qc.fed.negative_subsample_formula","2016-12-22",null,null]', '["SNAP","US","qc.fed.qc_system_me_min_per_year","2016-12-22",null,null]', '["SNAP","US","qc.fed.sampling_change_report_days","2016-12-22",null,null]', '["SNAP","US","qc.fns_notice_target_areas_days","2016-12-22",null,null]', '["SNAP","US","qc.goodcause.alj_decision_final","2004-10-01",null,null]', '["SNAP","US","qc.goodcause.caseload_growth_base_months","2004-10-01",null,null]', '["SNAP","US","qc.goodcause.caseload_growth_considered","2004-10-01",null,null]', '["SNAP","US","qc.goodcause.caseload_growth_excluded_final_months","2004-10-01",null,null]', '["SNAP","US","qc.goodcause.caseload_growth_min_pct","2004-10-01",null,null]', '["SNAP","US","qc.goodcause.caseload_growth_waiver_cents","2004-10-01",null,null]', '["SNAP","US","qc.goodcause.disaster_waiver_cents","2004-10-01",null,null]', '["SNAP","US","qc.goodcause.event_categories","2004-10-01",null,null]', '["SNAP","US","qc.goodcause.prior_year_effects_excluded","2004-10-01",null,null]', '["SNAP","US","qc.goodcause.showing_required","2004-10-01",null,null]', '["SNAP","US","qc.holiday_rules","2021-06-17",null,null]', '["SNAP","US","qc.household.release_return_days","2016-12-22",null,null]', '["SNAP","US","qc.household.reschedule_interview_days","2016-12-22",null,null]', '["SNAP","US","qc.interest.appeal_accrual_max_months","2004-10-01",null,null]', '["SNAP","US","qc.interest.rate_basis","2004-10-01",null,null]', '["SNAP","US","qc.invest.nonexpenditure_payback_days","2004-10-01",null,null]', '["SNAP","US","qc.invest.plan_conditions_met","2004-10-01",null,null]', '["SNAP","US","qc.invest.progress_report_contents","2004-10-01",null,null]', '["SNAP","US","qc.invest.request_contents","2004-10-01",null,null]', '["SNAP-QC","US","qc.item71","2000-01-01",null,null]', '["SNAP-QC","US","qc.item8","2000-01-01",null,null]', '["SNAP","US","qc.liability.allocation_within_100","2004-10-01",null,null]', '["SNAP","US","qc.liability.amount_cents","2004-10-01",null,null]', '["SNAP","US","qc.liability.appeal_available","2004-10-01",null,null]', '["SNAP","US","qc.liability.at_risk_max_pct","2004-10-01",null,null]', '["SNAP","US","qc.liability.at_risk_payment_days","2016-12-22",null,null]', '["SNAP","US","qc.liability.confidence_pct","2004-10-01",null,null]', '["SNAP","US","qc.liability.established","2004-10-01",null,null]', '["SNAP","US","qc.liability.national_performance_measure","2004-10-01",null,null]', '["SNAP","US","qc.liability.not_negligence_basis","2004-10-01",null,null]', '["SNAP","US","qc.me.alt_schedule_max_years","2016-12-22",null,null]', '["SNAP","US","qc.me.management_unit_approvable","2016-12-22",null,null]', '["SNAP","US","qc.me.migrant_monitoring_required","2016-12-22",null,null]', '["SNAP","US","qc.me.review_interval_years","2016-12-22",null,null]', '["SNAP","US","qc.me.review_plan_complete","2016-12-22",null,null]', '["SNAP","US","qc.me.target_area_plan_schedule_days","2016-12-22",null,null]', '["SNAP","US","qc.me.worksheet_complete","2016-12-22",null,null]', '["SNAP","US","qc.me_schedule.submit_days_before","2016-12-22",null,null]', '["SNAP","US","qc.negative.not_completed_no_late_reason","2016-12-22",null,null]', '["SNAP","US","qc.negative.not_subject_extra_reasons","2016-12-22",null,null]', '["SNAP","US","qc.negative.save_variance_excluded","2016-12-22",null,null]', '["SNAP","US","qc.negative.valid_test","2016-12-22",null,null]', '["SNAP","US","qc.progress_report_days","2016-12-22",null,null]', '["SNAP","US","qc.rate.adjusted_overpayment_rate","2016-12-22",null,null]', '["SNAP","US","qc.rate.adjusted_payment_error_rate","2016-12-22",null,null]', '["SNAP","US","qc.rate.adjusted_underpayment_rate","2016-12-22",null,null]', '["SNAP","US","qc.rate.announce_by","2016-12-22",null,null]', '["SNAP","US","qc.rate.assigned_when_uncorrectable","2016-12-22",null,null]', '["SNAP","US","qc.rate.case_review_arbitration_done_by","2016-12-22",null,null]', '["SNAP","US","qc.rate.completion_adjust_applies","2016-12-22",null,null]', '["SNAP","US","qc.rate.completion_adjust_threshold","2016-12-22",null,null]', '["SNAP","US","qc.rate.regressed_overissued_avg","2016-12-22",null,null]', '["SNAP","US","qc.rate.regressed_underissued_avg","2016-12-22",null,null]', '["SNAP","US","qc.records.retention_months","2016-12-22",null,null]', '["SNAP","US","qc.records.review_record_complete","2016-12-22",null,null]', '["SNAP","US","qc.refusal.reapply_ineligibility_days","2016-12-22",null,null]', '["SNAP","US","qc.report.every_sampled_case_accounted","2016-12-22",null,null]', '["SNAP","US","qc.report.pending_case_overdue","2016-12-22",null,null]', '["SNAP","US","qc.report.pending_case_report_days","2016-12-22",null,null]', '["SNAP","US","qc.report.pending_report_contents","2016-12-22",null,null]', '["SNAP","US","qc.report.records_to_regional_office_days","2016-12-22",null,null]', '["SNAP","US","qc.report.system_of_record","2016-12-22",null,null]', '["SNAP","US","qc.review.certified_mail_response_days","2016-12-22",null,null]', '["SNAP","US","qc.review.eligibility_error_overrides_boi","2016-12-22",null,null]', '["SNAP","US","qc.review.forms_required","2016-12-22",null,null]', '["SNAP","US","qc.review.locate_household_min_sources","2016-12-22",null,null]', '["SNAP","US","qc.review.restored_benefits_excluded","2016-12-22",null,null]', '["SNAP","US","qc.sample.active.reduced","2000-01-01",null,null]', '["SNAP","US","qc.sample.active.standard","2000-01-01",null,null]', '["SNAP","US","qc.sample.active_min_certified","2016-12-22",null,null]', '["SNAP","US","qc.sample.active_min","2016-12-22",null,null]', '["SNAP","US","qc.sample.alternative_design_requires_fns_approval","2000-01-01",null,null]', '["SNAP","US","qc.sample.caseload_change_tolerance_pct","2000-01-01",null,null]', '["SNAP","US","qc.sample.caseload_growth_tolerance_pct","2016-12-22",null,null]', '["SNAP","US","qc.sample.draws_per_year","2000-01-01",null,null]', '["SNAP","US","qc.sample.negative.reduced","2000-01-01",null,null]', '["SNAP","US","qc.sample.negative.standard","2000-01-01",null,null]', '["SNAP","US","qc.sample.negative_min_certified","2016-12-22",null,null]', '["SNAP","US","qc.sample.negative_min","2016-12-22",null,null]', '["SNAP","US","qc.sample.oversampling_correction_optional","2000-01-01",null,null]', '["SNAP","US","qc.sample.plan_annual_submission_required","2000-01-01",null,null]', '["SNAP","US","qc.sample.plan_initial_or_major_change_days","2000-01-01",null,null]', '["SNAP","US","qc.sample.plan_minor_change_days","2000-01-01",null,null]', '["SNAP","US","qc.sample.reduced_active_statement_required","2000-01-01",null,null]', '["SNAP","US","qc.sample.reselected_case_reviewed_each_time","2000-01-01",null,null]', '["SNAP","US","qc.sample.substitution_allowed","2000-01-01",null,null]', '["SNAP","US","qc.sample.undersampling_correction_required","2000-01-01",null,null]', '["SNAP","US","qc.variance_excl.child_support_unreported_change","2016-12-22",null,null]', '["SNAP","US","qc.variance_excl.expedited_postponed_verification","2016-12-22",null,null]', '["SNAP","US","qc.variance_excl.federal_source_info","2016-12-22",null,null]', '["SNAP","US","qc.variance_excl.incorrect_written_federal_policy","2016-12-22",null,null]', '["SNAP","US","qc.variance_excl.new_provision_120_days","2016-12-22",null,null]', '["SNAP","US","qc.variance_excl.questionable_expense_not_provided_for","2016-12-22",null,null]', '["SNAP","US","qc.variance_excl.save_verification","2016-12-22",null,null]', '["SNAP","US","qc.variance_excl.save_wait","2016-12-22",null,null]', '["SNAP","US","qc.variance_excl.unreported_not_required","2016-12-22",null,null]', '["SNAP","US","qc.variance_excl.unverifiable_income","2016-12-22",null,null]', '["SNAP","US","qc.variance_exclusion.new_provision_days","2016-12-22",null,null]', '["SNAP","US","snap.abawd.additional_months_once_per_period","2016-12-22",null,null]', '["SNAP","US","snap.abawd.additional_months","2016-12-22",null,null]', '["SNAP","US","snap.abawd.age_over_exempt","2025-07-04",null,null]', '["SNAP","US","snap.abawd.age_under_exempt","2025-07-04",null,null]', '["SNAP","US","snap.abawd.change_report_below_20","2016-12-22",null,null]', '["SNAP","US","snap.abawd.countable_month_definition","2016-12-22",null,null]', '["SNAP","US","snap.abawd.countable_months","2000-01-01",null,null]', '["SNAP","US","snap.abawd.dependent_child_age","2025-07-04",null,null]', '["SNAP","US","snap.abawd.elderly_no_mandatory_et_age","2025-07-04",null,null]', '["SNAP","US","snap.abawd.erroneous_benefits_count","2016-12-22",null,null]', '["SNAP","US","snap.abawd.good_cause_temporary_absence","2016-12-22",null,null]', '["SNAP","US","snap.abawd.hours_per_month","2000-01-01",null,null]', '["SNAP","US","snap.abawd.hours_per_week","2000-01-01",null,null]', '["SNAP","US","snap.abawd.regain_hours","2025-07-04",null,null]', '["SNAP","US","snap.abawd.regain_proration_option","2016-12-22",null,null]', '["SNAP","US","snap.abawd.regain_state_option_prospective","2016-12-22",null,null]', '["SNAP","US","snap.abawd.regain_window_days","2025-07-04",null,null]', '["SNAP","US","snap.abawd.waiver_good_faith_end","2025-07-04",null,null]', '["SNAP","US","snap.abawd.waiver_noncontiguous_multiple_pct","2025-07-04",null,null]', '["SNAP","US","snap.abawd.waiver_unemployment_pct","2025-07-04",null,null]', '["SNAP","US","snap.abawd.window_months","2000-01-01",null,null]', '["SNAP","US","snap.abawd.work_program_job_search_max_share","2016-12-22",null,null]', '["SNAP","US","snap.abawd.work_requirement_met","2016-12-22",null,null]', '["SNAP","US","snap.admin.adp_plan_resubmit_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.audit_workpaper_retention_years","2016-12-22",null,null]', '["SNAP","US","snap.admin.budget_projection_due_date","2016-12-22",null,null]', '["SNAP","US","snap.admin.discrimination_complaint_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.expenditure_report_amend_years","2016-12-22",null,null]', '["SNAP","US","snap.admin.federal_share_pct","2026-10-01",null,null]', '["SNAP","US","snap.admin.fee_agent_change_report_working_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.fee_agent_mail_application_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.financial_records_retention_years","2016-12-22",null,null]', '["SNAP","US","snap.admin.fiscal_records_retention_years","2016-12-22",null,null]', '["SNAP","US","snap.admin.fns_plan_decision_after_info_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.fns_plan_deemed_approved_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.household_report_via_fee_agent_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.interstate_verification_response_working_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.ipv_case_records_purge_age_years","2016-12-22",null,null]', '["SNAP","US","snap.admin.major_change_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.recipient_info_action_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.records_retention_months","2016-12-22",null,null]', '["SNAP","US","snap.admin.report_correction_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.sampling_plan_major_change_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.sampling_plan_minor_change_days","2016-12-22",null,null]', '["SNAP","US","snap.admin.ssa_mail_application_days","2016-12-22",null,null]', '["SNAP","US","snap.alien.absence_interrupts_residency_months","2016-12-22",null,null]', '["SNAP","US","snap.alien.battered_deeming_exempt_months","2016-12-22",null,null]', '["SNAP","US","snap.alien.deeming_applies","2016-12-22",null,null]', '["SNAP","US","snap.alien.deeming_exempt_child_age_under","2016-12-22",null,null]', '["SNAP","US","snap.alien.elderly_born_on_or_before","2016-12-22",null,null]', '["SNAP","US","snap.alien.indigent_deeming_months","2016-12-22",null,null]', '["SNAP","US","snap.alien.indigent_income_pct_poverty","2016-12-22",null,null]', '["SNAP","US","snap.alien.minor_exempt_age_under","2016-12-22",null,null]', '["SNAP","US","snap.alien.pending_investigation_max_months","2016-12-22",null,null]', '["SNAP","US","snap.alien.reasonable_opportunity_min_days","2016-12-22",null,null]', '["SNAP","US","snap.alien.sponsor_resource_deeming_reduction_cents","2016-12-22",null,null]', '["SNAP","US","snap.alien.undocumented_member_classified_ineligible","2016-12-22",null,null]', '["SNAP","US","snap.alien.waiting_period_months","2016-12-22",null,null]', '["SNAP","US","snap.alien.work_quarters_required","2016-12-22",null,null]', '["SNAP","US","snap.allotment","2000-01-01",null,null]', '["SNAP","US","snap.app.denial_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.app.expedited_residential_issue_days","2016-12-22",null,null]', '["SNAP","US","snap.app.federal_qc_refusal_reapply_verify_months","2016-12-22",null,null]', '["SNAP","US","snap.app.interview_every_months","2016-12-22",null,null]', '["SNAP","US","snap.app.misdirected_forward_working_days","2016-12-22",null,null]', '["SNAP","US","snap.app.no_denial_before_day_for_missed_interview","2016-12-22",null,null]', '["SNAP","US","snap.app.pending_additional_period_days","2016-12-22",null,null]', '["SNAP","US","snap.app.processing_days","2016-12-22",null,null]', '["SNAP","US","snap.app.public_institution_release_days","2016-12-22",null,null]', '["SNAP","US","snap.app.reopen_without_new_application_days","2016-12-22",null,null]', '["SNAP","US","snap.app.second_interview_window_days","2016-12-22",null,null]', '["SNAP","US","snap.app.ssa_forward_working_days","2016-12-22",null,null]', '["SNAP","US","snap.app.ssi_determination_action_days","2016-12-22",null,null]', '["SNAP","US","snap.app.ssi_household_issue_days","2016-12-22",null,null]', '["SNAP","US","snap.app.state_qc_refusal_reapply_verify_days","2016-12-22",null,null]', '["SNAP","US","snap.benefit_reduction.min_benefit_waived_pct","2016-12-22",null,null]', '["SNAP","US","snap.benefit_reduction.rounding","2016-12-22",null,null]', '["SNAP","US","snap.cat.moe_state_funding_pct","2016-12-22",null,null]', '["SNAP","US","snap.cert.long_period_contact_months","2016-12-22",null,null]', '["SNAP","US","snap.cert.max_months_elderly_disabled","2016-12-22",null,null]', '["SNAP","US","snap.cert.max_months_standard","2016-12-22",null,null]', '["SNAP","US","snap.cert.min_months_default","2016-12-22",null,null]', '["SNAP","US","snap.cert.min_months_unstable_or_abawd","2016-12-22",null,null]', '["SNAP","US","snap.cert.reservation_months","2016-12-22",null,null]', '["SNAP","US","snap.cert.short_period_max_months","2016-12-22",null,null]', '["SNAP","US","snap.cert.shorten_not_for_pa_loss_or_job_change","2016-12-22",null,null]', '["SNAP","US","snap.change.adverse_notice_days","2000-01-01",null,null]', '["SNAP","US","snap.change.deduction_disregard_months","2016-12-22",null,null]', '["SNAP","US","snap.change.earned_threshold_cents","2016-12-22",null,null]', '["SNAP","US","snap.change.fast_effect_decrease_threshold_cents","2016-12-22",null,null]', '["SNAP","US","snap.change.increase_effect_days","2000-01-01",null,null]', '["SNAP","US","snap.change.match_resolution_days","2016-12-22",null,null]', '["SNAP","US","snap.change.pa_adjustment_advance_days","2016-12-22",null,null]', '["SNAP","US","snap.change.report_days","2000-01-01",null,null]', '["SNAP","US","snap.change.rfc_response_days","2016-12-22",null,null]', '["SNAP","US","snap.change.threshold_cpi_rounding_cents","2016-12-22",null,null]', '["SNAP","US","snap.change.unclear_info_max_age_days","2016-12-22",null,null]', '["SNAP","US","snap.change.unearned_threshold_cents","2016-12-22",null,null]', '["SNAP","US","snap.change.verification_days","2016-12-22",null,null]', '["SNAP","US","snap.change.wage_report_max_cert_months","2016-12-22",null,null]', '["SNAP","US","snap.claims.compromise_years","2016-12-22",null,null]', '["SNAP","US","snap.claims.demand_due_days","2000-01-01",null,null]', '["SNAP","US","snap.claims.ebt_offset_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.claims.establish_quarters_after","2000-01-01",null,null]', '["SNAP","US","snap.claims.hearing_request_days","2000-01-01",null,null]', '["SNAP","US","snap.claims.lookback_months","2000-01-01",null,null]', '["SNAP","US","snap.claims.max_age_years","2000-01-01",null,null]', '["SNAP","US","snap.claims.min_claim_cents","2000-01-01",null,null]', '["SNAP","US","snap.claims.oral_reduction_receipt_days","2016-12-22",null,null]', '["SNAP","US","snap.claims.reduction_min_cents.ipv","2000-01-01",null,null]', '["SNAP","US","snap.claims.reduction_min_cents.non_ipv","2000-01-01",null,null]', '["SNAP","US","snap.claims.reduction_pct.ipv","2000-01-01",null,null]', '["SNAP","US","snap.claims.reduction_pct.non_ipv","2000-01-01",null,null]', '["SNAP","US","snap.claims.referral_established_pct","2016-12-22",null,null]', '["SNAP","US","snap.claims.retention_pct.ae","2000-01-01",null,null]', '["SNAP","US","snap.claims.retention_pct.ihe","2000-01-01",null,null]', '["SNAP","US","snap.claims.retention_pct.ipv","2000-01-01",null,null]', '["SNAP","US","snap.claims.writeoff_delinquent_years","2016-12-22",null,null]', '["SNAP","US","snap.claims.writeoff_small_balance_cents","2016-12-22",null,null]', '["SNAP","US","snap.cost_share.tiers","2027-10-01",null,null]', '["SNAP","US","snap.ded.attendant_meal_adds_one_person_allotment","2016-12-22",null,null]', '["SNAP","US","snap.ded.dependent_care_child_age","2016-12-22",null,null]', '["SNAP","US","snap.ded.dependent_care_relative_outside_household","2016-12-22",null,null]', '["SNAP","US","snap.ded.expense_covered_by_excluded_payment_not_deductible","2016-12-22",null,null]', '["SNAP","US","snap.ded.expense_deducted_in_month_billed","2016-12-22",null,null]', '["SNAP","US","snap.ded.homeless_eligible","2016-12-22",null,null]', '["SNAP","US","snap.ded.medical_member_eligible","2016-12-22",null,null]', '["SNAP","US","snap.ded.medical_schedule_i_excluded","2016-12-22",null,null]', '["SNAP","US","snap.ded.onetime_medical_first_period_months","2016-12-22",null,null]', '["SNAP","US","snap.ded.ssi_cat_elig_full_medical_shelter","2016-12-22",null,null]', '["SNAP","US","snap.ded.std_pct_of_net_limit","2016-12-22",null,null]', '["SNAP","US","snap.ded.std_size_cap","2016-12-22",null,null]', '["SNAP","US","snap.def.federal_fiscal_year_months","2016-12-22",null,null]', '["SNAP","US","snap.def.federal_fiscal_year_start_month","2016-12-22",null,null]', '["SNAP","US","snap.disq.drug_felony_conduct_after","2016-12-22",null,null]', '["SNAP","US","snap.disq.listed_felon_conduct_after","2016-12-22",null,null]', '["SNAP","US","snap.disq.multiple_benefits_months","2016-12-22",null,null]', '["SNAP","US","snap.elig.age_59_turning_60_counts_as_elderly","2016-12-22",null,null]', '["SNAP","US","snap.elig.asset_transfer_max_months","2016-12-22",null,null]', '["SNAP","US","snap.elig.elderly_age","2016-12-22",null,null]', '["SNAP","US","snap.elig.hh.categorically_eligible","2016-12-22",null,null]', '["SNAP","US","snap.elig.hh.cooperates","2016-12-22",null,null]', '["SNAP","US","snap.elig.hh.no_asset_transfer","2016-12-22",null,null]', '["SNAP","US","snap.elig.hh.no_unresolved_substantial_winnings","2016-12-22",null,null]', '["SNAP","US","snap.elig.hh.non_financial_ok","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.elig.hh.resources_ok","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.elig.hh.state_resident","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.abawd_exempt","2025-07-04",null,null]', '["SNAP","US","snap.elig.member.abawd_ok","2025-07-04",null,null]', '["SNAP","US","snap.elig.member.alien_status_ok","2025-07-04",null,null]', '["SNAP","US","snap.elig.member.all_ok","2025-07-04",null,null]', '["SNAP","US","snap.elig.member.must_combine","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.not_commercial_boarder","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.not_drug_felon_disqualified","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.not_fleeing_felon","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.not_institution_resident_without_exception","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.not_ipv_disqualified","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.not_noncompliant_listed_felon","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.one_household_only","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.ssn_ok","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.student_ok","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.us_resident","2025-07-04",null,null]', '["SNAP","US","snap.elig.member.work_exempt","2016-12-22",null,null]', '["SNAP","US","snap.elig.member.work_requirements_ok","2016-12-22",null,null]', '["SNAP","US","snap.elig.vehicle_countable","1996-10-01",null,null]', '["SNAP","US","snap.eligible","2000-01-01",null,null]', '["SNAP","US","snap.et.activity_report_days_after_quarter","2016-12-22",null,null]', '["SNAP","US","snap.et.dependent_care_reimbursement_age","2016-12-22",null,null]', '["SNAP","US","snap.et.job_retention_services_max_days","2016-12-22",null,null]', '["SNAP","US","snap.et.monthly_hours_cap","2016-12-22",null,null]', '["SNAP","US","snap.et.plan_submit_days_before_fy","2016-12-22",null,null]', '["SNAP","US","snap.et.provider_determination_notify_days","2016-12-22",null,null]', '["SNAP","US","snap.exp.entitled","2016-12-22",null,null]', '["SNAP","US","snap.exp.gross_income_max","2016-12-22",null,null]', '["SNAP","US","snap.exp.issue_days","2016-12-22",null,null]', '["SNAP","US","snap.exp.liquid_resources_max","2016-12-22",null,null]', '["SNAP","US","snap.exp.postponed_third_month_issue_working_days","2016-12-22",null,null]', '["SNAP","US","snap.exp.short_cert_cutoff_day","2016-12-22",null,null]', '["SNAP","US","snap.fleeing.actively_seeking_intent_days","2016-12-22",null,null]', '["SNAP","US","snap.fleeing.actively_seeking_state_request_days","2016-12-22",null,null]', '["SNAP","US","snap.fleeing.alternative_ncic_codes","2016-12-22",null,null]', '["SNAP","US","snap.fleeing.four_part_test","2016-12-22",null,null]', '["SNAP","US","snap.fleeing.response_wait_days","2016-12-22",null,null]', '["SNAP","US","snap.gross_fail","2000-01-01",null,null]', '["SNAP","US","snap.hearing.advance_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.agency_conference_optional","2016-12-22",null,null]', '["SNAP","US","snap.hearing.consolidation_allowed","2016-12-22",null,null]', '["SNAP","US","snap.hearing.continue_benefits_working_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.expedited_conference_working_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.increase_reflected_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.local_appeal_state_review_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.local_level_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.postponement_max_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.request_window_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.restoration_denial_window_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.state_level_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.withdrawal_confirmation_days","2016-12-22",null,null]', '["SNAP","US","snap.hearing.withdrawal_reinstate_days","2016-12-22",null,null]', '["SNAP","US","snap.hh.boarder_reasonable_pct_of_max_allotment_over_two_meals","2016-12-22",null,null]', '["SNAP","US","snap.hh.boarder_reasonable_pct_of_max_allotment_two_meals_or_less","2016-12-22",null,null]', '["SNAP","US","snap.hh.combine_under_age_with_parent","2016-12-22",null,null]', '["SNAP","US","snap.hh.daa_center_qualifies","2016-12-22",null,null]', '["SNAP","US","snap.hh.daa_resident_size","2016-12-22",null,null]', '["SNAP","US","snap.hh.elderly_disabled_separate_min_age","2016-12-22",null,null]', '["SNAP","US","snap.hh.elderly_disabled_separate_others_income_max_pct_poverty","2016-12-22",null,null]', '["SNAP","US","snap.hh.gla_size_rule","2016-12-22",null,null]', '["SNAP","US","snap.hh.head_principal_earner_lookback_months","2016-12-22",null,null]', '["SNAP","US","snap.hh.head_principal_earner_min_hours","2016-12-22",null,null]', '["SNAP","US","snap.hh.ineligible_member_excluded_from_size","2016-12-22",null,null]', '["SNAP","US","snap.hh.institution_resident_meals_pct","2016-12-22",null,null]', '["SNAP","US","snap.hh.nonhousehold_member_income_not_counted","2016-12-22",null,null]', '["SNAP","US","snap.hh.pa_reduction_penalty_max_pct","2016-12-22",null,null]', '["SNAP","US","snap.hh.parental_control_child_age_under","2016-12-22",null,null]', '["SNAP","US","snap.hh.prerelease_joint_application","2016-12-22",null,null]', '["SNAP","US","snap.hh.shelter_extra_allotment_once_monthly","2016-12-22",null,null]', '["SNAP","US","snap.hh.shelter_resident_separate","2016-12-22",null,null]', '["SNAP","US","snap.hh","2000-01-01",null,null]', '["SNAP","US","snap.idh.disqualification_start_days","2016-12-22",null,null]', '["SNAP","US","snap.idh.drdb_recert_match_years","2016-12-22",null,null]', '["SNAP","US","snap.idh.good_cause_nonreceipt_days","2016-12-22",null,null]', '["SNAP","US","snap.idh.good_cause_other_days","2016-12-22",null,null]', '["SNAP","US","snap.idh.local_decision_appeal_days","2016-12-22",null,null]', '["SNAP","US","snap.idh.notice_advance_days","2016-12-22",null,null]', '["SNAP","US","snap.idh.postponement_max_total_days","2016-12-22",null,null]', '["SNAP","US","snap.idh.postponement_request_days_before","2016-12-22",null,null]', '["SNAP","US","snap.idh.report_to_fns_days","2016-12-22",null,null]', '["SNAP","US","snap.idh.state_hearing_decision_days","2016-12-22",null,null]', '["SNAP","US","snap.idh.state_level_decision_days","2016-12-22",null,null]', '["SNAP","US","snap.idh.state_level_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.idh.summary_postmark_days","2016-12-22",null,null]', '["SNAP","US","snap.income.biweekly_to_monthly_factor","2016-12-22",null,null]', '["SNAP","US","snap.income.charity_quarterly_max_cents","2016-12-22",null,null]', '["SNAP","US","snap.income.child_support_paid_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.combat_zone_pay_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.disqualified_ipv_income_full","2016-12-22",null,null]', '["SNAP","US","snap.income.diverted_owed_funds_counted","2016-12-22",null,null]', '["SNAP","US","snap.income.eitc_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.expense_by_household_member_not_deductible","2016-12-22",null,null]', '["SNAP","US","snap.income.federal_energy_assistance_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.gross_limit_pct_poverty","2016-12-22",null,null]', '["SNAP","US","snap.income.hud_vendor_payment_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.in_kind_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.infrequent_quarterly_max_cents","2016-12-22",null,null]', '["SNAP","US","snap.income.limit_rounding","2016-12-22",null,null]', '["SNAP","US","snap.income.loan_deferral_max_repay_days","2016-12-22",null,null]', '["SNAP","US","snap.income.loan_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.lump_sum_excluded_counts_as_resource","2016-12-22",null,null]', '["SNAP","US","snap.income.minor_student_earnings_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.net_limit_pct_poverty","2016-12-22",null,null]', '["SNAP","US","snap.income.ojt_earnings_counted","2016-12-22",null,null]', '["SNAP","US","snap.income.overpayment_recoupment_not_income","2016-12-22",null,null]', '["SNAP","US","snap.income.pa_assistance_unearned","2016-12-22",null,null]', '["SNAP","US","snap.income.pa_vendor_excluded_types","2016-12-22",null,null]', '["SNAP","US","snap.income.past_indicator_days","2016-12-22",null,null]', '["SNAP","US","snap.income.reimbursement_excess_counted","2016-12-22",null,null]', '["SNAP","US","snap.income.rental_active_mgmt_hours","2016-12-22",null,null]', '["SNAP","US","snap.income.rental_is_earned","2016-12-22",null,null]', '["SNAP","US","snap.income.roomer_boarder_payments_self_employment","2016-12-22",null,null]', '["SNAP","US","snap.income.sponsored_alien_deemed","2016-12-22",null,null]', '["SNAP","US","snap.income.statutory_exclusions","2016-12-22",null,null]', '["SNAP","US","snap.income.third_party_beneficiary_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.title_ivd_transfer_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.trust_withdrawals_counted","2016-12-22",null,null]', '["SNAP","US","snap.income.uncertain_not_counted","2016-12-22",null,null]', '["SNAP","US","snap.income.weekly_to_monthly_factor","2016-12-22",null,null]', '["SNAP","US","snap.income.wia_training_allowance_excluded","2016-12-22",null,null]', '["SNAP","US","snap.income.work_study_excluded","2016-12-22",null,null]', '["SNAP","US","snap.ineligible_reason","2000-01-01",null,null]', '["SNAP","US","snap.initial_month.msfw_gap_months","2016-12-22",null,null]', '["SNAP","US","snap.ipv.controlled_substance_sale_first_months","2016-12-22",null,null]', '["SNAP","US","snap.ipv.controlled_substance_second_permanent","2016-12-22",null,null]', '["SNAP","US","snap.ipv.firearms_sale_permanent","2016-12-22",null,null]', '["SNAP","US","snap.ipv.first_months","2016-12-22",null,null]', '["SNAP","US","snap.ipv.multiple_benefit_fraud_years","2016-12-22",null,null]', '["SNAP","US","snap.ipv.permanent_disqualification","2016-12-22",null,null]', '["SNAP","US","snap.ipv.pre_1983_counts_once","2016-12-22",null,null]', '["SNAP","US","snap.ipv.second_months","2016-12-22",null,null]', '["SNAP","US","snap.ipv.state_imposes_when_court_silent","2016-12-22",null,null]', '["SNAP","US","snap.ipv.trafficking_permanent_threshold_cents","2016-12-22",null,null]', '["SNAP","US","snap.issue.adjustment_decision_business_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.adjustment_provisional_credit_hours","2016-12-22",null,null]', '["SNAP","US","snap.issue.adjustment_request_calendar_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.card_replacement_business_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.excessive_replacement_requests","2016-12-22",null,null]', '["SNAP","US","snap.issue.expunge_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.expunge_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.insufficient_funds_recoup","2016-12-22",null,null]', '["SNAP","US","snap.issue.max_days_between_allotments","2016-12-22",null,null]', '["SNAP","US","snap.issue.misfortune_report_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.offline_inactive_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.opportunity_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.photo_ebt_fed_match_pct","2016-12-22",null,null]', '["SNAP","US","snap.issue.photo_ebt_noncompliant_issue_business_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.pin_separate_mailing_business_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.record_retention_years","2016-12-22",null,null]', '["SNAP","US","snap.issue.replacement_affidavit_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.reservation_stagger_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.sas70_report_days","2016-12-22",null,null]', '["SNAP","US","snap.issue.transaction_history_months","2016-12-22",null,null]', '["SNAP","US","snap.l10","2000-01-01",null,null]', '["SNAP","US","snap.l11","2000-01-01",null,null]', '["SNAP","US","snap.l12","2000-01-01",null,null]', '["SNAP","US","snap.l13","2000-01-01",null,null]', '["SNAP","US","snap.l14","2000-01-01",null,null]', '["SNAP","US","snap.l15","2000-01-01",null,null]', '["SNAP","US","snap.l17","2000-01-01",null,null]', '["SNAP","US","snap.l19","2000-01-01",null,null]', '["SNAP","US","snap.l1","2000-01-01",null,null]', '["SNAP","US","snap.l21","2000-01-01",null,null]', '["SNAP","US","snap.l22","2000-01-01",null,null]', '["SNAP","US","snap.l23","2000-01-01",null,null]', '["SNAP","US","snap.l24","2000-01-01",null,null]', '["SNAP","US","snap.l25","2000-01-01",null,null]', '["SNAP","US","snap.l26","2000-01-01",null,null]', '["SNAP","US","snap.l27","2000-01-01",null,null]', '["SNAP","US","snap.l29","2000-01-01",null,null]', '["SNAP","US","snap.l30","2000-01-01",null,null]', '["SNAP","US","snap.l31","2000-01-01",null,null]', '["SNAP","US","snap.l33","2000-01-01",null,null]', '["SNAP","US","snap.l34_calc","2000-01-01",null,null]', '["SNAP","US","snap.l34","2000-01-01",null,null]', '["SNAP","US","snap.l9","2000-01-01",null,null]', '["SNAP","US","snap.mrrb.continued_benefits_working_days","2016-12-22",null,null]', '["SNAP","US","snap.mrrb.excluded_household","2016-12-22",null,null]', '["SNAP","US","snap.mrrb.exempt_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.mrrb.issuance_after_late_report_days","2016-12-22",null,null]', '["SNAP","US","snap.mrrb.late_report_extension_days","2016-12-22",null,null]', '["SNAP","US","snap.mrrb.late_report_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.msfw.destitute_terminated_source","2016-12-22",null,null]', '["SNAP","US","snap.msfw.new_source_days_after_application","2016-12-22",null,null]', '["SNAP","US","snap.msfw.new_source_income_threshold_cents","2016-12-22",null,null]', '["SNAP","US","snap.msfw.new_source_lookback_days","2016-12-22",null,null]', '["SNAP","US","snap.net_fail","2000-01-01",null,null]', '["SNAP","US","snap.notice.initial_application_days","2016-12-22",null,null]', '["SNAP","US","snap.notice.no_individual_notice_cases","2016-12-22",null,null]', '["SNAP","US","snap.notice.pending_denial_days","2016-12-22",null,null]', '["SNAP","US","snap.notice.reopen_after_denial_days","2016-12-22",null,null]', '["SNAP","US","snap.opt.broad_based_categorical_eligibility","2016-12-22",null,null]', '["SNAP","US","snap.opt.child_support_arrears_disqualification","2016-12-22",null,null]', '["SNAP","US","snap.opt.child_support_deduction_instead_of_exclusion","2016-12-22",null,null]', '["SNAP","US","snap.opt.comparable_disqualification","2016-12-22",null,null]', '["SNAP","US","snap.opt.complementary_assistance_exclusion","2016-12-22",null,null]', '["SNAP","US","snap.opt.custodial_parent_cooperation","2016-12-22",null,null]', '["SNAP","US","snap.opt.educational_assistance_medicaid_exclusion","2016-12-22",null,null]', '["SNAP","US","snap.opt.homeless_deduction_denied_extremely_low_shelter","2016-12-22",null,null]', '["SNAP","US","snap.opt.ineligible_alien_income_treatment","2016-12-22",null,null]', '["SNAP","US","snap.opt.noncustodial_parent_cooperation","2016-12-22",null,null]', '["SNAP","US","snap.opt.resource_exclusions_aligned_with_tanf_medicaid","2016-12-22",null,null]', '["SNAP","US","snap.opt.round_income_to_dollar","2000-01-01",null,null]', '["SNAP","US","snap.opt.student_work_hours_averaging","2016-12-22",null,null]', '["SNAP","US","snap.opt.sua_mandatory","2016-12-22",null,null]', '["SNAP","US","snap.opt.tanf_medicaid_aligned_income_exclusions","2016-12-22",null,null]', '["SNAP","US","snap.param.earned_ded_pct","2016-12-22",null,null]', '["SNAP","US","snap.param.gross_addl","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.gross_addl","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.gross_limit","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.gross_limit","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.homeless_ded","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.homeless_ded","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.initial_month_min","2000-01-01",null,null]', '["SNAP","US","snap.param.medical_threshold","2000-01-01",null,null]', '["SNAP","US","snap.param.min_benefit_pct","2016-12-22",null,null]', '["SNAP","US","snap.param.min_benefit","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.min_benefit","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.net_addl","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.net_addl","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.net_income_pct","2016-12-22",null,null]', '["SNAP","US","snap.param.net_limit","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.net_limit","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.resource_limit_ed","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.resource_limit","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.shelter_cap","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.shelter_cap","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.shelter_threshold_pct","2016-12-22",null,null]', '["SNAP","US","snap.param.std_ded","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.std_ded","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.tfp_addl","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.tfp_addl","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.tfp","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.tfp","2026-10-01","2027-09-30",null]', '["SNAP","US","snap.param.tolerance","2009-10-01","2011-09-30",null]', '["SNAP","US","snap.param.tolerance","2011-10-01","2012-09-30",null]', '["SNAP","US","snap.param.tolerance","2012-10-01","2013-09-30",null]', '["SNAP","US","snap.param.tolerance","2013-10-01","2014-09-30",null]', '["SNAP","US","snap.param.tolerance","2014-10-01","2015-09-30",null]', '["SNAP","US","snap.param.tolerance","2015-10-01","2016-09-30",null]', '["SNAP","US","snap.param.tolerance","2016-10-01","2017-09-30",null]', '["SNAP","US","snap.param.tolerance","2017-10-01","2018-09-30",null]', '["SNAP","US","snap.param.tolerance","2018-10-01","2019-09-30",null]', '["SNAP","US","snap.param.tolerance","2019-10-01","2020-09-30",null]', '["SNAP","US","snap.param.tolerance","2020-10-01","2021-09-30",null]', '["SNAP","US","snap.param.tolerance","2021-10-01","2022-09-30",null]', '["SNAP","US","snap.param.tolerance","2022-10-01","2023-09-30",null]', '["SNAP","US","snap.param.tolerance","2023-10-01","2024-09-30",null]', '["SNAP","US","snap.param.tolerance","2024-10-01","2025-09-30",null]', '["SNAP","US","snap.param.tolerance","2025-10-01","2026-09-30",null]', '["SNAP","US","snap.param.vehicle_fmv_threshold","1996-10-01",null,null]', '["SNAP","US","snap.proc.center_liability_strict","2016-12-22",null,null]', '["SNAP","US","snap.proc.daa_resident_list_frequency","2016-12-22",null,null]', '["SNAP","US","snap.proc.residential_half_allotment_day","2016-12-22",null,null]', '["SNAP","US","snap.proc.residential_leave_change_form_days","2016-12-22",null,null]', '["SNAP","US","snap.proration.round","2016-12-22",null,null]', '["SNAP","US","snap.proration.standard_month_days","2016-12-22",null,null]', '["SNAP","US","snap.qc.liability.base_error_rate_pct","2004-10-01",null,null]', '["SNAP","US","snap.qc.liability.consecutive_years","2004-10-01",null,null]', '["SNAP","US","snap.qc.liability.max_investment_pct","2004-10-01",null,null]', '["SNAP","US","snap.qc.liability.multiplier_pct","2004-10-01",null,null]', '["SNAP","US","snap.qc.liability.trigger_pct_of_national","2004-10-01",null,null]', '["SNAP","US","snap.qc.obbb_abawd_misapplication_exclusion_end","2025-07-04",null,null]', '["SNAP","US","snap.qc.obbb_alien_misapplication_exclusion_end","2025-07-04",null,null]', '["SNAP","US","snap.recert.delayed_application_prorate","2016-12-22",null,null]', '["SNAP","US","snap.recert.et_advice_required","2016-12-22",null,null]', '["SNAP","US","snap.recert.expedited_not_required","2016-12-22",null,null]', '["SNAP","US","snap.recert.interview_max_months","2016-12-22",null,null]', '["SNAP","US","snap.recert.late_completion_days","2016-12-22",null,null]', '["SNAP","US","snap.recert.missing_verification_issue_working_days","2016-12-22",null,null]', '["SNAP","US","snap.recert.noe_latest_before_last_month","2016-12-22",null,null]', '["SNAP","US","snap.recert.post_interview_verification_days","2016-12-22",null,null]', '["SNAP","US","snap.recert.short_period_benefit_days","2016-12-22",null,null]', '["SNAP","US","snap.recert.short_period_filing_days","2016-12-22",null,null]', '["SNAP","US","snap.recert.state_fault_full_month","2016-12-22",null,null]', '["SNAP","US","snap.recert.timely_filing_day_of_last_month","2016-12-22",null,null]', '["SNAP","US","snap.rep.disqualify_max_months","2016-12-22",null,null]', '["SNAP","US","snap.rep.disqualify_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.res.categorically_eligible_skips_tests","2016-12-22",null,null]', '["SNAP","US","snap.res.cpi_rounding_step_cents","2016-12-22",null,null]', '["SNAP","US","snap.res.education_accounts_excluded","2016-12-22",null,null]', '["SNAP","US","snap.res.eitc_any_level_exclusion_months","2016-12-22",null,null]', '["SNAP","US","snap.res.eitc_federal_exclusion_months","2016-12-22",null,null]', '["SNAP","US","snap.res.employment_property_excluded","2016-12-22",null,null]', '["SNAP","US","snap.res.home_excluded","2016-12-22",null,null]', '["SNAP","US","snap.res.inaccessible_excluded","2016-12-22",null,null]', '["SNAP","US","snap.res.inaccessible_sale_return_max_cents","2016-12-22",null,null]', '["SNAP","US","snap.res.income_producing_property_excluded","2016-12-22",null,null]', '["SNAP","US","snap.res.joint_owned_counted_in_full","2016-12-22",null,null]', '["SNAP","US","snap.res.no_durational_residency","2016-12-22",null,null]', '["SNAP","US","snap.res.no_fixed_address_required","2016-12-22",null,null]', '["SNAP","US","snap.res.nonexempt_value_basis","2016-12-22",null,null]', '["SNAP","US","snap.res.retirement_accounts_excluded","2016-12-22",null,null]', '["SNAP","US","snap.res.ssi_pa_member_resources_excluded","2016-12-22",null,null]', '["SNAP","US","snap.res.vehicle_equity_exempt","2016-12-22",null,null]', '["SNAP","US","snap.restore.disagree_hearing_days","2016-12-22",null,null]', '["SNAP","US","snap.restore.discovery_window_months","2016-12-22",null,null]', '["SNAP","US","snap.restore.ipv_disqualified_months","2016-12-22",null,null]', '["SNAP","US","snap.restore.max_months","2016-12-22",null,null]', '["SNAP","US","snap.selfemp.averaging_months","1996-10-01",null,null]', '["SNAP","US","snap.selfemp.capital_gain_counts_in_full","2016-12-22",null,null]', '["SNAP","US","snap.selfemp.costs_not_allowable","2016-12-22",null,null]', '["SNAP","US","snap.selfemp.farmer_min_gross_proceeds_cents","2016-12-22",null,null]', '["SNAP","US","snap.selfemp.new_business_months","2016-12-22",null,null]', '["SNAP","US","snap.shelter.internet_excluded","2025-07-04",null,null]', '["SNAP","US","snap.shelter.onetime_deposits_excluded","2016-12-22",null,null]', '["SNAP","US","snap.simplified.gross_limit_report_trigger","2016-12-22",null,null]', '["SNAP","US","snap.simplified.min_cert_months","2016-12-22",null,null]', '["SNAP","US","snap.simplified.missing_report_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.simplified.no_periodic_report_max_cert_months","2016-12-22",null,null]', '["SNAP","US","snap.simplified.periodic_report_earliest_month","2016-12-22",null,null]', '["SNAP","US","snap.simplified.periodic_report_latest_month","2016-12-22",null,null]', '["SNAP","US","snap.simplified.reminder_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.simplified_app.evaluation_results_months","2016-12-22",null,null]', '["SNAP","US","snap.simplified_app.first_onsite_review_months","2016-12-22",null,null]', '["SNAP","US","snap.simplified_app.max_benefit_decrease_cents","2016-12-22",null,null]', '["SNAP","US","snap.simplified_app.max_benefit_decrease_pct","2016-12-22",null,null]', '["SNAP","US","snap.simplified_app.mixed_cert_max_months","2016-12-22",null,null]', '["SNAP","US","snap.simplified_app.processing_days","2016-12-22",null,null]', '["SNAP","US","snap.simplified_app.qc_error_rate_included","2016-12-22",null,null]', '["SNAP","US","snap.simplified_app.self_evaluation_months","2016-12-22",null,null]', '["SNAP","US","snap.simplified_app.termination_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.ssn.good_cause_extra_months","2016-12-22",null,null]', '["SNAP","US","snap.ssn.newborn_proof_months","2016-12-22",null,null]', '["SNAP","CA","snap.state.ca.medical_standard_deduction_verified_expense_ceiling","2024-10-01","2025-09-30",null]', '["SNAP","CA","snap.state.ca.medical_standard_deduction","2024-10-01","2025-09-30",null]', '["SNAP","CA","snap.state.ca.medical_standard_deduction","2025-10-01","2029-09-30",null]', '["SNAP","CA","snap.state.ca.qc_federal_active_reviewer","2025-12-01","2026-09-30",null]', '["SNAP","CA","snap.state.ca.qc_reduced_sample_active","2025-12-30",null,null]', '["SNAP","CA","snap.state.ca.qc_reduced_sample_negative","2025-12-30",null,null]', '["SNAP","CA","snap.state.ca.sua_offset","2024-10-01","2025-09-30",null]', '["SNAP","CA","snap.state.ca.suas_payment","2014-07-01",null,null]', '["SNAP","CA","snap.state.ca.suas_requires_elderly_disabled_member","2025-11-01",null,null]', '["SNAP","DE","snap.state.de.cert_elderly_disabled_months","2004-07-01",null,null]', '["SNAP","DE","snap.state.de.cert_max_months","2004-07-01",null,null]', '["SNAP","DE","snap.state.de.homeless_shelter_deduction","2010-05-10",null,null]', '["SNAP","DE","snap.state.de.income_report_days","2004-07-01",null,null]', '["SNAP","DE","snap.state.de.interim_report_month_12mo","2004-07-01",null,null]', '["SNAP","DE","snap.state.de.liheap_route_without_elderly_disabled","2004-07-01","2025-07-03",null]', '["SNAP","DE","snap.state.de.resource_limit_elderly_disabled","2008-10-01",null,null]', '["SNAP","DE","snap.state.de.resource_limit_general","2008-10-01",null,null]', '["SNAP","DE","snap.state.de.unstable_cert_min_months","2004-07-01",null,null]', '["SNAP","AZ","snap.state.hcsua.hh1_3","2025-10-01","2026-09-30",null]', '["SNAP","AZ","snap.state.hcsua.hh1_3","2026-10-01","2027-09-30",null]', '["SNAP","VA","snap.state.hcsua.hh1_3","2024-10-01","2025-09-30",null]', '["SNAP","VA","snap.state.hcsua.hh1_3","2025-10-01","2026-09-30",null]', '["SNAP","AZ","snap.state.hcsua.hh4plus","2025-10-01","2026-09-30",null]', '["SNAP","AZ","snap.state.hcsua.hh4plus","2026-10-01","2027-09-30",null]', '["SNAP","VA","snap.state.hcsua.hh4plus","2024-10-01","2025-09-30",null]', '["SNAP","VA","snap.state.hcsua.hh4plus","2025-10-01","2026-09-30",null]', '["SNAP","NY","snap.state.hcsua_nassau_suffolk","2025-10-01","2026-09-30",null]', '["SNAP","NY","snap.state.hcsua","2025-10-01","2026-09-30",null]', '["SNAP","CA","snap.state.hcsua","2023-10-01","2024-09-30",null]', '["SNAP","CA","snap.state.hcsua","2024-10-01","2025-09-30",null]', '["SNAP","CA","snap.state.hcsua","2025-10-01","2026-09-30",null]', '["SNAP","CA","snap.state.hcsua","2026-10-01","2027-09-30",null]', '["SNAP","IL","snap.state.hcsua","2026-02-24","2026-09-30",null]', '["SNAP","MD","snap.state.hcsua","2025-10-01","2026-09-30",null]', '["SNAP","ME","snap.state.hcsua","2023-10-01","2024-09-30",null]', '["SNAP","ME","snap.state.hcsua","2024-10-01","2025-09-30",null]', '["SNAP","ME","snap.state.hcsua","2025-10-01","2026-09-30",null]', '["SNAP","ME","snap.state.hcsua","2026-10-01","2027-09-30",null]', '["SNAP","PA","snap.state.hcsua","2001-10-01",null,null]', '["SNAP","IL","snap.state.il.cat_elig_ebd_gross_pct","2026-02-24",null,null]', '["SNAP","IL","snap.state.il.homeless_shelter_deduction","2026-02-24","2026-09-30",null]', '["SNAP","IL","snap.state.il.interim_report_month","2015-12-01",null,null]', '["SNAP","IL","snap.state.il.liheap_route_without_elderly_disabled","2020-02-05","2025-07-03",null]', '["SNAP","IL","snap.state.il.max_allotment_hh1","2026-02-24","2026-09-30",null]', '["SNAP","IL","snap.state.il.minimum_benefit","2026-02-24","2026-09-30",null]', '["SNAP","IL","snap.state.il.net_income_standard_hh1","2026-02-24","2026-09-30",null]', '["SNAP","IL","snap.state.il.redetermination_apply_by_day","2015-12-01",null,null]', '["SNAP","IL","snap.state.il.redetermination_verification_days","2015-12-01",null,null]', '["SNAP","IL","snap.state.il.shelter_deduction_cap","2026-02-24","2026-09-30",null]', '["SNAP","IL","snap.state.il.simplified_reporting_cert_months","2015-12-01",null,null]', '["SNAP","IL","snap.state.il.standard_deduction_by_size","2026-02-24","2026-09-30",null]', '["SNAP","IL","snap.state.il.sua_single","2026-02-24","2026-09-30",null]', '["SNAP","KS","snap.state.ks.sample.active_frame_system","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.active_minimum_annual","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.active_option_reduced","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.frame_report_days","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.frame_retention_months","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.negative_minimum_annual","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.random_start_source","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.reselected_case_reviewed_each_time","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.review_completion_days","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.selection_method","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.strata","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.waives_caper_precision","2024-07-01",null,null]', '["SNAP","KS","snap.state.ks.sample.waives_cper_precision","2024-07-01",null,null]', '["SNAP","MD","snap.state.md.abawd_exempt_age_min","2010-11-15",null,null]', '["SNAP","MD","snap.state.md.abawd_exempt_age_min","2025-11-01",null,null]', '["SNAP","MD","snap.state.md.categorical_programs","2000-12-25",null,null]', '["SNAP","MD","snap.state.md.liheap_route_without_elderly_disabled","2000-12-25","2025-07-03",null]', '["SNAP","ME","snap.state.me.fsua_liheap_requires_elderly_disabled","2020-01-01",null,null]', '["SNAP","ME","snap.state.me.recert_interview_waived_elderly_disabled","2020-01-01",null,null]', '["SNAP","ME","snap.state.me.six_month_report_exempt_elderly_disabled","2020-01-01",null,null]', '["SNAP","ME","snap.state.me.standard_deduction_hh4","2025-10-01","2026-09-30",null]', '["SNAP","ME","snap.state.me.state_funded_snap_over_asset_limit","2020-01-01",null,null]', '["SNAP","ME","snap.state.me.supplement_days","2020-01-01",null,null]', '["SNAP","NJ","snap.state.nj.cert_period_min_months","2022-11-16",null,null]', '["SNAP","NJ","snap.state.nj.change_report_days","2022-11-16",null,null]', '["SNAP","NJ","snap.state.nj.interim_earned_change_cents","2022-11-16",null,null]', '["SNAP","NJ","snap.state.nj.interim_unearned_change_cents","2022-11-16",null,null]', '["SNAP","NJ","snap.state.nj.liheap_route_without_elderly_disabled","2024-05-20","2025-07-03",null]', '["SNAP","NJ","snap.state.nj.resource_limit_elderly","2012-02-06",null,null]', '["SNAP","NJ","snap.state.nj.resource_limit_general","2012-02-06",null,null]', '["SNAP","NJ","snap.state.nj.simplified_reporting_cert_months","2022-11-16",null,null]', '["SNAP","NJ","snap.state.nj.simplified_reporting_elderly_cert_months","2022-11-16",null,null]', '["SNAP","NJ","snap.state.nj.sua_update_method","2022-11-16",null,null]', '["SNAP","NY","snap.state.ny.cert_period_elderly_disabled_months","2021-06-09",null,null]', '["SNAP","NY","snap.state.ny.cert_period_stable_months","2021-06-09",null,null]', '["SNAP","NY","snap.state.ny.change_report_days","2021-06-09",null,null]', '["SNAP","NY","snap.state.ny.change_report_earned_cents","2021-06-09",null,null]', '["SNAP","NY","snap.state.ny.change_report_private_unearned_cents","2021-06-09",null,null]', '["SNAP","NY","snap.state.ny.change_report_public_unearned_cents","2021-06-09",null,null]', '["SNAP","NY","snap.state.ny.change_report_utility_cents","2021-06-09",null,null]', '["SNAP","NY","snap.state.ny.expedited_gross_income_cents","2018-05-16",null,null]', '["SNAP","NY","snap.state.ny.expedited_liquid_resources_cents","2018-05-16",null,null]', '["SNAP","NY","snap.state.ny.liheap_route_without_elderly_disabled","2025-01-15","2025-07-03",null]', '["SNAP","NY","snap.state.ny.recert_timely_day","2021-06-09",null,null]', '["SNAP","NY","snap.state.ny.resource_limit_elderly","2022-04-13",null,null]', '["SNAP","NY","snap.state.ny.resource_limit_elderly","2025-10-01","2026-09-30",null]', '["SNAP","NY","snap.state.ny.resource_limit_general","2022-04-13",null,null]', '["SNAP","NY","snap.state.ny.resource_limit_general","2025-10-01","2026-09-30",null]', '["SNAP","NY","snap.state.ny.six_month_reporting_cert_months","2021-06-09",null,null]', '["SNAP","NY","snap.state.ny.vehicle_value_threshold","2022-04-13",null,null]', '["SNAP","NY","snap.state.ny.verification_days_initial","2018-05-16",null,null]', '["SNAP","NY","snap.state.opt.bbce_gross_pct_depcare","2026-06-29",null,null]', '["SNAP","NY","snap.state.opt.bbce_gross_pct_earned","2026-06-29",null,null]', '["SNAP","AZ","snap.state.opt.bbce_gross_pct","2026-06-29",null,null]', '["SNAP","CA","snap.state.opt.bbce_gross_pct","2026-06-29",null,null]', '["SNAP","DE","snap.state.opt.bbce_gross_pct","2026-06-29",null,null]', '["SNAP","IL","snap.state.opt.bbce_gross_pct","2026-06-29",null,null]', '["SNAP","MD","snap.state.opt.bbce_gross_pct","2026-06-29",null,null]', '["SNAP","ME","snap.state.opt.bbce_gross_pct","2026-06-29",null,null]', '["SNAP","NJ","snap.state.opt.bbce_gross_pct","2026-06-29",null,null]', '["SNAP","PA","snap.state.opt.bbce_gross_pct","2026-06-29",null,null]', '["SNAP","VA","snap.state.opt.bbce_gross_pct","2026-06-29",null,null]', '["SNAP","AZ","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.bbce","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.cert_period_lengths","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.child_support_disq","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.child_support_treatment","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.comparable_disq","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.drug_felony","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.et_programs","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.program_admin","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.reporting","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.tba","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.utility_treatment","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.work_disq_household","2024-10-01",null,null]', '["SNAP","AZ","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","CA","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","DE","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","IL","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","MD","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","ME","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","MO","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","NJ","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","NY","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","PA","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","VA","snap.state.opt.work_disq_period","2024-10-01",null,null]', '["SNAP","PA","snap.state.pa.claim_collection_min","1992-01-04",null,null]', '["SNAP","PA","snap.state.pa.claim_lookback_months","1992-01-04",null,null]', '["SNAP","PA","snap.state.pa.et_exempt_remote_hours","1992-01-04",null,null]', '["SNAP","PA","snap.state.pa.homeless_shelter_allowance","1995-10-01",null,null]', '["SNAP","PA","snap.state.pa.liheap_route_without_elderly_disabled","2001-10-01","2025-07-03",null]', '["SNAP","PA","snap.state.pa.monthly_reporting_cert_months","1994-12-10",null,null]', '["SNAP","PA","snap.state.pa.phone_allowance","2001-10-01",null,null]', '["SNAP","PA","snap.state.pa.recert_verification_days","1994-12-10",null,null]', '["SNAP","PA","snap.state.pa.sua_heating","2001-10-01",null,null]', '["SNAP","PA","snap.state.pa.sua_nonheating","2001-10-01",null,null]', '["SNAP","NY","snap.state.phone_allowance_nassau_suffolk","2025-10-01","2026-09-30",null]', '["SNAP","NY","snap.state.phone_allowance","2025-10-01","2026-09-30",null]', '["SNAP","AZ","snap.state.phone_allowance","2025-10-01","2026-09-30",null]', '["SNAP","AZ","snap.state.phone_allowance","2026-10-01","2027-09-30",null]', '["SNAP","CA","snap.state.phone_allowance","2023-10-01","2024-09-30",null]', '["SNAP","CA","snap.state.phone_allowance","2024-10-01","2025-09-30",null]', '["SNAP","CA","snap.state.phone_allowance","2025-10-01","2026-09-30",null]', '["SNAP","CA","snap.state.phone_allowance","2026-10-01","2027-09-30",null]', '["SNAP","IL","snap.state.phone_allowance","2026-02-24","2026-09-30",null]', '["SNAP","MD","snap.state.phone_allowance","2025-10-01","2026-09-30",null]', '["SNAP","ME","snap.state.phone_allowance","2023-10-01","2024-09-30",null]', '["SNAP","ME","snap.state.phone_allowance","2024-10-01","2025-09-30",null]', '["SNAP","ME","snap.state.phone_allowance","2025-10-01","2026-09-30",null]', '["SNAP","ME","snap.state.phone_allowance","2026-10-01","2027-09-30",null]', '["SNAP","PA","snap.state.phone_allowance","2001-10-01",null,null]', '["SNAP","VA","snap.state.phone_allowance","2024-10-01","2025-09-30",null]', '["SNAP","VA","snap.state.phone_allowance","2025-10-01","2026-09-30",null]', '["SNAP","AZ","snap.state.sua.hh1_3","2025-10-01","2026-09-30",null]', '["SNAP","AZ","snap.state.sua.hh1_3","2026-10-01","2027-09-30",null]', '["SNAP","AZ","snap.state.sua.hh4plus","2025-10-01","2026-09-30",null]', '["SNAP","AZ","snap.state.sua.hh4plus","2026-10-01","2027-09-30",null]', '["SNAP","NY","snap.state.sua_nassau_suffolk","2025-10-01","2026-09-30",null]', '["SNAP","NY","snap.state.sua","2025-10-01","2026-09-30",null]', '["SNAP","CA","snap.state.sua","2023-10-01","2024-09-30",null]', '["SNAP","CA","snap.state.sua","2024-10-01","2025-09-30",null]', '["SNAP","CA","snap.state.sua","2025-10-01","2026-09-30",null]', '["SNAP","CA","snap.state.sua","2026-10-01","2027-09-30",null]', '["SNAP","IL","snap.state.sua","2026-02-24","2026-09-30",null]', '["SNAP","MD","snap.state.sua","2025-10-01","2026-09-30",null]', '["SNAP","ME","snap.state.sua","2023-10-01","2024-09-30",null]', '["SNAP","ME","snap.state.sua","2024-10-01","2025-09-30",null]', '["SNAP","ME","snap.state.sua","2025-10-01","2026-09-30",null]', '["SNAP","ME","snap.state.sua","2026-10-01","2027-09-30",null]', '["SNAP","PA","snap.state.sua","2001-10-01",null,null]', '["SNAP","VA","snap.state.va.liheap_requires_elderly_disabled","2025-11-01",null,null]', '["SNAP","VA","snap.state.va.medical_opt_out_threshold","2024-10-01",null,null]', '["SNAP","VA","snap.state.va.medical_standard_deduction","2024-10-01","2025-09-30",null]', '["SNAP","VA","snap.state.va.medical_standard_deduction","2025-10-01","2026-09-30",null]', '["SNAP","VA","snap.state.va.qc_error_committee_decision_days","2024-10-01",null,null]', '["SNAP","VA","snap.state.va.qc_scar_response_days","2024-10-01",null,null]', '["SNAP","VA","snap.state.va.vacap_high_benefit","2025-10-01",null,null]', '["SNAP","VA","snap.state.va.vacap_low_benefit","2025-10-01",null,null]', '["SNAP","US","snap.student.caregiver_child_age_under","2016-12-22",null,null]', '["SNAP","US","snap.student.childcare_unavailable_child_age_under","2016-12-22",null,null]', '["SNAP","US","snap.student.enrollment_continues_through_breaks","2016-12-22",null,null]', '["SNAP","US","snap.student.exempt_age_max","2016-12-22",null,null]', '["SNAP","US","snap.student.exempt_age_min","2016-12-22",null,null]', '["SNAP","US","snap.student.single_parent_child_age_under","2016-12-22",null,null]', '["SNAP","US","snap.student.work_hours_per_week","2016-12-22",null,null]', '["SNAP","US","snap.sua.household_election_at_certification_end","2016-12-22",null,null]', '["SNAP","US","snap.sua.individual_standards_no_overlap","2016-12-22",null,null]', '["SNAP","US","snap.sua.liheap_prorated_over_season","2016-12-22",null,null]', '["SNAP","US","snap.sua.liheap_requires_elderly_disabled","2025-07-04",null,null]', '["SNAP","US","snap.sua.lua_min_utilities","2016-12-22",null,null]', '["SNAP","US","snap.sua.methodology_resubmit_months","2016-12-22",null,null]', '["SNAP","US","snap.sua.review_frequency_months","2016-12-22",null,null]', '["SNAP","US","snap.suspension.convert_to_issuance_days","2016-12-22",null,null]', '["SNAP","US","snap.transitional.max_months","2016-12-22",null,null]', '["SNAP","US","snap.transitional.recert_decision_days","2016-12-22",null,null]', '["SNAP","US","snap.verif.expense_change_threshold_cents","2016-12-22",null,null]', '["SNAP","US","snap.verif.ievs_discrepancy_response_days","2016-12-22",null,null]', '["SNAP","US","snap.verif.income_change_threshold_cents","2016-12-22",null,null]', '["SNAP","US","snap.verif.min_days_to_provide","2016-12-22",null,null]', '["SNAP","US","snap.verif.unverified_expense_days","2016-12-22",null,null]', '["SNAP","US","snap.winnings.substantial","2016-12-22",null,null]', '["SNAP","US","snap.work.disq_first_months","2016-12-22",null,null]', '["SNAP","US","snap.work.disq_second_months","2016-12-22",null,null]', '["SNAP","US","snap.work.disq_third_months","2016-12-22",null,null]', '["SNAP","US","snap.work.exempt_caregiver_child_age","2016-12-22",null,null]', '["SNAP","US","snap.work.exempt_hours_per_week","2016-12-22",null,null]', '["SNAP","US","snap.work.exempt_under_age","2016-12-22",null,null]', '["SNAP","US","snap.work.good_cause_child_age_max","2016-12-22",null,null]', '["SNAP","US","snap.work.good_cause_child_age_min","2016-12-22",null,null]', '["SNAP","US","snap.work.household_disqualification_max_days","2016-12-22",null,null]', '["SNAP","US","snap.work.noncompliance_notice_days","2016-12-22",null,null]', '["SNAP","US","snap.work.registration_renewal_months","2016-12-22",null,null]', '["SNAP","US","snap.work.suitable_commute_max_hours_per_day","2016-12-22",null,null]', '["SNAP","US","snap.work.suitable_major_field_days","2016-12-22",null,null]', '["SNAP","US","snap.work.suitable_wage_pct_of_federal_min","2016-12-22",null,null]', '["SNAP","US","snap.work.vq_lookback_max_days","2016-12-22",null,null]', '["SNAP","US","snap.work.vq_lookback_min_days","2016-12-22",null,null]', '["SNAP","US","snap.workfare.job_search_max_days","2016-12-22",null,null]', '["SNAP","US","snap.workfare.max_hours_per_week","2016-12-22",null,null]', '["snap","NY","snap.state.sua","2025-10-01","2026-09-30",null]', '["snap","NY","snap.state.hcsua","2025-10-01","2026-09-30",null]', '["snap","NY","snap.state.phone_allowance","2025-10-01","2026-09-30",null]', '["snap","NY","snap.state.bbce_gross_pct","2025-10-01","2026-09-30",null]'] candidate identities with differing payloads: review candidates, not automatically legal contradictions or additional rules.

## Compressed-source and solver analysis
| Population | Count |
| --- | --- |
| Recovered JSONL rows | 639192 |
| path_metadata | 538366 |
| search_log_event | 99855 |
| stored_rule_row | 971 |
| objects | 1744 |
| distinctExactSourceBodies | 1582 |
| nonemptyLiteralSolverBodies | 905 |
| distinctExactLiteralSolverBodies | 231 |

The historical approximately 600,000-row population was mostly file metadata and search events, not hundreds of thousands of verified rules. The QC rows are only one collection, not the portfolio ceiling. Exact solver strings can be reused with different parameters, periods, programs and jurisdictions; string deduplication does not determine legal-rule identity.

### Additional labels observed in TypeScript objects
These are separate raw label marginals, not a joint coverage matrix and not limited to the canonical-candidate projection.
| Raw program label | Literal observations |
| --- | --- |
| ACA_APTC | 1 |
| AOTC | 2 |
| CCDF | 12 |
| CDCC | 2 |
| CHIP | 6 |
| CHI_CITYKEY | 6 |
| CHI_EMERGENCY_AID | 6 |
| CHI_UBR | 6 |
| COOK_DISABILITY_EXEMPTION | 6 |
| COOK_HOMEOWNER_EXEMPTION | 6 |
| COOK_SENIOR_EXEMPTION | 10 |
| COOK_SENIOR_FREEZE | 12 |
| CROSS_ENROLLMENT_ACA | 1 |
| CROSS_ENROLLMENT_CHIP | 2 |
| EITC | 1 |
| LIFELINE | 9 |
| LIHEAP | 41 |
| MD_CCAP | 2 |
| MD_LIHEAP | 2 |
| MD_MEDASSIST | 2 |
| MD_OHEP | 2 |
| MD_SNAP | 3 |
| MD_TANF | 2 |
| MEDICAID | 10 |
| NSLP | 4 |
| PA_CHIP | 2 |
| PA_LIHEAP | 2 |
| PA_MEDICAID | 2 |
| PA_SNAP | 2 |
| PA_TANF | 4 |
| PHL_BSRP | 6 |
| PHL_CITY_ID | 4 |
| PHL_HOMESTEAD | 4 |
| PHL_LOOP | 8 |
| PHL_SPLASH | 6 |
| PHL_TAX_FREEZE | 6 |
| PHL_UESF | 4 |
| PHL_WAGE_TAX_REFUND | 6 |
| SEBT | 11 |
| SECTION8 | 3 |
| SECTION_8 | 4 |
| SNAP | 49 |
| SNAP_QC | 2 |
| SSI | 24 |
| SUPERVISOR | 2 |
| TANF | 8 |
| TAX_AOC | 4 |
| TAX_CTC | 15 |
| TAX_DEPENDENT_CARE | 4 |
| TAX_EITC | 57 |
| TAX_LLC | 4 |
| TAX_PA40 | 3 |
| TAX_SAVERS_CREDIT | 4 |
| VITA | 16 |
| WIC | 16 |
| ak_snap | 2 |
| ak_tanf | 2 |
| al_medicaid | 2 |
| al_snap | 4 |
| al_tanf | 4 |
| ar_medicaid | 2 |
| ar_snap | 4 |
| ar_tanf | 4 |
| az_chip | 1 |
| az_medicaid | 2 |
| az_snap | 6 |
| az_tanf | 6 |
| ca_medicaid | 4 |
| ca_snap | 8 |
| ca_tanf | 8 |
| ccdf_az | 1 |
| ccdf_ca | 1 |
| ccdf_co | 1 |
| ccdf_dc | 1 |
| ccdf_de | 1 |
| ccdf_fl | 1 |
| ccdf_ga | 1 |
| ccdf_il | 1 |
| ccdf_in | 1 |
| ccdf_ma | 1 |
| ccdf_md | 1 |
| ccdf_mi | 1 |
| ccdf_nc | 1 |
| ccdf_nj | 1 |
| ccdf_nm | 1 |
| ccdf_ny | 1 |
| ccdf_oh | 1 |
| ccdf_pa | 1 |
| ccdf_tn | 1 |
| ccdf_tx | 1 |
| ccdf_ut | 1 |
| ccdf_va | 1 |
| ccdf_wa | 1 |
| co_chip | 1 |
| co_medicaid | 2 |
| co_snap | 6 |
| co_tanf | 6 |
| ct_medicaid | 2 |
| ct_snap | 4 |
| ct_tanf | 4 |
| dc_medicaid | 2 |
| dc_snap | 2 |
| dc_tanf | 2 |
| de_chip | 1 |
| de_medicaid | 2 |
| de_snap | 6 |
| de_tanf | 6 |
| fl_medicaid | 2 |
| fl_snap | 6 |
| fl_tanf | 11 |
| ga_chip | 1 |
| ga_medicaid | 2 |
| ga_snap | 6 |
| ga_tanf | 6 |
| hi_snap | 2 |
| hi_tanf | 2 |
| ia_medicaid | 2 |
| ia_snap | 4 |
| ia_tanf | 4 |
| id_snap | 2 |
| id_tanf | 2 |
| il_snap | 2 |
| il_tanf | 8 |
| in_medicaid | 2 |
| in_snap | 3 |
| in_tanf | 5 |
| ks_medicaid | 2 |
| ks_snap | 4 |
| ks_tanf | 4 |
| ky_medicaid | 2 |
| ky_snap | 4 |
| ky_tanf | 4 |
| la_medicaid | 2 |
| la_snap | 4 |
| la_tanf | 4 |
| ma_chip | 1 |
| ma_medicaid | 2 |
| ma_snap | 6 |
| ma_tanf | 6 |
| md_medassist | 2 |
| md_ohep | 2 |
| md_snap | 5 |
| md_tanf | 4 |
| me_snap | 2 |
| me_tanf | 2 |
| mi_medicaid | 2 |
| mi_snap | 2 |
| mn_medicaid | 2 |
| mn_snap | 4 |
| mn_tanf | 4 |
| mo_medicaid | 2 |
| mo_snap | 4 |
| mo_tanf | 4 |
| ms_medicaid | 2 |
| ms_snap | 4 |
| ms_tanf | 4 |
| mt_snap | 2 |
| mt_tanf | 2 |
| nc_chip | 1 |
| nc_medicaid | 2 |
| nc_snap | 6 |
| nc_tanf | 6 |
| nd_snap | 2 |
| nd_tanf | 2 |
| ne_medicaid | 2 |
| ne_snap | 4 |
| ne_tanf | 4 |
| nh_snap | 2 |
| nh_tanf | 2 |
| nj_chip | 1 |
| nj_medicaid | 2 |
| nj_snap | 6 |
| nj_tanf | 6 |
| nm_medicaid | 2 |
| nm_snap | 2 |
| nv_medicaid | 2 |
| nv_snap | 4 |
| nv_tanf | 4 |
| ny_medicaid | 2 |
| ny_snap | 8 |
| ny_tanf | 8 |
| nyc_medicaid | 2 |
| nyc_sna | 2 |
| nyc_snap | 4 |
| oh_medicaid | 2 |
| oh_snap | 7 |
| oh_tanf | 10 |
| ok_medicaid | 2 |
| ok_snap | 4 |
| ok_tanf | 4 |
| or_medicaid | 2 |
| or_snap | 4 |
| or_tanf | 4 |
| pa_medicaid | 2 |
| pa_snap | 4 |
| pa_tanf | 8 |
| program_code | 1 |
| ri_snap | 2 |
| ri_tanf | 2 |
| sc_medicaid | 2 |
| sc_snap | 4 |
| sc_tanf | 4 |
| sd_snap | 2 |
| sd_tanf | 2 |
| tn_chip | 1 |
| tn_medicaid | 2 |
| tn_snap | 6 |
| tn_tanf | 6 |
| tx_medicaid | 2 |
| tx_snap | 6 |
| tx_tanf | 11 |
| ut_medicaid | 2 |
| ut_snap | 2 |
| va_medicaid | 2 |
| va_snap | 2 |
| vt_snap | 2 |
| vt_tanf | 2 |
| wa_chip | 1 |
| wa_medicaid | 2 |
| wa_snap | 6 |
| wa_tanf | 11 |
| wi_medicaid | 2 |
| wi_snap | 4 |
| wi_tanf | 4 |
| wv_medicaid | 2 |
| wv_snap | 4 |
| wv_tanf | 4 |
| wy_snap | 2 |
| wy_tanf | 2 |

| Raw jurisdiction label | Literal observations |
| --- | --- |
|  | 4 |
| AK | 1 |
| AL | 6 |
| AR | 6 |
| AS | 1 |
| AZ | 6 |
| CA | 9 |
| CHI | 4 |
| CO | 7 |
| CT | 7 |
| DC | 3 |
| DE | 7 |
| FL | 7 |
| GA | 6 |
| GU | 1 |
| HI | 2 |
| IA | 7 |
| ID | 1 |
| IL | 2 |
| IN | 2 |
| KS | 7 |
| KY | 6 |
| LA | 7 |
| MA | 7 |
| MD | 13 |
| ME | 2 |
| MI | 2 |
| MN | 7 |
| MO | 7 |
| MP | 1 |
| MS | 6 |
| MT | 2 |
| NC | 6 |
| ND | 1 |
| NE | 7 |
| NH | 1 |
| NJ | 7 |
| NM | 3 |
| NV | 6 |
| NY | 9 |
| NYC | 5 |
| OH | 8 |
| OK | 7 |
| OR | 7 |
| PA | 9 |
| PHL | 2 |
| PR | 1 |
| RI | 2 |
| SC | 7 |
| SD | 1 |
| TN | 6 |
| TX | 7 |
| US | 18 |
| UT | 2 |
| VA | 3 |
| VI | 1 |
| VT | 2 |
| WA | 7 |
| WI | 7 |
| WV | 6 |
| WY | 1 |
| ak | 4 |
| al | 5 |
| ar | 5 |
| az | 13 |
| ca | 29 |
| chi | 14 |
| co | 13 |
| cook | 34 |
| ct | 5 |
| dc | 15 |
| de | 13 |
| fl | 15 |
| ga | 13 |
| hi | 4 |
| ia | 5 |
| id | 4 |
| il | 13 |
| in | 19 |
| jurisdiction_code | 1 |
| ks | 5 |
| ky | 5 |
| la | 5 |
| ma | 13 |
| md | 27 |
| me | 4 |
| mi | 12 |
| mn | 5 |
| mo | 5 |
| ms | 5 |
| mt | 4 |
| nc | 13 |
| nd | 4 |
| ne | 5 |
| nh | 4 |
| nj | 13 |
| nm | 13 |
| nv | 5 |
| ny | 14 |
| nyc | 4 |
| oh | 15 |
| ok | 5 |
| or | 5 |
| pa | 32 |
| phl | 44 |
| ri | 4 |
| sc | 5 |
| sd | 4 |
| tn | 13 |
| tx | 15 |
| us | 135 |
| ut | 6 |
| va | 13 |
| vt | 4 |
| wa | 18 |
| wi | 5 |
| wv | 5 |
| wy | 4 |

## Whole-body software logic and rule-shape extraction
The extractor accounted for **23,758 native bodies** in the existing master. Parsing supported a source format and complete byte-range checksums before indexing complete declarations, objects, parameters, statements or document structures as reusable source units. Each unit links to its original body, exact byte range and parent evidence. Unchanged bodies reuse parser caches; exact previously indexed text is linked instead of counted as a new rule.
| Structural processing state | Native body files |
| --- | --- |
| complete_binary_byte_capture_interpretation_separate | 99 |
| complete_delimited_table_parse_not_semantic_review | 42 |
| complete_html_parse_not_semantic_review | 73 |
| complete_json_lines_parse_not_semantic_review | 2 |
| complete_json_parse_not_semantic_review | 1103 |
| complete_lexical_segmentation_not_semantic_review | 256 |
| complete_python_syntax_traversal_not_semantic_review | 25 |
| complete_smtlib_form_read_not_solver_validation | 1 |
| complete_syntax_traversal_not_semantic_review | 19705 |
| complete_text_capture_interpretation_separate | 1860 |
| complete_text_capture_structural_diagnostics_retained | 1 |
| complete_toml_parse_not_semantic_review | 30 |
| complete_xml_parse_not_semantic_review | 545 |
| existing_capture_accounting_reused | 16 |

| Syntax-unit shape | Occurrences |
| --- | --- |
| arrow_function | 120782 |
| binary_payload | 99 |
| class | 1179 |
| constructor | 405 |
| delimited_table_document | 43 |
| enum | 14 |
| function | 18347 |
| function_expression | 97 |
| getter | 345 |
| html_document | 73 |
| interface | 8908 |
| json_document | 1103 |
| json_lines_document | 2 |
| method | 9046 |
| module_dependency | 55797 |
| module_export | 1703 |
| object_literal | 207668 |
| python_annotated_assignment | 50 |
| python_assignment | 1068 |
| python_async_function | 16 |
| python_class | 25 |
| python_function | 321 |
| python_import | 178 |
| python_lambda | 21 |
| smtlib_document | 1 |
| sql_statement | 17600 |
| text_document | 1860 |
| toml_document | 30 |
| type_alias | 4844 |
| variable | 208823 |
| xml_document | 545 |
| yaml_mapping | 336394 |
| yaml_sequence | 53928 |

**2,183** unit occurrences match an exact text already present in the previous master. These matches are provenance/overlap links, not new logic or rules.
This extracts reusable software units across tax filing, VITA, integrated eligibility, program administration and quality control. It does not filter by product, program, jurisdiction, comments or filename. Parsing and linking do not by themselves prove policy meaning, legal currentness, correctness, approval or complete program coverage. Native readers retain complete text, tables, markup, TOML, SMT-LIB and exact binary payloads; structural diagnostics remain separate from content capture.

## Nested archives and document text
| Archive-member result | Occurrences |
| --- | --- |
| credential_redacted_member_body_preserved | 9 |
| directory_metadata | 38 |
| existingNativeBodiesReused | 4191 |
| native_binary_member_body_preserved | 4 |
| native_member_body_preserved | 4178 |
| repeatedParentByteIdentity | 5 |

| PDF extraction result | Occurrences |
| --- | --- |
| emptyPageTextVisualInspectionPending | 40 |
| pageTextOccurrences | 2946 |
| pdf_text_captured_visual_review_pending | 40 |
| pdf_text_parser_failed_pending | 1 |

| Image/PDF OCR result | Occurrences |
| --- | --- |
| cacheReused | 200 |
| completed | 200 |
| noTextRecognized | 7 |
| parserFailures | 1 |
| pdfImagePages | 158 |
| sourceImages | 42 |

Archive members are read without extracting their original paths or running source/macros. Identical bodies reuse the existing native hash. Original paths are metadata, never filesystem extraction targets. Link targets are captured without being followed. Credential spans are removed from explicitly transformed views while retaining surrounding source logic. Binary data is preserved as exact bytes, not excluded for its type. Resource limits and actual parser errors remain explicit. PDF/OCR text and word positions stay checksum-linked to originals; recognition does not certify policy meaning, diagrams or visual inspection.

## Holistic implications and remaining work
- Reuse complete original fields: logic, citations, parameters, units, axioms, exceptions, effective periods, tests and unknown fields. The evidence graph is broader than a normalized rule table.
- Resolve scoped identities using program, jurisdictional layer, version, dates, parameters and provenance. Matching bytes do not prove matching legal scope; differing bytes do not necessarily mean separate laws.
- Preserve federal, jurisdiction-specific and cross-program layers. A raw label is evidence of representation, not end-to-end program completeness.
- Reuse saved inspection/extraction records before reading or fetching again. Keep partial/full inspection separate from legal approval or currentness.
- Resolve pending formats, withheld bodies and classification disagreements from actual source evidence. Reuse authorization preserves attribution; it does not establish current policy validity. No captured item activates policy or replaces human eligibility decisions.

### Repository-body accounting
| Audit measure | Count |
| --- | --- |
| archive_container_pendingOccurrences | 16 |
| binary_body_preserved_interpretation_separateOccurrences | 118 |
| body_preserved_not_semantically_reviewedOccurrences | 11934 |
| compressedJsonlRecords | 639192 |
| credential_redacted_body_preservedOccurrences | 61 |
| existingNativeBodiesReused | 11358 |
| expandedCompressedBytes | 425989793 |
| fileOccurrences | 12130 |
| uniqueBinaryBlobs | 108 |
| uniqueByteVerifiedBlobs | 11528 |
| uniqueBytesVerified | 894096141 |
| uniqueCompressedDecodedBlobs | 16 |
| uniqueJsonBlobs | 696 |
| uniqueJsonBytes | 471545868 |
| uniqueOtherTextBlobs | 10662 |
| uniquePreservedTextBlobs | 11358 |
| uniqueRedactedBodiesPreserved | 61 |
| uniqueWithheldBlobs | 62 |
| withheld_possible_credentialsOccurrences | 1 |

Explicit unavailable-source entries: 0. Zero here does not clear the separate pending-body states above.

## How to use and maintain the single source of truth
Master: `research/rules-inventory/portable-corpus-index.json`. Join `evidence.jsonl.contentId` to `contents.jsonl.id` and `evidence.jsonl.sourceId` to `sources.jsonl.id`. `glossary.jsonl` supplies common plain-language definitions and legacy aliases; `register-catalog.jsonl` links prior registers; `body-index.json` locates reconstructed source bodies.
Refresh: `npm run rules:register:refresh`. Verify: `npm run rules:corpus:check`. The corpus builder regenerates this overview at archive root as `DATASET-OVERVIEW.md`, mirrored at `research/rules-inventory/README.md`. `manifest.json` binds checksums; `overview.html` is the compact visual guide. The ZIP is a snapshot of the same master. Delivery byte parts are portions of that ZIP, never separate datasets.
