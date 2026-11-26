// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Explicitly provisions the agency-specific database metadata required by the application.
 * @module configure_agency
 * @remarks
 * Data handled: database-login agency mapping, deployment marker, and workflow stage positions only; no users, cases, policy rules, or other business records.
 * Access: trusted operator using the database migration login.
 */
import type {AgencyConfig} from './config.js';
import type {Db} from './db/client.js';
import {configureMigrationAgency} from './db/agency.js';
import {configureDeploymentMarker} from './domain/ops.js';
import {configureWorkflowMarks} from './domain/stages.js';

/** Apply only explicit operational configuration, atomically and idempotently. */
export async function configureAgencyDatabase(
  db: Db,
  cfg: AgencyConfig,
): Promise<void> {
  await db.transaction(async tx => {
    await configureMigrationAgency(tx, cfg.agencyId);
    await configureWorkflowMarks(tx, cfg);
    await configureDeploymentMarker(tx, cfg);
  });
}
