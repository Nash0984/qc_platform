// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import {DomainError} from './errors.js';

export const validateText = (s: unknown, min: number, msg: string) => {
  const t = String(s ?? '')
    .trim()
    .slice(0, 2000);
  if (t.length < min) throw new DomainError('reason_required', msg, 400);
  return t;
};
