// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file The links between the pages of one menu section, shown above the page: a row of tabs on a wide screen, and one button that opens the list on a phone.
 * @module components/app/section_tabs
 * @remarks
 * Data handled: page names and open-item counts only; no case data.
 * Access: none - it shows the section it is given, which holds only pages the server listed for the signed-in user.
 */
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { MenuEntry, MenuSection } from "@/lib/menu_groups";

export function SectionTabs({
  section,
  current,
  route,
  go,
}: {
  section: MenuSection;
  current: MenuEntry;
  route: string;
  go: (to: string) => void;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  // One page needs no tabs.
  if (section.items.length < 2) return null;
  return (
    <nav
      aria-label={`${section.name} pages`}
      className="workspace-tabs px-4 sm:px-6 lg:px-8"
    >
      <Button
        type="button"
        variant="plain"
        size="none"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm font-bold lg:hidden"
      >
        <span>
          {section.name}: {current.label}
        </span>
        <ChevronDown
          aria-hidden="true"
          size={18}
          className={cn("shrink-0", open && "rotate-180")}
        />
      </Button>
      <ul
        id={listId}
        className={cn(
          "m-0 list-none flex-col p-0 pb-2 lg:flex lg:flex-row lg:flex-wrap lg:gap-x-6 lg:pb-0",
          open ? "flex" : "hidden",
        )}
      >
        {section.items.map((item) => (
          <li key={item.key}>
            <a
              href={"#" + item.to}
              onClick={(e) => {
                e.preventDefault();
                setOpen(false);
                go(item.to);
              }}
              // A page inside this one, such as a case, marks the tab as its parent.
              aria-current={
                item.key !== current.key
                  ? undefined
                  : route === item.to
                    ? "page"
                    : "true"
              }
              className="workspace-tab flex min-h-11 items-center gap-2 text-sm"
            >
              {item.label}
              {!!item.badge && (
                <span className="workspace-tab-count">{item.badge}</span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
