#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
#
# @file Verifies isolated QC training, governance, scoring, monitoring and both forecasts, then runs real-session browser journeys serially.
# @module scripts/test_predictive_workflows
# @remarks Data handled: fabricated reviews in disposable test databases only. Never targets a workspace or hosted database.
# Access: developer command; removes ambient database connections in child processes only.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run typecheck
pnpm --dir portal exec tsc -b --pretty false
env -u DATABASE_URL -u DATABASE_URL_DIRECT -u TEST_DATABASE_URL -u TEST_DATABASE_URL_DIRECT \
  node --import tsx --test --test-concurrency=1 \
  test/predictive_workflows.test.ts test/predictive_forecasts.test.ts \
  test/second_look_training.test.ts test/second_look_elements.test.ts \
  test/second_look_train.test.ts test/second_look_capacity.test.ts \
  test/public_qc_reference.test.ts test/public_qc_hypotheses.test.ts \
  test/second_look_routes.test.ts test/second_look_learned_end_to_end.test.ts \
  test/labelled_cases.verify.test.ts test/pre_approval.test.ts \
  test/model_monitoring.test.ts test/model_drift.test.ts \
  test/conformal_calibration.test.ts test/qc_calibration_digest.test.ts \
  test/ml_modules.test.ts \
  test/review_intake_forecast.test.ts
npm run --silent ml:test
# Browser and embedded-database suites intentionally run one after the other.
bash scripts/browser_tests.sh \
  test/predictive_workflows_ui.browser.ts test/second_look_training_ui.browser.ts \
  test/review_intake_forecast_ui.browser.ts
