// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Jump-to box (Ctrl+K or Cmd+K): opens any page the user may use, or any case by review number, head of household or office.
 * @module components/app/jump_to
 * @remarks
 * Data handled: Review numbers, household head names and offices from the case list the user may already read. Nothing is stored in the browser.
 * Access: Pages come from navGroups(), which hides entries the user lacks permission for. Cases come from /api/cases, which the server limits to the user's read scope.
 */
import {useEffect, useState} from 'react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import {api, isOpen, type Case} from '@/lib/api';
import {canCases, navGroups} from '@/components/app/shell';

export function JumpTo({
  go,
  open,
  onOpenChange,
}: {
  go: (to: string) => void;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [cases, setCases] = useState<Case[]>([]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, onOpenChange]);
  useEffect(() => {
    if (!open || !canCases()) return;
    let on = true;
    api<Case[]>('GET', '/api/cases')
      .then(c => on && setCases(c.filter(isOpen).slice(0, 200)))
      .catch(() => on && setCases([]));
    return () => {
      on = false;
    };
  }, [open]);
  const pick = (to: string) => {
    onOpenChange(false);
    go(to);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0">
        <DialogTitle className="sr-only">Find a page or case</DialogTitle>
        <DialogDescription className="sr-only">
          Type a page name, review number, household head or office, then press
          Enter.
        </DialogDescription>
        <Command>
          <CommandInput
            aria-label="Find a page or case"
            placeholder="Page, review number, household or office"
          />
          <CommandList>
            <CommandEmpty>
              Nothing matches. Try a page name, a review number or a household
              head.
            </CommandEmpty>
            {navGroups({}).map(g => {
              const items = g.items.filter(x => x.show);
              return items.length ? (
                <CommandGroup key={g.group} heading={g.group}>
                  {items.map(x => (
                    <CommandItem
                      key={x.to}
                      value={`${g.group} ${x.label}`}
                      onSelect={() => pick(x.to)}
                    >
                      {x.icon}
                      <span className="ml-2">{x.label}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null;
            })}
            {cases.length > 0 && (
              <CommandGroup heading="Open cases">
                {cases.map(c => (
                  <CommandItem
                    key={c.id}
                    value={`case ${c.reviewNo} ${c.head} ${c.office}`}
                    onSelect={() => pick(`/case/${c.id}`)}
                  >
                    <span className="mono mr-2 text-xs">{c.reviewNo}</span>
                    <span className="truncate">{c.head}</span>
                    <span className="ml-auto pl-2 text-xs text-muted-foreground">
                      {c.stageName}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
