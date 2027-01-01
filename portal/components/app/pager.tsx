// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Page-by-page navigation for long lists in U.S. Web Design System pagination markup, and a hook that slices a list into pages.
 * @module components/app/pager
 * @remarks
 * Data handled: none - shows page numbers only.
 * Access: none - presentation only.
 */
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/** Splits a list into pages of `size`. Goes back to page 1 whenever `reset` changes (for example when a filter changes). */
export function usePages<T>(rows: T[], size: number, reset: unknown) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  // Back to page 1 when `reset` changes, set during render (react.dev, "You Might Not Need an Effect", adjusting state when a prop changes).
  const [lastReset, setLastReset] = useState(reset);
  if (lastReset !== reset) {
    setLastReset(reset);
    setPage(1);
  }
  const p = Math.min(page, pages);
  return {
    page: p,
    pages,
    setPage,
    rows: rows.slice((p - 1) * size, p * size),
    from: rows.length ? (p - 1) * size + 1 : 0,
    to: Math.min(p * size, rows.length),
  };
}

/** Which page numbers to show: the first, the last, and the ones next to the current page. Null marks a gap. */
const slots = (page: number, pages: number): (number | null)[] => {
  const want = new Set(
    [1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages),
  );
  const list = [...want].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  list.forEach((n, i) => {
    if (i && n - list[i - 1] > 1) out.push(null);
    out.push(n);
  });
  return out;
};

const btn = "usa-pagination__button cursor-pointer bg-transparent";

/** USWDS pagination. `label` names the list for screen readers ("Rules pages"). Nothing shows when there is one page. */
export function Pager({
  page,
  pages,
  onPage,
  label,
}: {
  page: number;
  pages: number;
  onPage: (n: number) => void;
  label: string;
}) {
  if (pages <= 1) return null;
  const go = (n: number) => {
    onPage(n);
    window.scrollTo({ top: 0 });
  };
  return (
    <nav aria-label={label} className="usa-pagination">
      <ul className="usa-pagination__list">
        {page > 1 && (
          <li className="usa-pagination__item usa-pagination__arrow">
            <Button
              type="button"
              variant="plain"
              size="none"
              className="usa-pagination__link usa-pagination__previous-page cursor-pointer border-0 bg-transparent"
              onClick={() => go(page - 1)}
              aria-label="Previous page"
            >
              <span className="usa-pagination__link-text">Previous</span>
            </Button>
          </li>
        )}
        {slots(page, pages).map((n, i) =>
          n === null ? (
            <li
              key={`gap${i}`}
              className="usa-pagination__item usa-pagination__overflow"
              aria-label="Pages not shown"
            >
              <span>…</span>
            </li>
          ) : (
            <li
              key={n}
              className="usa-pagination__item usa-pagination__page-no"
            >
              <Button
                type="button"
                variant="plain"
                size="none"
                className={cn(btn, n === page && "usa-current")}
                aria-label={n === pages ? `Last page, page ${n}` : `Page ${n}`}
                aria-current={n === page ? "page" : undefined}
                onClick={() => go(n)}
              >
                {n}
              </Button>
            </li>
          ),
        )}
        {page < pages && (
          <li className="usa-pagination__item usa-pagination__arrow">
            <Button
              type="button"
              variant="plain"
              size="none"
              className="usa-pagination__link usa-pagination__next-page cursor-pointer border-0 bg-transparent"
              onClick={() => go(page + 1)}
              aria-label="Next page"
            >
              <span className="usa-pagination__link-text">Next</span>
            </Button>
          </li>
        )}
      </ul>
    </nav>
  );
}
