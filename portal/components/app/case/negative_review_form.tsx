// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The form for a completed negative review (Form FNS-245 items H to M): the finding, the 7 CFR 275.12(d)(2) variance exclusion with its SAVE facts, the reason a review is not complete and the disposition.
 * @module components/app/case/negative_review_form
 * @remarks
 * Data handled: Reviewer findings, narratives and the facts that support an exclusion, tied to a case; nothing is stored in the browser.
 * Access: Editing needs case:work:assigned and being the assigned reviewer before supervisory review; the server enforces this.
 */
import { TextField } from "@/components/app/form";
import { type Reference } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type NegReview } from "@/components/app/case/case_data";

/** The item M(b) codes item M allows: with code 2 a reason code, with codes 1 and 3 only the entry the reference names "Not applicable" (FNS-245 instructions, item M). */
function otherReasonCodes(R: Reference, expanded: unknown) {
  const all = R.FNS245.otherReason ?? R.FNS245.reason;
  const notApplicable = Object.keys(all).filter((k) => !(k in R.FNS245.reason));
  return Object.fromEntries(
    Object.entries(all).filter(
      ([k]) => notApplicable.includes(k) === (expanded !== "2"),
    ),
  );
}

/** Sets one FNS-245 item and clears the items the new answer makes empty: item M when the reason is valid, and item M(b) when it no longer fits item M. With item M code 1 or 3 the one allowed M(b) entry is set. */
export function pick(
  R: Reference,
  value: NegReview,
  key: string,
  code: string,
) {
  const next: NegReview = { ...value, [key]: code };
  if (next.reasonValid !== "2") delete next.expanded;
  const allowed = otherReasonCodes(R, next.expanded);
  if (!next.expanded) delete next.otherReason;
  else if (
    typeof next.otherReason !== "string" ||
    !(next.otherReason in allowed)
  ) {
    const only = Object.keys(allowed);
    if (only.length === 1) next.otherReason = only[0];
    else delete next.otherReason;
  }
  return next;
}

/** The FNS-245 findings of a completed negative review (items H, J, K, L, M and M(b)), Handbook 310 s.1350.4. Item M is asked only when the reason is invalid, and M(b) once item M is answered. */
export function NegativeReviewForm({
  value,
  editable,
  R,
  onChange,
}: {
  value: NegReview;
  editable: boolean;
  R: Reference;
  onChange: (v: NegReview) => void;
}) {
  const T = R.FNS245;
  const code = (k: string) =>
    typeof value[k] === "string" ? value[k] : undefined;
  const fields: [string, string, Record<string, string>, boolean][] = [
    ["actionType", "Action type (Form FNS-245 item H)", T.actionType, true],
    ["notice", "Notice (Form FNS-245 item J)", T.notice, true],
    ["reason", "Reason the agency gave (Form FNS-245 item K)", T.reason, true],
    [
      "reasonValid",
      "Is that reason valid? (Form FNS-245 item L)",
      T.reasonValidity,
      true,
    ],
    [
      "expanded",
      "Review beyond the case record (Form FNS-245 item M)",
      T.expandedReview,
      value.reasonValid === "2",
    ],
    [
      "otherReason",
      value.expanded === "2"
        ? "The other reason it was valid for (Form FNS-245 item M(b))"
        : "Other reason (Form FNS-245 item M(b))",
      otherReasonCodes(R, value.expanded),
      !!value.expanded,
    ],
  ];
  return (
    <div className="mt-3 max-w-xl space-y-3">
      {fields
        .filter((f) => f[3])
        .map(([key, label, codes]) => (
          <div key={key} className="space-y-1">
            <Label htmlFor={`neg-${key}`}>{label}</Label>
            {editable ? (
              <Select
                value={code(key) ?? ""}
                onValueChange={(x) => onChange(pick(R, value, key, x))}
              >
                <SelectTrigger id={`neg-${key}`} aria-label={label}>
                  <SelectValue placeholder="Choose one" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(codes).map(([k, t]) => (
                    <SelectItem key={k} value={k}>
                      {k} {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p id={`neg-${key}`} className="text-sm">
                {code(key)
                  ? `${code(key)} ${codes[code(key)!]}`
                  : "Not recorded yet"}
              </p>
            )}
          </div>
        ))}
      <VarianceFields
        R={R}
        value={value}
        editable={editable}
        onChange={onChange}
      />
    </div>
  );
}

/** FNS-245 items O and P: up to three variances, each an FNS-380 element (O) and a nature of that element (P). Required when item L is code 2 and item M is not completed, or when item M is code 3 (Form FNS-245 Section IV). */
function VarianceFields({
  R,
  value,
  editable,
  onChange,
}: {
  R: Reference;
  value: NegReview;
  editable: boolean;
  onChange: (v: NegReview) => void;
}) {
  const rows = (Array.isArray(value.variances) ? value.variances : []) as {
    element: string;
    nature: string;
  }[];
  const required =
    (value.reasonValid === "2" && !value.expanded) || value.expanded === "3";
  const V = R.FNS245.variance;
  const elementCodes = Object.keys(V.element);
  // Every element also takes the natures that apply to any element (98 and 99).
  const naturesOf = (element: string) => [
    ...new Set([
      ...Object.keys(V.element[element]?.natures ?? {}),
      ...Object.keys(V.anyElement),
    ]),
  ];
  const natureLabel = (element: string, nature: string) =>
    V.element[element]?.natures[nature] ?? V.anyElement[nature] ?? "";
  const set = (next: { element: string; nature: string }[]) =>
    onChange({ ...value, variances: next });
  const change = (i: number, patch: { element?: string; nature?: string }) => {
    const row = { ...rows[i], ...patch };
    if (!naturesOf(row.element).includes(row.nature))
      row.nature = naturesOf(row.element)[0];
    set(rows.map((r, k) => (k === i ? row : r)));
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        Variances (Form FNS-245 items O and P){required ? " (required)" : ""}
      </legend>
      {required && rows.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Record each variance: its element (item O) and its nature (item P).
        </p>
      )}
      {rows.map((row, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor={`neg-var-el-${i}`}>Element (item O)</Label>
            {editable ? (
              <Select
                value={row.element}
                onValueChange={(x) => change(i, { element: x })}
              >
                <SelectTrigger
                  id={`neg-var-el-${i}`}
                  aria-label={`Variance ${i + 1} element (item O)`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {elementCodes.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k} {V.element[k]?.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p id={`neg-var-el-${i}`} className="text-sm">
                {row.element} {V.element[row.element]?.name}
              </p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor={`neg-var-nat-${i}`}>Nature (item P)</Label>
            {editable ? (
              <Select
                value={row.nature}
                onValueChange={(x) => change(i, { nature: x })}
              >
                <SelectTrigger
                  id={`neg-var-nat-${i}`}
                  aria-label={`Variance ${i + 1} nature (item P)`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {naturesOf(row.element).map((k) => (
                    <SelectItem key={k} value={k}>
                      {k} {natureLabel(row.element, k)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p id={`neg-var-nat-${i}`} className="text-sm">
                {row.nature} {natureLabel(row.element, row.nature)}
              </p>
            )}
          </div>
          {editable && (
            <Button
              type="button"
              variant="outline"
              onClick={() => set(rows.filter((_, k) => k !== i))}
            >
              Remove variance {i + 1}
            </Button>
          )}
        </div>
      ))}
      {editable && rows.length < 3 && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const element = elementCodes[0];
            set([...rows, { element, nature: naturesOf(element)[0] }]);
          }}
        >
          Add a variance
        </Button>
      )}
    </fieldset>
  );
}

/** 7 CFR 275.12(d)(2): whether this variance is left out of the error, which exclusion applies, and the facts its rule record needs. The server checks the facts against the record. */
export function ExclusionFields({
  R,
  value,
  onChange,
}: {
  R: Reference;
  value?: { rule: string; facts: Record<string, boolean | string> };
  onChange: (v?: {
    rule: string;
    facts: Record<string, boolean | string>;
  }) => void;
}) {
  const label = "Leave this variance out of the error? (7 CFR 275.12(d)(2))";
  const chosen = R.EXCLUSIONS.find((x) => x.rule === value?.rule);
  const facts = value?.facts ?? {};
  const set = (fact: string, x: boolean | string) =>
    value && onChange({ ...value, facts: { ...facts, [fact]: x } });
  return (
    <div className="space-y-2">
      <Label htmlFor="finding-exclusion">{label}</Label>
      <Select
        value={value?.rule ?? "none"}
        onValueChange={(x) =>
          onChange(x === "none" ? undefined : { rule: x, facts: {} })
        }
      >
        <SelectTrigger id="finding-exclusion" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          <SelectItem value="none">
            No: the variance counts in the error
          </SelectItem>
          {R.EXCLUSIONS.map((x) => (
            <SelectItem key={x.rule} value={x.rule}>
              {x.label} ({x.citation})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {chosen && (
        <fieldset className="space-y-2">
          <legend className="text-sm text-muted-foreground">
            Answer from the case record. The variance is left out only when the
            answers meet {chosen.citation}.
          </legend>
          {chosen.questions.map((q) =>
            q.kind === "yes_no" ? (
              <div key={q.fact} className="flex items-start gap-2">
                <Checkbox
                  id={`ex-${q.fact}`}
                  checked={facts[q.fact] === true}
                  onCheckedChange={(x) => set(q.fact, x === true)}
                />
                <Label htmlFor={`ex-${q.fact}`} className="font-normal">
                  {q.label}
                </Label>
              </div>
            ) : q.options ? (
              <ProvisionPicker
                key={q.fact}
                id={`ex-${q.fact}`}
                label={q.label}
                options={q.options}
                value={
                  typeof facts[q.fact] === "string"
                    ? (facts[q.fact] as string)
                    : ""
                }
                onChange={(x) => set(q.fact, x)}
              />
            ) : (
              <TextField
                key={q.fact}
                label={q.label}
                type={q.kind === "date" ? "date" : "text"}
                value={
                  typeof facts[q.fact] === "string"
                    ? (facts[q.fact] as string)
                    : ""
                }
                onChange={(e) => set(q.fact, e.target.value)}
              />
            ),
          )}
        </fieldset>
      )}
    </div>
  );
}

/** 7 CFR 275.12(d)(2)(vii)(A): the rule change, chosen from the ones the agency setting lists for an early start, or none. The server matches the name to the setting. */
function ProvisionPicker({
  id,
  label,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const none = "none";
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={
          options.find(
            (o) => o.trim().toLowerCase() === value.trim().toLowerCase(),
          ) ?? none
        }
        onValueChange={(x) => onChange(x === none ? "" : x)}
      >
        <SelectTrigger id={id} aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={none}>
            None of these: the change starts on the required date
          </SelectItem>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** 7 CFR 275.13(c)(2): the SAVE facts when the agency's action rested on a wrong SAVE result. With every answer yes the action counts as valid; the reviewer can remove them. */
export function SaveExclusionForm({
  value,
  editable,
  R,
  onChange,
}: {
  value: NegReview;
  editable: boolean;
  R: Reference;
  onChange: (v: NegReview) => void;
}) {
  const facts = value.saveExclusion ?? {};
  const recorded = value.saveExclusion !== undefined;
  if (!editable && !recorded) return null;
  return (
    <fieldset className="mt-4 max-w-xl space-y-2">
      <legend className="text-sm font-semibold">
        Wrong result from the Systematic Alien Verification for Entitlements
        (SAVE) program (7 CFR 275.13(c)(2))
      </legend>
      <p className="text-sm text-muted-foreground">
        Use this only when the agency denied, suspended or ended benefits
        because of a wrong SAVE result. The action counts as valid only when all
        of them are yes.
      </p>
      {Object.entries(R.SAVE_EXCLUSION).map(([fact, label]) => (
        <div key={fact} className="flex items-start gap-2">
          <Checkbox
            id={`save-${fact}`}
            checked={facts[fact] === true}
            disabled={!editable}
            onCheckedChange={(v) =>
              onChange({
                ...value,
                saveExclusion: { ...facts, [fact]: v === true },
              })
            }
          />
          <Label htmlFor={`save-${fact}`} className="font-normal">
            {label}
          </Label>
        </div>
      ))}
      {editable && recorded && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            const next = { ...value };
            delete next.saveExclusion;
            onChange(next);
          }}
        >
          Remove the SAVE facts
        </Button>
      )}
    </fieldset>
  );
}

/** 7 CFR 275.13(e)(1): the reason a negative review coded FNS-245 item N code 3 is not complete. Only two reasons are allowed. */
export function NotCompleteReasonPicker({
  value,
  editable,
  R,
  onChange,
}: {
  value: NegReview;
  editable: boolean;
  R: Reference;
  onChange: (v: NegReview) => void;
}) {
  const label = "Why the review is not complete (7 CFR 275.13(e)(1))";
  const chosen = value.notCompleteReason;
  return (
    <div className="mt-3 max-w-xl space-y-1">
      <Label htmlFor="not-complete-reason">{label}</Label>
      {editable ? (
        <Select
          value={chosen ?? ""}
          onValueChange={(x) => onChange({ ...value, notCompleteReason: x })}
        >
          <SelectTrigger id="not-complete-reason" aria-label={label}>
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(R.NOT_COMPLETE_REASONS).map(([k, t]) => (
              <SelectItem key={k} value={k}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <p id="not-complete-reason" className="text-sm">
          {chosen ? R.NOT_COMPLETE_REASONS[chosen] : "Not recorded yet"}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        If the agency could not process the review, finish the review and code
        it complete.
      </p>
    </div>
  );
}

/** The disposition of the review: Form FNS-380-1 item 7 for an active case, Form FNS-245 item N for a negative case (7 CFR 275.12(g), 275.13(e)). */
export function DispositionPicker({
  type,
  value,
  editable,
  R,
  onPick,
}: {
  type: string;
  value: string | null;
  editable: boolean;
  R: Reference;
  onPick: (code: string) => void;
}) {
  const [codes, label] =
    type === "Negative"
      ? [R.NEGATIVE_DISP, "Disposition (Form FNS-245 item 10(a))"]
      : [R.DISP, "Disposition (Form FNS-380-1 item 7)"];
  return (
    <div className="mt-3 max-w-sm space-y-2">
      <Label htmlFor="disposition">{label}</Label>
      {editable ? (
        <Select value={value ?? ""} onValueChange={onPick}>
          <SelectTrigger id="disposition" aria-label={label}>
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(codes).map(([k, t]) => (
              <SelectItem key={k} value={k}>
                {k} {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <p id="disposition" className="text-sm">
          {value ? `${value} ${codes[value]}` : "Not recorded yet"}
        </p>
      )}
    </div>
  );
}
