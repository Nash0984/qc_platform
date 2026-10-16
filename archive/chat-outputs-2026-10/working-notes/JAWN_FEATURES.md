# JAWN feature candidates (LISTED ONLY, not yet read; verify before copying)
## jawn_qc (artifacts/jawn-quality-control/source)
- Console pages: Accuracy Report, API Keys, Churn, CMS Connections, CAP, CrossCheck (Z3), Drift, Fairness, Forecast, ModelGovernance, Overview, PredictConsole, ProactiveSweep, QcRules, RegressionTrees, Results, SnapErrorRates, SnapPolicyReview, StatutoryReports, Submit
- Routes: admin, apiDocs, cap, crossCheck, health, predict, qc, reports, rulesAsCode, trustBadges
- Services: auditLog, correctiveActionPlan, ingestion, modelGovernance.schemas, normalization, outcomeLabeler(x2), perDashboard, qcAccuracyReport, qcAlertDispatcher, qcModelConfig, qcReportSerializer, qcStatisticalReport, riskScorer, roleProgramAccess, validation
- Kernel: PolicyControlDb, QcPolicyControlZ3, z3WorkerPool, piiRedactPaths, executionContext, logger
- Adapters (CMS): CsvBatch, GenericRest, JawnNative, adapterRegistry
- Integrations: authorizedCaseProjection, jawnApiCaseContract, jawnApiRacZ3Contract (+node test)
- Security: apiKey, humanSession. Schema: qcCap, qcMainApp, qcThresholds. Data: programImproperPayments, snapNationalHistory. observations/programs/. docs/api-key-scopes-migration.md
- ML: snapQcTrees, snapQcFeatureVector, driftDetection, fairnessAnalysis, forecasting, churn(Prediction/Retraining/Tracking), proactiveProfiling, qcWeightCalibration, modelIdentityRegistry, snapPolicySchedule, historicalCaseIngestion, administrativeChurnIndex, aciInsertFailureMonitor, deriveErrorDirection, 12 program error-prediction services
- Tests: parity outcomes/fixtures (qc-contract-smoke-v1)
## Main api: adminZ3ProofExport, axiom-review, adminSkipDecisions, digitalTwin, caseloadTwin, benefitsPlanning(cliff), lapseRisk, transparency(model cards), intakeCopilot, aive, mailroom, exParteRenewal, fairHearing, desk aids, gamification, legalOntology
