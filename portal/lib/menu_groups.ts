// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the side menu from the pages the server lists for the signed-in user: the registry groups, or the role's main tasks first with every other page under "More".
 * @module lib/menu_groups
 * @see docs/ROLE_MODEL.md
 * @remarks
 * Data handled: page keys, labels and open-item counts only; no personal data.
 * Access: none - pure computation. It only orders and groups pages the server already allowed (/api/auth/me, `pages`). It adds no page, and a key in `menu.main` that is not in that list is ignored.
 */
export interface MenuPage {
  key: string;
  label: string;
  group?: string;
}

/** The role's short menu as /api/auth/me sends it. */
export interface MenuSetting {
  start: string;
  main: readonly string[];
}

export interface MenuEntry {
  key: string;
  to: string;
  label: string;
  /** The group the entry belongs to in the page registry, or "Owner workspace". The breadcrumb shows it. */
  group: string;
  badge?: number;
}

export interface MenuBlock {
  /** Heading of the block; null for the main tasks, which have none. */
  group: string | null;
  items: MenuEntry[];
  /** Only "More": the registry groups, as sub-headings. */
  subgroups?: {group: string; items: MenuEntry[]}[];
}

/** Title of the block that holds every page that is not a main task. */
export const MORE_GROUP = 'More';
/** Title of the block for software-owner pages. */
export const OWNER_GROUP = 'Owner workspace';

const OWNER_PAGES = new Set([
  'accounts',
  'audit',
  'access',
  'security-notices',
  'access-reviews',
  'emergency',
  'ops',
]);

/** Menu badge counts by page key. */
const badgeFor = (
  key: string,
  counts: Record<string, number>,
): number | undefined =>
  (
    ({
      cases: counts.open,
      review: counts.review,
      notifications: counts.unread,
      timeliness: counts.late,
    }) as Record<string, number | undefined>
  )[key];

/** True when the route is the page `to`, or a page inside it. */
export const isActivePath = (to: string, route: string): boolean =>
  to === '/'
    ? route === '/'
    : route === to ||
      route.startsWith(to + '/') ||
      (to === '/cases' && route.startsWith('/case/'));

/**
 * The menu: the pages the server says this user may open.
 * Without `menu` the pages are grouped as the server's page registry orders them.
 * With `menu`, Home and the pages named in `menu.main` come first with no heading, in that order; software-owner pages stay in "Owner workspace"; every other page goes into one block, "More", under its registry group.
 */
export function menuBlocks(input: {
  pages: readonly MenuPage[];
  menu?: MenuSetting | null;
  softwareOwner?: boolean;
  counts: Record<string, number>;
}): MenuBlock[] {
  const {pages, menu, counts} = input;
  const hasManual = pages.some(p => p.key === 'manual');
  const entries: {entry: MenuEntry; owner: boolean}[] = [];
  for (const p of pages) {
    if (!p.group) continue;
    // Keep legacy chat access without advertising a second policy product.
    if (p.key === 'chat' && hasManual) continue;
    const owner = input.softwareOwner === true && OWNER_PAGES.has(p.key);
    entries.push({
      owner,
      entry: {
        key: p.key,
        to: '/' + p.key,
        label:
          p.key === 'manual' || p.key === 'chat'
            ? 'Living policy manual'
            : p.label,
        group: owner ? OWNER_GROUP : p.group,
        badge: badgeFor(p.key, counts),
      },
    });
  }

  const add = (blocks: MenuBlock[], entry: MenuEntry) => {
    let b = blocks.find(x => x.group === entry.group);
    if (!b) blocks.push((b = {group: entry.group, items: []}));
    b.items.push(entry);
  };

  if (!menu) {
    const out: MenuBlock[] = [];
    for (const {entry} of entries) add(out, entry);
    return out;
  }

  const taken = new Set<string>();
  const main: MenuEntry[] = [];
  const home = entries.find(e => e.entry.key === '' && !e.owner);
  if (home) {
    main.push(home.entry);
    taken.add('');
  }
  for (const key of menu.main) {
    const found = entries.find(e => e.entry.key === key && !e.owner);
    if (!found || taken.has(key)) continue;
    taken.add(key);
    main.push(found.entry);
  }

  const owner: MenuBlock[] = [];
  const more: MenuBlock = {group: MORE_GROUP, items: [], subgroups: []};
  for (const {entry, owner: isOwnerPage} of entries) {
    if (isOwnerPage) add(owner, entry);
    else if (!taken.has(entry.key)) {
      let sub = more.subgroups!.find(s => s.group === entry.group);
      if (!sub) more.subgroups!.push((sub = {group: entry.group, items: []}));
      sub.items.push(entry);
    }
  }
  return [
    ...(main.length ? [{group: null, items: main}] : []),
    ...owner,
    ...(more.subgroups!.length ? [more] : []),
  ];
}

/** Every entry of a block, in the order the menu shows them. */
export const blockEntries = (block: MenuBlock): MenuEntry[] => [
  ...block.items,
  ...(block.subgroups ?? []).flatMap(s => s.items),
];

/** The first menu entry that is, or contains, the route, and the block that holds it. */
export function activeEntry(
  blocks: readonly MenuBlock[],
  route: string,
): {block: MenuBlock; entry: MenuEntry} | undefined {
  for (const block of blocks) {
    const entry = blockEntries(block).find(e => isActivePath(e.to, route));
    if (entry) return {block, entry};
  }
  return undefined;
}
