// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file A month-and-year picker in the USWDS memorable-date look: a month dropdown beside a 4-digit year box. It hands back the month as YYYY-MM so pages never show a number-only date.
 * @module components/app/month_field
 * @see docs/COPY_STANDARD.md
 * @remarks
 * Data handled: none - passes the chosen month to the calling page.
 * Access: none - presentation only.
 */
import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** The value is "YYYY-MM", or "" while either part is missing. */
export function MonthField({
  legend,
  hint,
  value,
  onChange,
  error,
  id: given,
  className,
}: {
  legend: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  id?: string;
  className?: string;
}) {
  const auto = useId();
  const id = given?.length ? given : auto;
  // Each part keeps what the person typed, so a half-typed year is not wiped; the page only gets a full month.
  const [y, setY] = useState(() =>
    /^\d{4}-\d{2}$/.test(value) ? value.slice(0, 4) : "",
  );
  const [m, setM] = useState(() =>
    /^\d{4}-\d{2}$/.test(value) ? value.slice(5, 7) : "",
  );
  const put = (yy: string, mm: string) => {
    setY(yy);
    setM(mm);
    onChange(/^\d{4}$/.test(yy) && mm ? `${yy}-${mm}` : "");
  };
  return (
    <fieldset
      id={id}
      tabIndex={error ? -1 : undefined}
      className={cn(
        "usa-fieldset",
        error && "usa-form-group--error",
        className,
      )}
    >
      <legend className="usa-legend margin-top-0">{legend}</legend>
      {hint && (
        <span className="usa-hint" id={`${id}-h`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="usa-error-message" id={`${id}-e`}>
          Error: {error}
        </span>
      )}
      <div className="usa-memorable-date">
        <div className="usa-form-group usa-form-group--month usa-form-group--select">
          <Label htmlFor={`${id}-m`}>Month</Label>
          <Select value={m} onValueChange={(next) => put(y, next)}>
            <SelectTrigger
              id={`${id}-m`}
              aria-describedby={hint ? `${id}-h` : undefined}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">- Choose a month -</SelectItem>
              {MONTHS.map((n, i) => (
                <SelectItem key={n} value={String(i + 1).padStart(2, "0")}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="usa-form-group usa-form-group--year">
          <Label htmlFor={`${id}-y`}>Year</Label>
          <Input
            id={`${id}-y`}
            inputMode="numeric"
            maxLength={4}
            value={y}
            onChange={(e) => put(e.target.value.trim(), m)}
          />
        </div>
      </div>
    </fieldset>
  );
}
