// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Jump-to box (Ctrl+K or Cmd+K): opens any page the user may use (the same pages as the side menu, with the pages outside the role's main tasks under "More"), or any case by review number, head of household or office.
 * @module components/app/jump_to
 * @remarks
 * Data handled: Review numbers, household head names and offices from the case list the user may already read. Nothing is stored in the browser.
 * Access: Pages come from navBlocks(), which hides entries the user lacks permission for. Cases come from /api/cases and are restricted to the user's authorized read scope.
 */
import { useCallback, useEffect, useState } from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, canOpen, has, type Case } from "@/lib/api";
import { canCases, navBlocks, navIcon } from "@/components/app/shell";
import { MORE_GROUP, type MenuEntry } from "@/lib/menu_groups";
import {
  destinationHref,
  nestedDestinations,
} from "@/lib/authorized_nested_destinations";
import type { NestedDestination } from "@/lib/nested_destinations";
import { PUBLIC_POLICY_GLOSSARY_PATH } from "../../../shared/public_policy_glossary.js";

interface JumpGroup {
  key: string;
  heading?: string;
  more: boolean;
  items: MenuEntry[];
}
/** The side menu's pages as search groups: the main tasks without a heading, "More" split by registry group. */
function jumpGroups(): JumpGroup[] {
  const groups = navBlocks({}).flatMap((block): JumpGroup[] =>
    block.subgroups
      ? block.subgroups.map((sub) => ({
          key: `${block.group}-${sub.group}`,
          heading: `${block.group}: ${sub.group}`,
          more: true,
          items: sub.items,
        }))
      : [
          {
            key: block.group ?? "main-tasks",
            heading: block.group ?? undefined,
            more: false,
            items: block.items,
          },
        ],
  );
  if (canOpen("account"))
    groups.push({
      key: "account-utility",
      heading: "Account",
      more: false,
      items: [
        {
          key: "account",
          to: "/account",
          label: "My account",
          group: "Account",
        },
      ],
    });
  return groups;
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
  const [cases, setCases] = useState<Case[] | null>(null);
  const [casesError, setCasesError] = useState("");
  const [casePickerTab, setCasePickerTab] = useState<string | null>(null);
  const [manualSections, setManualSections] = useState<
    { id: string; section: string; title: string }[]
  >([]);
  const [manualBookId, setManualBookId] = useState("");
  const [manualLoaded, setManualLoaded] = useState(false);
  const [manualError, setManualError] = useState("");
  const [qaHasErrors, setQaHasErrors] = useState<boolean | null>(null);
  const changeOpen = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        setCasePickerTab(null);
        setCases(null);
        setCasesError("");
        setManualSections([]);
        setManualBookId("");
        setManualLoaded(false);
        setManualError("");
        setQaHasErrors(null);
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange],
  );
  useEffect(() => {
    if (!open || !has("sample:manage")) return;
    let on = true;
    api<unknown[]>("GET", "/api/qa/errors").then(
      (rows) => on && setQaHasErrors(rows.length > 0),
      () => on && setQaHasErrors(true),
    );
    return () => {
      on = false;
    };
  }, [open]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        changeOpen(!open);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, changeOpen]);
  useEffect(() => {
    if (!open || !canCases()) return;
    let on = true;
    api<Case[]>("GET", "/api/cases")
      .then((c) => on && setCases(c))
      .catch((e: unknown) => {
        if (on) {
          setCases(null);
          setCasesError(
            e instanceof Error
              ? e.message
              : "Authorized cases could not be searched.",
          );
        }
      });
    return () => {
      on = false;
    };
  }, [open]);
  useEffect(() => {
    if (!open || !canOpen("manual")) return;
    let on = true;
    api<{ id: string; status: string }[]>("GET", "/api/manual/books")
      .then((books) => {
        const selected =
          books.find((book) => book.status === "current") ?? books[0];
        if (!selected) {
          if (on) {
            setManualSections([]);
            setManualBookId("");
            setManualLoaded(true);
          }
          return null;
        }
        return api<{
          pages: { id: string; section: string; title: string }[];
        }>("GET", `/api/manual/books/${encodeURIComponent(selected.id)}`).then(
          (book) => {
            if (on) {
              setManualSections(book.pages);
              setManualBookId(selected.id);
              setManualLoaded(true);
            }
            return null;
          },
        );
      })
      .catch((e: unknown) => {
        if (on) {
          setManualSections([]);
          setManualBookId("");
          setManualError(
            e instanceof Error
              ? e.message
              : "Policy manual sections could not be searched.",
          );
        }
      });
    return () => {
      on = false;
    };
  }, [open]);
  const pick = (to: string) => {
    changeOpen(false);
    go(to);
  };
  const casesLoading = open && canCases() && cases === null && !casesError;
  const manualLoading =
    open && canOpen("manual") && !manualLoaded && !manualError;
  const nested = nestedDestinations().filter(
    (destination) =>
      !["qa-error-rates", "qa-corrections-due"].includes(destination.key) ||
      qaHasErrors !== false,
  );
  const chooseDestination = (destination: NestedDestination) => {
    if (destination.caseTab) {
      setCasePickerTab(destination.caseTab);
      return;
    }
    pick(destinationHref(destination));
  };
  const manualBookHref = (section: string) => {
    const params = new URLSearchParams({ tab: "read", section });
    if (manualBookId) params.set("book", manualBookId);
    return `/manual?${params}`;
  };
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="overflow-hidden" bodyClassName="p-0">
        <DialogTitle className="sr-only">
          Find a page, section or case
        </DialogTitle>
        <DialogDescription className="sr-only">
          Type a page or workspace section, a manual section, a review number,
          household head or office, then press Enter.
        </DialogDescription>
        <Command key={casePickerTab ?? "destinations"}>
          <CommandInput
            aria-label="Find a page, section or case"
            placeholder={
              casePickerTab
                ? "Find a case by number or household"
                : "Find a page, section or case"
            }
          />
          <CommandList>
            <CommandEmpty>
              {casePickerTab
                ? casesLoading
                  ? "Loading all authorized cases…"
                  : casesError
                    ? "The case list could not be searched. Use Cases below to browse authorized records."
                    : cases === null
                      ? "Open Cases to browse your authorized case list."
                      : "No authorized case matches this search."
                : casesError
                  ? "No page matched. The case list could not be searched; use Cases below to search authorized records."
                  : "Nothing matches. Try a page name, a section, a review number or a household head."}
            </CommandEmpty>
            {casePickerTab ? (
              <>
                {(cases ?? []).length > 0 && (
                  <CommandGroup heading="Choose a case">
                    {(cases ?? []).map((c) => (
                      <CommandItem
                        key={c.id}
                        value={`case ${c.reviewNo} ${c.head} ${c.office} ${c.stageName} ${c.due}`}
                        onSelect={() =>
                          pick(
                            `/case/${c.id}?tab=${encodeURIComponent(casePickerTab)}`,
                          )
                        }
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
                <CommandGroup>
                  <CommandItem
                    value="back to page and section search"
                    onSelect={() => setCasePickerTab(null)}
                  >
                    Back to page and section search
                  </CommandItem>
                </CommandGroup>
              </>
            ) : (
              <>
                {jumpGroups().map((g) => (
                  <CommandGroup key={g.key} heading={g.heading}>
                    {g.items.map((x) => (
                      <CommandItem
                        key={x.to}
                        value={`${g.more ? MORE_GROUP + " " : ""}${x.group} ${x.label}`}
                        onSelect={() => pick(x.to)}
                      >
                        {navIcon(x.key)}
                        <span className="ml-2">{x.label}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ))}
                {nested.length > 0 && (
                  <CommandGroup heading="Workspace sections">
                    {nested.map((destination) => (
                      <CommandItem
                        key={destination.key}
                        value={`${destination.label} ${destination.terms ?? ""} ${destination.page}`}
                        onSelect={() => chooseDestination(destination)}
                      >
                        <span className="min-w-0 flex-1">
                          {destination.label}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {destination.page}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
                {manualSections.length > 0 && (
                  <CommandGroup heading="Current manual sections">
                    {manualSections.map((section) => (
                      <CommandItem
                        key={section.id}
                        value={`policy manual section ${section.section} ${section.title}`}
                        onSelect={() => pick(manualBookHref(section.section))}
                      >
                        <span className="min-w-0 flex-1">
                          Section {section.section} · {section.title}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          Policy manual
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
                <CommandGroup heading="Public resources">
                  <CommandItem
                    value="public benefits glossary plain language terms"
                    onSelect={() => {
                      changeOpen(false);
                      window.location.assign(PUBLIC_POLICY_GLOSSARY_PATH);
                    }}
                  >
                    Public benefits glossary
                  </CommandItem>
                </CommandGroup>
              </>
            )}
            {canCases() && canOpen("case") && (
              <CommandGroup heading="Casework">
                <CommandItem
                  value="browse all cases casework"
                  onSelect={() => pick("/cases")}
                >
                  <span>Browse all cases</span>
                </CommandItem>
              </CommandGroup>
            )}
            {!casePickerTab &&
              canCases() &&
              canOpen("case") &&
              (cases ?? []).length > 0 && (
                <CommandGroup heading="Cases">
                  {(cases ?? []).map((c) => (
                    <CommandItem
                      key={c.id}
                      value={`case ${c.reviewNo} ${c.head} ${c.office} ${c.stageName} ${c.due}`}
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
        {canCases() && (
          <p
            role={casesError ? "alert" : "status"}
            className="border-t px-4 py-2 text-xs text-muted-foreground"
          >
            {casesError
              ? `Authorized cases could not be loaded. ${casesError}`
              : casesLoading
                ? "Loading all cases you are allowed to read…"
                : cases === null
                  ? "Open Cases to search your authorized case list."
                  : `${cases.length} authorized case${cases.length === 1 ? "" : "s"} available, including closed cases.`}
          </p>
        )}
        {canOpen("manual") && (
          <p
            role={manualError ? "alert" : "status"}
            className="border-t px-4 py-2 text-xs text-muted-foreground"
          >
            {manualError
              ? `Policy manual sections could not be loaded. ${manualError}`
              : manualLoading
                ? "Loading sections from the current policy manual…"
                : manualSections.length
                  ? `${manualSections.length} current policy manual sections are searchable.`
                  : "No current policy manual sections are available to search."}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
