// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Small chip showing a rule's evidence tier with a tooltip explaining it.
 * @module pages/rules/TierChip
 * @remarks
 * Data handled: none
 * Access: none - presentation only.
 */
import { Chip } from "@/components/app/bits";
import { TIER } from "./ruleDisplay";

export const TierChip = ({ tier }: { tier: number }) => (
  <Chip tone={TIER[tier].tone}>
    <span title={TIER[tier].long}>{TIER[tier].short}</span>
  </Chip>
);
