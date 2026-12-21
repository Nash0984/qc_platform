import * as React from "react";

import { cn } from "@/lib/utils";

/** The title of the panel a table sits in; it names the table for screen readers when the table has no label of its own. */
export const TableLabel = React.createContext<string | undefined>(undefined);

const Table = React.forwardRef<
  HTMLTableElement,
  React.HTMLAttributes<HTMLTableElement>
>(({ className, ...props }, ref) => {
  const panel = React.useContext(TableLabel);
  const label = props["aria-label"] ?? panel;
  const own = React.useRef<HTMLTableElement | null>(null);
  // On a phone each row stacks into a block (USWDS usa-table--stacked). Every cell needs its column name as data-label,
  // copied here from the header row after each render so no page has to repeat it.
  React.useLayoutEffect(() => {
    const t = own.current;
    if (!t) return;
    const heads = [...t.querySelectorAll("thead tr:last-child th")].map((h) =>
      (h.textContent ?? "").trim(),
    );
    if (!heads.length) return;
    t.querySelectorAll("tbody tr").forEach((tr) => {
      [...tr.children].forEach((c, i) => {
        if (heads[i] && c.getAttribute("data-label") !== heads[i])
          c.setAttribute("data-label", heads[i]);
      });
    });
  });
  const setRef = (el: HTMLTableElement | null) => {
    own.current = el;
    if (typeof ref === "function") ref(el);
    else if (ref) ref.current = el;
  };
  return (
    <div
      // A named region that keyboard users can focus and scroll; with no name, it stays a plain box (an unnamed region is not a landmark).
      tabIndex={label ? 0 : undefined}
      role={label ? "region" : undefined}
      aria-label={label}
      className="relative w-full overflow-auto"
    >
      <table
        ref={setRef}
        className={cn(
          "usa-table usa-table--borderless usa-table--stacked margin-y-0 w-full",
          className,
        )}
        {...props}
        aria-label={label}
      />
    </div>
  );
});
Table.displayName = "Table";

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead ref={ref} className={cn("[&_tr]:border-b", className)} {...props} />
));
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn("[&_tr:last-child]:border-0", className)}
    {...props}
  />
));
TableBody.displayName = "TableBody";

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
      "border-t bg-muted/50 font-medium last:[&>tr]:border-b-0",
      className,
    )}
    {...props}
  />
));
TableFooter.displayName = "TableFooter";

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn("data-[state=selected]:bg-muted", className)}
    {...props}
  />
));
TableRow.displayName = "TableRow";

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "text-left align-middle has-[[type=checkbox]]:pr-0",
      className,
    )}
    {...props}
  />
));
TableHead.displayName = "TableHead";

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn("align-middle has-[[type=checkbox]]:pr-0", className)}
    {...props}
  />
));
TableCell.displayName = "TableCell";

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn("mt-4 text-base-dark", className)}
    {...props}
  />
));
TableCaption.displayName = "TableCaption";

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
};
