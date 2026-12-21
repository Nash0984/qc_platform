// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Home-page links to the screens the signed-in human may open, grouped by the server's page registry. For a role with a short menu the section is titled "More pages".
 * @module components/app/role_work_areas
 * @remarks
 * Data handled: role-authorized screen names and paths only; no case data.
 * Access: the page list comes from /api/auth/me and the server page registry. Service identities use APIs, not this browser navigation.
 */
import { ArrowRight } from "lucide-react";
import type { Me } from "@/lib/api";
import { roleWorkAreas } from "@/lib/role_work_areas";

export function RoleWorkAreas({
  kind,
  pages,
  shortMenu = false,
}: {
  kind?: string;
  pages?: Me["pages"];
  /** The role has a short menu: this list is its "More pages" section. */
  shortMenu?: boolean;
}) {
  const areas = roleWorkAreas(kind, pages);
  if (!areas.length) return null;

  return (
    <section aria-labelledby="role-work-areas-heading" className="mb-6">
      <h2 id="role-work-areas-heading" className="mb-1 text-xl font-bold">
        {shortMenu ? "More pages" : "Your work areas"}
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">
        {shortMenu
          ? "Every page you can open, by area. The side menu shows your main tasks first."
          : "These links match the pages available to your account. Your next step, when shown above, points to work that needs attention now."}
      </p>
      <nav aria-label="Available work areas">
        <ul className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
          {areas.map((area) => (
            <li key={area.group} className="min-w-0">
              <h3 className="m-0 text-base font-semibold">{area.group}</h3>
              <ul className="mt-2 divide-y divide-border border-y border-border">
                {area.pages.map((page) => (
                  <li key={page.key}>
                    <a
                      className="usa-link flex min-h-11 items-center gap-2 py-2 text-sm"
                      href={`#/${page.key}`}
                    >
                      <span className="min-w-0 flex-1">{page.label}</span>
                      <ArrowRight
                        aria-hidden="true"
                        className="shrink-0"
                        size={16}
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
