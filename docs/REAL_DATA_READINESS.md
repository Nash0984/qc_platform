# Real-data readiness: not approved

Assessment date: 2026-11-10. Keep the preview on synthetic records only.
All 16 flagged figures were checked against cited primary sources and recorded
in their rule records. No benefit values or database records were changed. The
agency-approved scanner has not yet been configured or tested.

## Benefit-figure source checks

The 16 numeric parameters below are active on 2026-11-10 in the
checked-in rule files. This is a file-based inventory, not a query of an
external database. Values in cents are shown as dollars for readability.

<!-- prettier-ignore -->
| Jurisdiction | Rule ID | Recorded value | Source-check result |
| --- | --- | --- | --- |
| US | `qc.sample.caseload_change_tolerance_pct` | 20% | Matches 7 CFR 275.11(b)(3). |
| US | `qc.sample.draws_per_year` | 12 | Matches monthly selection of approximately one-twelfth under 7 CFR 275.11(c), subject to the FNS-approved plan exception. |
| US | `qc.sample.plan_initial_or_major_change_days` | 60 days | Matches 7 CFR 272.2(e)(4)(ii). |
| US | `qc.sample.plan_minor_change_days` | 30 days | Matches 7 CFR 272.2(e)(4)(ii). |
| US | `snap.param.tfp_18_plus` | $3,887 | Matches the FY 2027 COLA maximum-allotment table, 18+ row, 48 states and DC column, effective 2026-10-01 through 2027-09-30. |
| MD | `snap.state.md.abawd_exempt_age_min` | 65 years | AT 26-09 says individuals aged 65 or older are not considered ABAWD; effective 2025-11-01. |
| KS | `snap.state.ks.sample.active_minimum_annual` | 1,020 | Matches FY 2025 plan, printed page 6; applicability after that fiscal year remains unconfirmed. |
| KS | `snap.state.ks.sample.negative_minimum_annual` | 680 | Matches FY 2025 plan, printed page 6; applicability after that fiscal year remains unconfirmed. |
| KS | `snap.state.ks.sample.review_completion_days` | 115 days | Matches FY 2025 plan, printed page 2; completion means released by the QC Manager in SNAP-QCS. Current applicability remains unconfirmed. |
| KS | `snap.state.ks.sample.frame_retention_months` | 36 months | Matches three years in the FY 2025 plan, printed page 2; page 5 says the three years begin after fiscal closure. Current applicability requires confirmation. |
| KS | `snap.state.ks.sample.frame_report_days` | 10 days | Matches FY 2025 plan, printed page 5: within 10 days of sample selection. Current applicability remains unconfirmed. |
| AZ | `snap.state.hcsua.hh1_3` | $335 | Matches Arizona DES Nutrition Assistance FAQ; effective 2026-10-01. Applies to SUA household sizes 1–3. |
| AZ | `snap.state.hcsua.hh4plus` | $454 | Matches Arizona DES Nutrition Assistance FAQ; effective 2026-10-01. Applies to SUA household sizes 4+. |
| AZ | `snap.state.sua.hh1_3` | $154 | Matches Arizona DES Nutrition Assistance FAQ; effective 2026-10-01. Applies to LUA household sizes 1–3. |
| AZ | `snap.state.sua.hh4plus` | $208 | Matches Arizona DES Nutrition Assistance FAQ; effective 2026-10-01. Applies to LUA household sizes 4+. |
| AZ | `snap.state.phone_allowance` | $46 | Matches Arizona DES Nutrition Assistance FAQ; effective 2026-10-01. |

Sources fetched on the assessment date:

- [7 CFR 275.11](https://www.ecfr.gov/current/title-7/part-275/section-275.11):
  numeric sampling provisions matched; the seeded historical effective dates
  have not been established by this current-text check.
- [7 CFR 272.2](https://www.ecfr.gov/current/title-7/part-272/section-272.2):
  60-day and 30-day submission periods matched; historical effective dates
  remain to be confirmed.
- [FY 2027 COLA](https://www.fna.usda.gov/snap/allotment/cola):
  maximum monthly allotment matched.
- [Maryland AT 26-09](https://dhs.maryland.gov/documents/FIA/Action%20Transmittals-AT%20-%20Information%20Memo-IM/AT-IM2026/26-09%20AT%20H.R.%201%202025%20Modifications%20to%20SNAP%20Work%20Requirements%20for%20ABAWD%20combined%20new.pdf):
  policy table and effective date matched in extracted publication text.
- [Kansas FY 2025 sampling plan](https://www.dcf.ks.gov/services/ees/Documents/Reports/Food%20Assistance%20FY%202025%20State%20Plan/FY25%20KS%204%20QC%20Sample%20Plan.pdf):
  all five numbers matched in extracted publication text, but neither a current
  plan nor its FNS approval was established.
- Arizona DES's earlier [utility allowance publication](https://DBMEFAAPolicy.azdes.gov/FAA6/Utility_Allowance_Current_Amount.html)
  returned only manual navigation in the page fetch, so the current rule
  citations now use the official FAQ below instead.
- [Arizona DES Nutrition Assistance FAQ](https://des.az.gov/services/basic-needs/food-assistance/nutrition-assistance-na/nutrition-assistance-frequently-asked):
  its official page lists the five amounts and effective date directly. The
  household bands and telephone-only condition also match the rule scope.

All 16 recorded amounts match primary-source text. The source checks and date
are recorded on each rule. This confirms the cited figures, not every rule's
current applicability: in particular, Kansas's figures cite an FY 2025 plan,
and no later plan or its FNS approval was found.

## Upload scanner

The owner preview is a synthetic-only development copy. The Replit **Start
application** workflow runs
`nix shell github:NixOS/nixpkgs/nixos-26.05#clamav github:NixOS/nixpkgs/nixos-26.05#openssl --command bash scripts/replit_owner.sh start`.
That starts the Nix-provided ClamAV 1.4.6 engine, refreshes signatures, and
exposes the local daemon only through a loopback TLS proxy. Before the app
starts, startup verifies the engine version and trusted TLS, then runs a
service-level integration check with a throwaway embedded database and
synthetic records. It stores a clean synthetic PDF through `DocumentService`,
downloads it to verify the stored bytes, then confirms that EICAR is rejected
and neither its document record nor file version is stored. The check clears
external database URLs so it cannot write to the preview's application
database. If the local scanner tools are unavailable, the preview may still
start without a scanner; document uploads remain fail-closed. Do not put
household records, medical records, or other personal data in the preview.

Production requires a configured `tls://` scanner and an allowed outbound host;
it refuses to start without them. The TLS client validates certificates using
Node's trust configuration. Before real-data use, production must use an
agency-managed scanner endpoint and approved certificate authority. Do not
disable certificate validation or send documents to a public scanning API.

A local ClamAV 1.4.6 TLS check runs at preview startup: it accepts clean
synthetic content and detects `Eicar-Test-Signature`; the integration test also
checks storage behavior through the application service. This local scanner
does not count as agency approval. An agency-managed scanner remains mandatory
before production or real-data use.

Verification command, run with external database URLs unset:

```sh
node --import tsx --test test/virus_scan.test.ts
```

The protocol tests cover clean and EICAR responses, missing, unavailable, and
hanging scanners, chunked uploads, incomplete replies, rejection of untrusted
TLS certificates, SNI handling, refusal to store infected or unscanned uploads,
and production configuration requirements. The preview verification runs
automatically from `scripts/start-preview-with-clamav.sh` after the local TLS
scanner is ready and before the app starts. Rerun equivalent checks against
the agency endpoint before production use.

## Required before real-data use

1. Obtain confirmation that the Kansas rules apply for the intended review
   period, including FNS plan approval and the retention start point.
2. Before production use, update the scanner engine to a vendor-recommended
   supported version, then deploy ClamAV inside the agency-controlled boundary
   with an agency-managed certificate. Configure `documents.virusScan` and
   `outboundHosts` in the intended agency configuration.
3. Against that production endpoint, verify trusted TLS, clean-file acceptance,
   EICAR rejection without storage, and failure without storage when the scanner
   cannot be reached. Retain the agency approval and test evidence.
4. Keep this preview synthetic-only; meeting the above checks does not
   authorize loading real records into the preview.
