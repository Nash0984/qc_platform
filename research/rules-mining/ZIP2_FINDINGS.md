# Second upload (bb5f3a5a-source.zip), 2026-10-10
Extracted to ../jawn-reference/legacy/jawn2/ (1,931 files; 381 identical to the first upload, 89 same name but different, 1,461 new). Nothing edited in place.

## Done
- seedStateSnapOptions.ts: 57 rows parsed (50 states, DC, NYC, 5 territories). Staged as draft tier-2 rules in research/rules-staging/ (4 rules each: SUA, heating/cooling SUA, phone allowance, BBCE gross percent). 228 rules. FY2026 only; FY2027 SUA (effective 2026-10-01) is absent.
- federalBenefitTables.ts is now readable. Its FY2026 federal values (allotments, deductions, $744 cap, $35 medical, $24 minimum, $3,000/$4,500 resources) match our tier-0 table.

## Conflicts found
- federalBenefitTables.ts JURISDICTION_SNAP_CONFIGS (92 entries of 'jurisdictionCode') and seedStateSnapOptions.ts disagree for 33 of 33 states on SUA, heating/cooling, phone or BBCE (first ones in the list printed in the session). Seed says it replaces the table (ADR-010).
- Seed SUA values for non-MD states come from an aggregator website (snapscreener.com), not from state memos. Tier 2.
- Territories: Puerto Rico does not run SNAP (NAP block grant); its row needs a source or removal.

## Not yet mined (SNAP-relevant, by size)
seedImproperPaymentRates, seedPolicyVariables, snapPolicyRegistry, seedManualSections, seedFY2026FederalParams, seedFederalBenefitParams, seedMdSnapParams, seedQcPolicyParameters, state-rules JSON (*_SNAP_RULES.json), axiomData/*.rules.ts, cases/determinations/{workRequirement,claimEstablishment,changeReport}, cfrCitationConstants, regulatory.ts, snapBenefitConfig (89 files differ from first upload).
