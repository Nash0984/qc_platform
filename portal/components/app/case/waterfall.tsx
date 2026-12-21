// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The waterfall chart that shows how the agency's authorized allotment and the reviewer's computed allotment differ, step by step, and the list of computation inputs it draws.
 * @module components/app/case/waterfall
 * @remarks
 * Data handled: Income and deduction amounts and the allotments computed from them; drawn on screen and not stored.
 * Access: none - drawing only; the case screen that shows it needs a case read permission.
 */
import { money } from "@/lib/api";
import { type Variance } from "@/components/app/case/case_data";

export const FIND = ["", "", "Overissuance", "Underissuance", "Ineligible"];
export const INPUTS: [string, string, "n" | "b"][] = [
  ["hh", "Household size", "n"],
  ["earned", "Gross earned income", "n"],
  ["unearned", "Gross unearned income", "n"],
  ["medical", "Medical expenses", "n"],
  ["depcare", "Dependent care", "n"],
  ["child", "Child support paid", "n"],
  ["rent", "Rent / mortgage", "n"],
  ["util", "Utilities", "n"],
  ["ed", "Elderly or disabled member", "b"],
  ["cat", "Categorically eligible", "b"],
  ["homeless", "Homeless", "b"],
  ["homelessActual", "Homeless household chose actual shelter costs", "b"],
];

/** A round step, in cents, for 4 axis lines that reach at least `top` cents: 1, 2, 2.5 or 5 times a power of ten, so no two lines show the same amount. */
function axisStep(top: number): number {
  const raw = Math.max(top, 1) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= raw) ?? 10) * p;
}

export function Waterfall({ V }: { V: Variance }) {
  const A = V.a.L,
    B = V.b.L;
  // With no gross income on either side there is nothing to deduct, so a sentence says so in place of an empty chart.
  if (Math.max(A[9], B[9]) <= 0)
    return (
      <p className="text-sm text-muted-foreground">
        Neither figure has any gross income for the sample month, so there is no
        income to deduct from. Net income is $0.
      </p>
    );
  const steps = (
    [
      ["Gross income", A[9], B[9], "t"],
      ["Earned deduction", A[11], B[11], "d"],
      ["Standard deduction", A[13], B[13], "d"],
      ["Medical", A[15], B[15], "d"],
      ["Dependent care", A[17], B[17], "d"],
      ["Child support", A[19], B[19], "d"],
      ["Homeless shelter", A[21], B[21], "d"],
      ["Shelter", A[29], B[29], "d"],
      ["Net income", A[30], B[30], "t"],
    ] as [string, number, number, string][]
  ).filter((s) => s[3] === "t" || s[1] || s[2]);
  const pos: [number, number][][] = [[], []];
  [A, B].forEach((L, si) => {
    let r = L[9];
    steps.forEach((s) => {
      const v = s[1 + si] as number;
      if (s[3] === "t") pos[si].push([0, v]);
      else {
        const to = Math.max(0, r - v);
        pos[si].push([to, r]);
        r = to;
      }
    });
  });
  const W = 720,
    H = 300,
    mL = 52,
    mR = 10,
    mT = 30,
    mB = 52,
    gw = (W - mL - mR) / steps.length,
    bw = Math.min(30, gw * 0.34);
  const step = axisStep(Math.max(A[9], B[9]) * 1.04);
  const mx = step * 4;
  const y = (v: number) => mT + (1 - v / mx) * (H - mT - mB);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      role="img"
      aria-label="Income waterfall from gross income to net income, agency figure and QC figure"
    >
      {[0, 1, 2, 3, 4].map((g) => {
        const v = step * g;
        return (
          <g key={g}>
            <line
              x1={mL}
              x2={W - mR}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--border)"
              strokeDasharray={g ? "2 3" : "0"}
            />
            <text
              x={mL - 6}
              y={y(v) + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--muted-foreground)"
            >
              {money(v)}
            </text>
          </g>
        );
      })}
      {steps.map((st, i) => {
        const gx = mL + gw * i,
          x1 = gx + gw / 2 - bw - 1.5,
          x2 = gx + gw / 2 + 1.5,
          d = st[2] - st[1];
        const w = st[0].split(" "),
          l1 =
            w.length > 1
              ? w.slice(0, Math.ceil(w.length / 2)).join(" ")
              : st[0],
          l2 = w.length > 1 ? w.slice(Math.ceil(w.length / 2)).join(" ") : "";
        return (
          <g key={st[0]}>
            {[0, 1].map((si) => {
              const [lo, hi] = pos[si][i];
              const top = y(hi),
                h = Math.max(1.5, y(lo) - top);
              const x = si ? x2 : x1;
              return (
                <g key={si}>
                  <rect
                    x={x}
                    y={top}
                    width={bw}
                    height={h}
                    rx={2}
                    fill={
                      si === 0
                        ? "var(--secondary)"
                        : st[3] === "t"
                          ? "var(--primary)"
                          : "var(--info)"
                    }
                    stroke={si === 0 ? "var(--muted-foreground)" : "none"}
                    strokeDasharray="3 2"
                  />
                  {si === 1 && (
                    <text
                      x={x + bw / 2}
                      y={top - 5}
                      textAnchor="middle"
                      fontSize={12}
                      fill="var(--foreground)"
                    >
                      {st[3] === "d" ? "−" : ""}
                      {money(st[2])}
                    </text>
                  )}
                </g>
              );
            })}
            {Math.abs(d) >= 100 && (
              <text
                x={gx + gw / 2}
                y={13}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={600}
                fill="var(--bad)"
              >
                {d > 0 ? "+" : "−"}
                {money(Math.abs(d))}
              </text>
            )}
            <text
              x={gx + gw / 2}
              y={H - mB + 18}
              textAnchor="middle"
              fontSize={12.5}
              fill="var(--muted-foreground)"
            >
              {l1}
            </text>
            {l2 && (
              <text
                x={gx + gw / 2}
                y={H - mB + 31}
                textAnchor="middle"
                fontSize={12.5}
                fill="var(--muted-foreground)"
              >
                {l2}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
