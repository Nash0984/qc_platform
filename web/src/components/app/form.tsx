import { useId, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** One label-above-control field with optional hint and error. Every form on every page uses these, so spacing, label weight and error wording stay the same. */
export function Field({ label, hint, error, optional, className, children }: { label: string; hint?: ReactNode; error?: string; optional?: boolean; className?: string; children: (a: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode }) {
  const id = useId(); const hid = hint || error ? `${id}-h` : undefined;
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="block text-base font-medium">{label}{optional && <span className="font-normal text-muted-foreground"> (optional)</span>}</label>
      {hint && !error && <p id={hid} className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      {error && <p id={hid} className="mt-0.5 text-sm font-medium text-bad">{error}</p>}
      <div className="mt-1">{children({ id, "aria-describedby": hid, "aria-invalid": error ? true : undefined })}</div>
    </div>
  );
}
type C = { label: string; hint?: ReactNode; error?: string; optional?: boolean; className?: string };
export const TextField = ({ label, hint, error, optional, className, ...p }: C & Omit<React.ComponentProps<"input">, "className" | "id">) => (
  <Field {...{ label, hint, error, optional, className }}>{(a) => <Input {...a} {...p} />}</Field>
);
export const AreaField = ({ label, hint, error, optional, className, rows = 4, ...p }: C & Omit<React.ComponentProps<"textarea">, "className" | "id">) => (
  <Field {...{ label, hint, error, optional, className }}>{(a) => <Textarea rows={rows} {...a} {...p} />}</Field>
);
export type Opt = { value: string; label: string };
const NONE = "__none__";
/** Dropdown. An empty value shows the placeholder; options may be long, so the list wraps rather than clipping. */
export const PickField = ({ label, hint, error, optional, className, value, onChange, options, placeholder = "Choose one" }: C & { value: string; onChange: (v: string) => void; options: Opt[]; placeholder?: string }) => (
  <Field {...{ label, hint, error, optional, className }}>
    {(a) => (
      <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? "" : v)}>
        <SelectTrigger {...a} className="h-11 w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{placeholder}</SelectItem>
          {options.map((o) => <SelectItem key={o.value} value={o.value} className="whitespace-normal">{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    )}
  </Field>
);
/** Stacks fields with the standard gap. */
export const Form = ({ children, onSubmit, className }: { children: ReactNode; onSubmit?: () => void; className?: string }) => (
  <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }} className={cn("space-y-4", className)}>{children}</form>
);
export const Actions = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-3 pt-1">{children}</div>;
import { Checkbox } from "@/components/ui/checkbox";
/** A checkbox with its label; the whole row is the click target (44px tall). */
export const CheckRow = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex min-h-11 cursor-pointer items-center gap-3"><Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} />{label}</label>
);
export const Group = ({ legend, children }: { legend: string; children: ReactNode }) => (
  <fieldset><legend className="text-base font-medium">{legend}</legend><div className="mt-1">{children}</div></fieldset>
);
