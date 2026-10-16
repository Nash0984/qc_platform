# Rule-add ledger (no duplicate effort)
Check before authoring: coverage map by citation + title keyword search of config/rules/*.json; tools/addrules.py rejects duplicate ids.
Covered already (do NOT redo): expedited (snap.exp.*), app processing, ABAWD params, claims (273.18), change reporting (273.12), QC 275.23, cost share, tolerance FY2015-2026.
Added: G1 (6, ABAWD waiver/regain/good-faith/E&T age 60-64) -> snap-procedure.json; G2 (8, 273.11 self-employment/ineligible member/nonhousehold) -> snap.json.
Engine gaps: no division op (pro rata, averaging by n months, farm-loss offsets).
Uncovered: 273.4 detail, 273.7(b)/(c), 273.8 detail, 273.9(c)/(d) detail, 273.11(e)-(s), 273.13-.15, 273.17, 273.21, 275.x other, 274.
G3(2 income amounts)->snap.json; G4(7 2015 disqualifications)->snap-eligibility.json. TODO wiring: new member tests not yet in snap.elig.member.all_ok / hh.non_financial_ok.
G5(5 SUA/shelter options)->snap.json
G6(8 hearing/recert deadlines)->snap-procedure.json
G7(3 hearing window/restoration/MRRB)->snap-procedure.json
G8(5 QC sample size, 275.11(b))->snap-qc-procedure.json; formulas untested (pct ceil)

G9 (Part 275 deadlines, 8 rules) written to snap-qc-procedure.json. Skipped arbitration (dup of qc.arbitration_days). Section-level cites for 275.12/.23/.3 items. Next: 273.4, 273.8, 273.9(d), 273.10, 273.11(e)-(s).

G10 (273.9(d) deductions, 14 rules) written to snap.json. Wiring TODO: snap.ded.medical_member_eligible, homeless_eligible, dependent_care_relative_outside_household are not yet referenced by snap.l15/l17/l21. Next: 273.9(c) exclusions (child support exclusion (c)(17) etc.), 273.8, 273.10, 273.4, 273.11(e)-(s).

G11 (273.9(c) exclusions, 15 rules) written to snap.json. Wiring TODO: income exclusion tests (snap.income.*_excluded) are not referenced by the gross income computation. Remaining: 273.9(c)(1)(i)-(ii) PA/GA vendor detail, 273.9(a)-(b) income standards/definitions, 273.8, 273.10, 273.4, 273.11(e)-(s).

G12 (273.8 resources, 16 rules) written to snap-eligibility.json. Skipped vehicle counted-amount (dup of snap.elig.vehicle_countable). Wiring TODO: res.* tests not referenced by snap.elig.hh.resources_ok. Next: 273.10, 273.4, 273.11(e)-(s), 273.2 remainder, 273.21, 273.12 check, Part 274.

G13a (273.10 income/deduction/destitute, 18 rules) -> snap.json; G13b (3 rules) -> snap-procedure.json. Remaining in 273.10: (f) certification period detail, (g) notices, (h) discretionary. Engine gap: proration needs division. Next: 273.10(f)-(h), 273.4, 273.11(e)-(s), 273.2, 273.21, Part 274.

G14a (273.10(f)-(g) + 273.2 interview/verification/alien, 14 rules) -> snap-procedure.json; G14b qc.refusal.reapply_ineligibility_days -> snap-qc-procedure.json. Next: 273.4 citizenship detail, 273.11(e)-(s), 273.2(c)-(d),(g)-(k) remainder, 273.21 monthly reporting, 273.12 detail, Part 274 issuance, 273.1 household definition, 273.3 residency, 273.5 students, 273.6 SSN, 273.7 work reqs.

G15a (273.7 exemption + voluntary quit tests, 2) -> snap-eligibility.json; G15b (21 work/E&T/workfare params) -> snap-procedure.json. Wiring TODO: snap.work.member_exempt_from_work_requirements and snap.work.not_voluntary_quit_ineligible not in snap.elig.member.all_ok. Next: 273.4 citizenship detail, 273.5 students, 273.6 SSN, 273.3, 273.1, 273.11(e)-(s), 273.12 detail, 273.13, 273.20 SSI cash-out, 273.21, 273.22-.28, Part 274.

G16 (273.5 student params, 273.6 SSN params, 10 rules) -> snap-eligibility.json. Next: 273.4 (stored copy pre-OBBB; use FNA memos for current), 273.1 household, 273.3 residency, 273.11(e)-(s), 273.12 detail, 273.13, 273.20, 273.21 monthly reporting, 273.22-.28, Part 274.

G17 (273.1 household concept + 273.3 residency, 13 rules) -> snap-eligibility.json. Wiring TODO: institution, single-household tests. Next: 273.11(e)-(s) (specific disqualifications), 273.4 (use FNA memos + stored pre-OBBB reg), 273.12 detail, 273.13, 273.20, 273.21, 273.22-.28, Part 274.

DEDUP: removed snap.work.member_exempt_from_work_requirements and snap.work.not_voluntary_quit_ineligible (G15a) because snap.elig.member.work_exempt and snap.elig.member.work_requirements_ok already cover them (2015(d)). Lesson: search ids by prefix snap.elig.member.* before adding tests.
DEDUP: removed snap.elig.member.single_household_participation (G17) - duplicate of snap.elig.member.one_household_only.

G18 (273.11(k)-(s): drug felony, fleeing-felon test + days, comparable disqualification option, winnings threshold, felon dates, 10 rules) -> snap-eligibility.json. Next: 273.4 (check snap.elig.member.alien_status_ok first), 273.11(e)-(g) special households (DAA, GLA, shelters), 273.12 detail, 273.13, 273.20, 273.21, 273.22-.28 (transitional benefits), Part 274.

G19 (273.12 change reporting + simplified reporting detail, 18 rules) -> snap-procedure.json. Next: 273.13 (adverse notice), 273.14 remainder?, 273.15 remainder, 273.16 (IPV/disqualification hearings), 273.17 detail, 273.20 SSI cash-out, 273.21 monthly reporting, 273.22-.29, 273.4 citizenship, 273.11(e)-(g), Part 274.

G20a (273.16 penalties, 3 rules) -> snap-eligibility.json; G20b (273.16 IDH deadlines + 273.13 continuation, 12 rules) -> snap-procedure.json. Next: 273.21 monthly reporting/retro budgeting, 273.23 simplified application, 273.24 check, 273.25 simplified SNAP, 273.26-.29, 273.4, 273.11(e)-(g), 273.17 detail, 273.20, Part 274.

G21 (273.21 MRRB deadlines, 273.23 project limits, 273.27-.28 transitional, 10 rules) -> snap-procedure.json. Remaining: 273.4 citizenship, 273.11(e)-(g), 273.20 SSI cash-out, 273.14/.15 remainder, 273.24 detail check, 273.2 other (c)(d)(g)-(k)(j) catgorical, Part 274 (issuance), Part 272, Part 271 definitions, 273.2(i) expedited remainder.

G22 (273.4 sponsor deeming + pre-OBBB alien detail, 12 rules) -> snap-eligibility.json. Notes flag that stored 273.4 predates P.L. 119-21; alien_status_ok follows statute. Remaining: 273.11(e)-(g), 273.20, 273.14/.15 remainder, 273.2 rest, 273.24 detail, Part 274/272/271, 7 USC 2014-2036 statute sweep (non-covered sections e.g. 2016 issuance, 2020 retailers), QC 275 remaining: 275.12 review procedures, 275.14, 275.15-.19, 275.21 reporting contents, 275.3 federal re-review.
G23 (275.12(d)(2) variance exclusions + review rules, 14) -> snap-qc-procedure.json
G24 (275.13 negative cases + 275.14 forms, 5) -> snap-qc-procedure.json
G25 (275.3 federal monitoring + subsample formulas, 8) -> snap-qc-procedure.json. Remaining 275.3(d)(4) arbitration already covered earlier; next 275.4, 275.15-.19, 275.21, 275.23(d)-(e), 275.24
G26 (275.4 record retention, 2) -> snap-qc-procedure.json
G27 (275.21 reporting, 6) -> snap-qc-procedure.json. Remaining: 275.15-.19, 275.23(d)-(e), 275.24, then 273 remainder, Parts 271/272/274, statute sweep.
G28 (275.23(b)-(c) error-rate determination, 10) -> snap-qc-liability.json. Division op still missing for r=y'/u.
G29 (275.23(d)-(e) liability, 8) -> snap-qc-liability.json. Remaining QC: 275.23(f) good cause, 275.24 bonuses, 275.15-.19.
G30 (275.23(f) good cause, 10) -> snap-qc-liability.json. Next: 275.23(g)-(h) appeal results, 275.24 bonuses, 275.15-.19.
G31 (275.23(g)-(j) appeal results, investment, at-risk, interest, 8) -> snap-qc-liability.json. Next: 275.24 bonuses (check statute repeal), 275.15-.19.
G32 (275.24 high performance bonuses, 15) -> snap-qc-liability.json. Statutory authority 2036a not stored; verify still authorized. Next: 275.15-.19 corrective action, 275.5-.10 ME numerics, then 273 remainder.
G33 (275.16-.19 corrective action, 11; ME schedule dup dropped) -> snap-qc-procedure.json. Next: 275.5-.10 ME review numerics, then 273 remainder.
G34 (275.5-.9 ME reviews, 7) -> snap-qc-procedure.json. Part 275 core now covered except 275.10-.12 already done earlier, 275.1-.2 definitions. Next: 273 remainder (273.11(e)-(g), 273.20, 273.2 rest, 273.9(a)/(b)/(c)(1) PA/GA).
G35a (273.11(e)-(j) residents, shelters, prerelease, PA reduction, 7) -> snap-eligibility.json; G35b (residential center procedure, 4) -> snap-procedure.json. Next: 273.20 SSI cash-out, 273.2 remainder, 273.9(a)/(b)/(c)(1), 273.14/.15 remainder.
G36 (273.24 ABAWD gaps: work requirement, good cause, additional months, countable month, regain options, 10) -> snap-procedure.json. Next: 273.23 simplified app project rules, 273.20, 273.2 rest, 273.9(a)/(b)/(c)(1), 273.14/.15 remainder.
G37 (273.23 simplified application project, 6) -> snap-procedure.json
G38 (273.2 numerics: interviews, verification thresholds, processing, expedited cert, SSA, AR, 21) -> snap-procedure.json; pinpoints not confirmed, section-level cites
G39 (273.9(a)-(c)(1) income standards and definitions, 17) -> snap.json. snap.income.pa_vendor_excluded_types partly overlaps snap.income.hud_vendor_payment_excluded (housing authority leg only); kept as the aggregate. Next: 273.14/.15 remainder, 273.20, Part 274/272/271, statute sweep.
G40 (273.13(b) no-notice cases, 273.14 recert timing, 5) -> snap-procedure.json
G41 (273.14 delayed recert, E&T advice, 5) -> snap-procedure.json
G42 (273.15 hearing gaps, 7) -> snap-procedure.json; (k)/(l) pinpoints not confirmed
G43a (273.16 IPV gaps, 4) -> snap-eligibility.json; G43b (273.16/.17 gaps, 4) -> snap-procedure.json. Next: 273.18 claims detail scan, Part 274, 272, 271, statute sweep.
G44 (273.18 claims gaps, 7) -> snap-procedure.json. Part 273 numerics now broadly covered. Next: Part 274 (issuance), 272, 271, statute sweep.
G45 (Part 274 issuance/EBT, 20) -> snap-procedure.json; Part-level cites. Parts 271/272 not stored: need fetch + store before rules.
G46 (Part 272 admin/records/deadlines, 18) -> snap-procedure.json; Part 272 now stored (ecfr-7cfr-272, also 271, 277; eCFR 2026-03-23 via TinyFish). Only 272.1(f) pinpoints confirmed; rest Part-level. Next: Part 271 defs, 277.12 retention, statute sweep.
G47 (277.12 retention, 277 amend/audit retention, 271.2 fiscal year, 5) -> snap-procedure.json; new source ecfr-7cfr-277-12. Next: statute sweep 7 USC 2014-2036, engine additions.
