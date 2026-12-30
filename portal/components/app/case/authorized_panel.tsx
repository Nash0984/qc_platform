// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The panels for the allotment the agency authorized and the second comparison, where the reviewer enters the amounts and sees the difference.
 * @module components/app/case/authorized_panel
 * @remarks
 * Data handled: Income, deduction and allotment amounts for a case; not stored in the browser.
 * Access: Editing needs case:work:assigned and being the assigned reviewer; the server enforces this.
 */
import { money } from "@/lib/api";
import { Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TERMS } from "@/lib/terms";
import {
  type CaseData,
  type Variance,
  field,
} from "@/components/app/case/case_data";
import { INPUTS } from "@/components/app/case/waterfall";

/** The allotment the agency authorized for the sample month: what both comparisons are measured against (7 CFR 275.10(a); Handbook 310 s.231). */
export function AuthorizedPanel({
  data,
  V,
  editable,
  patch,
}: {
  data: CaseData;
  V: Variance | null;
  editable: boolean;
  patch: (p: object) => void;
}) {
  const a = data.authorized;
  const save = (cents: number, restoredCents: number) => {
    if (
      !Number.isFinite(cents) ||
      cents < 0 ||
      !Number.isFinite(restoredCents) ||
      restoredCents < 0
    )
      return;
    patch({ authorized: { cents, restoredCents, source: "reviewer" } });
  };
  return (
    <Panel title={`${TERMS.stateFigure}: the allotment the agency authorized`}>
      <p className="text-sm text-muted-foreground">
        Enter the full amount the agency authorized for the sample month, from
        the issuance record. Use the amount before any recoupment or claim
        payment. If part of it is restored or back benefits, enter that part
        too. QC leaves it out.
      </p>
      {editable ? (
        <div className="mt-3 flex flex-wrap gap-4">
          <div className="grid gap-1 text-sm">
            <Label htmlFor="authorized-amount">Amount authorized ($)</Label>
            <Input
              id="authorized-amount"
              key={`a:${a?.cents ?? ""}`}
              type="number"
              min={0}
              step={1}
              className="w-36 text-right"
              defaultValue={a ? a.cents / 100 : ""}
              onBlur={(e) => {
                if (e.target.value === "") return;
                const c = Math.round(+e.target.value * 100);
                if (c !== a?.cents) save(c, a?.restoredCents ?? 0);
              }}
            />
          </div>
          <div className="grid gap-1 text-sm">
            <Label htmlFor="authorized-restored">
              Restored or back benefits in it ($)
            </Label>
            <Input
              id="authorized-restored"
              key={`r:${a?.restoredCents ?? ""}`}
              type="number"
              min={0}
              step={1}
              className="w-36 text-right"
              defaultValue={a ? a.restoredCents / 100 : 0}
              disabled={!a}
              onBlur={(e) => {
                if (!a) return;
                const r = Math.round(+e.target.value * 100);
                if (r !== a.restoredCents) save(a.cents, r);
              }}
            />
          </div>
        </div>
      ) : null}
      <p className="mt-2 text-sm">
        {a
          ? `Amount QC reviews: ${money(a.cents - a.restoredCents)}${a.restoredCents ? ` (${money(a.cents)} less ${money(a.restoredCents)} restored)` : ""}. Recorded at ${a.source === "intake" ? "case intake" : "review"}.`
          : "Not recorded yet. The review cannot go past the determination step without it."}
      </p>
      {V?.authorizedCents !== null &&
      V?.authorizedCents !== undefined &&
      V.a.allot !== V.authorizedCents ? (
        <p className="mt-1 text-sm">
          The worker's own figures give {money(V.a.allot)}, but the agency
          authorized {money(V.authorizedCents)}. Check for a computation error.
        </p>
      ) : null}
    </Panel>
  );
}

/** Comparison II: the reviewer's verified budget-month figures, needed only when Comparison I is over the threshold (Handbook 310 s.621.4, s.622). */
export function ComparisonTwoPanel({
  data,
  V,
  editable,
  patch,
}: {
  data: CaseData;
  V: Variance | null;
  editable: boolean;
  patch: (p: object) => void;
}) {
  if (
    !V ||
    (V.comparisonII !== "required" &&
      V.comparisonII !== "done" &&
      V.comparisonII !== "ineligible_unresolved" &&
      !data.cmp2)
  )
    return null;
  const c2 = data.cmp2 ?? null;
  return (
    <Panel
      title="Comparison II: budget month figures"
      className="overflow-x-auto"
    >
      <p className="text-sm text-muted-foreground">
        The QC figure is more than the threshold away from the agency figure.
        Enter the verified budget month figures, leaving out the differences
        policy tells you to exclude. The smaller of the two errors is used.
      </p>
      {!c2 ? (
        editable ? (
          <Button
            className="mt-3"
            onClick={() => patch({ cmp2: { ...data.sq } })}
          >
            Start Comparison II from the QC figures
          </Button>
        ) : (
          <p className="mt-2 text-sm">Not entered yet.</p>
        )
      ) : (
        <Table aria-label="Comparison II budget month figures">
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead>
              <TableHead className="text-right">QC sample month</TableHead>
              <TableHead className="text-right">Budget month</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {INPUTS.map(([k, l, t]) => (
              <TableRow key={k}>
                <TableCell>{l}</TableCell>
                <TableCell className="mono text-right">
                  {t === "n"
                    ? k === "hh"
                      ? field(data.sq, k)
                      : money(field(data.sq, k))
                    : field(data.sq, k)
                      ? "Yes"
                      : "No"}
                </TableCell>
                <TableCell className="text-right">
                  {t === "n" ? (
                    editable ? (
                      <Input
                        key={`c2:${k}:${field(c2, k)}`}
                        type="number"
                        min={0}
                        step={1}
                        aria-label={`${l}, budget month`}
                        className="ml-auto w-28 text-right"
                        defaultValue={
                          k === "hh" ? field(c2, k) : field(c2, k) / 100
                        }
                        onBlur={(e) => {
                          const n =
                            k === "hh"
                              ? +e.target.value
                              : Math.round(+e.target.value * 100);
                          if (n !== field(c2, k))
                            patch({ cmp2: { ...c2, [k]: n } });
                        }}
                      />
                    ) : (
                      <span className="mono">
                        {k === "hh" ? field(c2, k) : money(field(c2, k))}
                      </span>
                    )
                  ) : editable ? (
                    <Checkbox
                      aria-label={`${l}, budget month`}
                      checked={!!field(c2, k)}
                      onCheckedChange={(v) =>
                        patch({ cmp2: { ...c2, [k]: !!v } })
                      }
                    />
                  ) : field(c2, k) ? (
                    "Yes"
                  ) : (
                    "No"
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {V.comparisonII === "done" ? (
        <p className="mt-2 text-sm">
          Allotment test code {V.item71}:{" "}
          {V.item71 === 3
            ? "Comparison II used"
            : V.item71 === 4
              ? "both comparisons gave the same result"
              : "Comparison I used"}
          .
        </p>
      ) : null}
    </Panel>
  );
}
