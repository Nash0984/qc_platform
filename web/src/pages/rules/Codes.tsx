// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Searchable lists of the element, nature and cause codes a reviewer picks from.
 * @module pages/rules/Codes
 * @see FNS-380-1 items 12-14
 * @remarks
 * Data handled: none - reference code lists.
 * Access: none - open to any signed-in user.
 */
import { useMemo, useState } from "react";
import { S } from "@/lib/api";
import { Empty, Panel } from "@/components/app/bits";
import { Input } from "@/components/ui/input";

/** The code lists a reviewer picks from (elements, nature, cause). */
export function Codes({ kind }: { kind: "el" | "na" | "ca" }) {
  const [q, setQ] = useState("");
  const R = S.ref;
  const m = (t: unknown) => String(t).toLowerCase().includes(q.toLowerCase());
  const rows = useMemo<string[][]>(() => {
    if (kind === "el")
      return R.ELEMS.flatMap((g: any) =>
        g[1].map((e: any) => [String(e[0]), e[1], g[0]]),
      ).filter(([c, t, g]: string[]) => m(c) || m(t) || m(g));
    return Object.entries<string>(kind === "na" ? R.NAT : R.CAUSE)
      .filter(([c, t]) => m(c) || m(t))
      .map(([c, t]) => [c, t, ""]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, q]);
  return (
    <Panel>
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search codes"
        aria-label="Search codes"
        className="mb-3 max-w-md"
      />
      {rows.length === 0 ? (
        <Empty>No codes match what you typed. Try fewer letters.</Empty>
      ) : (
        <ul className="divide-y">
          {rows.map(([c, t, g]) => (
            <li key={c} className="flex gap-3 py-2 text-sm">
              <span className="mono w-12 shrink-0 text-muted-foreground">
                {c}
              </span>
              <span className="flex-1">{t}</span>
              {g && <span className="text-xs text-muted-foreground">{g}</span>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
