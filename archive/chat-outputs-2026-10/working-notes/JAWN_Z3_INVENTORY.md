# JAWN Z3 file inventory (listed 2026-10-11; R=read full, L=listed only)
## jawn-iee/source/engine/z3  (main solver area)
R PolicyVerificationPort.ts, z3SolverAdapter.ts, z3ParserBranches.ts, z3WorkerPool.service.ts, ruleExtraction.service.ts, generateSmtLib.ts(upload), z3SkipCounter.ts(earlier)
L z3Solver.service.ts (>100KB, unreadable via connector), amiMicrosimulation, chipRules, embeddings, jurisdictionCodeEq, lifelineRules, nslpRules, policyAssistant, policyManualQuery, section8Rules, summerEbtRules, wicParameters.loader, wicRules
L engine/z3/benefitCalculation/{benefitCalculationTypes, jawnBenefitCalculationEngine.service}
L engine/z3/jurisdictionRules/ 35 state files (al ar az ca chi co ct de fl ga ia ks ky la ma md mn mo ms nc ne nj nv ny nyc oh ok or pa sc tn tx wa wi wv) + INDEX.md
## jawn-iee/source/engine/hybrid  (gateway)
R glassBoxEnforcer, auditTrail, hitlReview, symbolicLayer, aiOrchestrator, caseAssertion (earlier)
L neuroSymbolicGateway.service, explanationClauseParser, violationTrace, unverifiedDeterminations, rosettaStone, normalizationRegistry, programAdapterMap, multiProgramAdapterConformance, rulesEngine, eligibilityDetermination, eligibilityEngine.service, digitalTwin
L hybridGateway/{groundedResponse,index,neuralLayer,proactiveReEvaluation,types}; eligibilityEngine/{autoEvaluate,derivedAssertions,facade,facadeRegistry,ievsConsistency}
## jawn-iee/source/engine/policy  (rule authority)
L governedRules/: ~100 files. state variants (ga-wa-co-nj-de-ma-nc-tn-az-<st>-{snap,snap-variant-2,tanf,tanf-variant-2,chip}.rules.ts x10 states), liheap-ccdf-<st>-{ccdf,ccdf-variant-2,liheap}.rules.ts (~40), state-energy-<st>-{liheap,medicaid,snap,tanf}.rules.ts (~21), nslpRules, section8Rules, wicRules, ruleTypes, 3 index.ts. -> MULTIPLES + "variant-2" duplicates (which is live? unknown)
L policy/rules/ccdfRulesEngine.service; policy/rulesEngines/ (listed as rules/rulesEngines)
L policy/schema/z3SkipEvents.schema, policy.schema (formal_rules, case_assertions), rules.schema, coverageGapReports.schema
L policy/ontologies/*, policy/governedRules/{formalRules.service, ruleChangeLog.service, provisionMappings.service, snapQualityControlRules.service}  [engine/validation has aive only]
## quality-control
R jawn_qc kernel/QcPolicyControlZ3, z3WorkerPool, routes/crossCheck, integrations/jawnApiRacZ3Contract
L jawn-iee/source/quality-control/{prediction,hitl,review,cap,alerts,schema}; jawn_qc/source/schema/qcMainApp.schema
## scripts / tests / governance
L scripts/source/check-rac-coverage.ts; (root scripts/ ci config workbook); check-axiom-coverage.ts and backfill-z3-smt.ts referenced but not located yet
L api/routes: adminZ3ProofExport, adminZ3CacheSweep, adminSkipDecisions, complianceAssessment (z3 proof evidence)
L governance/ jawn-capability-catalog.json etc; lib/domain-contracts (racZ3 contract schemas)
NEXT: read engine/z3/INDEX-like docs: engine/policy/INDEX.md, governedRules/INDEX.md, engine/z3 jurisdictionRules/INDEX.md, then z3 stateRules sample (md.rules.ts, pa.rules.ts), formalRules.service, lib/domain-contracts racZ3.

## AXIOM FILES (listed 2026-10-11; listed-only, not read)
Canonical authoring: artifacts/jawn-iee/source/api/db/authority/sources/axiomData/ (ADR-066), 48 files + INDEX.md:
 al ar az ca ca-ny-pa-wa chi chi-supplemental co cross-enrollment ct de fed federal-baseline fl ga(type StateAxiomSeed) high-gap-candidates ia in ks ky la ma md md-pa md-programs mn mo ms mt-id-wy-nd-sd-vt-nh-me-ak-hi-ri nc ne nj nv ny nyc oh ok or pa pa-programs phl sc tn tx tx-fl-oh-il wa wi wv  (.rules.ts)
 NOTE: INDEX.md table lists only ~30; many files (variants, multi-state bundles, high-gap) are undocumented there.
Other authority sources: authority/sources/{seedAllStatePrograms,seedProgramParameters,seedZ3FormalRules}.ts, citationData/ (ada, chi-programs, jurisdiction-profiles), snap/ and decision-automation/ (empty).
Seed layer api/db/seeds/: seedZ3Axioms, seedAllAxioms, seedFedZ3Axioms, seedChiZ3Axioms, seedNyZ3Axioms, seedNycZ3Axioms, seedHighGapAxioms, seedCaTxFlOhPaZ3Axioms, seedCtIaKsMsNeNvOkZ3Axioms, seedMnWiOrWvKyMoLaScAlArZ3Axioms, seedCategoricalRules, seedFederalBenefitParams, seedFY2026FederalParams, seedMdSnapParams, seedQcPolicyParameters, seedQcStateRiskCoefficients, seedStateSnapOptions, snapPolicyRegistry, seedPolicyVariables (+ ~100 other non-axiom seeds).
Other: jawn-iee/scripts/provision-database-authority.ts; lib/db/source/schema/index.ts (formal_rules/rac_rules tables not yet read); NEW artifact artifacts/jawn-quality-control/ (kernel/QcPolicyControlZ3.ts, PolicyControlDb.ts, z3WorkerPool.ts, engine/fns310PolicyRules.service.ts, qc-capability.manifest.json, qcPer.schema.ts, mlPlatform.schema.ts, migrations/, authorization/, SECURITY_ROUTE_INVENTORY.md).
CORRECTION: axiomData INDEX says runtime does NOT scan axiomData and does NOT use formal_rules as authority; approved Z3 representations are published into representation-neutral rac_rules projection.
Other artifacts not yet searched for axioms: architecture-review, benefits-mobile, benefits-portal, canvas, policy-reference, vita-efile(+diy); docs/, research/, outputs/, attached_assets/.
