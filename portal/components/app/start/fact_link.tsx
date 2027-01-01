// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file One short fact on a start page: a label, a value and a note. The whole box opens the page with the details.
 * @module components/app/start/fact_link
 * @remarks
 * Data handled: the counts and rates it is given; no personal data.
 * Access: none - show it only for a page the person may open.
 */
import type { ReactNode } from "react";

export function FactLink({
  label,
  to,
  note,
  children,
}: {
  label: string;
  /** Address of the page with the details. */
  to: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <li className="min-w-0">
      <a
        href={"#" + to}
        className="workspace-fact block h-full rounded-lg border border-border bg-card p-4 text-foreground no-underline hover:border-primary"
      >
        <span className="block text-sm font-bold text-primary underline underline-offset-4">
          {label}
        </span>
        {children && (
          <span className="mt-2 block text-xl font-bold wrap-break-word">
            {children}
          </span>
        )}
        {note && (
          <span className="mt-1 block text-sm text-muted-foreground">
            {note}
          </span>
        )}
      </a>
    </li>
  );
}
