import * as React from 'react';

import {cn} from '@/lib/utils';

interface Group {
  name: string;
  value?: string;
  disabled?: boolean;
  required?: boolean;
  onValueChange?: (value: string) => void;
}
const GroupContext = React.createContext<Group | null>(null);

export interface RadioGroupProps extends Omit<
  React.ComponentPropsWithoutRef<'div'>,
  'defaultValue' | 'dir'
> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  name?: string;
}

/**
 * U.S. Web Design System radio buttons (usa-radio). The group is a radiogroup; every item is a real radio input
 * that shares the group's name, so the arrow keys move between items and a screen reader counts them with no script.
 */
const RadioGroup = React.forwardRef<HTMLDivElement, RadioGroupProps>(
  (
    {
      className,
      value,
      defaultValue,
      onValueChange,
      disabled,
      required,
      name,
      ...props
    },
    ref,
  ) => {
    const auto = React.useId();
    const [inner, setInner] = React.useState(defaultValue);
    const current = value ?? inner;
    const context = React.useMemo<Group>(
      () => ({
        name: name ?? auto,
        value: current,
        disabled,
        required,
        onValueChange: v => {
          setInner(v);
          onValueChange?.(v);
        },
      }),
      [name, auto, current, disabled, required, onValueChange],
    );
    return (
      <GroupContext.Provider value={context}>
        <div
          role="radiogroup"
          aria-required={required || undefined}
          className={cn('grid gap-2', className)}
          {...props}
          ref={ref}
        />
      </GroupContext.Provider>
    );
  },
);
RadioGroup.displayName = 'RadioGroup';

export interface RadioGroupItemProps extends Omit<
  React.ComponentPropsWithoutRef<'input'>,
  'type' | 'checked' | 'defaultChecked' | 'onChange' | 'className' | 'name'
> {
  value: string;
  /** Classes for the box (the wrapper). */
  className?: string;
}

const RadioGroupItem = React.forwardRef<HTMLInputElement, RadioGroupItemProps>(
  ({className, value, disabled, ...props}, ref) => {
    const group = React.useContext(GroupContext);
    const checked = group?.value === value;
    return (
      <span
        className={cn(
          'usa-radio relative inline-block h-6 w-6 shrink-0 bg-transparent align-middle',
          className,
        )}
      >
        <input
          {...props}
          ref={ref}
          type="radio"
          role="radio"
          name={group?.name}
          value={value}
          required={group?.required}
          disabled={disabled ?? group?.disabled}
          checked={checked}
          data-state={checked ? 'checked' : 'unchecked'}
          className="usa-radio__input absolute inset-0 left-0 right-auto z-10 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          onChange={() => group?.onValueChange?.(value)}
        />
        <span
          className="usa-radio__label m-0 block h-6 w-6 p-0"
          aria-hidden="true"
        />
      </span>
    );
  },
);
RadioGroupItem.displayName = 'RadioGroupItem';

export {RadioGroup, RadioGroupItem};
