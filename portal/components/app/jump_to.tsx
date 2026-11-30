// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Jump-to box (Ctrl+K or Cmd+K): opens any page the user may use (the same pages as the side menu, with the pages outside the role's main tasks under "More"), or any case by review number, head of household or office.
 * @module components/app/jump_to
 * @remarks
 * Data handled: Review numbers, household head names and offices from the case list the user may already read. Nothing is stored in the browser.
 * Access: Pages come from navBlocks(), which hides entries the user lacks permission for. Cases come from /api/cases, which the server limits to the user's read scope.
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
import {canCases, navBlocks, navIcon} from '@/components/app/shell';
import {MORE_GROUP, type MenuEntry} from '@/lib/menu_groups';

interface JumpGroup {
  key: string;
  heading?: string;
  more: boolean;
  items: MenuEntry[];
}
/** The side menu's pages as search groups: the main tasks without a heading, "More" split by registry group. */
function jumpGroups(): JumpGroup[] {
  return navBlocks({}).flatMap((block): JumpGroup[] =>
    block.subgroups
      ? block.subgroups.map(sub => ({
          key: `${block.group}-${sub.group}`,
          heading: `${block.group}: ${sub.group}`,
          more: true,
          items: sub.items,
        }))
      : [
          {
            key: block.group ?? 'main-tasks',
            heading: block.group ?? undefined,
            more: false,
            items: block.items,
          },
        ],
  );
}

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
            {jumpGroups().map(g => (
              <CommandGroup key={g.key} heading={g.heading}>
                {g.items.map(x => (
                  <CommandItem
                    key={x.to}
                    value={`${g.more ? MORE_GROUP + ' ' : ''}${x.group} ${x.label}`}
                    onSelect={() => pick(x.to)}
                  >
                    {navIcon(x.key)}
                    <span className="ml-2">{x.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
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
