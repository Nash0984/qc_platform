// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Holds case-search text only while the signed-in app remains in memory.
 * @module lib/case_search_memory
 * @remarks Search text is not written to browser storage, URLs, or history entries.
 * Data handled: each signed-in user's case-search text, held only in memory.
 * Access: the caller supplies the signed-in user id; this module grants no case access.
 */
const queriesByUser = new Map<string, string>();

export function caseSearchFor(userId: string | undefined): string {
  return userId ? (queriesByUser.get(userId) ?? '') : '';
}

export function rememberCaseSearch(
  userId: string | undefined,
  query: string,
): void {
  if (!userId) return;
  if (query) queriesByUser.set(userId, query);
  else queriesByUser.delete(userId);
}

export function clearCaseSearchMemory(): void {
  queriesByUser.clear();
}
