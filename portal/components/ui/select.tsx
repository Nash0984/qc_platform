import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Drop-in for the old pop-up select that renders the browser's own select (U.S. Web Design System "usa-select").
 * It keeps the same parts - Select, SelectTrigger, SelectValue, SelectContent, SelectItem - so pages read the same,
 * but what reaches the screen is one native select: it works with every keyboard, phone and screen reader.
 */
type El = React.ReactElement<{
  children?: React.ReactNode;
  placeholder?: string;
  value?: string;
  disabled?: boolean;
}>;
function flat(children: React.ReactNode): El[] {
  const out: El[] = [];
  React.Children.forEach(children, (c) => {
    if (!React.isValidElement(c)) return;
    if (c.type === React.Fragment)
      out.push(...flat((c.props as { children?: React.ReactNode }).children));
    else out.push(c as El);
  });
  return out;
}

const SelectTrigger = (_: React.ComponentProps<"select">) => null;
const SelectValue = (_: { placeholder?: string }) => null;
const SelectContent = (_: { children?: React.ReactNode; className?: string }) =>
  null;
const SelectItem = (_: {
  value: string;
  children?: React.ReactNode;
  className?: string;
  disabled?: boolean;
}) => null;

function Select({
  value,
  defaultValue,
  onValueChange,
  disabled,
  children,
}: {
  value?: string;
  defaultValue?: string;
  onValueChange?: (v: string) => void;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  const parts = flat(children);
  const trigger = parts.find((e) => e.type === SelectTrigger);
  const content = parts.find((e) => e.type === SelectContent);
  const items = flat(content?.props.children).filter(
    (e) => e.type === SelectItem,
  );
  const placeholder = flat(trigger?.props.children).find(
    (e) => e.type === SelectValue,
  )?.props.placeholder;
  const {
    className,
    children: _c,
    ...rest
  } = (trigger?.props ?? {}) as React.ComponentProps<"select">;
  const controlled = value !== undefined;
  return (
    <select
      {...rest}
      disabled={disabled}
      className={cn("usa-select", className)}
      {...(controlled ? { value } : { defaultValue })}
      onChange={(e) => onValueChange?.(e.target.value)}
    >
      {placeholder && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {items.map((i) => (
        <option
          key={i.props.value}
          value={i.props.value}
          disabled={i.props.disabled}
        >
          {i.props.children}
        </option>
      ))}
    </select>
  );
}

export { Select, SelectTrigger, SelectValue, SelectContent, SelectItem };
