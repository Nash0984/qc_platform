// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Groups the server-authorized human page list for the home-page wayfinder.
 * @module lib/role_work_areas
 * @remarks
 * Data handled: page keys and labels only; no personal data.
 * Access: none - pure computation. The server has already filtered the page list by permission; service identities use API access and receive no browser work areas.
 */
export interface AvailablePage {
  key: string;
  label: string;
  group?: string;
}

export interface RoleWorkArea {
  group: string;
  pages: {key: string; label: string}[];
}

/** Retain the server's permission-filtered page order and avoid advertising a second manual/chat destination. */
export function roleWorkAreas(
  kind: string | undefined,
  pages: readonly AvailablePage[] = [],
): RoleWorkArea[] {
  if (kind !== 'human') return [];

  const hasManual = pages.some(page => page.key === 'manual');
  const groups = new Map<string, RoleWorkArea>();
  for (const page of pages) {
    if (!page.group || (page.key === 'chat' && hasManual)) continue;
    const area = groups.get(page.group) ?? {group: page.group, pages: []};
    groups.set(page.group, area);
    if (!page.key) continue;
    area.pages.push({
      key: page.key,
      label: page.key === 'manual' ? 'Living policy manual' : page.label,
    });
  }
  return [...groups.values()].filter(area => area.pages.length > 0);
}
