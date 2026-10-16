# Data objects: quality-control module

74 interfaces found in the supplied files. Fields and types are quoted from the code; which rules consume each object is only partly mapped (see the rule cards).

## administrativeChurnIndex.service.ts  (`artifacts/jawn-quality-control/source/ml/administrativeChurnIndex.service.ts`)

### AciSubscaleScores  (line 107)
| Field | Type | Optional |
| --- | --- | --- |
| historicalChurn | `number` | no |
| adminEventBurden | `number` | no |
| fplCliffProximity | `number` | no |
| outreachNonResponse | `number` | no |
| crossProgramIsolation | `number` | no |

### AdminChurnIndexResult  (line 115)
| Field | Type | Optional |
| --- | --- | --- |
| caseId | `string` | no |
| score | `number` | no |
| churnType | `ChurnTypeClassification` | no |
| subscales | `AciSubscaleScores` | no |
| topDrivers | `string[]` | no |
| eligibilityConfidence | `number / null` | no |
| percentOfFpl | `number / null` | no |
| modelVersion | `string` | no |

### SubscaleResult  (line 130)
| Field | Type | Optional |
| --- | --- | --- |
| score | `number` | no |
| drivers | `string[]` | no |

## analyticsSnapshot.service.ts  (`artifacts/jawn-quality-control/source/ml/analyticsSnapshot.service.ts`)

### CejstTract  (line 37)
| Field | Type | Optional |
| --- | --- | --- |
| geoid | `string` | no |
| stateTerritory | `string` | no |
| countyName | `string` | no |
| isDisadvantaged | `boolean` | no |
| thresholdCriteriaExceeded | `number` | no |

### BenefitDesertTract  (line 45)
| Field | Type | Optional |
| --- | --- | --- |
| geoid | `string` | no |
| stateTerritory | `string` | no |
| countyName | `string` | no |
| isDisadvantaged | `boolean` | no |
| activeCaseCount | `number` | no |
| snapPenetrationPct | `number` | no |
| belowMedianPenetration | `boolean` | no |
| isBenefitDesert | `boolean` | no |

### BenefitDesertReport  (line 56)
| Field | Type | Optional |
| --- | --- | --- |
| jurisdictionId | `string` | no |
| totalTracts | `number` | no |
| disadvantagedTracts | `number` | no |
| benefitDesertTracts | `number` | no |
| desertPct | `number` | no |
| tracts | `BenefitDesertTract[]` | no |
| generatedAt | `string` | no |

## churnPrediction.service.ts  (`artifacts/jawn-quality-control/source/ml/churnPrediction.service.ts`)

### BurdenAttribution  (line 77)
| Field | Type | Optional |
| --- | --- | --- |
| component | `string` | no |
| contribution | `number` | no |

### CaseBurdenFeatures  (line 87)
| Field | Type | Optional |
| --- | --- | --- |
| burdenScore | `number` | no |
| documentsRequired | `number` | no |
| contactsMade | `number` | no |
| eligibilityUncertaintyScore | `number` | no |
| documentInsufficiencyRate | `number` | no |

### ChurnPrediction  (line 103)
| Field | Type | Optional |
| --- | --- | --- |
| caseId | `string` | no |
| score | `number` | no |
| riskBand | `RiskBand` | no |
| topFactors | `string[]` | no |
| predictedAt | `string` | no |
| modelName | `string` | no |
| modelVersion | `string` | no |
| modelSource | `'db_trained' / 'hardcoded_priors'` | no |
| topBurdenAttribution | `BurdenAttribution[] / null` | yes |

### BatchChurnResult  (line 119)
| Field | Type | Optional |
| --- | --- | --- |
| caseId | `string` | no |
| score | `number` | no |
| riskBand | `RiskBand` | no |
| program | `string` | no |

### TrainedWeights  (line 187)
| Field | Type | Optional |
| --- | --- | --- |
| disenrollment | `DisenrollmentCoeffs` | no |
| recidivism | `RecidivismCoeffs` | no |

### MissedAppointmentEvent  (line 364)
| Field | Type | Optional |
| --- | --- | --- |
| date | `string` | no |
| eventType | `string` | no |
| source | `'case_events' / 'appointments'` | no |
| description | `string / null` | no |
| appointmentType | `string / null` | no |

### MissedAppointmentHistory  (line 372)
| Field | Type | Optional |
| --- | --- | --- |
| totalCount | `number` | no |
| isHighRisk | `boolean` | no |
| events | `MissedAppointmentEvent[]` | no |

## churnTracking.service.ts  (`artifacts/jawn-quality-control/source/ml/churnTracking.service.ts`)

### ChurnContext  (line 42)
| Field | Type | Optional |
| --- | --- | --- |
| state | `string` | yes |
| tenantId | `number` | yes |

### ChurnMetrics  (line 47)
| Field | Type | Optional |
| --- | --- | --- |
| totalHouseholds | `number` | no |
| activeHouseholds | `number` | no |
| churnedHouseholds | `number` | no |
| churnRate | `number` | no |
| baselineRate | `number` | no |
| aboveBaseline | `boolean` | no |
| projectedChurn | `number` | no |
| atRiskHouseholds | `number` | no |
| state | `string` | no |
| tenantId | `number` | yes |

### SurgeCapacity  (line 60)
| Field | Type | Optional |
| --- | --- | --- |
| program | `string` | no |
| baseCapacity | `number` | no |
| currentLoad | `number` | no |
| surgeCapacity | `number` | no |
| utilizationPercent | `number` | no |
| surgeTriggered | `boolean` | no |
| estimatedEndDate | `Date / null` | no |
| state | `string` | no |
| tenantId | `number` | yes |

### PeerLearningMetric  (line 72)
| Field | Type | Optional |
| --- | --- | --- |
| jurisdictionCode | `string` | no |
| churnRate | `number` | no |
| retentionRate | `number` | no |
| interventionEffectiveness | `number` | no |
| bestPractices | `string[]` | no |
| rank | `number` | no |

### EntityMatch  (line 81)
| Field | Type | Optional |
| --- | --- | --- |
| householdId | `number` | no |
| matchConfidence | `number` | no |
| matchedRecords | `number` | no |
| crossProgramMatches | `string[]` | no |
| tenantId | `number` | yes |

### ChurnConfig  (line 89)
| Field | Type | Optional |
| --- | --- | --- |
| baselineRate | `number` | no |
| highRiskThreshold | `number` | no |
| criticalRiskThreshold | `number` | no |
| baseCapacity | `number` | no |
| surgeMultiplier | `number` | no |

### ResolvedChurnContext  (line 97)
| Field | Type | Optional |
| --- | --- | --- |
| state | `string` | no |
| tenantId | `number` | yes |

## deriveErrorDirection.ts  (`artifacts/jawn-quality-control/source/ml/deriveErrorDirection.ts`)

### AttributionEntry  (line 19)
| Field | Type | Optional |
| --- | --- | --- |
| affectsOverissuance | `boolean` | no |
| affectsUnderissuance | `boolean` | no |
| probability | `number` | yes |

## driftDetection.service.ts  (`artifacts/jawn-quality-control/source/ml/driftDetection.service.ts`)

### ModelHealthRow  (line 67)
| Field | Type | Optional |
| --- | --- | --- |
| modelName | `string` | no |
| alertThreshold | `number` | no |
| modelCardRef | `string` | no |
| sampleCount | `number` | no |
| rollingAccuracy | `number / null` | no |
| status | `ModelHealthStatus` | no |
| metricProvenance | `'prior' / 'empirical'` | no |
| matchedOutcomeCount | `number` | no |

### ModelHealthResult  (line 91)
| Field | Type | Optional |
| --- | --- | --- |
| models | `ModelHealthRow[]` | no |
| checkedAt | `string` | no |
| lookbackDays | `number` | no |

### OutcomeStarvationModel  (line 222)
| Field | Type | Optional |
| --- | --- | --- |
| modelName | `string` | no |
| predictionCount | `number` | no |
| matchedOutcomeCount | `number` | no |

### OutcomeStarvationCheckResult  (line 228)
| Field | Type | Optional |
| --- | --- | --- |
| starvingModels | `OutcomeStarvationModel[]` | no |
| totalChecked | `number` | no |
| starvationThresholdPredictions | `number` | no |
| starvationThresholdOutcomes | `number` | no |
| checkedAt | `string` | no |

### ModelAccuracyAlert  (line 413)
| Field | Type | Optional |
| --- | --- | --- |
| modelName | `string` | no |
| alertThreshold | `number` | no |
| rollingAccuracy | `number` | no |
| accuracyStatus | `ModelAccuracyAlertStatus` | no |
| sampleCount | `number` | no |

### FeatureDriftRow  (line 558)
| Field | Type | Optional |
| --- | --- | --- |
| feature | `string` | no |
| model | `string` | yes |
| currentMean | `number / null` | no |
| currentStddev | `number / null` | no |
| baselineMean | `number / null` | no |
| baselineStddev | `number / null` | no |
| meanShiftSigma | `number / null` | no |
| varianceRatio | `number / null` | no |
| sampleCountCurrent | `number` | no |
| sampleCountBaseline | `number` | no |
| status | `FeatureDriftStatus` | no |
| rationale | `string` | no |

### FeatureDistributionDriftResult  (line 573)
| Field | Type | Optional |
| --- | --- | --- |
| features | `FeatureDriftRow[]` | no |
| checkedAt | `string` | no |
| currentWindowDays | `number` | no |
| baselineWindowDays | `number` | no |
| hasAlert | `boolean` | no |
| hasWarning | `boolean` | no |

### FeatureStats  (line 739)
| Field | Type | Optional |
| --- | --- | --- |
| mean | `number / null` | no |
| stddev | `number / null` | no |
| count | `number` | no |

### FeatureDriftHistoryPoint  (line 1140)
| Field | Type | Optional |
| --- | --- | --- |
| date | `string` | no |
| meanShiftSigma | `number / null` | no |
| sampleCount | `number` | no |

### FeatureDriftHistoryItem  (line 1146)
| Field | Type | Optional |
| --- | --- | --- |
| feature | `string` | no |
| model | `string` | yes |
| history | `FeatureDriftHistoryPoint[]` | no |

### FeatureDriftTrendHistoryResult  (line 1152)
| Field | Type | Optional |
| --- | --- | --- |
| features | `FeatureDriftHistoryItem[]` | no |
| historyDays | `number` | no |
| baselineWindowDays | `number` | no |
| generatedAt | `string` | no |

### QcAccuracyRow  (line 2268)
| Field | Type | Optional |
| --- | --- | --- |
| programCode | `'SNAP' / 'TANF' / 'MEDICAID' / 'VITA'` | no |
| predictionType | `string` | no |
| sampleCount | `number` | no |
| avgAccuracy | `number / null` | no |
| lookbackDays | `number` | no |

### QcAccuracyReport  (line 2276)
| Field | Type | Optional |
| --- | --- | --- |
| rows | `QcAccuracyRow[]` | no |
| reportedAt | `string` | no |
| lookbackDays | `number` | no |

### FeaturePsiResult  (line 2368)
| Field | Type | Optional |
| --- | --- | --- |
| feature | `string` | no |
| psi | `number / null` | no |
| status | `PsiDriftStatus` | no |
| baselineSampleCount | `number` | no |
| currentSampleCount | `number` | no |

### ModelPsiDriftResult  (line 2376)
| Field | Type | Optional |
| --- | --- | --- |
| modelId | `string` | no |
| label | `string` | no |
| overallPsi | `number / null` | no |
| overallStatus | `PsiDriftStatus` | no |
| features | `FeaturePsiResult[]` | no |
| checkedAt | `string` | no |
| currentWindowDays | `number` | no |
| baselineWindowDays | `number` | no |
| hasSignificantDrift | `boolean` | no |

### AllModelsPsiDriftResult  (line 2388)
| Field | Type | Optional |
| --- | --- | --- |
| models | `ModelPsiDriftResult[]` | no |
| checkedAt | `string` | no |
| hasAnySignificantDrift | `boolean` | no |
| modelsWithDrift | `string[]` | no |

## fairnessAnalysis.service.ts  (`artifacts/jawn-quality-control/source/ml/fairnessAnalysis.service.ts`)

### GroupMetrics  (line 49)
| Field | Type | Optional |
| --- | --- | --- |
| groupLabel | `string` | no |
| count | `number` | no |
| highRiskRate | `number` | no |
| mediumRiskRate | `number` | no |
| lowRiskRate | `number` | no |
| truePositiveRate | `number / null` | no |
| falsePositiveRate | `number / null` | no |
| falseNegativeRate | `number / null` | no |
| outcomeSampleSize | `number` | no |

### StratumResult  (line 61)
| Field | Type | Optional |
| --- | --- | --- |
| stratumVariable | `string` | no |
| stratumDescription | `string` | no |
| groups | `GroupMetrics[]` | no |
| disparateImpactRatio | `number / null` | no |
| maxHighRiskRateGap | `number` | no |
| hasSignificantDisparity | `boolean` | no |
| significanceNote | `string` | no |

### ParityMetrics  (line 71)
| Field | Type | Optional |
| --- | --- | --- |
| demographicParity | `{ maxGap: number; disparateImpactRatio: number / null; belowFourFifthsRule: boolean; domin` | no |
| equalizedOdds | `{ maxFNRGap: number / null; maxFPRGap: number / null; hasOutcomeData: boolean; outcomeCove` | no |

### StatisticalTest  (line 86)
| Field | Type | Optional |
| --- | --- | --- |
| stratumVariable | `string` | no |
| referenceGroup | `string` | no |
| comparisonGroup | `string` | no |
| zScore | `number` | no |
| significant | `boolean` | no |
| pValueApprox | `string` | no |
| interpretation | `string` | no |

### FairnessReport  (line 96)
| Field | Type | Optional |
| --- | --- | --- |
| id | `string` | no |
| modelName | `string` | no |
| predictionType | `string` | no |
| periodStart | `Date` | no |
| periodEnd | `Date` | no |
| sampleSize | `number` | no |
| outcomeSampleSize | `number` | no |
| strata | `StratumResult[]` | no |
| parityMetrics | `ParityMetrics` | no |
| statisticalTests | `StatisticalTest[]` | no |
| overallRiskLevel | `'low' / 'moderate' / 'high' / 'insufficient_data'` | no |
| dataQualityNote | `string` | no |
| generatedAt | `Date` | no |

### StratumConfig  (line 147)
| Field | Type | Optional |
| --- | --- | --- |
| variable | `string` | no |
| description | `string` | no |
| getGroup | `(r: RawPredictionRow) => string` | no |

### FairnessAnalysisOptions  (line 628)
| Field | Type | Optional |
| --- | --- | --- |
| predictionType | `FairnessPredictionType / 'all'` | yes |
| lookbackDays | `number` | yes |
| generatedBy | `string` | yes |
| tenantId | `string / null` | yes |
| modelVersion | `string` | yes |

### RawPredictionRow  (line 677)
| Field | Type | Optional |
| --- | --- | --- |
| entity_id | `string` | no |
| risk_band | `string` | no |
| score | `string / number` | no |
| program | `string / null` | no |
| household_instability | `string / number / null` | no |
| has_children | `string / number / null` | no |
| income_below_limit | `string / number / null` | no |
| actual_occurred | `string / boolean / null` | no |
| prediction_accuracy | `string / number / null` | no |
| county_code | `string / null` | no |
| state_code | `string / null` | no |

### SnapErrorFairnessResult  (line 1507)
| Field | Type | Optional |
| --- | --- | --- |
| periodStart | `Date` | no |
| periodEnd | `Date` | no |
| sampleSize | `number` | no |
| fipsStratum | `StratumResult` | no |
| jurisdictionStratum | `StratumResult` | no |
| householdSizeStratum | `StratumResult` | no |
| programStratum | `StratumResult` | no |
| fourFifthsRuleViolation | `boolean / null` | no |
| worstDisparateImpactRatio | `number / null` | no |
| overallRiskLevel | `'low' / 'moderate' / 'high' / 'insufficient_data'` | no |
| dominantDisparityAxis | `string` | no |
| dataQualityNote | `string` | no |
| generatedAt | `Date` | no |

### RawSnapErrorRow  (line 1533)
| Field | Type | Optional |
| --- | --- | --- |
| entity_id | `string` | no |
| error_risk_band | `string / null` | no |
| county_fips | `string / null` | no |
| state_code | `string / null` | no |
| household_size | `string / number / null` | no |
| program | `string / null` | no |
| composite_probability | `string / number / null` | no |
| actual_outcome | `string / null` | no |

## featureEngineering.service.ts  (`artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts`)

### CaseFeatureVector  (line 29)
| Field | Type | Optional |
| --- | --- | --- |
| caseId | `string` | no |
| programType | `string` | no |
| householdSize | `number` | no |
| incomeFplRatio | `number` | no |
| hasElderly | `boolean` | no |
| hasDisabled | `boolean` | no |
| hasChildren | `boolean` | no |
| county | `string / null` | no |
| daysSinceSubmission | `number` | no |
| priorDenialsCount | `number` | no |
| timesRenewed | `number` | no |
| benefitVariancePct | `number` | no |
| eligibilityWorkerCaseload | `number` | no |
| eligibilityWorkerErrorRate | `number` | no |
| monthOfYear | `number` | no |
| fiscalQuarter | `number` | no |
| daysToCertExpiry | `number / null` | no |
| abawdMonthsUsed | `number` | no |
| priorFns310Flags | `string[]` | no |
| qcReviewCount | `number` | no |
| riskScore | `number` | no |
| status | `string` | no |
| shelterToIncomeRatio | `number` | no |
| evidenceActivationLatencyDays | `number` | no |
| missedAppointmentsCount | `number` | no |
| dependentAgingCliff | `boolean` | no |
| eligibilityWorkerShelterErrorRate | `number` | no |
| incomeChangesLast60Days | `number` | no |
| addressChangesLast90Days | `number` | no |
| householdInstabilityScore | `number` | no |
| aptViolationFlag | `boolean` | no |
| eligibilityWorkerWagesErrorRate | `number` | no |
| eligibilityWorkerHhCompErrorRate | `number` | no |
| daysSinceLastMbr | `number` | no |
| isHighFrictionJurisdiction | `boolean` | no |
| hasLotteryOrGamblingIncome | `boolean` | no |
| isHomelessShelterWithDeduction | `boolean` | no |
| reportOverdueDays | `number / null` | no |
| recipientDisqualified | `boolean` | no |
| hasUndeclaredRealProperty | `boolean` | no |
| hasSelfEmploymentIncome | `boolean` | no |
| hasUnearnedIncome | `boolean` | no |
| identityVerificationPending | `boolean` | no |
| citizenshipDocsPending | `boolean` | no |
| ssnNotOnFile | `boolean` | no |

### FeatureEngineeringResult  (line 209)
| Field | Type | Optional |
| --- | --- | --- |
| processed | `number` | no |
| snapshots | `number` | no |
| aggregations | `number` | no |
| errors | `number` | no |

### CountRow  (line 219)
| Field | Type | Optional |
| --- | --- | --- |
| cnt | `number` | no |

### LoadRow  (line 222)
| Field | Type | Optional |
| --- | --- | --- |
| load | `number` | no |

### ErrsRow  (line 225)
| Field | Type | Optional |
| --- | --- | --- |
| errs | `number` | no |

### CaseIdRow  (line 228)
| Field | Type | Optional |
| --- | --- | --- |
| id | `number` | no |
| tenant_id | `string / null` | no |

### ProgramAggregateRow  (line 232)
| Field | Type | Optional |
| --- | --- | --- |
| tenant_id | `string / null` | no |
| program | `string / null` | no |
| total_cases | `number` | no |
| approved | `number` | no |
| denied | `number` | no |
| pending | `number` | no |
| in_qc | `number` | no |
| avg_processing_days | `string / number / null` | no |

### ProgramFeatureMap  (line 2956)
| Field | Type | Optional |
| --- | --- | --- |
| caseId | `string` | no |
| programType | `string` | no |
| householdSize | `number` | no |
| earnedIncomeCents | `number` | no |
| unearnedIncomeCents | `number` | no |
| totalGrossIncomeCents | `number` | no |
| fplPercent | `number` | no |
| hasShelterDocs | `boolean` | no |
| shelterCostCents | `number / null` | no |
| hasAlienMembers | `boolean` | no |
| hasStudentMembers | `boolean` | no |
| hasABAWDMembers | `boolean` | no |
| abawdMonthsUsed | `number` | no |
| resourcesTotalCents | `number` | no |
| ssnVerified | `boolean` | no |
| residencyVerified | `boolean` | no |
| workRegistered | `boolean` | no |
| hasElderlyOrDisabled | `boolean` | no |
| hasChildren | `boolean` | no |
| workActivityHoursWeekly | `number / null` | no |
| workActivityType | `string / null` | no |
| countableMonthsUsed | `number / null` | no |
| maxCountableMonths | `number` | no |
| categoricalEligibilityBasis | `string / null` | no |
| magiIncomeCents | `number / null` | no |
| magiDeductionsApplied | `boolean` | no |
| immigrationStatusVerified | `boolean` | no |
| renewalDueDays | `number / null` | no |
| exParteAttempted | `boolean` | no |
| continuousEligibilityMonths | `number / null` | no |
| incomeVariancePct | `number` | no |
| incomeChangesLast60Days | `number` | no |
| benefitAmountCents | `number` | no |
| jurisdictionCode | `string` | no |
| eitcAmountCents | `number` | no |
| dependentCount | `number` | no |
| hasVehicleResource | `boolean` | no |
| hasRecentResourceTransfer | `boolean` | no |
| isTransitionalBenefit | `boolean` | no |
| elements | `Array<{ code: string; probability: number; description: string; citation: string; fieldNam` | no |

### SnapQcPolicyControlThresholds  (line 3072)
| Field | Type | Optional |
| --- | --- | --- |
| resourceLimitCents | `number` | no |
| grossIncomeLimitCents | `number` | no |
| stdDeductionCents | `number` | no |
| netIncomeLimitCents | `number` | no |

### TanfQcPolicyControlThresholds  (line 3435)
| Field | Type | Optional |
| --- | --- | --- |
| stateMaxCents | `number / null` | no |

### MedicaidQcPolicyControlThresholds  (line 3566)
| Field | Type | Optional |
| --- | --- | --- |
| incomeLimitCents | `number` | no |

## historicalCaseIngestion.service.ts  (`artifacts/jawn-quality-control/source/ml/historicalCaseIngestion.service.ts`)

### NormalizedRecord  (line 52)
| Field | Type | Optional |
| --- | --- | --- |
| externalCaseId | `string` | no |
| programCode | `string` | no |
| incomeCents | `number` | no |
| householdSize | `number` | no |
| benefitAmountCents | `number` | no |
| qcOutcome | `'confirmed_error' / 'no_error'` | yes |
| errorAmountCents | `number` | yes |
| errorElements | `string[]` | yes |
| raw | `Record<string, unknown>` | no |

### IngestionPreview  (line 65)
| Field | Type | Optional |
| --- | --- | --- |
| totalRows | `number` | no |
| labeled | `number` | no |
| unlabeled | `number` | no |
| unmappedColumns | `string[]` | no |
| sampleRows | `NormalizedRecord[]` | no |
| programs | `Record<string, number>` | no |

### IngestCsvOptions  (line 74)
| Field | Type | Optional |
| --- | --- | --- |
| programCode | `string` | yes |
| dryRun | `boolean` | yes |
| bootstrapWeights | `boolean` | yes |
| uploadType | `'case_records' / 'qc_report'` | yes |

### IngestionResult  (line 84)
| Field | Type | Optional |
| --- | --- | --- |
| rowsProcessed | `number` | no |
| rowsInserted | `number` | no |
| rowsLabeled | `number` | no |
| calibrationResults | `Array<{ programCode: string; calibrated: boolean; reason?: string; }>` | yes |
| preview | `IngestionPreview` | yes |

### ElementResult  (line 338)
| Field | Type | Optional |
| --- | --- | --- |
| code | `string` | no |
| probability | `number` | no |
| description | `string` | no |
| citation | `string` | no |

## medicaidErrorPrediction.service.ts  (`artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts`)

### MedicaidErrorPredictionResult  (line 72)
| Field | Type | Optional |
| --- | --- | --- |
| predictedErrorAmountCents | `number` | no |
| errorRiskBand | `'low' / 'medium' / 'high'` | no |
| errorDirection | `ErrorDirection` | no |
| compositeErrorProbability | `number` | no |
| confidence | `number` | no |
| topPredictors | `Array<{ feature: string; contribution: string }>` | no |
| fnsElementAttribution | `Array<{ code: string; probability: number; description: string; citation: string; riskWeig` | no |
| z3Confirmation | `boolean / null` | no |
| programCode | `'MEDICAID'` | no |
| modelVersion | `string` | no |
| citedResearch | `string` | no |
| modelConfidence | `number / null` | no |
| isColdStart | `boolean` | no |
| sampleCount | `number` | no |
| z3FallbackUsed | `boolean / null` | no |

## medicaidPermElements.ts  (`artifacts/jawn-quality-control/source/ml/medicaidPermElements.ts`)

### MedicaidPermElementSpec  (line 19)
| Field | Type | Optional |
| --- | --- | --- |
| code | `string` | no |
| name | `string` | no |
| citation | `string` | no |
| displayOrder | `number` | no |
| affectsOverissuance | `boolean` | no |
| affectsUnderissuance | `boolean` | no |

## monitoredModels.config.ts  (`artifacts/jawn-quality-control/source/ml/monitoredModels.config.ts`)

### MonitoredModel  (line 26)
| Field | Type | Optional |
| --- | --- | --- |
| modelName | `string` | no |
| alertThreshold | `number` | no |
| modelCardRef | `string` | no |
| metricProvenance | `MetricProvenance` | no |

## proactiveProfiling.service.ts  (`artifacts/jawn-quality-control/source/ml/proactiveProfiling.service.ts`)

### EitcScreenInput  (line 64)
| Field | Type | Optional |
| --- | --- | --- |
| earnedIncomeCents | `number` | no |
| dependents | `number` | no |
| filingStatus | `'single' / 'married_joint'` | no |
| selfEmploymentIncomeCents | `number` | no |
| hasVariableIncome | `boolean` | no |

### EitcScreenResult  (line 72)
| Field | Type | Optional |
| --- | --- | --- |
| estimatedAnnualCreditCents | `number` | no |
| hasComplexityFlag | `boolean` | no |

### ProfilingBatchResult  (line 199)
| Field | Type | Optional |
| --- | --- | --- |
| batchId | `string` | no |
| batchRunAt | `string` | no |
| tenantId | `string` | no |
| casesEvaluated | `number` | no |
| opportunitiesCreated | `number` | no |
| notificationsSent | `number` | no |
| churnHighRiskFlagged | `number` | no |
| outreachSent | `number` | no |
| estimatedBenefitDollarsUnlocked | `number` | no |
| responsesReceived | `number` | no |
| z3CrossProgramOpportunitiesCreated | `number` | no |
| errors | `string[]` | no |

## qcWeightCalibration.service.ts  (`artifacts/jawn-quality-control/source/ml/qcWeightCalibration.service.ts`)

### ProgramCalibrationMeta  (line 29)
| Field | Type | Optional |
| --- | --- | --- |
| programCode | `string` | no |
| predictionType | `string` | no |
| elementCodes | `string[]` | no |
| defaultWeights | `Record<string, number>` | no |
| defaultThreshold | `number` | no |

### CalibrationResult  (line 135)
| Field | Type | Optional |
| --- | --- | --- |
| programCode | `string` | no |
| nLabeled | `number` | no |
| calibrated | `boolean` | no |
| reason | `string` | yes |
| calibratedWeights | `Record<string, number>` | yes |

### CalibrationQueryResult  (line 153)
| Field | Type | Optional |
| --- | --- | --- |
| rows | `CalibrationRow[]` | no |

## snapQcTrees.ts  (`artifacts/jawn-quality-control/source/ml/snapQcTrees.ts`)

### SnapQcTreeResult  (line 34)
| Field | Type | Optional |
| --- | --- | --- |
| meanErrorDollars | `number` | no |
| leafN | `number` | no |
| leafPath | `string[]` | no |
| jurisdictionCode | `string` | no |
| modelPeriod | `'FY2017-2023'` | no |

## vitaErrorPrediction.service.ts  (`artifacts/jawn-quality-control/source/ml/vitaErrorPrediction.service.ts`)

### VitaErrorPredictionResult  (line 63)
| Field | Type | Optional |
| --- | --- | --- |
| predictedErrorAmountCents | `number` | no |
| errorRiskBand | `'low' / 'medium' / 'high'` | no |
| errorDirection | `ErrorDirection` | no |
| compositeErrorProbability | `number` | no |
| confidence | `number` | no |
| topPredictors | `Array<{ feature: string; contribution: string }>` | no |
| fnsElementAttribution | `Array<{ code: string; probability: number; description: string; citation: string; riskWeig` | no |
| z3Confirmation | `null` | no |
| programCode | `'VITA'` | no |
| modelVersion | `string` | no |
| citedResearch | `string` | no |
| modelConfidence | `number / null` | no |
| isColdStart | `boolean` | no |
| sampleCount | `number` | no |
| z3FallbackUsed | `null` | no |

