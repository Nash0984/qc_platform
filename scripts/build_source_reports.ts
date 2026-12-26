// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the reports made from the rule source files into the folder named on the command line. The container image runs it once, and the server reads the folder named in QCP_SOURCE_REPORTS.
 * @module scripts/build_source_reports
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: public policy source files, read from the repository. It opens no database.
 * Access: run by the Dockerfile, or by a developer from the repository root; needs write access to the folder and no credentials.
 */
import { writeSourceReports } from "../server/rules/source_reports.js";

const target = process.argv[2];
if (!target) {
  console.error(
    "Name the folder to write: npm run build:source-reports -- <folder>",
  );
  process.exit(1);
}
await writeSourceReports(target);
console.log(`Source reports written to ${target}`);
