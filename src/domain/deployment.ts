// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lists the decisions a State has not yet made for this deployment (state code, identity provider, holidays, and so on), read from the tenant configuration. Used to show what still blocks go-live.
 * @module domain/deployment
 * @remarks
 * Data handled: none - reads configuration only; no personal data.
 * Access: none - pure computation.
 */
import type { TenantConfig } from '../config.js';

export interface OpenDecision { key: string; label: string; why: string; blocksGoLive: boolean }

/** What a State must still decide before this deployment can go live, read from the configuration itself, so the list cannot go stale.
 *  A value that is a demonstration placeholder counts as undecided. */
export function openDecisions(cfg: TenantConfig): OpenDecision[] {
  const out: OpenDecision[] = [];
  const add = (key: string, label: string, why: string, blocksGoLive = true) => out.push({ key, label, why, blocksGoLive });
  if (!cfg.brand.stateCode && !cfg.brand.federalOnly) add('state_code', 'State code', 'Without it every State rule is ignored.');
  if (!cfg.auth.oidc.providers.length && !cfg.auth.saml.providers.length) add('identity_provider', 'Identity provider', 'No single sign-on is set up, so people can only use built-in accounts.');
  if (!cfg.breakGlass) add('break_glass', 'Emergency administrator', 'No local break-glass account and time limit is set.');
  if (!cfg.workflow.returnedReopensAt) add('returned_reopens_at', 'Where a Regional Office return reopens a case', 'The engine refuses a return until the State chooses a stage.');
  if (cfg.documents?.retentionDays === undefined) add('retention', 'Record retention period', 'With none set, no document is ever scheduled for disposal.', false);
  if (!cfg.workflow.stateHolidays.length) add('holidays', 'State holidays', 'Deadlines count every weekday as a working day until holidays are listed.');
  if (cfg.notifications?.provider === 'console') add('notification_provider', 'Notification provider', 'The console provider only records messages; nothing is sent.');
  if (cfg.letters && /demo/i.test(cfg.letters.returnAddress)) add('return_address', 'Return address on letters', 'The address is a demonstration value.');
  if (cfg.environment !== 'production') add('environment', 'Production environment', `This deployment is marked "${cfg.environment}".`, false);
  return out;
}
