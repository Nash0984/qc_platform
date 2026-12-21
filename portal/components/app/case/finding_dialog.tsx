// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The dialog where a reviewer records or changes one error finding of a case: the element, nature, amount and the variance exclusion it may carry.
 * @module components/app/case/finding_dialog
 * @remarks
 * Data handled: Error findings with dollar amounts and the reviewer's reasons, tied to a case; nothing is stored in the browser.
 * Access: Editing needs case:work:assigned and being the assigned reviewer before supervisory review; the server enforces this.
 */
import {
  allowedNatures,
  chosenNature,
  itemsInWords,
  itemsToChoose,
} from "@/pages/finding_form";
import { TextField } from "@/components/app/form";
import { useState } from "react";
import { S } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  DialogDescription,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type CaseRecord, type Finding } from "@/components/app/case/case_data";
import { ExclusionFields } from "@/components/app/case/negative_review_form";

export function FindingDialog({
  C,
  onClose,
  onSave,
}: {
  C: CaseRecord;
  onClose: () => void;
  onSave: (f: Finding) => void;
}) {
  const R = S.ref!,
    V = C.variance;
  // The reviewer chooses element, nature, cause, discovery, verified and occurrence. None starts chosen, so a wrong code is never saved by leaving a list alone.
  const [v, setV] = useState<{
    elem?: number;
    nature?: number;
    cause?: number;
    finding: number;
    amount: number;
    discovery?: number;
    verified?: number;
    occurrence?: number;
    note: string;
    exclusion?: { rule: string; facts: Record<string, boolean | string> };
  }>({
    finding: V?.item8 ?? 2,
    amount: V?.over ? V.amt : 0,
    note: "",
  });
  const allowed = allowedNatures(R.ELNAT, R.NAT, v.elem);
  const nat = chosenNature(allowed, v.nature);
  const toChoose = itemsToChoose(v, nat);
  const complete = toChoose.length === 0;
  const pick = (
    k: Exclude<keyof typeof v, "exclusion" | "note">,
    label: string,
    opts: [string, string][],
  ) => {
    const chosen = k === "nature" ? nat : v[k];
    return (
      <div className="space-y-2">
        <Label>{label}</Label>
        <Select
          value={chosen === undefined ? "" : String(chosen)}
          onValueChange={(x) => setV({ ...v, [k]: +x })}
        >
          <SelectTrigger aria-label={label}>
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {opts.map(([a, b]) => (
              <SelectItem key={a} value={a}>
                {a} {String(b).slice(0, 60)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  };
  const obj = (o: Record<string, string>): [string, string][] =>
    Object.entries(o);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="serif">Add a finding</DialogTitle>
          <DialogDescription>
            Record the element, nature, cause and dollar effect.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {pick(
            "elem",
            "Element (item 12)",
            R.ELEMS.flatMap((g) =>
              g[1].map((e) => [String(e[0]), e[1]] as [string, string]),
            ),
          )}
          {pick(
            "nature",
            "Nature (item 13)",
            allowed.map((k) => [k, R.NAT[k]] as [string, string]),
          )}
          {pick("cause", "Cause (item 14)", obj(R.CAUSE))}
          {pick(
            "finding",
            "Finding (item 15)",
            [2, 3, 4].map((k) => [String(k), R.FIND[k]] as [string, string]),
          )}
          <TextField
            label="Amount (item 16)"
            type="number"
            min={0}
            step={0.01}
            value={v.amount / 100}
            onChange={(e) =>
              setV({ ...v, amount: Math.round(+e.target.value * 100) })
            }
          />
          {pick("discovery", "Discovery (item 17)", obj(R.DISC))}
          {pick("verified", "Verified (item 18)", obj(R.DISC))}
          {pick("occurrence", "Occurrence (item 19)", obj(R.OCC))}
        </div>
        <TextField
          label="Note"
          value={v.note}
          onChange={(e) => setV({ ...v, note: e.target.value })}
        />
        <ExclusionFields
          R={R}
          value={v.exclusion}
          onChange={(exclusion) => setV({ ...v, exclusion })}
        />
        {!complete && (
          <p className="text-sm text-muted-foreground">
            Choose an answer for {itemsInWords(toChoose)} before you save.
          </p>
        )}
        <div className="flex gap-2">
          <Button
            disabled={!complete}
            onClick={() => {
              const { elem, cause, discovery, verified, occurrence } = v;
              if (
                elem === undefined ||
                nat === undefined ||
                cause === undefined ||
                discovery === undefined ||
                verified === undefined ||
                occurrence === undefined
              )
                return;
              onSave({
                ...v,
                elem,
                nature: nat,
                cause,
                discovery,
                verified,
                occurrence,
              });
            }}
          >
            Save finding
          </Button>
          <Button variant="outline" onClick={onClose}>
            Close without saving
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
