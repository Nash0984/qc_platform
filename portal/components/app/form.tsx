// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Shared form building blocks (text, textarea and dropdown fields, error summary, submit-time validation that ignores a second submit while the first is sending, checkboxes, field groups) in USWDS markup.
 * @module components/app/form
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none - passes through whatever the user types; storage and protection are up to the calling form.
 * Access: none - presentation only.
 */
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Banner } from "./bits";

/** One label-above-control field with optional hint and error, in U.S. Web Design System markup (usa-form-group, usa-label, usa-hint, usa-error-message). Every form on every page uses these, so spacing, label weight and error wording stay the same. The hint stays visible when there is an error, and both are tied to the control with aria-describedby. */
export function Field({
  id: given,
  label,
  hint,
  error,
  optional,
  className,
  children,
}: {
  id?: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  children: (a: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }) => ReactNode;
}) {
  const auto = useId();
  const id = given?.length ? given : auto;
  const hid = hint ? `${id}-h` : undefined;
  const eid = error ? `${id}-e` : undefined;
  const d = [hid, eid].filter(Boolean).join(" ") || undefined;
  const { width, rest } = splitWidth(className);
  return (
    <div
      className={cn(
        "usa-form-group margin-top-0 min-w-0",
        error && "usa-form-group--error",
        rest,
        width && "max-w-xl",
      )}
    >
      <label
        htmlFor={id}
        className={cn("usa-label margin-top-0", error && "usa-label--error")}
      >
        {label}
        {optional && (
          <span className="text-base-dark text-normal"> (optional)</span>
        )}
      </label>
      {hint && (
        <div id={hid} className="usa-hint">
          {hint}
        </div>
      )}
      {error && (
        <span id={eid} className="usa-error-message">
          Error: {error}
        </span>
      )}
      {width ? (
        <div className={width}>
          {children({
            id,
            "aria-describedby": d,
            "aria-invalid": error ? true : undefined,
          })}
        </div>
      ) : (
        children({
          id,
          "aria-describedby": d,
          "aria-invalid": error ? true : undefined,
        })
      )}
    </div>
  );
}
/** Splits a field's classes into its width classes (w-*, max-w-*) and the rest. The width sizes the control only, so a short box such as a date keeps its label and hint at a readable line length (up to max-w-xl, 36rem, the widest field width in use). */
export function splitWidth(className?: string) {
  const parts = (className ?? "").split(/\s+/).filter(Boolean);
  const isWidth = (c: string) => /^(max-)?w-/.test(c) && c !== "w-full";
  return {
    width: parts.filter(isWidth).join(" "),
    rest: parts.filter((c) => !isWidth(c)).join(" "),
  };
}
/** The error summary: shown at the top of a form after a failed submit, takes focus, and links each line to its field. Give each Field the same id you pass here. */
export function ErrorSummary({
  errors,
}: {
  errors: { id: string; message: string }[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (errors.length) ref.current?.focus();
  }, [errors.length]);
  if (!errors.length) return null;
  return (
    <Banner
      ref={ref}
      tabIndex={-1}
      role="alert"
      tone="bad"
      className="margin-bottom-3 mb-0"
      heading={`There ${
        errors.length === 1 ? "is 1 problem" : `are ${errors.length} problems`
      } with this form`}
    >
      <ul className="usa-list pl-[2ch]">
        {errors.map((e) => (
          <li key={e.id}>
            <a
              className="usa-link"
              href={`#${e.id}`}
              onClick={(ev) => {
                ev.preventDefault();
                const el = document.getElementById(e.id);
                el?.focus();
                el?.scrollIntoView({ block: "center" });
              }}
            >
              {e.message}
            </a>
          </li>
        ))}
      </ul>
    </Banner>
  );
}
interface C {
  id?: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
}
export const TextField = ({
  id,
  label,
  hint,
  error,
  optional,
  className,
  ...p
}: C & Omit<React.ComponentProps<"input">, "className" | "id">) => (
  <Field {...{ id, label, hint, error, optional, className }}>
    {(a) => <Input {...a} {...p} />}
  </Field>
);
export const AreaField = ({
  id,
  label,
  hint,
  error,
  optional,
  className,
  rows = 4,
  ...p
}: C & Omit<React.ComponentProps<"textarea">, "className" | "id">) => (
  <Field {...{ id, label, hint, error, optional, className }}>
    {(a) => <Textarea rows={rows} {...a} {...p} />}
  </Field>
);
/** A file chooser in the same label, hint and error markup as every other field, with the design system's file-input styling. `multiple` hands back every chosen file; otherwise `onFile` gets the one file or null. */
export const FileField = ({
  id,
  label,
  hint,
  error,
  optional,
  className,
  accept,
  multiple,
  name,
  required,
  disabled,
  inputRef,
  onFile,
  onFiles,
}: C & {
  accept?: string;
  multiple?: boolean;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  onFile?: (f: File | null) => void;
  onFiles?: (f: File[]) => void;
}) => (
  <Field
    {...{
      id,
      label,
      hint,
      error,
      optional,
      className: cn("max-w-md", className),
    }}
  >
    {(a) => (
      <input
        {...a}
        ref={inputRef}
        type="file"
        name={name}
        required={required}
        disabled={disabled}
        accept={accept}
        multiple={multiple}
        className="usa-file-input"
        onChange={(e) => {
          onFile?.(e.target.files?.[0] ?? null);
          onFiles?.(Array.from(e.target.files ?? []));
        }}
      />
    )}
  </Field>
);
export interface Opt {
  value: string;
  label: string;
  disabled?: boolean;
}
/** Dropdown: the native select (usa-select), so it works with every keyboard, phone and screen reader. An empty value shows the placeholder first. Give `value` and `onChange` to control it, or `name` and `defaultValue` to read it from the form when it is sent. */
export const PickField = ({
  id,
  label,
  hint,
  error,
  optional,
  className,
  value,
  defaultValue,
  onChange,
  options,
  disabled,
  name,
  required,
  placeholder = "Choose one",
}: C & {
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
  options: Opt[];
  disabled?: boolean;
  name?: string;
  required?: boolean;
  placeholder?: string | null;
}) => (
  <Field {...{ id, label, hint, error, optional, className }}>
    {(a) => (
      <select
        {...a}
        className={cn("usa-select", error && "usa-input--error")}
        name={name}
        required={required}
        {...(value === undefined ? { defaultValue } : { value })}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.value)}
      >
        {placeholder !== null && <option value="">- {placeholder} -</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    )}
  </Field>
);
/**
 * Checks a form when it is submitted instead of greying out the button. List the rules as [key, isValid, message].
 * Nothing is shown until the first try; then every problem shows beside its field and in the summary, and clears as it is fixed.
 * Give each field id={chk.id(key)} error={chk.err(key)}; pass the result to <Form check={chk}>.
 * Call reset() when the form is put away unsent (a dialog cancelled or closed), so it opens again with no errors showing.
 * While an async action runs, busy is true and another submit is ignored, so a double click sends one request. Give the
 * form's buttons aria-disabled={chk.busy}: they keep keyboard focus and a screen reader says they are unavailable.
 */
export function useCheck(rules: [string, unknown, string][]) {
  const p = useId();
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  // The ref blocks a second click in the same moment, before the busy state has re-rendered.
  const running = useRef(false);
  const id = (k: string) => `${p}-${k}`;
  const bad = rules.filter((r) => !r[1]);
  const errors = tried
    ? bad.map(([k, , m]) => ({ id: id(k), message: m }))
    : [];
  return {
    errors,
    id,
    err: (k: string) => errors.find((e) => e.id === id(k))?.message,
    busy,
    /** Wraps the form's action. An async action is started and left to report its own errors (a toast or a banner); a submit while it runs is ignored. */
    submit: (fn: () => void | Promise<void>) => () => {
      if (running.current) return;
      if (bad.length) {
        setTried(true);
        return;
      }
      setTried(false);
      const r = fn();
      if (!(r instanceof Promise)) return;
      running.current = true;
      setBusy(true);
      void r.finally(() => {
        running.current = false;
        setBusy(false);
      });
    },
    reset: () => setTried(false),
  };
}
/** Stacks fields with the standard gap. */
export const Form = ({
  children,
  onSubmit,
  className,
  check,
}: {
  children: ReactNode;
  onSubmit?: () => void;
  className?: string;
  check?: { errors: { id: string; message: string }[]; busy?: boolean };
}) => (
  <form
    noValidate
    aria-busy={check?.busy ? true : undefined}
    onSubmit={(e) => {
      e.preventDefault();
      onSubmit?.();
    }}
    className={cn("grid gap-6", className)}
  >
    {check && <ErrorSummary errors={check.errors} />}
    {children}
  </form>
);
export const Actions = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-3 pt-1">{children}</div>
);
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroupItem } from "@/components/ui/radio_group";
/** A checkbox with its label; the whole row is the click target (44px tall). Give `checked` and `onChange` to control it, or `name` (and `defaultChecked`) to read it from the form when it is sent. */
export const CheckRow = ({
  label,
  checked,
  defaultChecked,
  onChange,
  name,
  required,
  disabled,
  title,
  className,
}: {
  label: ReactNode;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (v: boolean) => void;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  /** Tooltip, for a code kept out of the visible label. */
  title?: string;
}) => (
  <label
    className={cn("flex min-h-11 cursor-pointer items-center gap-3", className)}
    title={title}
  >
    <Checkbox
      name={name}
      required={required}
      disabled={disabled}
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={(v) => onChange?.(v)}
    />
    {label}
  </label>
);
/** A radio button with its label, for use inside a RadioGroup; the whole row is the click target (44px tall). */
export const RadioRow = ({
  value,
  label,
  className,
}: {
  value: string;
  label: ReactNode;
  className?: string;
}) => (
  <label
    className={cn("flex min-h-11 cursor-pointer items-center gap-3", className)}
  >
    <RadioGroupItem value={value} />
    {label}
  </label>
);
/** A native USWDS radio input (or tile) with its label and optional description. */
export const RadioChoice = ({
  id,
  name,
  value,
  checked,
  onChange,
  label,
  description,
  tile = false,
}: {
  id: string;
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  label: ReactNode;
  description?: ReactNode;
  tile?: boolean;
}) => (
  <div className="usa-radio">
    <input
      className={cn("usa-radio__input", tile && "usa-radio__input--tile")}
      type="radio"
      id={id}
      name={name}
      value={value}
      checked={checked}
      onChange={onChange}
    />
    <label className="usa-radio__label" htmlFor={id}>
      {label}
      {description && (
        <span
          className={
            tile
              ? "usa-radio__label-description"
              : "usa-checkbox__label-description"
          }
        >
          {description}
        </span>
      )}
    </label>
  </div>
);
export const Group = ({
  legend,
  children,
  id,
  error,
}: {
  legend: string;
  children: ReactNode;
  id?: string;
  error?: string;
}) => (
  <fieldset
    id={id}
    tabIndex={error ? -1 : undefined}
    aria-describedby={error && id ? `${id}-e` : undefined}
    className={cn("usa-fieldset", error && "border-l-4 border-bad pl-3")}
  >
    <legend className="usa-legend margin-top-0">{legend}</legend>
    {error && (
      <span id={id ? `${id}-e` : undefined} className="usa-error-message">
        Error: {error}
      </span>
    )}
    {children}
  </fieldset>
);
