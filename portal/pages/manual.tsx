// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file The living policy manual: source text and linked rules alongside one persistent streaming conversation, with section context, case-engine figures, flags, edition changes and setup.
 * @module pages/manual
 * @see X-19.1; X-19.4
 * @remarks
 * Data handled: public policy text, staff notes and, when a person comes from a case, that case's id. Questions go to policy chat, which removes Social Security numbers before storing. Nothing is kept in the browser.
 * Access: case:read:assigned, config:read or param:propose to read, ask and flag; param:propose to set up profiles and load editions; the HG-7 director step to decide a flag. Enforced by App and the server.
 */
import { safely } from "@/lib/safely";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api, has, hasAny, fmtD, roleName } from "@/lib/api";
import { useApi, useUrlParam, useUrlParamState, useUrlTab } from "@/lib/hooks";
import { BookOpen, Copy, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Actions,
  AreaField,
  Form,
  PickField,
  TextField,
} from "@/components/app/form";
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import ManualSetup from "@/components/app/manual_setup";
import PolicyChat from "@/pages/policy_chat";
import "./manual.css";

const err = (e: unknown) => toast.error((e as Error).message);

/** The case the person came from, when they opened the manual from a case page; it travels with questions and flags. */
export default function Manual({
  caseId,
}: {
  go?: (to: string) => void;
  caseId?: string;
}) {
  const mayRead = hasAny("case:read:assigned", "config:read", "param:propose");
  const [chatContext, setChatContext] = useState<
    { section: string; title: string } | undefined
  >();
  const [readerOpen, setReaderOpen] = useState(false);
  const pendingChatFocus = useRef(false);
  const [requestedBook, setRequestedBook] = useUrlParamState("book");
  const manualId = requestedBook ?? "";
  const [tab, setTab] = useUrlTab("read", [
    "read",
    ...(mayRead ? ["flags"] : []),
    ...(has("param:propose") ? ["setup"] : []),
  ]);
  const changeTab = (next: string) => {
    if (next !== "read") setReaderOpen(false);
    setTab(next);
  };
  const askSection = (page?: ManualPage) => {
    if (!page) {
      setChatContext(undefined);
      return;
    }
    setChatContext({ section: page.section, title: page.title });
    pendingChatFocus.current = true;
    setReaderOpen(false);
  };
  const returnToSection = (sectionId: string) => {
    setReaderOpen(true);
    let attempts = 60;
    const reveal = () => {
      const section = document.getElementById(`s-${sectionId}`);
      if (section) {
        section.scrollIntoView({
          block: "start",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
        });
        section.focus({ preventScroll: true });
      } else if (attempts-- > 0) {
        window.requestAnimationFrame(reveal);
      }
    };
    window.requestAnimationFrame(reveal);
  };
  return (
    <div className="pm-manual">
      <PageHead
        title="Living policy manual"
        sub="Read policy, ask questions, and see the rules and case calculations QC uses."
      />
      <Tabs value={tab} onValueChange={changeTab}>
        <TabsList className="pm-manual-tabs mb-4">
          <TabsTrigger value="read">Read and ask</TabsTrigger>
          {mayRead && (
            <TabsTrigger value="flags">Flags and changes</TabsTrigger>
          )}
          {has("param:propose") && (
            <TabsTrigger value="setup">Set up</TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="read">
          <div className="pm-read-workspace grid min-w-0 gap-6">
            <aside
              id="manual-conversation"
              aria-label="Questions about the living policy manual"
              className="pm-chat-panel min-w-0 self-start"
            >
              <div className="pm-chat-panel-head">
                <div>
                  <p className="pm-chat-kicker">Manual and rules engine</p>
                  <h2 className="text-xl font-bold">Ask about policy</h2>
                </div>
                <div className="pm-chat-panel-actions">
                  <span className="pm-chat-status">Advisory only</span>
                  {mayRead && (
                    <Button
                      type="button"
                      variant="outline"
                      className="pm-reader-trigger"
                      aria-expanded={readerOpen}
                      onClick={() => setReaderOpen(true)}
                    >
                      <BookOpen aria-hidden="true" size={16} />
                      Open policy reader
                    </Button>
                  )}
                </div>
              </div>
              <p className="mb-3 mt-1 text-sm text-muted-foreground">
                Answers cite policy and use QC’s rules engine. A person makes
                every eligibility decision.
              </p>
              {chatContext && (
                <div className="pm-context-notice mb-3 text-sm">
                  <span>
                    Question context: Section {chatContext.section} —{" "}
                    {chatContext.title}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="link"
                      size="sm"
                      className="px-0"
                      onClick={() => {
                        returnToSection(chatContext.section);
                      }}
                    >
                      Return to section
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setChatContext(undefined)}
                    >
                      Clear section context
                    </Button>
                  </div>
                </div>
              )}
              <PolicyChat
                key={caseId ?? "general"}
                embedded
                contextCaseId={caseId}
                sectionContext={chatContext}
              />
              {!mayRead && (
                <Banner>
                  You can ask about policy here. Reading loaded manual editions
                  requires your agency’s manual access permission.
                </Banner>
              )}
            </aside>
          </div>
          {mayRead && (
            <Sheet open={readerOpen} onOpenChange={setReaderOpen}>
              <SheetContent
                id="manual-reader"
                className="pm-reader-sheet pm-manual overflow-y-auto"
                onCloseAutoFocus={(event) => {
                  if (!pendingChatFocus.current) return;
                  pendingChatFocus.current = false;
                  event.preventDefault();
                  window.requestAnimationFrame(() => {
                    const composer = document.getElementById("chat-q");
                    composer?.scrollIntoView({
                      block: "center",
                      behavior: matchMedia("(prefers-reduced-motion: reduce)")
                        .matches
                        ? "auto"
                        : "smooth",
                    });
                    composer?.focus({ preventScroll: true });
                  });
                }}
              >
                <SheetHeader className="pm-reader-sheet-head">
                  <SheetTitle>Policy reader</SheetTitle>
                  <SheetDescription>
                    Browse loaded editions and follow each section’s linked
                    rules. Asking about a section returns you to this
                    conversation.
                  </SheetDescription>
                </SheetHeader>
                <div className="pm-reader-sheet-body">
                  <Reader
                    selectedId={manualId}
                    onSelectId={setRequestedBook}
                    caseId={caseId}
                    toSetup={() => changeTab("setup")}
                    onAsk={askSection}
                  />
                </div>
              </SheetContent>
            </Sheet>
          )}
        </TabsContent>
        {mayRead && (
          <TabsContent value="flags">
            <div className="pm-manual-subpage">
              <Flags />
            </div>
          </TabsContent>
        )}
        {has("param:propose") && (
          <TabsContent value="setup">
            <div className="pm-manual-subpage">
              <ManualSetup />
            </div>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

interface ManualRule {
  id: string;
  title: string;
  kind: string;
  tier: string | number;
  approvedBy?: string | null;
  value?: unknown;
  expr?: unknown;
  citation?: string | null;
  jurisdiction?: string;
  status?: string;
  unit?: string | null;
  effective: { from: string; to?: string | null };
}
interface ManualLink {
  id: string;
  kind: string;
  ref: string;
  label: string;
}
interface ManualPage {
  id: string;
  section: string;
  title: string;
  text: string;
  openFlags: number;
  rules: ManualRule[];
  links: ManualLink[];
}
interface ManualBook {
  sha256: string;
  title: string;
  edition: string;
  effectiveOn?: string | null;
  pages: ManualPage[];
  notPlaced: { id: string; title: string }[];
}
interface ManualFlag {
  id: string;
  book: string;
  edition: string;
  section: string;
  pageTitle: string;
  kind: string;
  raisedBy?: string | null;
  raisedAt: string;
  caseId?: string | null;
  ruleId?: string | null;
  note: string;
  canDecide: boolean;
  blockedBy?: string | null;
}

function sectionMatches(p: ManualPage, query: string) {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return true;
  const searchable = [
    p.section,
    p.title,
    p.text,
    ...p.rules.flatMap((r) => [
      r.title,
      r.kind,
      r.unit ?? "",
      typeof r.value === "string" || typeof r.value === "number"
        ? String(r.value)
        : "",
      String(r.effective.from),
      String(r.effective.to ?? ""),
      String(r.tier),
    ]),
  ]
    .join(" ")
    .toLocaleLowerCase();
  return searchable.includes(term);
}

function Reader({
  selectedId,
  onSelectId,
  caseId,
  toSetup,
  onAsk,
}: {
  selectedId: string;
  onSelectId: (id: string) => void;
  caseId?: string;
  toSetup: () => void;
  onAsk: (page?: ManualPage) => void;
}) {
  const books =
    useApi<{ id: string; family: string; edition: string; status: string }[]>(
      "/api/manual/books",
    );
  if (books.loading) return <Loading />;
  if (books.error) return <ErrorBox e={books.error} />;
  if (!books.data?.length)
    return has("param:propose") ? (
      <Empty>
        No manual is loaded yet.
        <div className="mt-3">
          <Button onClick={toSetup}>Load a manual</Button>
        </div>
      </Empty>
    ) : (
      <Empty>
        No manual is loaded yet. Policy staff or the {roleName("qc_director")}{" "}
        can load one. Ask them, or select Help and contacts.
      </Empty>
    );
  const foundCurrent = books.data.find((b) => b.status === "current")?.id;
  const cur = selectedId.length
    ? selectedId
    : foundCurrent?.length
      ? foundCurrent
      : books.data[0].id;
  const currentBook = books.data.find((b) => b.id === cur) ?? books.data[0];
  const editions = books.data.filter((b) => b.family === currentBook.family);
  return (
    <>
      <div className="pm-edition-selector">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            Choose a manual edition
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Older editions remain available for reference and comparison.
          </p>
        </div>
        <PickField
          label="Manual"
          value={cur}
          onChange={(v: string) => {
            onSelectId(v);
            onAsk();
          }}
          className="w-full sm:max-w-md"
          options={books.data.map((b) => ({
            value: b.id,
            label: `${b.family} · ${b.edition}${b.status === "superseded" ? " (older edition)" : ""}`,
          }))}
        />
      </div>
      <Book
        key={cur}
        id={cur}
        caseId={caseId}
        onAsk={onAsk}
        family={currentBook.family}
        status={currentBook.status}
        editions={editions}
        onSelectEdition={(editionId) => {
          onSelectId(editionId);
          onAsk();
        }}
      />
    </>
  );
}

function Book({
  id,
  caseId,
  onAsk,
  family,
  status,
  editions,
  onSelectEdition,
}: {
  id: string;
  caseId?: string;
  onAsk: (page?: ManualPage) => void;
  family: string;
  status: string;
  editions: { id: string; family: string; edition: string; status: string }[];
  onSelectEdition: (id: string) => void;
}) {
  const { data, error, loading, reload } = useApi<ManualBook>(
    `/api/manual/books/${id}`,
    [id],
  );
  const [query, setQuery] = useState("");
  const [contentsOpen, setContentsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [fontScale, setFontScale] = useState(1);
  const [wideText, setWideText] = useState(false);
  const sectionInUrl = useUrlParam("section");
  const [activeSection, setActiveSection] = useState(sectionInUrl ?? "");
  const book = data;
  const pageSections = book?.pages;
  const pages = book?.pages.filter((p) => sectionMatches(p, query)) ?? [];
  const unplaced =
    book?.notPlaced.filter((r) =>
      r.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    ) ?? [];

  useEffect(() => {
    if (!sectionInUrl || !pageSections?.some((p) => p.section === sectionInUrl))
      return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(`s-${sectionInUrl}`);
      target?.scrollIntoView({ block: "start" });
      target?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pageSections, sectionInUrl]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !pageSections) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top,
          )[0];
        const section = visible?.target.getAttribute("data-manual-section");
        if (section) setActiveSection(section);
      },
      { rootMargin: "-12% 0px -72% 0px" },
    );
    pageSections.forEach((p) => {
      const el = document.getElementById(`s-${p.section}`);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [pageSections]);

  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (!book) return <Empty>No manual could be loaded.</Empty>;

  const jumpTo = (section: string) => {
    setActiveSection(section);
    const [route, rawQuery] = window.location.hash.split("?");
    const params = new URLSearchParams(rawQuery ?? "");
    params.set("tab", "read");
    params.set("section", section);
    const next = `${window.location.pathname}${window.location.search}${route || "#/manual"}?${params}`;
    if (
      window.location.pathname +
        window.location.search +
        window.location.hash !==
      next
    ) {
      window.history.pushState(null, "", next);
      window.dispatchEvent(new Event("qc:tab"));
    }
    document
      .getElementById(`s-${section}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const copySectionLink = async (section: string) => {
    const [route, rawQuery] = window.location.hash.split("?");
    const params = new URLSearchParams(rawQuery ?? "");
    params.set("tab", "read");
    params.set("section", section);
    const href = `${window.location.origin}${window.location.pathname}${window.location.search}${route || "#/manual"}?${params}`;
    try {
      await navigator.clipboard.writeText(href);
      toast.success("Section link copied");
    } catch {
      toast.error("Could not copy this link. Check browser clipboard access.");
    }
  };

  return (
    <div className="pm-book-card overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <header className="pm-book-header flex flex-col gap-4 border-b border-border bg-secondary/60 px-5 py-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            Policy source
          </p>
          <h2 className="mt-1 break-words text-2xl font-bold tracking-tight">
            {book.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Edition {book.edition}
            {book.effectiveOn
              ? ` · in effect from ${fmtD(String(book.effectiveOn).slice(0, 10))}`
              : ""}{" "}
            · {book.pages.length} sections
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="rounded-full border border-primary/30 bg-background px-3 py-1.5 font-semibold text-primary">
            {pages.length} {query.trim() ? "matches" : "sections shown"}
          </span>
          <span className="rounded-full border border-border bg-background px-3 py-1.5 text-muted-foreground">
            {book.pages.reduce((total, p) => total + p.rules.length, 0)} linked
            rules
          </span>
          <span className="pm-edition-status rounded-full border border-border bg-background px-3 py-1.5 text-muted-foreground">
            {status === "current" ? "Current edition" : "Older edition"}
          </span>
        </div>
      </header>

      <details className="pm-source-fingerprint">
        <summary>Source text fingerprint · SHA-256</summary>
        <code>{book.sha256}</code>
        <p>
          This fingerprint identifies the exact text loaded. It does not verify
          who issued the source or approve its policy content.
        </p>
      </details>

      <section className="pm-reading-controls" aria-label="Reading controls">
        <fieldset className="pm-control-group">
          <legend className="sr-only">Text size</legend>
          <span className="text-xs font-bold uppercase tracking-wide">
            Reading
          </span>
          <Button
            type="button"
            variant="plain"
            size="none"
            className="pm-reading-control"
            aria-label="Decrease policy text size"
            disabled={fontScale <= 0.9}
            onClick={() =>
              setFontScale((value) => Math.max(0.9, +(value - 0.1).toFixed(1)))
            }
          >
            A−
          </Button>
          <Button
            type="button"
            variant="plain"
            size="none"
            className="pm-reading-control"
            aria-label="Increase policy text size"
            disabled={fontScale >= 1.3}
            onClick={() =>
              setFontScale((value) => Math.min(1.3, +(value + 0.1).toFixed(1)))
            }
          >
            A+
          </Button>
        </fieldset>
        <div className="pm-control-group">
          <Button
            type="button"
            variant="plain"
            size="none"
            className="pm-reading-control"
            aria-pressed={wideText}
            onClick={() => setWideText((value) => !value)}
          >
            {wideText ? "Standard text width" : "Wide text"}
          </Button>
          <Button
            type="button"
            variant="plain"
            size="none"
            className="pm-reading-control"
            aria-expanded={historyOpen}
            aria-controls="manual-edition-history"
            onClick={() => setHistoryOpen((value) => !value)}
          >
            {historyOpen ? "Hide edition history" : "Edition history"}
          </Button>
        </div>
      </section>

      <section
        id="manual-edition-history"
        hidden={!historyOpen}
        className="pm-edition-history"
        aria-label={`Loaded editions of ${family}`}
      >
        <h3 className="font-bold text-foreground">Loaded editions</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Select an edition to read its stored source text and linked rules.
        </p>
        {editions.length > 1 ? (
          <ul className="pm-edition-history-list">
            {editions.map((edition) => (
              <li key={edition.id}>
                <Button
                  type="button"
                  variant="plain"
                  size="none"
                  className="pm-edition-option w-full"
                  aria-pressed={edition.id === id}
                  onClick={() => onSelectEdition(edition.id)}
                >
                  <span>Edition {edition.edition}</span>
                  <span className="text-xs text-muted-foreground">
                    {edition.status === "current" ? "Current" : "Older edition"}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-lg border border-border bg-background p-3 text-sm text-muted-foreground">
            No other editions are loaded for this manual.
          </p>
        )}
      </section>

      <div className="pm-book-layout grid min-w-0 gap-5 p-3 sm:p-5">
        <Button
          type="button"
          variant="plain"
          size="none"
          className="pm-contents-toggle"
          aria-expanded={contentsOpen}
          aria-controls="manual-contents-panel"
          onClick={() => setContentsOpen((value) => !value)}
        >
          {contentsOpen ? "Hide contents" : `Contents · ${pages.length}`}
        </Button>
        <aside
          id="manual-contents-panel"
          className={`pm-contents-panel h-fit rounded-xl border border-border bg-secondary/35 p-3 ${
            contentsOpen ? "is-open" : ""
          }`}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="font-bold">Contents</h3>
            <span className="text-xs text-muted-foreground">
              {pages.length} of {book.pages.length}
            </span>
          </div>
          <Label htmlFor="manual-search" className="sr-only">
            Search this manual
          </Label>
          <div className="flex items-center gap-2 rounded-lg border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
            <Search
              aria-hidden="true"
              size={17}
              className="shrink-0 text-muted-foreground"
            />
            <Input
              id="manual-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setQuery("");
              }}
              placeholder="Search sections and rules"
              className="mt-0! h-11! max-w-none! border-0! bg-transparent! px-0! float-none! min-h-11 min-w-0 flex-1 text-base outline-hidden! placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
              aria-describedby="manual-search-count"
            />
            {query && (
              <Button
                type="button"
                variant="plain"
                size="none"
                onClick={() => setQuery("")}
                aria-label="Clear manual search"
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
              >
                <X aria-hidden="true" size={16} />
              </Button>
            )}
          </div>
          <p
            id="manual-search-count"
            className="mt-2 text-xs text-muted-foreground"
            aria-live="polite"
          >
            {query.trim()
              ? `${pages.length} matching section${pages.length === 1 ? "" : "s"}`
              : "Search section text, titles, and linked rules."}
          </p>
          <nav
            aria-label="Manual contents"
            className="mt-3 max-h-[60vh] overflow-y-auto"
          >
            {pages.length ? (
              <ul className="space-y-1">
                {pages.map((p) => (
                  <li key={p.id}>
                    <Button
                      type="button"
                      variant="plain"
                      size="none"
                      aria-current={
                        activeSection === p.section ? "location" : undefined
                      }
                      onClick={() => jumpTo(p.section)}
                      className={`flex min-h-11 w-full items-start gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ${
                        activeSection === p.section
                          ? "bg-primary/10 font-semibold text-primary"
                          : "text-foreground hover:bg-background"
                      }`}
                    >
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {p.section}
                      </span>
                      <span className="min-w-0">{p.title}</span>
                      {p.openFlags > 0 && (
                        <Chip
                          tone="warn"
                          className="ml-auto mr-0 shrink-0 rounded-full border-0 px-2 py-0.5 text-xs font-semibold normal-case"
                        >
                          {p.openFlags}
                        </Chip>
                      )}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg bg-background p-3 text-sm text-muted-foreground">
                No sections match. Try another search.
              </p>
            )}
          </nav>
          <p className="mt-4 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
            Each rule stays connected to the manual section it came from.
          </p>
        </aside>

        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-muted-foreground">
            <span>Source text and derived rules</span>
            <span>{book.pages.length} total sections</span>
          </div>
          {pages.length ? (
            <div
              className={`mx-auto divide-y divide-border ${wideText ? "max-w-none" : "max-w-4xl"}`}
            >
              {pages.map((p) => (
                <Section
                  key={p.id}
                  p={p}
                  reload={safely(reload)}
                  caseId={caseId}
                  onAsk={() => onAsk(p)}
                  onCopyLink={safely(() => copySectionLink(p.section))}
                  fontScale={fontScale}
                  wideText={wideText}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-secondary/30 px-5 py-10 text-center">
              <h3 className="font-bold">No matching sections</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Clear the search or try a different word.
              </p>
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => setQuery("")}
              >
                Clear search
              </Button>
            </div>
          )}
          {unplaced.length > 0 && (
            <Panel
              title="Rules not placed in any manual"
              hint="No loaded manual names a section for these rules yet."
              className="mt-6 rounded-xl"
            >
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {unplaced.slice(0, 200).map((r) => (
                  <li key={r.id}>{r.title}</li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function Section({
  p,
  reload,
  caseId,
  onCopyLink,
  onAsk,
  fontScale,
  wideText,
}: {
  p: ManualPage;
  reload: () => void;
  caseId?: string;
  onCopyLink: () => void;
  onAsk: () => void;
  fontScale: number;
  wideText: boolean;
}) {
  const [flag, setFlag] = useState(false);
  return (
    <section
      id={`s-${p.section}`}
      data-manual-section={p.section}
      aria-labelledby={`manual-section-${p.section}`}
      tabIndex={-1}
      className="pm-section scroll-mt-6 py-7 sm:py-8"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold tracking-wide text-muted-foreground">
            SECTION {p.section}
          </p>
          <h2
            id={`manual-section-${p.section}`}
            className="mt-1 text-xl font-bold tracking-tight sm:text-2xl"
          >
            {p.title}
          </h2>
          {p.openFlags > 0 && (
            <Chip tone="warn" className="mt-2">
              {p.openFlags} open flag{p.openFlags === 1 ? "" : "s"}
            </Chip>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCopyLink}
          aria-label={`Copy a link to section ${p.section}, ${p.title}`}
          className="shrink-0"
        >
          <Copy aria-hidden="true" size={16} />
          Copy section link
        </Button>
      </div>
      <p className="mt-4 max-w-3xl text-sm text-muted-foreground">
        Laws and yearly dollar amounts can change before this text does. Check
        what is in force today before you use a figure.
      </p>
      <div
        className={`pm-section-source-text mt-4 whitespace-pre-line text-base leading-8 text-foreground ${
          wideText ? "max-w-none" : "max-w-3xl"
        }`}
        style={{ fontSize: `${1.0625 * fontScale}rem` }}
      >
        {p.text}
      </div>
      {p.rules.length > 0 && (
        <div className="pm-rule-card mt-5 overflow-hidden rounded-xl border border-primary/20 bg-secondary/30">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/70 px-4 py-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-primary">
                Connected to this source
              </p>
              <h3 className="mt-0.5 font-semibold">
                Rules built from section {p.section}
              </h3>
            </div>
            <span className="rounded-full border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
              {p.rules.length} linked rule{p.rules.length === 1 ? "" : "s"}
            </span>
          </div>
          <ul className="divide-y divide-border">
            {p.rules.map((r) => (
              <li
                key={r.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-semibold">{r.title}</p>
                  <code className="pm-rule-id mt-1 block">{r.id}</code>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {r.kind === "parameter" ? "Value" : "Formula"}
                    {r.kind === "parameter" &&
                    (typeof r.value === "number" || typeof r.value === "string")
                      ? ` · ${String(r.value)}${r.unit ? ` ${r.unit}` : ""}`
                      : ""}
                  </p>
                  {r.citation ? (
                    <p className="mt-2 text-sm text-foreground">
                      <span className="font-semibold">Source citation: </span>
                      {r.citation}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-warn">
                      No source citation is recorded for this rule.
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {r.jurisdiction && (
                      <span>Jurisdiction {r.jurisdiction}</span>
                    )}
                    {r.status && <span>Rule status {r.status}</span>}
                  </div>
                  {r.kind !== "parameter" &&
                    r.expr !== null &&
                    r.expr !== undefined && (
                      <details className="pm-rule-details mt-2">
                        <summary>View the rules-engine expression</summary>
                        <pre>{JSON.stringify(r.expr, null, 2)}</pre>
                      </details>
                    )}
                </div>
                <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <div>
                    <dt className="sr-only">Effective from</dt>
                    <dd>From {fmtD(String(r.effective.from).slice(0, 10))}</dd>
                  </div>
                  {r.effective.to && (
                    <div>
                      <dt className="sr-only">Effective to</dt>
                      <dd>To {fmtD(String(r.effective.to).slice(0, 10))}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="sr-only">Approved by</dt>
                    <dd>
                      {r.approvedBy
                        ? `Approved by ${r.approvedBy}`
                        : "No approver recorded"}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Links p={p} reload={reload} />
      <div className="mt-4">
        <Actions>
          <Button
            variant="outline"
            size="sm"
            aria-controls="manual-conversation"
            onClick={() => {
              onAsk();
              setFlag(false);
            }}
          >
            Ask about this section
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-expanded={flag}
            aria-controls={`manual-flag-${p.section}`}
            onClick={() => {
              setFlag(!flag);
            }}
          >
            Flag as unclear or wrong
          </Button>
        </Actions>
      </div>
      {flag && (
        <div
          id={`manual-flag-${p.section}`}
          role="region"
          aria-label={`Flag section ${p.section}`}
          className="pm-flag-region mt-4 rounded-xl border p-4"
        >
          <FlagBox
            p={p}
            caseId={caseId}
            done={() => {
              setFlag(false);
              reload();
            }}
          />
        </div>
      )}
    </section>
  );
}

function Links({ p, reload }: { p: ManualPage; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("screen");
  const [ref, setRef] = useState("");
  const [label, setLabel] = useState("");
  const can = has("param:propose");
  const add = async () => {
    try {
      await api("POST", "/api/manual/links", {
        pageId: p.id,
        kind,
        ref,
        label,
      });
      setRef("");
      setLabel("");
      setOpen(false);
      reload();
    } catch (e) {
      err(e);
    }
  };
  const del = async (id: string) => {
    try {
      await api("DELETE", `/api/manual/links/${id}`);
      reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <div className="mt-3 text-sm">
      {p.links.length > 0 && (
        <div className="rounded border p-3">
          <h3 className="mb-1 text-sm font-bold">
            Tests and screens built from this section
          </h3>
          <ul className="list-disc pl-5">
            {p.links.map((l) => (
              <li key={l.id}>
                {l.kind === "screen" ? (
                  <a className="underline" href={l.ref}>
                    {l.label}
                  </a>
                ) : (
                  <>{l.label}</>
                )}{" "}
                <Chip>{l.kind === "screen" ? "Screen" : "Test"}</Chip>
                {can && (
                  <Button
                    variant="link"
                    size="sm"
                    onClick={safely(() => del(l.id))}
                  >
                    Remove<span className="sr-only"> link {l.label}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {can && (
        <>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => setOpen(!open)}
          >
            Link a test or screen
          </Button>
          {open && (
            <Form className="mt-2" onSubmit={safely(add)}>
              <PickField
                label="What are you linking?"
                value={kind}
                onChange={setKind}
                options={[
                  { value: "screen", label: "A screen" },
                  { value: "test", label: "A test" },
                ]}
              />
              <TextField
                label={kind === "screen" ? "Screen address" : "Test file"}
                hint={
                  kind === "screen"
                    ? "For example #/payment-error-rate"
                    : "For example test/costshare.test.ts"
                }
                value={ref}
                onChange={(e) => setRef(e.target.value)}
              />
              <TextField
                label="Name to show"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
              <Actions>
                <Button
                  type="submit"
                  disabled={ref.trim().length < 2 || label.trim().length < 2}
                >
                  Save link
                </Button>
              </Actions>
            </Form>
          )}
        </>
      )}
    </div>
  );
}

function FlagBox({
  p,
  caseId: c,
  done,
}: {
  p: ManualPage;
  caseId?: string;
  done: () => void;
}) {
  const [note, setNote] = useState("");
  const send = async () => {
    try {
      await api("POST", "/api/manual/flags", { pageId: p.id, note, caseId: c });
      toast.success("Sent to the approval list");
      done();
    } catch (e) {
      err(e);
    }
  };
  return (
    <Form className="mt-3" onSubmit={safely(send)}>
      <AreaField
        label="What is unclear or wrong?"
        hint={c ? "This note will name the case you came from." : undefined}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
      />
      <Actions>
        <Button type="submit" disabled={note.trim().length < 5}>
          Send flag
        </Button>
      </Actions>
    </Form>
  );
}

function Flags() {
  const { data, error, loading, reload } = useApi<ManualFlag[]>(
    "/api/manual/flags?status=open",
  );
  const [note, setNote] = useState("");
  const decide = async (id: string, accept: boolean) => {
    try {
      await api("POST", `/api/manual/flags/${id}/decide`, { accept, note });
      toast.success(accept ? "Accepted" : "Dismissed");
      setNote("");
      void reload();
    } catch (e) {
      err(e);
    }
  };
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  return !data?.length ? (
    <Empty>No open flags.</Empty>
  ) : (
    <div className="space-y-4">
      <Banner tone="info">
        A director decides each item. The person who raised it cannot decide it.
      </Banner>
      <TextField
        className="max-w-xl"
        label="Reason for the decision"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {data.map((f) => (
        <Panel
          key={f.id}
          title={`${f.book} ${f.edition} · ${f.section} ${f.pageTitle}`}
          className="text-sm"
        >
          <p>
            {f.kind === "edition_change" ? (
              <Chip tone="warn">Newer edition changed this</Chip>
            ) : (
              <Chip>Flagged by staff</Chip>
            )}{" "}
            {f.raisedBy ?? ""} · {fmtD(String(f.raisedAt))}
            {f.caseId ? " · raised from a case" : ""}
            {f.ruleId ? " · about a rule built from this section" : ""}
          </p>
          <p className="mt-1">{f.note}</p>
          {f.canDecide ? (
            <Actions>
              <Button
                size="sm"
                disabled={note.trim().length < 5}
                onClick={safely(() => decide(f.id, true))}
              >
                Accept
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={note.trim().length < 5}
                onClick={safely(() => decide(f.id, false))}
              >
                Dismiss
              </Button>
            </Actions>
          ) : (
            <p className="mt-1 text-muted-foreground">{f.blockedBy}</p>
          )}
        </Panel>
      ))}
    </div>
  );
}
