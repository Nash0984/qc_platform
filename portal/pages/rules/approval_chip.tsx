// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Small chip naming who approved a rule, or saying that nobody is named.
 * @module pages/rules/approval_chip
 * @remarks
 * Data handled: none
 * Access: none - presentation only.
 */
import { Chip } from "@/components/app/bits";
import { approval } from "./rule_display";

export const ApprovalChip = ({ approver }: { approver?: string | null }) => {
  const a = approval(approver);
  return (
    <Chip tone={a.tone}>
      <span title={a.long}>{a.label}</span>
    </Chip>
  );
};
