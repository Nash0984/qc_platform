Source: https://github.com/giannella/snap_qc
Title: GitHub - giannella/snap_qc: code and data for modeling SNAP payment errors · GitHub
Fetched: 2026-11-11T10:19:45.417Z

[Skip to content](https://github.com/giannella/snap_qc#start-of-content)

You signed in with another tab or window. [Reload](https://github.com/giannella/snap_qc) to refresh your session.You signed out in another tab or window. [Reload](https://github.com/giannella/snap_qc) to refresh your session.You switched accounts on another tab or window. [Reload](https://github.com/giannella/snap_qc) to refresh your session.Dismiss alert

{{ message }}

main

[**3** Branches](https://github.com/giannella/snap_qc/branches) [**8** Tags](https://github.com/giannella/snap_qc/tags)

[Go to Branches page](https://github.com/giannella/snap_qc/branches)[Go to Tags page](https://github.com/giannella/snap_qc/tags)

Go to file

Code

Open more actions menu

## Latest commit

[![claude](https://avatars.githubusercontent.com/u/81847?v=4&size=40)](https://github.com/claude)[claude](https://github.com/giannella/snap_qc/commits?author=claude)

[Ignore settings.local.json in any subdirectory](https://github.com/giannella/snap_qc/commit/428e618c85bf86e3fbefa35df196d7aefc2ad2ef)

Open commit details

3 days agoNov 8, 2026

[428e618](https://github.com/giannella/snap_qc/commit/428e618c85bf86e3fbefa35df196d7aefc2ad2ef) · 3 days agoNov 8, 2026

## History

[453 Commits](https://github.com/giannella/snap_qc/commits/main/)

Open commit details

[View commit history for this file.](https://github.com/giannella/snap_qc/commits/main/) 453 Commits

## Folders and files

| Name | Name | Last commit message | Last commit date |
| --- | --- | --- | --- |
| [.claude](https://github.com/giannella/snap_qc/tree/main/.claude ".claude") | [.claude](https://github.com/giannella/snap_qc/tree/main/.claude ".claude") | [Repair the v2 feature vectors mangled by the bbce\_state\_i swap](https://github.com/giannella/snap_qc/commit/fc2c6a013139a7a851c656861ca2db482f421f68 "Repair the v2 feature vectors mangled by the bbce_state_i swap  The 2026-08-13 comment in 82ffcce swallowed rawben_rel_max and medical_deductions, and the vectors still carried the dead rawearn/rawunearn/rawgross_by_hh_size names the frame does not have (prep_features() dropped them silently). Restored the 19-name vocabulary the shipped v2.5.0 lists were actually mined with, matching VOCAB19 in methods/build_national_only_lists_v2.R. Verified: all four files parse, all 19 features survive prep_features() on the FY2022-24 national frame, and the vector is set-equal to the union of variables in the 49 tracked budget10 lists.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 3 months agoAug 15, 2026 |
| [.devcontainer](https://github.com/giannella/snap_qc/tree/main/.devcontainer ".devcontainer") | [.devcontainer](https://github.com/giannella/snap_qc/tree/main/.devcontainer ".devcontainer") | [Dev container: mark /workspace as a git safe.directory](https://github.com/giannella/snap_qc/commit/5960bdb156217c45dd056b5f00058b5c1731fe0e "Dev container: mark /workspace as a git safe.directory  /workspace is bind-mounted from the host and owned by root while the container runs as `dev`, so every git command in a fresh container fails with \"detected dubious ownership\" until it is run as `git -c safe.directory=/workspace ...`. Configure it once in post-create, alongside the other git setup.  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>") | 4 months agoJul 28, 2026 |
| [additional\_data](https://github.com/giannella/snap_qc/tree/main/additional_data "additional_data") | [additional\_data](https://github.com/giannella/snap_qc/tree/main/additional_data "additional_data") | [Add the modelling frame as additional\_data/reg\_model\_data.rds](https://github.com/giannella/snap_qc/commit/46ac0d1cd88b80c68171aeecfd8dbde9e23c596c "Add the modelling frame as additional_data/reg_model_data.rds  A tracked copy of the final v2.7 frame that main's munging script builds (built 2026-09-29; sha256 1dbe8733ad0f30bc; 231,619 cases), the frame the v2.7.0 delivery lists were mined on. Force-added past the reg_model_data.rds ignore rule; the runners still read the repo-root copy.  Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>") | 2 weeks agoOct 26, 2026 |
| [archive](https://github.com/giannella/snap_qc/tree/main/archive "archive") | [archive](https://github.com/giannella/snap_qc/tree/main/archive "archive") | [Remove committed .claude/settings.local.json from archive](https://github.com/giannella/snap_qc/commit/ed489173ee74af50ac0374c732b6d71622e917f2 "Remove committed .claude/settings.local.json from archive  Local Claude Code settings shouldn't be tracked; it also contained a local Windows path.  Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com> Claude-Session: https://claude.ai/code/session_01HL5BcC2xtX2WddJDJi6zvb") | 3 days agoNov 8, 2026 |
| [exclusion\_rules\_by\_hh\_size\_v2](https://github.com/giannella/snap_qc/tree/main/exclusion_rules_by_hh_size_v2 "exclusion_rules_by_hh_size_v2") | [exclusion\_rules\_by\_hh\_size\_v2](https://github.com/giannella/snap_qc/tree/main/exclusion_rules_by_hh_size_v2 "exclusion_rules_by_hh_size_v2") | [Exclusion relative standard; era-split similarity (4 definitions); tr…](https://github.com/giannella/snap_qc/commit/d324dca3b1efd0c6e4eb3127014b033d4576dbc1 "Exclusion relative standard; era-split similarity (4 definitions); transfer benchmark  - EXCL: shortlist floor is now relative to stratum base error (excluded   pocket <= 1/SAFETY_MULT of base density; floors 0.985/0.971/0.959 at   mult 5). Shortlist 33 -> 221 rules; larger strata still thin (1-2 rules)   - the mult is the knob. - Similarity: fire-rate + inverse-frequency (TF-IDF) + policy-vector +   blended matrices, computed separately for 2017-19 and 2022-24 (LA's   neighbor list changes almost completely across eras). Policy vector is   derived from the QC microdata itself (rep_sys, med_ded_demo, ssi_cap,   cat_elig, sua, cert periods, deduction usage). - neighbor_transfer_benchmark_v2.R: leave-one-state-out transfer test,   12 targets x 4 definitions vs national-as-is baseline; pools cached by   state-set signature. Results in state_similarity_v2/transfer_benchmark/.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 8, 2026 |
| [inclusion\_rules\_by\_hh\_size\_v2](https://github.com/giannella/snap_qc/tree/main/inclusion_rules_by_hh_size_v2 "inclusion_rules_by_hh_size_v2") | [inclusion\_rules\_by\_hh\_size\_v2](https://github.com/giannella/snap_qc/tree/main/inclusion_rules_by_hh_size_v2 "inclusion_rules_by_hh_size_v2") | [Restore two-panel sweep chart format (floor on the x-axis)](https://github.com/giannella/snap_qc/commit/163853dfa9ee1eeef2fc9229d4d1078a464f4382 "Restore two-panel sweep chart format (floor on the x-axis)  Keep the two-chart layout with \"99% lower bound precision\" as the x-axis: left panel hold-out precision, right panel hold-out share of error $ caught, lines compared vertically at the same floor. Deck-embedded charts updated to match.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 7, 2026 |
| [income\_error\_trees](https://github.com/giannella/snap_qc/tree/main/income_error_trees "income_error_trees") | [income\_error\_trees](https://github.com/giannella/snap_qc/tree/main/income_error_trees "income_error_trees") | [Normalize line endings; add tree-visualization outputs](https://github.com/giannella/snap_qc/commit/10bf9b57fd9b424a5d49ea31f8c6acc9d14f5c07 "Normalize line endings; add tree-visualization outputs  Add `* text=auto` to .gitattributes. A working tree checked out on Windows carries CRLF on disk, which git inside the Linux dev container read as a whole-file rewrite of every text file: 402 phantom modifications that buried two real edits. No blob in HEAD contains CR, so no renormalization pass was needed, and checkout endings are unchanged (Windows keeps CRLF via its own core.autocrlf). The rule is placed above the existing `*.sh` and `.devcontainer/**` overrides so those keep winning on last-match.  Also commits work from the national tree-visualization script: widen the national plots to 75 inches (from 60) with the regenerated 2022-2023 earned overissuance plot, the three new 2022-2024 plots, and the split-results and per-state split CSVs.  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>") | 4 months agoJul 28, 2026 |
| [methods](https://github.com/giannella/snap_qc/tree/main/methods "methods") | [methods](https://github.com/giannella/snap_qc/tree/main/methods "methods") | [National-only lists for every state and budget (98), beside the blend…](https://github.com/giannella/snap_qc/commit/e90165c72efe73783e60669b21dc17d255f7b4ad "National-only lists for every state and budget (98), beside the blended lists  Every state now gets both list types at the 5% and 10% budgets; the blended list stays the default (the workbooks use it) and the state's own validation on newer cases decides between them. The v2.7 build had shipped 83 national-only lists under the August selection; this adds the 15 missing cells (runners/run_v270_national_only_fill.R, same v2.7 national pool and builder; a rebuilt control cell, Alabama 5%, reproduced its shipped file before anything was copied) and appends 138 newly characterized rules to the rule sheet.  The public-data comparison behind the decision is in methods/v270_national_only_selection/: score_windows.R walks both list types from the v2.7 benchmark's seed-117 pools (no mining) in two tests, mined on FY2022-23 and scored on FY2024, and mined on FY2017-19 and scored on FY2022, FY2023 and FY2024; its blended arm reproduces the benchmark in all 98 cells of each window. National alone was at or above the blend in 42 and 41 of 49 states at 5% and 37 and 38 at 10%; the blend won both tests in four 10% cells (DC, Maine, Maryland, Oklahoma).  Also: state_delivery_lists/README.md national-only section rewritten, CHANGELOG v2.7.0 counts and note, and the WA .xlsx workbook untracked and deleted (the workbooks ship as .xlsb release assets only).  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> Claude-Session: https://claude.ai/code/session_01TauM4na8X9rwGJiZyDiXTM") | last monthOct 7, 2026 |
| [presentation\_figures](https://github.com/giannella/snap_qc/tree/main/presentation_figures "presentation_figures") | [presentation\_figures](https://github.com/giannella/snap_qc/tree/main/presentation_figures "presentation_figures") | [Docs for v2.6.0: changelog, README release pointer + $-recall map, PI…](https://github.com/giannella/snap_qc/commit/3e53df1bea5db080ead11a1216c9536f26e6f1b2 "Docs for v2.6.0: changelog, README release pointer + $-recall map, PIPELINE refresh  CHANGELOG gains the v2.6.0 section (SUA-tier lists, redefined utilities_sua anchor, features.R consolidation, workbooks as release assets, first5_splits removal). README points state agencies at the latest release for their workbook and leads with the dollar-recall map (2.7x nationwide at a 10% review volume) instead of the case-lift map. PIPELINE.md is brought current with the post-August-6 changes: v2.5.0 package numbers (findings 39), the artifact-magnet gate (findings 38), the 23-column delivery schema with characterization columns (findings 29), the internal-data blend script, and the SUA-tier vocabulary note. DATA_DICTIONARY and the findings ledger record the redefined tier. Removes first5_splits_by_state.csv (unused).  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 3 months agoAug 24, 2026 |
| [qc\_data](https://github.com/giannella/snap_qc/tree/main/qc_data "qc_data") | [qc\_data](https://github.com/giannella/snap_qc/tree/main/qc_data "qc_data") | [better results, support files](https://github.com/giannella/snap_qc/commit/298a9a1cede232e51001cc5cb2705086317cb5b8 "better results, support files") | 5 months agoJun 8, 2026 |
| [runners](https://github.com/giannella/snap_qc/tree/main/runners "runners") | [runners](https://github.com/giannella/snap_qc/tree/main/runners "runners") | [National-only lists for every state and budget (98), beside the blend…](https://github.com/giannella/snap_qc/commit/e90165c72efe73783e60669b21dc17d255f7b4ad "National-only lists for every state and budget (98), beside the blended lists  Every state now gets both list types at the 5% and 10% budgets; the blended list stays the default (the workbooks use it) and the state's own validation on newer cases decides between them. The v2.7 build had shipped 83 national-only lists under the August selection; this adds the 15 missing cells (runners/run_v270_national_only_fill.R, same v2.7 national pool and builder; a rebuilt control cell, Alabama 5%, reproduced its shipped file before anything was copied) and appends 138 newly characterized rules to the rule sheet.  The public-data comparison behind the decision is in methods/v270_national_only_selection/: score_windows.R walks both list types from the v2.7 benchmark's seed-117 pools (no mining) in two tests, mined on FY2022-23 and scored on FY2024, and mined on FY2017-19 and scored on FY2022, FY2023 and FY2024; its blended arm reproduces the benchmark in all 98 cells of each window. National alone was at or above the blend in 42 and 41 of 49 states at 5% and 37 and 38 at 10%; the blend won both tests in four 10% cells (DC, Maine, Maryland, Oklahoma).  Also: state_delivery_lists/README.md national-only section rewritten, CHANGELOG v2.7.0 counts and note, and the WA .xlsx workbook untracked and deleted (the workbooks ship as .xlsb release assets only).  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> Claude-Session: https://claude.ai/code/session_01TauM4na8X9rwGJiZyDiXTM") | last monthOct 7, 2026 |
| [slides](https://github.com/giannella/snap_qc/tree/main/slides "slides") | [slides](https://github.com/giannella/snap_qc/tree/main/slides "slides") | [Drop the rejected figure variants; update the presented deck](https://github.com/giannella/snap_qc/commit/0326019fcee60d24c7c566631163473eb69a627c "Drop the rejected figure variants; update the presented deck  The four deleted PNGs are the alternates from two design comparisons. methods/draw_ladder_options.R emits three evaluation-ladder layouts and methods/draw_pipeline_options.R emits three pipeline layouts; the kept versions (evaluation_ladder.png, evaluation_ladder_rows.png, pipeline_option_B.png) stay, and the variants that lost go. No document references any of the four, so nothing breaks. Both generator scripts still write them, so rerunning either recreates the files.  slides/lessons_getting_more_signal_from_snap_qc_data.pptx is the presented deck, 3.56 MB to 4.02 MB.  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>") | 4 months agoJul 28, 2026 |
| [state\_delivery\_lists](https://github.com/giannella/snap_qc/tree/main/state_delivery_lists "state_delivery_lists") | [state\_delivery\_lists](https://github.com/giannella/snap_qc/tree/main/state_delivery_lists "state_delivery_lists") | [National-only lists for every state and budget (98), beside the blend…](https://github.com/giannella/snap_qc/commit/e90165c72efe73783e60669b21dc17d255f7b4ad "National-only lists for every state and budget (98), beside the blended lists  Every state now gets both list types at the 5% and 10% budgets; the blended list stays the default (the workbooks use it) and the state's own validation on newer cases decides between them. The v2.7 build had shipped 83 national-only lists under the August selection; this adds the 15 missing cells (runners/run_v270_national_only_fill.R, same v2.7 national pool and builder; a rebuilt control cell, Alabama 5%, reproduced its shipped file before anything was copied) and appends 138 newly characterized rules to the rule sheet.  The public-data comparison behind the decision is in methods/v270_national_only_selection/: score_windows.R walks both list types from the v2.7 benchmark's seed-117 pools (no mining) in two tests, mined on FY2022-23 and scored on FY2024, and mined on FY2017-19 and scored on FY2022, FY2023 and FY2024; its blended arm reproduces the benchmark in all 98 cells of each window. National alone was at or above the blend in 42 and 41 of 49 states at 5% and 37 and 38 at 10%; the blend won both tests in four 10% cells (DC, Maine, Maryland, Oklahoma).  Also: state_delivery_lists/README.md national-only section rewritten, CHANGELOG v2.7.0 counts and note, and the WA .xlsx workbook untracked and deleted (the workbooks ship as .xlsb release assets only).  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> Claude-Session: https://claude.ai/code/session_01TauM4na8X9rwGJiZyDiXTM") | last monthOct 7, 2026 |
| [state\_income\_error\_trees\_any\_timeper](https://github.com/giannella/snap_qc/tree/main/state_income_error_trees_any_timeper "state_income_error_trees_any_timeper") | [state\_income\_error\_trees\_any\_timeper](https://github.com/giannella/snap_qc/tree/main/state_income_error_trees_any_timeper "state_income_error_trees_any_timeper") | [comments in viz scripts](https://github.com/giannella/snap_qc/commit/45646f348309702c05d48cf41f46c34e058bad19 "comments in viz scripts") | 4 months agoJul 28, 2026 |
| [tree\_visualization\_helpers](https://github.com/giannella/snap_qc/tree/main/tree_visualization_helpers "tree_visualization_helpers") | [tree\_visualization\_helpers](https://github.com/giannella/snap_qc/tree/main/tree_visualization_helpers "tree_visualization_helpers") | [Promote the tree visualization scripts and outputs to the repo root](https://github.com/giannella/snap_qc/commit/86f066b72df1b47457b78477a7af0c292d7bf06d "Promote the tree visualization scripts and outputs to the repo root  These were meant to stay top-level as a first-class exploration tool. The two drivers had been filed under methods/ (efdfa71) and their PNG/PDF outputs under methods/legacy_exploration/ (2477fe2), which buried them.  Layout now:   visualize_state_regression_trees_predicting_dollar_amounts.R   visualize_national_regression_trees_by_type_of_error.R   tree_visualization_helpers/   fitting metrics + the rpart.plot wrappers   income_error_trees/                    9 PNGs   state_income_error_trees_any_timeper/  107 PNG/PDF  Both drivers were broken against the current reg_model_data frame. Fixed so each runs end to end in the dev container:  - state driver recomputed rawben_rel_max from a rawbenmax column the   munging script no longer keeps in the saved frame, which errored. The   frame already carries rawben_rel_max (raw_benefit_amount divided by   maximum_benefit_for_HH_size), so the line is gone. Also dropped three   bare console echoes that dumped 1272 column names and a 237k-element   vector on a non-interactive run, and switched library(tidyverse) to   library(dplyr), matching its sibling and the container image. - national driver filtered on status_clean == \"amount correct\".   status_clean was tolower(trimws(status)) from an era when status   carried its value labels; the saved frame keeps the raw code, where   the munging script reads 2 as overissuance and 3 as underissuance, so   the filter is now status == 1. Four features were renamed to their   current frame names, deductions_by_hh_size and   HH_size_rel_cert_HH_size are built in-script, and   DemonstrationsElderlyDisability is commented out because the current   munging script does not join the state options file. Predictor count   goes from 16 silently-surviving to 21.  Dockerfile adds rpart.plot, which install2.r was missing.  The committed PNG/PDF set is unchanged: it was built on the pre-rebuild frame and a refresh on the current one is a separate deliberate step.  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>") | 4 months agoJul 28, 2026 |
| [.gitattributes](https://github.com/giannella/snap_qc/blob/main/.gitattributes ".gitattributes") | [.gitattributes](https://github.com/giannella/snap_qc/blob/main/.gitattributes ".gitattributes") | [Normalize line endings; add tree-visualization outputs](https://github.com/giannella/snap_qc/commit/10bf9b57fd9b424a5d49ea31f8c6acc9d14f5c07 "Normalize line endings; add tree-visualization outputs  Add `* text=auto` to .gitattributes. A working tree checked out on Windows carries CRLF on disk, which git inside the Linux dev container read as a whole-file rewrite of every text file: 402 phantom modifications that buried two real edits. No blob in HEAD contains CR, so no renormalization pass was needed, and checkout endings are unchanged (Windows keeps CRLF via its own core.autocrlf). The rule is placed above the existing `*.sh` and `.devcontainer/**` overrides so those keep winning on last-match.  Also commits work from the national tree-visualization script: widen the national plots to 75 inches (from 60) with the regenerated 2022-2023 earned overissuance plot, the three new 2022-2024 plots, and the split-results and per-state split CSVs.  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>") | 4 months agoJul 28, 2026 |
| [.gitignore](https://github.com/giannella/snap_qc/blob/main/.gitignore ".gitignore") | [.gitignore](https://github.com/giannella/snap_qc/blob/main/.gitignore ".gitignore") | [Ignore settings.local.json in any subdirectory](https://github.com/giannella/snap_qc/commit/428e618c85bf86e3fbefa35df196d7aefc2ad2ef "Ignore settings.local.json in any subdirectory  The previous pattern only matched at the repo root.  Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com> Claude-Session: https://claude.ai/code/session_01HL5BcC2xtX2WddJDJi6zvb") | 3 days agoNov 8, 2026 |
| [1\_data\_munging\_and\_raw\_variable\_reconstruction\_for\_using\_public\_qc\_data.R](https://github.com/giannella/snap_qc/blob/main/1_data_munging_and_raw_variable_reconstruction_for_using_public_qc_data.R "1_data_munging_and_raw_variable_reconstruction_for_using_public_qc_data.R") | [1\_data\_munging\_and\_raw\_variable\_reconstruction\_for\_using\_public\_qc\_data.R](https://github.com/giannella/snap_qc/blob/main/1_data_munging_and_raw_variable_reconstruction_for_using_public_qc_data.R "1_data_munging_and_raw_variable_reconstruction_for_using_public_qc_data.R") | [Merge staging-v2.7 into main: v2.7.0](https://github.com/giannella/snap_qc/commit/eedb3f5027d1e22905c69734a96635c46d031033 "Merge staging-v2.7 into main: v2.7.0  Rule cutoffs in 2026 dollars (CPI step keyed on fiscal year, October CPI), total deductions include the standard and homeless deductions, SUA tier with a $10 tolerance; all delivery lists re-mined on the final frame (98 blended, 98 national-only, rule sheet, v270 national pool); finding 41; the national-only selection study; CHANGELOG v2.7.0. Workbooks ship as .xlsb release assets only.  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> Claude-Session: https://claude.ai/code/session_01TauM4na8X9rwGJiZyDiXTM") | last monthOct 7, 2026 |
| [CHANGELOG.md](https://github.com/giannella/snap_qc/blob/main/CHANGELOG.md "CHANGELOG.md") | [CHANGELOG.md](https://github.com/giannella/snap_qc/blob/main/CHANGELOG.md "CHANGELOG.md") | [National-only lists for every state and budget (98), beside the blend…](https://github.com/giannella/snap_qc/commit/e90165c72efe73783e60669b21dc17d255f7b4ad "National-only lists for every state and budget (98), beside the blended lists  Every state now gets both list types at the 5% and 10% budgets; the blended list stays the default (the workbooks use it) and the state's own validation on newer cases decides between them. The v2.7 build had shipped 83 national-only lists under the August selection; this adds the 15 missing cells (runners/run_v270_national_only_fill.R, same v2.7 national pool and builder; a rebuilt control cell, Alabama 5%, reproduced its shipped file before anything was copied) and appends 138 newly characterized rules to the rule sheet.  The public-data comparison behind the decision is in methods/v270_national_only_selection/: score_windows.R walks both list types from the v2.7 benchmark's seed-117 pools (no mining) in two tests, mined on FY2022-23 and scored on FY2024, and mined on FY2017-19 and scored on FY2022, FY2023 and FY2024; its blended arm reproduces the benchmark in all 98 cells of each window. National alone was at or above the blend in 42 and 41 of 49 states at 5% and 37 and 38 at 10%; the blend won both tests in four 10% cells (DC, Maine, Maryland, Oklahoma).  Also: state_delivery_lists/README.md national-only section rewritten, CHANGELOG v2.7.0 counts and note, and the WA .xlsx workbook untracked and deleted (the workbooks ship as .xlsb release assets only).  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> Claude-Session: https://claude.ai/code/session_01TauM4na8X9rwGJiZyDiXTM") | last monthOct 7, 2026 |
| [CLAUDE.md](https://github.com/giannella/snap_qc/blob/main/CLAUDE.md "CLAUDE.md") | [CLAUDE.md](https://github.com/giannella/snap_qc/blob/main/CLAUDE.md "CLAUDE.md") | [SUA tier: $10 tolerance in features.R, mirrored in the workbook](https://github.com/giannella/snap_qc/commit/7294e9e7692a46eb621eb8c9f9cd8cee7f30675d "SUA tier: $10 tolerance in features.R, mirrored in the workbook  Project lead decision 2026-09-29 (Ben's suggestion, applied to the tier definition so the frame and the workbook agree): utilities_sua = 2 when utility costs are within $10 of the review year's heating/cooling standard or above it. state_sua.csv holds one value per state-year, but some standards change mid-year (FY2023: Michigan $620 Oct-Feb then $624; Louisiana $414 Oct-Mar then $410), which left 593 FY2022-24 cases (0.5%) in tier 1; a pasted value a dollar off the table would be misclassified the same way. make_input_workbook.py: SUA_TOLERANCE = 10 in the _c_tier formula and the pandas mirror; dictionary text. cpi_inflate's tier-2 pin follows the tier, so utilities / shelter / total deductions move on the same cases. Senior-statistician review: no defects.  Docs: DATA_DICTIONARY, CLAUDE.md and known_constraints describe the current tier (they still carried the retired modal-anchor definition).  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>") | 2 months agoSep 30, 2026 |
| [DATA\_DICTIONARY.md](https://github.com/giannella/snap_qc/blob/main/DATA_DICTIONARY.md "DATA_DICTIONARY.md") | [DATA\_DICTIONARY.md](https://github.com/giannella/snap_qc/blob/main/DATA_DICTIONARY.md "DATA_DICTIONARY.md") | [SUA tier: $10 tolerance in features.R, mirrored in the workbook](https://github.com/giannella/snap_qc/commit/7294e9e7692a46eb621eb8c9f9cd8cee7f30675d "SUA tier: $10 tolerance in features.R, mirrored in the workbook  Project lead decision 2026-09-29 (Ben's suggestion, applied to the tier definition so the frame and the workbook agree): utilities_sua = 2 when utility costs are within $10 of the review year's heating/cooling standard or above it. state_sua.csv holds one value per state-year, but some standards change mid-year (FY2023: Michigan $620 Oct-Feb then $624; Louisiana $414 Oct-Mar then $410), which left 593 FY2022-24 cases (0.5%) in tier 1; a pasted value a dollar off the table would be misclassified the same way. make_input_workbook.py: SUA_TOLERANCE = 10 in the _c_tier formula and the pandas mirror; dictionary text. cpi_inflate's tier-2 pin follows the tier, so utilities / shelter / total deductions move on the same cases. Senior-statistician review: no defects.  Docs: DATA_DICTIONARY, CLAUDE.md and known_constraints describe the current tier (they still carried the retired modal-anchor definition).  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>") | 2 months agoSep 30, 2026 |
| [Definitions for variables used.txt](https://github.com/giannella/snap_qc/blob/main/Definitions%20for%20variables%20used.txt "Definitions for variables used.txt") | [Definitions for variables used.txt](https://github.com/giannella/snap_qc/blob/main/Definitions%20for%20variables%20used.txt "Definitions for variables used.txt") | [Docs as tabs: nav bar in README; guidance and data dictionary as own …](https://github.com/giannella/snap_qc/commit/9ecfb057a39cd92a7e57dde39d9fdf3f202ac92a "Docs as tabs: nav bar in README; guidance and data dictionary as own pages  - Top-of-README navigation: Updates & compatibility (VERSIONING.md),   Guidance (GUIDANCE.md), Data dictionary (DATA_DICTIONARY.md),   Changelog. GitHub renders each directly. - GUIDANCE.md: the validation-studies guidance moved out of the README   wholesale; README keeps a pointer. - DATA_DICTIONARY.md: the feature dictionary converted to rendered   markdown (verbatim content per variable; the original txt remains and   points to it). - The refinement-loop figure moves with its policy text into   VERSIONING.md; the README updates section shrinks to a pointer.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 16, 2026 |
| [EXCL\_find\_exclusion\_rules\_by\_hh\_size.R](https://github.com/giannella/snap_qc/blob/main/EXCL_find_exclusion_rules_by_hh_size.R "EXCL_find_exclusion_rules_by_hh_size.R") | [EXCL\_find\_exclusion\_rules\_by\_hh\_size.R](https://github.com/giannella/snap_qc/blob/main/EXCL_find_exclusion_rules_by_hh_size.R "EXCL_find_exclusion_rules_by_hh_size.R") | [v1 maintenance: restore intended defaults, add v2 breadcrumbs](https://github.com/giannella/snap_qc/commit/3ec2dc35c687870934d750915fbd5be50f5c64d3 "v1 maintenance: restore intended defaults, add v2 breadcrumbs  - 14:1 rebalancing block commented out by default in the INCL miner   (restores original intent; uncomment to reproduce old runs) - fix dead-logic typo in other_error definition (no behavioral change) - rename pre_param_sweep/ to parameter_tuning/ - two-line breadcrumb headers pointing v1 scripts to their v2 successors  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 6, 2026 |
| [EXCL\_find\_exclusion\_rules\_by\_hh\_size\_v2.R](https://github.com/giannella/snap_qc/blob/main/EXCL_find_exclusion_rules_by_hh_size_v2.R "EXCL_find_exclusion_rules_by_hh_size_v2.R") | [EXCL\_find\_exclusion\_rules\_by\_hh\_size\_v2.R](https://github.com/giannella/snap_qc/blob/main/EXCL_find_exclusion_rules_by_hh_size_v2.R "EXCL_find_exclusion_rules_by_hh_size_v2.R") | [Repair the v2 feature vectors mangled by the bbce\_state\_i swap](https://github.com/giannella/snap_qc/commit/fc2c6a013139a7a851c656861ca2db482f421f68 "Repair the v2 feature vectors mangled by the bbce_state_i swap  The 2026-08-13 comment in 82ffcce swallowed rawben_rel_max and medical_deductions, and the vectors still carried the dead rawearn/rawunearn/rawgross_by_hh_size names the frame does not have (prep_features() dropped them silently). Restored the 19-name vocabulary the shipped v2.5.0 lists were actually mined with, matching VOCAB19 in methods/build_national_only_lists_v2.R. Verified: all four files parse, all 19 features survive prep_features() on the FY2022-24 national frame, and the vector is set-equal to the union of variables in the 49 tracked budget10 lists.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 3 months agoAug 15, 2026 |
| [EXCL\_optimize\_set\_of\_exclusion\_rules\_by\_hh\_size\_for\_a\_state.R](https://github.com/giannella/snap_qc/blob/main/EXCL_optimize_set_of_exclusion_rules_by_hh_size_for_a_state.R "EXCL_optimize_set_of_exclusion_rules_by_hh_size_for_a_state.R") | [EXCL\_optimize\_set\_of\_exclusion\_rules\_by\_hh\_size\_for\_a\_state.R](https://github.com/giannella/snap_qc/blob/main/EXCL_optimize_set_of_exclusion_rules_by_hh_size_for_a_state.R "EXCL_optimize_set_of_exclusion_rules_by_hh_size_for_a_state.R") | [v1 maintenance: restore intended defaults, add v2 breadcrumbs](https://github.com/giannella/snap_qc/commit/3ec2dc35c687870934d750915fbd5be50f5c64d3 "v1 maintenance: restore intended defaults, add v2 breadcrumbs  - 14:1 rebalancing block commented out by default in the INCL miner   (restores original intent; uncomment to reproduce old runs) - fix dead-logic typo in other_error definition (no behavioral change) - rename pre_param_sweep/ to parameter_tuning/ - two-line breadcrumb headers pointing v1 scripts to their v2 successors  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 6, 2026 |
| [EXCL\_optimize\_single\_exclusion\_rule\_by\_hh\_size\_for\_a\_state.R](https://github.com/giannella/snap_qc/blob/main/EXCL_optimize_single_exclusion_rule_by_hh_size_for_a_state.R "EXCL_optimize_single_exclusion_rule_by_hh_size_for_a_state.R") | [EXCL\_optimize\_single\_exclusion\_rule\_by\_hh\_size\_for\_a\_state.R](https://github.com/giannella/snap_qc/blob/main/EXCL_optimize_single_exclusion_rule_by_hh_size_for_a_state.R "EXCL_optimize_single_exclusion_rule_by_hh_size_for_a_state.R") | [v2: LCB-filtered rule mining stack (xgboost + ranger), studies, docs](https://github.com/giannella/snap_qc/commit/58eacc6ab33eb5fef714199777256b1756c49170 "v2: LCB-filtered rule mining stack (xgboost + ranger), studies, docs  - rule_mining_helpers.R: five-stage pipeline (generate / canonicalize /   dedup / evaluate / sweep) + 18-check regression test - INCL/EXCL v2 drivers (typed frames + pooled any-error frame),   state threshold grid search with national-as-is benchmark - tuning + validation studies: engines and pairs, typed-vs-pooled mining,   HH strata, LCB_Z sweep, subsample fine grid, ESAP coverage - docs: README restructured (v2 first, migration guide, v1 preserved),   CLAUDE.md rewritten, modeling_findings.md + design doc added - previously uncommitted v1-era scripts and outputs included - inclusion_rules_by_hh_size_v2/ outputs follow in the next commit   (five-frame refresh in progress)  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 6, 2026 |
| [GUIDANCE.md](https://github.com/giannella/snap_qc/blob/main/GUIDANCE.md "GUIDANCE.md") | [GUIDANCE.md](https://github.com/giannella/snap_qc/blob/main/GUIDANCE.md "GUIDANCE.md") | [Finding 41: the v2.7 CPI step and frame refinements, measured one and…](https://github.com/giannella/snap_qc/commit/6982666229a031b3e1bbd94b57cd6084fd10f922 "Finding 41: the v2.7 CPI step and frame refinements, measured one and three years ahead  - methods/v270_seed_replicates/: national FY pools mined at seeds 117-119 on   the CPI-off, 09-25, 09-28, 09-29 and final frames, walked into 49 state   lists at 5% and 10%, in two windows (FY2022-23 -> FY2024 and   FY2017-19 -> FY2022). Scripts, design note, chains, readouts, and   cpi_summary.R with its two summary CSVs. Frames and pools stay local. - Finding 41 (detailed and plain): the CPI step is neutral one year ahead   and adds +7.0% / +7.3% precision and +13.8% / +16.2% error dollars three   years ahead, at all three seeds; the three refinements are not separable   from seed noise and are kept for realism. - Ledger: two rows under Data and munging, and a process rule that the   three-years-ahead window is the primary reading for frame and feature   changes (lists mined on FY2022-24 are applied to FY2027 cases). - known_constraints: the CPI switch stays on; GUIDANCE: a deployment point.  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> Claude-Session: https://claude.ai/code/session_01TauM4na8X9rwGJiZyDiXTM") | last monthOct 6, 2026 |
| [INCL\_build\_blended\_delivery\_list\_v2.R](https://github.com/giannella/snap_qc/blob/main/INCL_build_blended_delivery_list_v2.R "INCL_build_blended_delivery_list_v2.R") | [INCL\_build\_blended\_delivery\_list\_v2.R](https://github.com/giannella/snap_qc/blob/main/INCL_build_blended_delivery_list_v2.R "INCL_build_blended_delivery_list_v2.R") | [Repair the v2 feature vectors mangled by the bbce\_state\_i swap](https://github.com/giannella/snap_qc/commit/fc2c6a013139a7a851c656861ca2db482f421f68 "Repair the v2 feature vectors mangled by the bbce_state_i swap  The 2026-08-13 comment in 82ffcce swallowed rawben_rel_max and medical_deductions, and the vectors still carried the dead rawearn/rawunearn/rawgross_by_hh_size names the frame does not have (prep_features() dropped them silently). Restored the 19-name vocabulary the shipped v2.5.0 lists were actually mined with, matching VOCAB19 in methods/build_national_only_lists_v2.R. Verified: all four files parse, all 19 features survive prep_features() on the FY2022-24 national frame, and the vector is set-equal to the union of variables in the 49 tracked budget10 lists.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 3 months agoAug 15, 2026 |
| [INCL\_find\_inclusion\_rules\_by\_hh\_size\_v2.R](https://github.com/giannella/snap_qc/blob/main/INCL_find_inclusion_rules_by_hh_size_v2.R "INCL_find_inclusion_rules_by_hh_size_v2.R") | [INCL\_find\_inclusion\_rules\_by\_hh\_size\_v2.R](https://github.com/giannella/snap_qc/blob/main/INCL_find_inclusion_rules_by_hh_size_v2.R "INCL_find_inclusion_rules_by_hh_size_v2.R") | [Vocabulary + canonicalization fixes; tonight re-mines under them](https://github.com/giannella/snap_qc/commit/5bffbbf4c60deeb9e7c109daad0ae23bc6649349 "Vocabulary + canonicalization fixes; tonight re-mines under them  Three upstream fixes (decided 2026-08-13), reviewed and smoked:  1. bbce_state_i replaces the raw 4-level cat_elig in every mining vocabulary (v250 drivers + the standing inclusion finder). The FY2024 codebook recode moved the mass of categorically-eligible units from code 1 to code 2 (32.5k -> 11k / 2k -> 23.2k between FY23 and FY24), so 1-vs-2 splits encode the reporting era; the state-year regime flag (share of cat_elig at-or-above 1 reaching 0.5; bimodal, 41 BBCE / 8 non-BBCE states, zero flips 2022-24) is the era-stable signal. Derived at munging time; frame rebuilt and verified (17 checks incl. byte-identity of all pre-existing columns vs the pre-bbce backup).  2. Binary-indicator canonicalization (opt-in binary_features argument): every flag-equivalent threshold text on a 0/1 feature normalizes to one has-the-trait form or one lacks-it form (elderly_disabled_i had 194 distinct texts in the last build; now 2). Verified flag-preserving on a 28-combination op x threshold grid by the fresh review.  3. Threshold formatting fix: per-element format(trim=TRUE) replaces the per-rule vector format() whose common-width padding gave the same condition different texts in different rules, fragmenting exact-text dedup and the condition index.  Also: the inclusion finder replaces its three phantom raw*_by_hh_size names (the findings-35 silent-drop hazard) with the real per-size columns and gains a structural missing-feature stop; the regression suite grows to 29 checks (both new behaviors covered, all PASS); the python characterization adapter carries its own current vocabulary instead of the v2.4.0 constant. Yesterday morning's cycle is archived as run1_catelig for a paired comparison against tonight. Names swept from consumer-facing docs per the new \"we\" attribution convention.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 3 months agoAug 13, 2026 |
| [INCL\_find\_inclusion\_rules\_multi\_model\_by\_hh\_size.R](https://github.com/giannella/snap_qc/blob/main/INCL_find_inclusion_rules_multi_model_by_hh_size.R "INCL_find_inclusion_rules_multi_model_by_hh_size.R") | [INCL\_find\_inclusion\_rules\_multi\_model\_by\_hh\_size.R](https://github.com/giannella/snap_qc/blob/main/INCL_find_inclusion_rules_multi_model_by_hh_size.R "INCL_find_inclusion_rules_multi_model_by_hh_size.R") | [v1 maintenance: restore intended defaults, add v2 breadcrumbs](https://github.com/giannella/snap_qc/commit/3ec2dc35c687870934d750915fbd5be50f5c64d3 "v1 maintenance: restore intended defaults, add v2 breadcrumbs  - 14:1 rebalancing block commented out by default in the INCL miner   (restores original intent; uncomment to reproduce old runs) - fix dead-logic typo in other_error definition (no behavioral change) - rename pre_param_sweep/ to parameter_tuning/ - two-line breadcrumb headers pointing v1 scripts to their v2 successors  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 6, 2026 |
| [INCL\_find\_inclusion\_rules\_multi\_model\_by\_hh\_size\_c50.R](https://github.com/giannella/snap_qc/blob/main/INCL_find_inclusion_rules_multi_model_by_hh_size_c50.R "INCL_find_inclusion_rules_multi_model_by_hh_size_c50.R") | [INCL\_find\_inclusion\_rules\_multi\_model\_by\_hh\_size\_c50.R](https://github.com/giannella/snap_qc/blob/main/INCL_find_inclusion_rules_multi_model_by_hh_size_c50.R "INCL_find_inclusion_rules_multi_model_by_hh_size_c50.R") | [v2: LCB-filtered rule mining stack (xgboost + ranger), studies, docs](https://github.com/giannella/snap_qc/commit/58eacc6ab33eb5fef714199777256b1756c49170 "v2: LCB-filtered rule mining stack (xgboost + ranger), studies, docs  - rule_mining_helpers.R: five-stage pipeline (generate / canonicalize /   dedup / evaluate / sweep) + 18-check regression test - INCL/EXCL v2 drivers (typed frames + pooled any-error frame),   state threshold grid search with national-as-is benchmark - tuning + validation studies: engines and pairs, typed-vs-pooled mining,   HH strata, LCB_Z sweep, subsample fine grid, ESAP coverage - docs: README restructured (v2 first, migration guide, v1 preserved),   CLAUDE.md rewritten, modeling_findings.md + design doc added - previously uncommitted v1-era scripts and outputs included - inclusion_rules_by_hh_size_v2/ outputs follow in the next commit   (five-frame refresh in progress)  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 6, 2026 |
| [INCL\_find\_inclusion\_rules\_multi\_model\_by\_hh\_size\_xrf.R](https://github.com/giannella/snap_qc/blob/main/INCL_find_inclusion_rules_multi_model_by_hh_size_xrf.R "INCL_find_inclusion_rules_multi_model_by_hh_size_xrf.R") | [INCL\_find\_inclusion\_rules\_multi\_model\_by\_hh\_size\_xrf.R](https://github.com/giannella/snap_qc/blob/main/INCL_find_inclusion_rules_multi_model_by_hh_size_xrf.R "INCL_find_inclusion_rules_multi_model_by_hh_size_xrf.R") | [v2: LCB-filtered rule mining stack (xgboost + ranger), studies, docs](https://github.com/giannella/snap_qc/commit/58eacc6ab33eb5fef714199777256b1756c49170 "v2: LCB-filtered rule mining stack (xgboost + ranger), studies, docs  - rule_mining_helpers.R: five-stage pipeline (generate / canonicalize /   dedup / evaluate / sweep) + 18-check regression test - INCL/EXCL v2 drivers (typed frames + pooled any-error frame),   state threshold grid search with national-as-is benchmark - tuning + validation studies: engines and pairs, typed-vs-pooled mining,   HH strata, LCB_Z sweep, subsample fine grid, ESAP coverage - docs: README restructured (v2 first, migration guide, v1 preserved),   CLAUDE.md rewritten, modeling_findings.md + design doc added - previously uncommitted v1-era scripts and outputs included - inclusion_rules_by_hh_size_v2/ outputs follow in the next commit   (five-frame refresh in progress)  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 6, 2026 |
| [INCL\_mine\_internal\_and\_blend\_with\_national\_v2.R](https://github.com/giannella/snap_qc/blob/main/INCL_mine_internal_and_blend_with_national_v2.R "INCL_mine_internal_and_blend_with_national_v2.R") | [INCL\_mine\_internal\_and\_blend\_with\_national\_v2.R](https://github.com/giannella/snap_qc/blob/main/INCL_mine_internal_and_blend_with_national_v2.R "INCL_mine_internal_and_blend_with_national_v2.R") | [v2.7 staging: build runners, CPI-frame measurement, workbook modeling…](https://github.com/giannella/snap_qc/commit/44be64db3cbc1cffc04e77c43bf0b634c827e546 "v2.7 staging: build runners, CPI-frame measurement, workbook modeling-year mirror, xlsb export, pool artifact archived  - munging: after the CPI step, nominal reconstruction kept as *_nominal columns;   benefit chain and SUA tier recomputed in modeling-year terms (interim; the   ratios revert to nominal in the next commit per the project lead);   percent_abawd divided by the reconstructed unit size (was certhhsz) - drivers: artifact check reads rawben_uncapped_nominal when present; output   dirs and pool paths overridable by env for per-build runs - runners/run_v270_build.R, run_v270_national_only_build.R (promote into   state_delivery_lists/), run_v270_cpi_bench.R + methods/v270_cpi_benchmark/readout.R   (nominal vs v2.7 frame, FY2024 and FY2019 windows; measurement, no bars) - workbook builder: MODELING_YEAR (FederalTables L3) drives the deduction,   allotment and SUA lookups; total deductions include standard + homeless;   xlsb copy exported and verified (convert_xlsb_win.ps1) - v2.5.0 national pool artifact moved to archive/, live pointers -> v270;   INCL_mine_internal vocabulary utilities -> utilities_sua  Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>") | 2 months agoSep 25, 2026 |
| [INCL\_optimize\_set\_of\_inclusion\_rules\_by\_hh\_size\_for\_a\_state.R](https://github.com/giannella/snap_qc/blob/main/INCL_optimize_set_of_inclusion_rules_by_hh_size_for_a_state.R "INCL_optimize_set_of_inclusion_rules_by_hh_size_for_a_state.R") | [INCL\_optimize\_set\_of\_inclusion\_rules\_by\_hh\_size\_for\_a\_state.R](https://github.com/giannella/snap_qc/blob/main/INCL_optimize_set_of_inclusion_rules_by_hh_size_for_a_state.R "INCL_optimize_set_of_inclusion_rules_by_hh_size_for_a_state.R") | [v1 maintenance: restore intended defaults, add v2 breadcrumbs](https://github.com/giannella/snap_qc/commit/3ec2dc35c687870934d750915fbd5be50f5c64d3 "v1 maintenance: restore intended defaults, add v2 breadcrumbs  - 14:1 rebalancing block commented out by default in the INCL miner   (restores original intent; uncomment to reproduce old runs) - fix dead-logic typo in other_error definition (no behavioral change) - rename pre_param_sweep/ to parameter_tuning/ - two-line breadcrumb headers pointing v1 scripts to their v2 successors  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 6, 2026 |
| [INCL\_optimize\_single\_inclusion\_rule\_by\_hh\_size\_for\_a\_state.R](https://github.com/giannella/snap_qc/blob/main/INCL_optimize_single_inclusion_rule_by_hh_size_for_a_state.R "INCL_optimize_single_inclusion_rule_by_hh_size_for_a_state.R") | [INCL\_optimize\_single\_inclusion\_rule\_by\_hh\_size\_for\_a\_state.R](https://github.com/giannella/snap_qc/blob/main/INCL_optimize_single_inclusion_rule_by_hh_size_for_a_state.R "INCL_optimize_single_inclusion_rule_by_hh_size_for_a_state.R") | [v1 maintenance: restore intended defaults, add v2 breadcrumbs](https://github.com/giannella/snap_qc/commit/3ec2dc35c687870934d750915fbd5be50f5c64d3 "v1 maintenance: restore intended defaults, add v2 breadcrumbs  - 14:1 rebalancing block commented out by default in the INCL miner   (restores original intent; uncomment to reproduce old runs) - fix dead-logic typo in other_error definition (no behavioral change) - rename pre_param_sweep/ to parameter_tuning/ - two-line breadcrumb headers pointing v1 scripts to their v2 successors  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 4 months agoJul 6, 2026 |
| [LICENSE](https://github.com/giannella/snap_qc/blob/main/LICENSE "LICENSE") | [LICENSE](https://github.com/giannella/snap_qc/blob/main/LICENSE "LICENSE") | [Initial commit](https://github.com/giannella/snap_qc/commit/36c1310ca5ce591543844db32b76d00ffc7b9895 "Initial commit") | 8 months agoMar 16, 2026 |
| [PIPELINE.md](https://github.com/giannella/snap_qc/blob/main/PIPELINE.md "PIPELINE.md") | [PIPELINE.md](https://github.com/giannella/snap_qc/blob/main/PIPELINE.md "PIPELINE.md") | [v2.7 staging: build runners, CPI-frame measurement, workbook modeling…](https://github.com/giannella/snap_qc/commit/44be64db3cbc1cffc04e77c43bf0b634c827e546 "v2.7 staging: build runners, CPI-frame measurement, workbook modeling-year mirror, xlsb export, pool artifact archived  - munging: after the CPI step, nominal reconstruction kept as *_nominal columns;   benefit chain and SUA tier recomputed in modeling-year terms (interim; the   ratios revert to nominal in the next commit per the project lead);   percent_abawd divided by the reconstructed unit size (was certhhsz) - drivers: artifact check reads rawben_uncapped_nominal when present; output   dirs and pool paths overridable by env for per-build runs - runners/run_v270_build.R, run_v270_national_only_build.R (promote into   state_delivery_lists/), run_v270_cpi_bench.R + methods/v270_cpi_benchmark/readout.R   (nominal vs v2.7 frame, FY2024 and FY2019 windows; measurement, no bars) - workbook builder: MODELING_YEAR (FederalTables L3) drives the deduction,   allotment and SUA lookups; total deductions include standard + homeless;   xlsb copy exported and verified (convert_xlsb_win.ps1) - v2.5.0 national pool artifact moved to archive/, live pointers -> v270;   INCL_mine_internal vocabulary utilities -> utilities_sua  Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>") | 2 months agoSep 25, 2026 |
| [README.md](https://github.com/giannella/snap_qc/blob/main/README.md "README.md") | [README.md](https://github.com/giannella/snap_qc/blob/main/README.md "README.md") | [v2.7 staging: build runners, CPI-frame measurement, workbook modeling…](https://github.com/giannella/snap_qc/commit/44be64db3cbc1cffc04e77c43bf0b634c827e546 "v2.7 staging: build runners, CPI-frame measurement, workbook modeling-year mirror, xlsb export, pool artifact archived  - munging: after the CPI step, nominal reconstruction kept as *_nominal columns;   benefit chain and SUA tier recomputed in modeling-year terms (interim; the   ratios revert to nominal in the next commit per the project lead);   percent_abawd divided by the reconstructed unit size (was certhhsz) - drivers: artifact check reads rawben_uncapped_nominal when present; output   dirs and pool paths overridable by env for per-build runs - runners/run_v270_build.R, run_v270_national_only_build.R (promote into   state_delivery_lists/), run_v270_cpi_bench.R + methods/v270_cpi_benchmark/readout.R   (nominal vs v2.7 frame, FY2024 and FY2019 windows; measurement, no bars) - workbook builder: MODELING_YEAR (FederalTables L3) drives the deduction,   allotment and SUA lookups; total deductions include standard + homeless;   xlsb copy exported and verified (convert_xlsb_win.ps1) - v2.5.0 national pool artifact moved to archive/, live pointers -> v270;   INCL_mine_internal vocabulary utilities -> utilities_sua  Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>") | 2 months agoSep 25, 2026 |
| [VERSIONING.md](https://github.com/giannella/snap_qc/blob/main/VERSIONING.md "VERSIONING.md") | [VERSIONING.md](https://github.com/giannella/snap_qc/blob/main/VERSIONING.md "VERSIONING.md") | [Docs: remove em-dashes, use the fitting convention instead](https://github.com/giannella/snap_qc/commit/8e1d70d48ce3656555486aaa218d71a647be8e98 "Docs: remove em-dashes, use the fitting convention instead  Replace em-dashes across README, GUIDANCE, VERSIONING, and CHANGELOG with the punctuation that fits each idea: parentheses for asides, a colon or 'for example' for examples, and commas/semicolons or a reworked sentence to connect clauses. No numbers, claims, links, or artifact paths changed.  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>") | 4 months agoJul 18, 2026 |
| [features.R](https://github.com/giannella/snap_qc/blob/main/features.R "features.R") | [features.R](https://github.com/giannella/snap_qc/blob/main/features.R "features.R") | [SUA tier: $10 tolerance in features.R, mirrored in the workbook](https://github.com/giannella/snap_qc/commit/7294e9e7692a46eb621eb8c9f9cd8cee7f30675d "SUA tier: $10 tolerance in features.R, mirrored in the workbook  Project lead decision 2026-09-29 (Ben's suggestion, applied to the tier definition so the frame and the workbook agree): utilities_sua = 2 when utility costs are within $10 of the review year's heating/cooling standard or above it. state_sua.csv holds one value per state-year, but some standards change mid-year (FY2023: Michigan $620 Oct-Feb then $624; Louisiana $414 Oct-Mar then $410), which left 593 FY2022-24 cases (0.5%) in tier 1; a pasted value a dollar off the table would be misclassified the same way. make_input_workbook.py: SUA_TOLERANCE = 10 in the _c_tier formula and the pandas mirror; dictionary text. cpi_inflate's tier-2 pin follows the tier, so utilities / shelter / total deductions move on the same cases. Senior-statistician review: no defects.  Docs: DATA_DICTIONARY, CLAUDE.md and known_constraints describe the current tier (they still carried the retired modal-anchor definition).  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>") | 2 months agoSep 30, 2026 |
| [rule\_mining\_helpers.R](https://github.com/giannella/snap_qc/blob/main/rule_mining_helpers.R "rule_mining_helpers.R") | [rule\_mining\_helpers.R](https://github.com/giannella/snap_qc/blob/main/rule_mining_helpers.R "rule_mining_helpers.R") | [Vocabulary + canonicalization fixes; tonight re-mines under them](https://github.com/giannella/snap_qc/commit/5bffbbf4c60deeb9e7c109daad0ae23bc6649349 "Vocabulary + canonicalization fixes; tonight re-mines under them  Three upstream fixes (decided 2026-08-13), reviewed and smoked:  1. bbce_state_i replaces the raw 4-level cat_elig in every mining vocabulary (v250 drivers + the standing inclusion finder). The FY2024 codebook recode moved the mass of categorically-eligible units from code 1 to code 2 (32.5k -> 11k / 2k -> 23.2k between FY23 and FY24), so 1-vs-2 splits encode the reporting era; the state-year regime flag (share of cat_elig at-or-above 1 reaching 0.5; bimodal, 41 BBCE / 8 non-BBCE states, zero flips 2022-24) is the era-stable signal. Derived at munging time; frame rebuilt and verified (17 checks incl. byte-identity of all pre-existing columns vs the pre-bbce backup).  2. Binary-indicator canonicalization (opt-in binary_features argument): every flag-equivalent threshold text on a 0/1 feature normalizes to one has-the-trait form or one lacks-it form (elderly_disabled_i had 194 distinct texts in the last build; now 2). Verified flag-preserving on a 28-combination op x threshold grid by the fresh review.  3. Threshold formatting fix: per-element format(trim=TRUE) replaces the per-rule vector format() whose common-width padding gave the same condition different texts in different rules, fragmenting exact-text dedup and the condition index.  Also: the inclusion finder replaces its three phantom raw*_by_hh_size names (the findings-35 silent-drop hazard) with the real per-size columns and gains a structural missing-feature stop; the regression suite grows to 29 checks (both new behaviors covered, all PASS); the python characterization adapter carries its own current vocabulary instead of the v2.4.0 constant. Yesterday morning's cycle is archived as run1_catelig for a paired comparison against tonight. Names swept from consumer-facing docs per the new \"we\" attribution convention.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 3 months agoAug 13, 2026 |
| [state\_threshold\_gridsearch\_v2.R](https://github.com/giannella/snap_qc/blob/main/state_threshold_gridsearch_v2.R "state_threshold_gridsearch_v2.R") | [state\_threshold\_gridsearch\_v2.R](https://github.com/giannella/snap_qc/blob/main/state_threshold_gridsearch_v2.R "state_threshold_gridsearch_v2.R") | [Repair the v2 feature vectors mangled by the bbce\_state\_i swap](https://github.com/giannella/snap_qc/commit/fc2c6a013139a7a851c656861ca2db482f421f68 "Repair the v2 feature vectors mangled by the bbce_state_i swap  The 2026-08-13 comment in 82ffcce swallowed rawben_rel_max and medical_deductions, and the vectors still carried the dead rawearn/rawunearn/rawgross_by_hh_size names the frame does not have (prep_features() dropped them silently). Restored the 19-name vocabulary the shipped v2.5.0 lists were actually mined with, matching VOCAB19 in methods/build_national_only_lists_v2.R. Verified: all four files parse, all 19 features survive prep_features() on the FY2022-24 national frame, and the vector is set-equal to the union of variables in the 49 tracked budget10 lists.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 3 months agoAug 15, 2026 |
| [visualize\_national\_regression\_trees\_by\_type\_of\_error.R](https://github.com/giannella/snap_qc/blob/main/visualize_national_regression_trees_by_type_of_error.R "visualize_national_regression_trees_by_type_of_error.R") | [visualize\_national\_regression\_trees\_by\_type\_of\_error.R](https://github.com/giannella/snap_qc/blob/main/visualize_national_regression_trees_by_type_of_error.R "visualize_national_regression_trees_by_type_of_error.R") | [bbce\_state\_i swap across the live v2 vocabulary set (v2.5 prep)](https://github.com/giannella/snap_qc/commit/82ffcce5f9b2f2e4b384c649c48a2b99e2f9e10e "bbce_state_i swap across the live v2 vocabulary set (v2.5 prep)  Extends the 2026-08-13 cat_elig replacement beyond the inclusion finder to every live script mining or prepping the current frame: the v2 exclusion finder, the blended delivery builder, the per-state threshold gridsearch fallback, both top-level tree-visualization scripts, and the principal-data-scientist skill driver. Frozen v1 scripts and /archive are untouched (content frozen for external consumers); custom_one_off and historical methods/ studies stay as records of what actually ran. Both columns exist in the frame, so nothing evaluating older rule text breaks. Ships with v2.5.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 3 months agoAug 13, 2026 |
| [visualize\_state\_regression\_trees\_predicting\_dollar\_amounts.R](https://github.com/giannella/snap_qc/blob/main/visualize_state_regression_trees_predicting_dollar_amounts.R "visualize_state_regression_trees_predicting_dollar_amounts.R") | [visualize\_state\_regression\_trees\_predicting\_dollar\_amounts.R](https://github.com/giannella/snap_qc/blob/main/visualize_state_regression_trees_predicting_dollar_amounts.R "visualize_state_regression_trees_predicting_dollar_amounts.R") | [bbce\_state\_i swap across the live v2 vocabulary set (v2.5 prep)](https://github.com/giannella/snap_qc/commit/82ffcce5f9b2f2e4b384c649c48a2b99e2f9e10e "bbce_state_i swap across the live v2 vocabulary set (v2.5 prep)  Extends the 2026-08-13 cat_elig replacement beyond the inclusion finder to every live script mining or prepping the current frame: the v2 exclusion finder, the blended delivery builder, the per-state threshold gridsearch fallback, both top-level tree-visualization scripts, and the principal-data-scientist skill driver. Frozen v1 scripts and /archive are untouched (content frozen for external consumers); custom_one_off and historical methods/ studies stay as records of what actually ran. Both columns exist in the frame, so nothing evaluating older rule text breaks. Ships with v2.5.  Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>") | 3 months agoAug 13, 2026 |
| View all files |

## Repository files navigation

# snap\_qc

[Permalink: snap_qc](https://github.com/giannella/snap_qc#snap_qc)

[![Map: how many times more error dollars the delivered rule lists flag than random sampling at a 10% review volume, by state; 2.7x nationwide](https://github.com/giannella/snap_qc/raw/main/presentation_figures/state_dollar_recall_map_budget10.png)](https://github.com/giannella/snap_qc/blob/main/presentation_figures/state_dollar_recall_map_budget10.png)

Code and data for modeling SNAP payment errors as interpretable, easy-to-implement decision rules.

Released under the Apache 2.0 license: use and build on the code, ideas, or results freely.

**State agencies:** download your state's ready-made Excel workbook (`SNAP_flagging_rules_<ST>.xlsx`) from the [latest release](https://github.com/giannella/snap_qc/releases/latest). Paste your internal cases into its yellow columns and every figure recomputes; no R or Python needed on your side.

**[Updates & compatibility](https://github.com/giannella/snap_qc/blob/main/VERSIONING.md)** · **[Modeling research and takeaways](https://github.com/giannella/snap_qc/blob/main/GUIDANCE.md)** · **[Data dictionary](https://github.com/giannella/snap_qc/blob/main/DATA_DICTIONARY.md)** · **[Changelog](https://github.com/giannella/snap_qc/blob/main/CHANGELOG.md)**

## Updates and compatibility

[Permalink: Updates and compatibility](https://github.com/giannella/snap_qc#updates-and-compatibility)

See [VERSIONING.md](https://github.com/giannella/snap_qc/blob/main/VERSIONING.md): tagged releases, plain-language change summaries in [CHANGELOG.md](https://github.com/giannella/snap_qc/blob/main/CHANGELOG.md), deprecation before removal, and superseded outputs archived rather than deleted. If you build a process on this code, pin a release tag and read the changelog before updating.

* * *

## Two versions of this pipeline

[Permalink: Two versions of this pipeline](https://github.com/giannella/snap_qc#two-versions-of-this-pipeline)

**v2 (recommended, below)** mines rules with gradient-boosted trees (xgboost) plus a random forest (ranger), and filters each rule on a statistical lower bound on its precision (precision = the share of flagged cases that truly have an error). It replaces the earlier RuleFit/{pre}-based pipeline.

**v1 (preserved, [further down](https://github.com/giannella/snap_qc#v1-documentation-legacy))** is the original {pre}-based pipeline. Everything v1 still works and its documentation is kept intact below. If you have invested in v1, nothing you built is broken or removed. New projects should start with v2.

**Why v2 exists.** Shortlisting mined rules by their raw training precision suffers a strong winner's curse: a rule looks best partly because it got lucky, so a list built to hit 20% precision delivered only ~10% on data it hadn't seen. v2 filters on the **lower confidence bound (Wilson LCB)** of each rule's training precision instead. A rule that clears a 20% filter now delivers about 20% on hold-out data (data set aside and never used to build or pick the rules).

The rebuild paid off in other ways. The pipeline runs several times faster (v1 mined one error-type dataset in about 40 minutes; v2 mines all four typed datasets plus the pooled all-errors model in about 45) and fits on a 16 GB laptop, where v1's internal lasso needed 40+ GB at scale. It scores every rule against **all** error types, so a rule mined for earned-income errors still gets credit when the case it flags turns out to have a deduction error, which is what happens in deployment. And it mines the largest error category v1 left out, `other_error`, which is mostly **deductions**. The engine change alone catches 55% of error dollars at the 0.20 filter floor versus 47% for the CART-based generator {pre} used. That is about eight more points of error-dollar recall (the share of all error dollars caught), at slightly higher precision. The [research-takeaways section](https://github.com/giannella/snap_qc#modeling-research-and-takeaways) summarizes these results; [`methods/modeling_findings.md`](https://github.com/giannella/snap_qc/blob/main/methods/modeling_findings.md) gives them in full.

* * *

# v2 documentation (recommended)

[Permalink: v2 documentation (recommended)](https://github.com/giannella/snap_qc#v2-documentation-recommended)

## Requirements

[Permalink: Requirements](https://github.com/giannella/snap_qc#requirements)

**Software.** R (developed on 4.5.1) and four packages (no `{pre}` needed):

```
install.packages(c("dplyr", "ggplot2", "ranger", "xgboost"))
# add "rpart" only if you want the optional bagged-CART engine
```

**Data.** Bring a data frame with one row per case, a column flagging whether the case is a true error, and your features; or build the national public-QC frame with `1_data_munging_and_raw_variable_reconstruction_for_using_public_qc_data.R` (details under [Where to start](https://github.com/giannella/snap_qc#where-to-start)).

**Running a script, two ways.** Open it in R/RStudio and source it after editing the config block at the top, or run it non-interactively through its runner (which loads `reg_model_data.rds` and sources the driver). For example, to build the delivery lists:

```
Rscript runners/run_blended_delivery_batch.R > blended_delivery_run.log 2>&1
```

## Where to start

[Permalink: Where to start](https://github.com/giannella/snap_qc#where-to-start)

**The best-validated approach in this repo is the blended delivery list**, built by `INCL_build_blended_delivery_list_v2.R`: one frozen, ranked rule list per state. It works in three steps:

1. **Admit rules.** Each rule pool keeps only rules that both statistically beat the base error rate (a false-discovery-rate test) _and_ flag at least 30 training cases, so poorly-measured rules stay out of the ranking (details in the folder README).
2. **Rank on one scale.** The state's own rules are merged into the national pool, and every rule is ranked by the 99% lower bound of its own training precision, so state and national rules compete on comparable, confidence-discounted evidence.
3. **Fill to budget.** The list is filled against the state's caseload to a 5% or 10% review budget (the _core_) and extended with ranked _buffer_ rules out to 3x that depth. The fill is overlap-aware: a rule enters the list only if it flags cases no higher-ranked rule already flagged, so `rank` on a delivered list is the walk order among kept rules and every listed rule added new cases at build time. The state activates rules in rank order until review capacity fills, with no outcome data needed at any step.

Tested a full year ahead of the training data (mined on 2022-23, scored on each state's 2024), this recipe beat the national-only list at the 5% budget (median precision 0.324 vs 0.294, catching 15% vs 12% of error dollars), came out about even at 10% (0.262 vs 0.270), and cleared every one of 18 states' base error rate (national ~11%, a 1.5-3.4x lift over reviewing at random). Since v2.4.0 the fill walk also applies a **fresh-share floor** (a rule earns its list slot only if at least half of what it flags is new work), validated on two independent eras: about a point of delivered precision at the 5% budget (median within-state change +0.012, mean +0.015) and half a point at 10% (+0.006 median, +0.009 mean), at unchanged review workload and essentially unchanged dollar recall; the off switch and full readouts are in `modeling_findings.md` sections 33-34. The current lists are the v2.5.0 build: a fresh mine on the corrected 2022-24 frame, which on the same one-year-ahead design (all 49 states) delivers a median precision of 0.3182 at the 5% budget and 0.2976 at 10%, beating the v2.4.0 lists paired per state by +0.0232 and +0.0300 median (sections 38-39). Ready-built lists are in [`state_delivery_lists/`](https://github.com/giannella/snap_qc/blob/main/state_delivery_lists).

[![The delivery-list build: mine rule pools, rank them on one confidence scale, fill to the review budget](https://github.com/giannella/snap_qc/raw/main/presentation_figures/pipeline_option_B.png)](https://github.com/giannella/snap_qc/blob/main/presentation_figures/pipeline_option_B.png)

That figure collapses each filter into "passed the filter". [`PIPELINE.md`](https://github.com/giannella/snap_qc/blob/main/PIPELINE.md) is the expanded read: every gate in the order it is applied, the counts entering and leaving each one, what has since been settled by measurement, and what is still open.

A state can also run the same script as a hybrid. It mines its own pool from internal case files (which include the ineligible determinations the public files leave out) and blends that with the pool mined from other states' public QC data. The confidence-bound scale is what makes rules from the two sources directly comparable, so nothing else in the recipe changes.

Two alternate routes, depending on your use case:

**I have a pile of cases already flagged for review and want to cut it down** → `EXCL_find_exclusion_rules_by_hh_size_v2.R`: instead of flagging likely errors, it finds rules for cases that are very likely error-free (scored on the clean rate with a confidence bound), so you can drop those low-risk cases and shrink the pile while keeping as much of the error dollars as possible.

**I don't have a flagging system and want to identify which cases are most likely to have an error** → `INCL_build_blended_delivery_list_v2.R` builds the blended delivery list described above and is self-contained: it mines the national and state rule pools itself.

If you only want to use internal data, use `INCL_find_inclusion_rules_by_hh_size_v2.R` since it does not expect the national data as an input. You can also use `INCL_find_inclusion_rules_by_hh_size_v2.R` when you want the full exploration outputs instead: rules mined per error type as well as pooled, filtered shortlists, and the filter-floor sweep curves (see `state_delivery_lists/README.md` for the delivery lists' column definitions and caveats).

If you want to keep it very simple, start from the rule lists for your state in `state_delivery_lists/`. Note that per-state threshold tuning (`state_threshold_gridsearch_v2.R`) remains available, but in an 18-state future-year test it did not beat deploying the national ranking as-is for the median state, so treat tuning as a fallback and validate it on your own hold-out year first.

The scripts expect a data frame with one row per case, a column indicating whether the case is a true error, and your features. Update the config block at the top of the script: the `features` vector and `TARGET_IS_ERROR` expression are the main things to change. Features must be numeric, logical, or two-level factors (multi-level factors are rejected with a clear message, so recode upstream). See [the data dictionary](https://github.com/giannella/snap_qc/blob/main/DATA_DICTIONARY.md) for the default feature set.

To use the national public QC data, build `reg_model_data` with `1_data_munging_and_raw_variable_reconstruction_for_using_public_qc_data.R` (unchanged from v1).

## How v2 works

[Permalink: How v2 works](https://github.com/giannella/snap_qc#how-v2-works)

Every driver runs the same five-stage pipeline, implemented once in **`rule_mining_helpers.R`**:

```
generate  ->  canonicalize  ->  dedup  ->  evaluate  ->  sweep / shortlist
```

1. **Generate.** Two tree ensembles per mining frame and household-size stratum (1 / 2-3 / 4+): xgboost (1,000 rounds, eta .02, subsample .20) and ranger (1,000 trees, mtry 2). The inclusion driver mines five frames: one per error type (earned, unearned, underissuance, other) **plus a pooled all-errors frame**, since the typed and pooled vocabularies catch complementary rules. Every node's root-to-node path becomes a candidate rule; the engines are likewise complementary, so unions beat any single source.
2. **Canonicalize.** Thresholds rounded to 3 significant digits, redundant bounds collapsed, conditions put in a canonical order.
3. **Dedup** in three layers: exact text, exact coverage (two rules flagging identical cases collapse to the simpler one), and same-structure dominance (a rule is dropped only when a looser rule with an equal-or-better statistic provably contains it). Overlapping rules with _different_ structure are deliberately kept, so agencies can drop any rule on expert judgment and keep others that catch the same errors.
4. **Evaluate.** Each rule's flags are computed on training data, a hold-out year, and the full **any-error universe** (all error types). Frame-relative precision understates deployed precision roughly 2x; both are reported.
5. **Filter and sweep.** Rules are filtered at the one-sided 99% Wilson lower bound of train precision (`LCB_Z = 2.326`). The sweep reports, for each filter floor, the union's hold-out precision, recall, and dollar recall; an error caught by several rules counts once, so redundancy never overstates recall. There are no greedy "nets" in v2, and the filtered rule list plus the sweep replaces them.

The approach to ensemble size: mine a large candidate pool, then filter it strictly. Large ensembles reach more of the errors; the strict confidence bounds remove the extra selection noise that more candidates would otherwise inject.

## Statistics and goal metrics

[Permalink: Statistics and goal metrics](https://github.com/giannella/snap_qc#statistics-and-goal-metrics)

The five-stage machinery is general purpose: for every rule it produces the same evidence, namely support, precision, confidence bounds, and provenance. What to _optimize_ is a separate, user-chosen module: a **ranking statistic** paired with the **goal metric** it is judged by. Different goals need different statistics (a statistic that wins at one goal can lose at another, and we measured exactly that), so delivered files carry their pairing in the filename, and a new pairing is adopted only after it passes the same held-out-year validation as everything else.

| your goal | statistic | script | status |
| --- | --- | :-: | --- |
| find errors at a fixed review workload | 99% Wilson lower bound of any-error precision (`lcb99_workloadfill`) | \[1\] | validated twice with hold-out testing on 2019 (train 2017-18) and 2024 (train 2022-23), 18 states (see [`modeling_findings.md`](https://github.com/giannella/snap_qc/blob/main/methods/modeling_findings.md) §20) |
| cut an existing review pile safely | 95% lower bound of the clean rate among dropped cases | \[2\] | reported on a held-out year (2023): a workload-cut vs error-dollar-retention curve (e.g. drop the safest ~17% of the pile and keep ~96% of its error dollars) under a relative safety standard (excluded cases at least 5x safer than the pile average); not yet multi-era or multi-state validated (see [`modeling_findings.md`](https://github.com/giannella/snap_qc/blob/main/methods/modeling_findings.md) §23) |
| prioritize error dollars | dollars per flagged case (plus a heavy-tail-robust variant) | \[3\] | an option you can use, though not the default: it ranks by error dollars per flagged case, and was only modestly better at error-dollar recall than `lcb99_workloadfill` (+3.5pp at the 10% budget on 2024, +1.0pp on the 2019 replication), below the pre-set 2-point adoption bar (see [`modeling_findings.md`](https://github.com/giannella/snap_qc/blob/main/methods/modeling_findings.md) §21) |

Scripts: **\[1\]**`INCL_build_blended_delivery_list_v2.R` (writes `state_delivery_lists/`) · **\[2\]**`EXCL_find_exclusion_rules_by_hh_size_v2.R` · **\[3\]**`methods/dollaryield_audition_v2.R`

## v2 scripts

[Permalink: v2 scripts](https://github.com/giannella/snap_qc#v2-scripts)

| script | purpose |
| --- | --- |
| `rule_mining_helpers.R` | all shared logic (the five stages) |
| `methods/test_rule_mining_helpers.R` | 29-check regression test on synthetic data; run after touching the helpers |
| `INCL_find_inclusion_rules_by_hh_size_v2.R` | inclusion rules per mining frame (earned, unearned, underissuance, other, + pooled all-errors) x household size |
| `EXCL_find_exclusion_rules_by_hh_size_v2.R` | exclusion rules: filter safe-to-skip cases by clean-rate LCB; reports workload cut vs error-dollar retention |
| `state_threshold_gridsearch_v2.R` | tunes national rule thresholds per state and tests on a hold-out year, incl. a "deploy national as-is" benchmark |
| `INCL_build_blended_delivery_list_v2.R` (\+ `runners/run_blended_delivery_batch.R`) | builds a state's deployable ranked list: blends the state's own mined rules into the national pool on the confidence-bound scale, sized to a review budget with buffer rules |
| `INCL_mine_internal_and_blend_with_national_v2.R` | for a state running on its own INTERNAL case file: mines rules internally with the same recipe (any-error target, FDR admission, 99% confidence-bound ranking) and blends them with the published national pool artifact `state_delivery_lists/national_rule_pool_2022_2024_v270.rds`, scoring every rule on the internal data; the public frame is not needed. Judge the resulting list on a held-out later period of internal data, never on its own training numbers |
| `methods/deployment_benchmark_train2223_test24.R`, `methods/frozen_list_experiment_v2.R`, `methods/blended_frozen_lists_v2.R` | the deployment studies behind the delivery recipe (train 2022-23, test 2024, 18 states) |
| `methods/tune_engine_params_v2.R` | one-at-a-time engine hyperparameter sweeps, judged by hold-out frontier |
| `compare_*_v2.R` | the studies behind the design choices (engines, engine pairs, typed-vs-pooled mining, HH strata) |
| `run_*.R` | non-interactive runners (load `reg_model_data.rds`, source the script) |

Outputs: `inclusion_rules_by_hh_size_v2/` (per-frame rule CSVs with train/hold-out/any-error stats, filtered shortlists, sweep curves), `exclusion_rules_by_hh_size_v2/`, and `state_delivery_lists/` (the deployment deliverable, plus `rule_characterization.csv` and the national pool artifact `national_rule_pool_2022_2024_v270.rds`: the admitted candidate rules behind the v2.7 lists, with per-rule training stats and the confidence-bound ranking statistic; the v2.5.0 pool is kept at `archive/national_rule_pool_2022_2024_v250.rds`). The superseded per-state threshold-tuning outputs live in `archive/state_rules_v2/`.

## Tree visualization (exploration)

[Permalink: Tree visualization (exploration)](https://github.com/giannella/snap_qc#tree-visualization-exploration)

Two scripts at the repo root fit a single `rpart` regression tree predicting the error dollar amount (`total_error_amount`) and render it as an annotated plot, with nodes shaded by how the error dollars at each level divide across sibling nodes:

| script | purpose |
| --- | --- |
| `visualize_state_regression_trees_predicting_dollar_amounts.R` | one tree per state, to PNG and PDF in `state_income_error_trees_any_timeper/` |
| `visualize_national_regression_trees_by_type_of_error.R` | one tree per error type (earned overissuance, unearned overissuance, underissuance), to PNG in `income_error_trees/` |

Both source their fitting metrics and plot wrappers from `tree_visualization_helpers/`.

These are for looking at the data, not for producing rules. They share no code with `rule_mining_helpers.R`, they use a single tree rather than the xgboost and ranger ensembles, and nothing in the delivery pipeline reads their output. Treat what a tree shows as a starting point for a question, not as a validated result: a single deep tree fit on all of a state's rows has no hold-out and carries the winner's curse described under [Modeling research and takeaways](https://github.com/giannella/snap_qc#modeling-research-and-takeaways).

They need two more packages than the pipeline, and they expect the modelling frame to already be in the environment:

```
install.packages(c("rpart", "rpart.plot"))
reg_model_data <- readRDS("reg_model_data.rds")
source("visualize_national_regression_trees_by_type_of_error.R")
```

Two things to know before running the state script. It fits every predictor at `maxdepth = 6` with `cp = 0.000001`, so one state takes a few minutes and the PNGs run to a few megabytes. And its `states` vector is overridden just above the loop to a single state, so it plots Washington only until you set it to `unique(reg_model_data$state)`.

The committed PNG and PDF files were built before the 2026-07-07 frame rebuild, on the older feature names. Rerunning will not reproduce them byte-for-byte.

## Key settings (v2)

[Permalink: Key settings (v2)](https://github.com/giannella/snap_qc#key-settings-v2)

Each script's tunable settings sit at the top of the file (or can be set in a runner before `source()`). The three main scripts and their knobs:

### Delivery builder: `INCL_build_blended_delivery_list_v2.R`

[Permalink: Delivery builder: INCL_build_blended_delivery_list_v2.R](https://github.com/giannella/snap_qc#delivery-builder-incl_build_blended_delivery_list_v2r)

The recommended path (the blended, budget-filled state list). Changing `ADMISSION`, `FDR_ALPHA`, `PAIRING`, or `MINING_FRAMES` needs a fresh pool cache (delete `POOL_CACHE`), since the admitted set and per-rule statistics are computed at pool-build time.

| setting | default | meaning |
| --- | --- | --- |
| `DELIVERY_STATE` | `"Connecticut"` | the state the list is built and sized for |
| `BUDGETS` | `0.05, 0.10` | review budgets (share of caseload) to size the core list to |
| `BUFFER_MULT` | `3` | how far past the budget to extend buffer (substitute) rules |
| `MINING_FRAMES` | typed + pooled | which frames feed the vocabulary; set to `"any_error"` for the pooled model only |
| `ADMISSION` | `"fdr10"` | which candidate rules to keep by a false-discovery-rate ( **FDR**) test vs the stratum base rate, plus `n >= 30`; set `"legacy"` for the old raw-precision filter |
| `FDR_ALPHA` | `0.10` | the FDR level (default 10%), used when `ADMISSION` is `"fdr10"` |
| `PAIRING` | `"lcb99_workloadfill"` | ranking statistic for the fill order; set `"dpf_workloadfill"` to rank by error dollars per flagged case (see the Statistics and goal metrics table) |
| `SORT_WALK_USE_FRESH_SHARE` | `TRUE` | fresh-share floor on the fill walk (findings 33-34); `FALSE` restores the legacy walk and ignores the threshold knob |
| `SORT_WALK_MIN_FRESH_SHARE` | `0.50` | the floor: a rule is skipped at its turn unless its new cases are at least this share of everything it flags, with the skipped slots refilled from deeper ranks at unchanged consumed capacity (findings 33-34) |

The fresh-share floor was validated on two eras (findings 33-34): rules whose flags mostly duplicate earlier rules' are skipped, and the capacity they would have consumed is refilled from deeper, fresher rules, so the delivered list carries the same consumed workload either way.

(Engine, year, and `LCB_Z` = 2.326 defaults match the inclusion finder below.)

### Inclusion finder: `INCL_find_inclusion_rules_by_hh_size_v2.R`

[Permalink: Inclusion finder: INCL_find_inclusion_rules_by_hh_size_v2.R](https://github.com/giannella/snap_qc#inclusion-finder-incl_find_inclusion_rules_by_hh_size_v2r)

Finds and scores candidate inclusion rules per error type and household size.

| setting | default | meaning |
| --- | --- | --- |
| `LCB_Z` | `2.326` (99%) | filter stringency; use `1.2816` (90%) for exploration |
| `THRESHOLD_GRID` | `.05-.95` | filter floors reported by the sweep |
| `MIN_TRAIN_FLAGGED` | `10` | minimum flagged training cases per rule (a backstop; the lower bound provides the main protection) |
| `MIN_PRECISION` | `0.20` | shortlist floor, applied to the LCB |
| `OBJECTIVE` | `"dollars"` | recall basis for plots (counts always also written) |
| engine settings | `XGB`, `RF` | defaults chosen by hyperparameter sweeps on hold-out data (July 2026); evidence in `methods/parameter_tuning_v2/` |

### Exclusion finder: `EXCL_find_exclusion_rules_by_hh_size_v2.R`

[Permalink: Exclusion finder: EXCL_find_exclusion_rules_by_hh_size_v2.R](https://github.com/giannella/snap_qc#exclusion-finder-excl_find_exclusion_rules_by_hh_size_v2r)

Finds rules that safely drop low-risk cases from a review pile (scored on the clean rate).

| setting | default | meaning |
| --- | --- | --- |
| `LCB_Z` | `1.645` (95%) | confidence level for the clean-rate lower bound |
| `SAFETY_MULT` | `5` | relative safety standard: excluded cases must be at least this many times safer than the pile average |
| `MIN_TRAIN_FLAGGED` | `25` | minimum flagged training cases per rule (higher than inclusion) |
| `THRESHOLD_GRID` | `.90-.999` | clean-rate floors reported by the sweep |
| `TRAIN_YEARS` / `HOLDOUT_YEARS` | `2022+2024` / `2023` | training years and the held-out test year |
| engine settings | `XGB`, `RF` | the same xgboost + ranger defaults as the inclusion finder |

Packages: `dplyr`, `ggplot2`, `ranger`, `xgboost` (plus `rpart` for the optional bagged-CART engine). No `{pre}` required.

## Modeling research and takeaways

[Permalink: Modeling research and takeaways](https://github.com/giannella/snap_qc#modeling-research-and-takeaways)

Moved to its own page, [GUIDANCE.md](https://github.com/giannella/snap_qc/blob/main/GUIDANCE.md): what moved held-out
performance in the experiments we ran, from selection statistics to
stratification to data visibility.

* * *

# Migrating from v1 to v2

[Permalink: Migrating from v1 to v2](https://github.com/giannella/snap_qc#migrating-from-v1-to-v2)

| v1 | v2 successor |
| --- | --- |
| `INCL_find_inclusion_rules_multi_model_by_hh_size.R` (\+ `_c50`, `_xrf`) | `INCL_find_inclusion_rules_by_hh_size_v2.R` |
| `EXCL_find_exclusion_rules_by_hh_size.R` | `EXCL_find_exclusion_rules_by_hh_size_v2.R` |
| `INCL/EXCL_optimize_*_for_a_state.R` | `state_threshold_gridsearch_v2.R` |
| `archive/optimize_rulefit_params.R` | `methods/tune_engine_params_v2.R` |
| greedy "net" outputs (`*_net_*`) | the LCB threshold sweep (`*_lcb_sweep.csv`) |
| `MIN_PRECISION` on raw train precision | `MIN_PRECISION` on the train-precision LCB |

Conceptual changes:

- **Nets are gone.** v1 greedily OR-ed rules into a net; v2 reports the union of all filtered-in rules at each floor. Same no-double-counting guarantee, simpler to explain, and rules stay independent so experts can drop any rule without re-optimizing.
- **Stringent filtering replaces raw thresholds.** A v2 "0.20 shortlist" is rules whose precision is _statistically at least_ 0.20, so expect shorter, more trustworthy lists than v1 at the same nominal number.
- **Class rebalancing is gone** (v2 mines on the natural base rate). Note for v1 users: the 14:1 rebalancing block in the v1 INCL scripts is now commented out, restoring the originally intended default (uncomment to reproduce old runs exactly).
- **Two small v1 housekeeping changes**: the `pre_param_sweep/` folder is renamed `parameter_tuning/` (its committed contents now live at `methods/parameter_tuning/`), and a dead-logic typo in the data munging script's `other_error` definition was fixed (no behavioral change).

What you can keep unchanged: the data munging script and `reg_model_data`, the data dictionary, `methods/parse_tree.R` (SQL conversion), the visualization scripts, and all v1 outputs already produced.

* * *

# v1 documentation (legacy)

[Permalink: v1 documentation (legacy)](https://github.com/giannella/snap_qc#v1-documentation-legacy)

> Everything below documents the original {pre}/RuleFit pipeline. It is preserved for agencies already using it and still runs as described (see the two housekeeping notes in the migration section). New work should use v2 above.

## Where to start

[Permalink: Where to start](https://github.com/giannella/snap_qc#where-to-start-1)

There are two main use cases. If you have your own internal data, you can go directly to the corresponding sets of scripts (i.e., no need to run the data munging script or the visualization scripts first).

**I have a pile of cases already flagged for review and want to cut it down** → go to the [EXCL\_ scripts](https://github.com/giannella/snap_qc#exclusion-rules-excl_-scripts).

**I don't have a flagging system and want to identify which cases are most likely to have an error** → go to the [INCL\_ scripts](https://github.com/giannella/snap_qc#inclusion-rules-incl_-scripts).

In both cases, the scripts expect a data frame in your R environment with one row per case, a column indicating whether the case is a true error, and whatever features you want to use as predictors. You can swap in your own internal data and your own feature list; just update the config section at the top of the script. The `features` vector and the `TARGET_IS_ERROR` expression are the main things to change. See [the data dictionary](https://github.com/giannella/snap_qc/blob/main/DATA_DICTIONARY.md) for documentation of the features used in the default setup.

If you want to use national public QC data rather than internal data, see [What data is required?](https://github.com/giannella/snap_qc#what-data-is-required) below. The national data can be useful for finding more specific patterns since the number of errors in any one state is limited.

Note that I recommend running all the models stratified by household size (e.g., one model for each household size: 1, 2-3, 4+), which is what I have in the main directory. The precision-recall curves are better across the board (see results in `methods/compare_models_by_HHsize_vs_pooled/` folder and explore yourself using the `methods/compare_combined_vs_by_hh_size_model_performance.R` script). If this is not an option for you or you have found better results in your state with pooling, see the `archive/code_for_single_model_combined_HH_sizes` folder.

## Exclusion rules (EXCL\_ scripts)

[Permalink: Exclusion rules (EXCL_ scripts)](https://github.com/giannella/snap_qc#exclusion-rules-excl_-scripts)

You have a list of cases flagged for review. These scripts help you find simple rules that let you drop low-risk cases from that pile, leaving a more targeted set for reviewers.

1. **`EXCL_find_exclusion_rules_by_hh_size.R`** runs RuleFit on your flagged cases, stratified by household size (1, 2-3, 4+), to find candidate exclusion rules. Outputs rule CSVs to `exclusion_rules/`. If your internal data is rich enough, you may be able to stop here and apply the rules directly.

2. **`EXCL_optimize_single_exclusion_rule_by_hh_size_for_a_state.R`** takes one rule from step 1 and grid-searches its numeric thresholds on a specific state's data, maximizing workload cut while retaining a floor of error dollars. This is useful if you have identified a small number of rules of interest that you really want to get right.

3. **`EXCL_optimize_set_of_exclusion_rules_by_hh_size_for_a_state.R`** does the same as step 2 but optimizes the full exclusion shortlist at once. This is useful if you're taking rules from national data and adjusting them to your state.


Examples of exclusion rule outputs are in the `archive/exclusion_rules/` folder.

## Inclusion rules (INCL\_ scripts)

[Permalink: Inclusion rules (INCL_ scripts)](https://github.com/giannella/snap_qc#inclusion-rules-incl_-scripts)

These scripts find candidate prioritization rules (i.e., rules that flag cases more likely to have an error). The goal is to increase the yield of review time and you can set the particular strategy for that in the script (e.g., dollar recall with a minimum floor of precision).

1. **`INCL_find_inclusion_rules_multi_model_by_hh_size.R`** runs RuleFit separately by error type (configurable, but in the script, it's just based on error element and status from the QC data: earned overissuance, unearned overissuance, underissuance) and household size. Outputs rule CSVs to `inclusion_rules_by_hh_size/`. If you have a lot of internal labeled data, you may be done after this step.

2. **`INCL_optimize_single_inclusion_rule_by_hh_size_for_a_state.R`** takes one rule from step 1 (or a rule from any source) and grid-searches its numeric thresholds for a specific state to maximize precision at a recall floor.

3. **`INCL_optimize_set_of_inclusion_rules_by_hh_size_for_a_state.R`** does the same as step 2 but tunes all high-precision rules for a state at once. The results will change quite a bit as you modify the OBJECTIVE (dollars vs. counts), OPTIMIZE\_FOR (precision vs recall), MIN\_FLAGGED (cases flagged by each rule), PRECISION\_TARGET (floor for precision).


An example of a general rule list mined from national data can be found in this file:
`archive/inclusion_rules_by_hh_size/final_by_HHsize_inclusion_rules_highprecision.csv`

And examples of state rule outputs are in the `archive/inclusion_rules_by_hh_size/` folder.

For a walkthrough of the inclusion rules workflow, see these [slides](https://docs.google.com/presentation/d/1bagahNH8kP_PbISx5s7fsNk1gHvY84w5/edit?slide=id.p1#slide=id.p1), which are the same as the `slides/how_to_use_the_snap_qc_inclusion_rules_scripts.pptx` in this repo.

## What data is required?

[Permalink: What data is required?](https://github.com/giannella/snap_qc#what-data-is-required)

You don't have to use the national QC data to use these scripts. It's easy to adjust the `features` list and `TARGET_IS_ERROR` expression to work with your own internal data and the variables you'd like to use.

If you want to mine patterns from the national data, it is included in this repo in the `qc_data/` folder, so you don't need to download it separately. The source is [snapqcdata.net](https://snapqcdata.net/). The main reason to use it to get started is that there is a lot more error signal. You can train on a much larger number of error cases and identify more detailed patterns than a single state's data might support. The examples in this repo reflect me mining rules from national data then tuning them to states using the `INCL_optimize_*` or `EXCL_optimize_*` scripts.

If you want to use the national data, you'll see the `reg_model_data` data frame in the scripts. Recreate it using `1_data_munging_and_raw_variable_reconstruction_for_using_public_qc_data.R`.

**If you want to explore patterns visually before rule mining**, `methods/visualize_national_regression_trees_by_type_of_error.R` and `methods/visualize_state_regression_trees_predicting_dollar_amounts.R` plot regression trees by error type and state. See the `state_income_error_trees_any_timeper` folder for examples. This is optional.

## Data dictionary

[Permalink: Data dictionary](https://github.com/giannella/snap_qc#data-dictionary)

Variable definitions and sourcing notes are in [the data dictionary](https://github.com/giannella/snap_qc/blob/main/DATA_DICTIONARY.md). Covers all model features (income variables, deductions, household composition indicators, benefit ratios) and maps them back to the raw QC data elements. Many thanks to Jesse Shaw for putting this together.

## Converting rules to SQL

[Permalink: Converting rules to SQL](https://github.com/giannella/snap_qc#converting-rules-to-sql)

Once you have rules you want to implement, **`methods/parse_tree.R`** provides a `parse_tree_to_sql()` function that converts an rpart tree into a SQL `CASE` statement, useful for deploying rules in a production case management system.

* * *

The point of this repo is to make one thing unambiguous: anyone can freely use the ideas and materials I've presented on SNAP QC. I'll keep adding to and cleaning up the code as I learn what's useful, so please reach out.

## About

code and data for modeling SNAP payment errors

### Resources

[Readme](https://github.com/giannella/snap_qc#readme-ov-file)

[Apache-2.0 license](https://github.com/giannella/snap_qc#Apache-2.0-1-ov-file)

[Activity](https://github.com/giannella/snap_qc/activity)

### Stars

**6** stars

### Watchers

**2** watching

### Forks

[**1** fork](https://github.com/giannella/snap_qc/forks)

[Report repository](https://github.com/contact/report-content?content_url=https%3A%2F%2Fgithub.com%2Fgiannella%2Fsnap_qc&report=giannella+%28user%29)

## [Releases](https://github.com/giannella/snap_qc/releases) 2 (2)

[v2.7.0: Harmonize dollar amounts across years with dollar values in rulesLatest\\
\\
last monthOct 7, 2026](https://github.com/giannella/snap_qc/releases/tag/v2.7.0)

[\+ 1 release](https://github.com/giannella/snap_qc/releases)

## [Contributors](https://github.com/giannella/snap_qc/graphs/contributors) 4 (4)

- [![@giannella](https://avatars.githubusercontent.com/u/8473109?s=64&v=4)](https://github.com/giannella) [**giannella** Eric Giannella](https://github.com/giannella)
- [![@claude](https://avatars.githubusercontent.com/u/81847?s=64&v=4)](https://github.com/claude) [**claude** Claude](https://github.com/claude)
- [![@benmolin](https://avatars.githubusercontent.com/u/23271851?s=64&v=4)](https://github.com/benmolin) [**benmolin** Ben Molin](https://github.com/benmolin)
- [![@ekassz](https://avatars.githubusercontent.com/u/118312664?s=64&v=4)](https://github.com/ekassz) [**ekassz** Emili Robles](https://github.com/ekassz)

## Languages

- [R77.7%](https://github.com/giannella/snap_qc/search?l=r)
- [Python20.6%](https://github.com/giannella/snap_qc/search?l=python)
- [Shell1.3%](https://github.com/giannella/snap_qc/search?l=shell)
- [Other0.4%](https://github.com/giannella/snap_qc/search?l=Other)

You can’t perform that action at this time.