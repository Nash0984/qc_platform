// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Builds the menu sections from the pages the server lists for the signed-in user: one side-menu link per section, with the section's pages as its tabs.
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

/** The role's main tasks as /api/auth/me sends them. */
export interface MenuSetting {
  start: string;
  main: readonly string[];
}

export interface MenuEntry {
  key: string;
  to: string;
  label: string;
  badge?: number;
}

export interface MenuSection {
  /** The section name from the page registry. */
  name: string;
  /** Address the section link opens: its first tab. */
  to: string;
  /** The section's pages, in tab order: the role's main tasks, then the registry order. */
  items: MenuEntry[];
  badge?: number;
}

/** The section linked from the top bar. Every other section is a side-menu link. */
export const MESSAGES_SECTION = "Messages";

/** Badge counts by page key. */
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

/** The pages whose count also shows on the section link, because the section name alone says what is counted. */
const SECTION_BADGE_PAGES = new Set(["cases", "review", "notifications"]);

/** True when the route is the page `to`, or a page inside it. */
export const isActivePath = (to: string, route: string): boolean =>
  to === "/"
    ? route === "/"
    : route === to ||
      route.startsWith(to + "/") ||
      (to === "/cases" && route.startsWith("/case/"));

/**
 * The menu sections, in the order the server lists the pages.
 * Each page is in exactly one section. The pages named in `menu.main` come first in their section, in that order, so a section opens on the role's own main task.
 */
export function menuSections(input: {
  pages: readonly MenuPage[];
  menu?: MenuSetting | null;
  counts: Record<string, number>;
}): MenuSection[] {
  const main = input.menu?.main ?? [];
  const rank = (key: string) => {
    const at = main.indexOf(key);
    return at < 0 ? main.length : at;
  };
  const byName = new Map<string, MenuEntry[]>();
  for (const page of input.pages) {
    if (!page.group) continue;
    const items = byName.get(page.group) ?? [];
    byName.set(page.group, items);
    items.push({
      key: page.key,
      to: "/" + page.key,
      label: page.label,
      badge: badgeFor(page.key, input.counts),
    });
  }
  return [...byName].map(([name, entries]) => {
    const items = entries.toSorted((a, b) => rank(a.key) - rank(b.key));
    return {
      name,
      to: items[0].to,
      items,
      badge: items.find((i) => SECTION_BADGE_PAGES.has(i.key))?.badge,
    };
  });
}

/** The page that is, or contains, the route, and its section. */
export function activeEntry(
  sections: readonly MenuSection[],
  route: string,
): { section: MenuSection; entry: MenuEntry } | undefined {
  for (const section of sections) {
    const entry = section.items.find((e) => isActivePath(e.to, route));
    if (entry) return { section, entry };
  }
  return undefined;
}
