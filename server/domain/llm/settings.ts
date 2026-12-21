// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shared agency-level switch for all LLM-backed product services.
 * @module domain/llm/settings
 * @remarks
 * Data handled: agency id and an on/off setting only; no prompts or case data.
 * Access: callers must authorize before invoking an LLM; absent an explicit
 * off switch, assistance is enabled, but no provider call occurs unless a
 * provider is configured with credentials and an approved outbound host.
 */
import type { Db } from "../../db/client.js";
import { one } from "../../db/client.js";

export const LLM_ASSISTANCE_SWITCH = "llm_assistance";

/** Every LLM-backed feature reads the same audited agency setting. */
export async function llmAssistanceEnabled(
  db: Db,
  agencyId: string,
): Promise<boolean> {
  const row = await one<{ enabled: boolean }>(
    db,
    "SELECT enabled FROM feature_switches WHERE agency_id=$1 AND key=$2",
    [agencyId, LLM_ASSISTANCE_SWITCH],
  );
  return row?.enabled ?? true;
}
