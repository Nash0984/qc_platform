// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Resolves retained pre-navigation routes before the application selects a screen.
 * @module lib/route_aliases
 * @remarks Data handled: public route strings only.
 * Access: pure mapping; it makes no authorization decision.
 */
export const MOVED_ROUTES = {
  transmit: 'transmittal',
  unit: 'unit-workload',
  insights: 'results',
  actions: 'corrective-actions',
  rate: 'payment-error-rate',
  how: 'how-it-works',
  users: 'accounts',
} as const;

/** Resolve a route path while retaining any nested path beneath its old segment. */
export function canonicalRoutePath(path: string): string {
  const segment = path.split('/').find(Boolean);
  if (!segment || !Object.hasOwn(MOVED_ROUTES, segment)) return path;
  return `/${MOVED_ROUTES[segment as keyof typeof MOVED_ROUTES]}${path.slice(segment.length + 1)}`;
}
