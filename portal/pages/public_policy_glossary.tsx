// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Presents plain-language benefits terms and links to official policy.
 * @module pages/public_policy_glossary
 * @remarks
 * Data handled: the public glossary response only. Search stays in the browser.
 * Access: public; does not start the staff session or query the source inventory.
 */
import { ArrowUpRight, BookOpen } from "lucide-react";
import { useEffect, useState } from "react";
import "./public_policy_glossary.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PUBLIC_POLICY_GLOSSARY_API,
  type PublicPolicyGlossary,
} from "../../shared/public_policy_glossary.js";
import { applyAgencyAccent } from "@/design-systems/apply";

type GlossaryState = PublicPolicyGlossary | "loading" | "error";
const REQUEST_TIMEOUT_MS = 10_000;

export default function PublicPolicyGlossaryPage() {
  const [glossary, setGlossary] = useState<GlossaryState>("loading");
  const [search, setSearch] = useState("");
  const [attempt, setAttempt] = useState(0);
  const brand = typeof glossary === "object" ? glossary.brand : null;
  const productName = brand?.product ?? "";

  useEffect(() => {
    document.title = productName
      ? `Public benefits glossary · ${productName}`
      : "Public benefits glossary";
  }, [productName]);
  useEffect(() => {
    applyAgencyAccent(brand?.accent);
  }, [brand?.accent]);

  useEffect(() => {
    const request = new AbortController();
    const timeout = window.setTimeout(() => {
      request.abort();
      setGlossary("error");
    }, REQUEST_TIMEOUT_MS);
    void fetch(PUBLIC_POLICY_GLOSSARY_API, {
      credentials: "omit",
      signal: request.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Glossary request failed");
        return (await response.json()) as PublicPolicyGlossary;
      })
      .then(
        (data) => {
          if (!request.signal.aborted) setGlossary(data);
        },
        () => {
          if (!request.signal.aborted) setGlossary("error");
        },
      )
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      request.abort();
    };
  }, [attempt]);

  const needle = search.trim().toLocaleLowerCase("en-US");
  const visible =
    typeof glossary === "object"
      ? glossary.terms.filter(
          ({ term, definition, sources, jurisdiction, program }) =>
            [
              term,
              definition,
              jurisdiction ?? "",
              program ?? "",
              ...sources.map((source) => source.label),
            ]
              .join(" ")
              .toLocaleLowerCase("en-US")
              .includes(needle),
        )
      : [];

  return (
    <div className="glossary-entry">
      <header className="glossary-entry__topbar">
        <div className="glossary-entry__topbar-inner mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="glossary-entry__brand flex min-w-0 items-center gap-3">
            {brand?.logoUrl ? (
              <img
                src={brand.logoUrl}
                alt=""
                className="h-9 max-w-40 shrink-0 object-contain"
              />
            ) : (
              <span className="grid size-9 shrink-0 place-items-center rounded-sm border border-rail-fg/30 bg-rail-fg/10">
                <BookOpen aria-hidden="true" className="size-4" />
              </span>
            )}
            <div className="min-w-0">
              <p className="glossary-entry__brandline">
                {productName || "QC Platform"}
              </p>
              <p className="glossary-entry__agency text-xs opacity-75">
                {brand?.agency?.length
                  ? brand.agency
                  : "Public policy reference"}
              </p>
            </div>
          </div>
          <a
            className="glossary-entry__sign-in inline-flex min-h-11 shrink-0 items-center gap-2 text-sm font-semibold underline"
            href="/"
          >
            Staff sign-in
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-12 pt-7 sm:px-8 sm:pt-12">
        <section
          aria-labelledby="public-glossary-title"
          className="glossary-entry__hero px-5 py-8 sm:px-10 sm:py-12"
        >
          <div className="glossary-entry__hero-copy">
            <p className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-[0.12em] text-primary">
              <span className="h-px w-7 bg-primary" />
              Benefits reference
            </p>
            <h1 className="glossary-entry__title" id="public-glossary-title">
              Public benefits glossary
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed sm:text-lg">
              Clear explanations for terms you may see when applying for
              benefits, asking for a hearing, or reading how payments are
              checked.
            </p>
            <p className="mt-4 max-w-2xl border-l-2 border-primary/50 pl-3 text-sm leading-relaxed text-muted-foreground">
              This guide does not decide who qualifies. Rules can vary by
              program, location, and date. Official sources are linked with each
              definition.
            </p>
          </div>
        </section>

        <section aria-label="Search and glossary terms">
          {glossary === "loading" && (
            <div
              className="mt-8 space-y-3"
              role="status"
              aria-label="Loading glossary"
            >
              <p className="text-sm text-muted-foreground">Loading glossary…</p>
              <div className="glossary-entry__loading-row" aria-hidden="true" />
              <div className="glossary-entry__loading-row" aria-hidden="true" />
              <div className="glossary-entry__loading-row" aria-hidden="true" />
            </div>
          )}

          {glossary === "error" && (
            <div
              className="mt-8 rounded-sm border-l-4 border-destructive bg-background p-5 sm:p-6"
              role="alert"
            >
              <h2 className="text-lg font-semibold">
                The glossary could not load.
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Check your connection, then try again.
              </p>
              <Button
                variant="outline"
                className="mt-4"
                type="button"
                onClick={() => {
                  setGlossary("loading");
                  setAttempt((n) => n + 1);
                }}
              >
                Try again
              </Button>
            </div>
          )}

          {typeof glossary === "object" && (
            <>
              <div className="glossary-entry__search-panel p-4 sm:p-6">
                <Label
                  className="mb-2 block text-sm font-bold"
                  htmlFor="public-glossary-search"
                >
                  Search glossary
                </Label>
                <Input
                  className="glossary-entry__search mt-0! h-auto! max-w-none! block w-full text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  id="public-glossary-search"
                  type="search"
                  placeholder="Try “renewal” or “proof”"
                  value={search}
                  onChange={(event) => setSearch(event.currentTarget.value)}
                />
                <div className="glossary-entry__count-row mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p
                    className="glossary-entry__count text-sm"
                    role="status"
                    aria-live="polite"
                  >
                    {visible.length
                      ? `Showing ${visible.length} of ${glossary.terms.length} terms.`
                      : needle
                        ? "No terms match your search."
                        : "No terms are available right now."}
                  </p>
                  {needle && (
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      className="inline-flex min-h-11 items-center rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      onClick={() => setSearch("")}
                    >
                      Clear search
                    </Button>
                  )}
                </div>
              </div>

              {visible.length > 0 ? (
                <dl className="mt-7 grid gap-4 sm:gap-5">
                  {visible.map(
                    (
                      { key, term, definition, sources, jurisdiction, program },
                      index,
                    ) => (
                      <div
                        key={key}
                        className="glossary-entry__term min-w-0 break-words px-5 py-5 sm:px-7 sm:py-6"
                      >
                        <dt className="flex items-start gap-3">
                          <span
                            aria-hidden="true"
                            className="mt-1 font-mono text-xs font-semibold tracking-wide text-muted-foreground"
                          >
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span>{term}</span>
                        </dt>
                        <dd className="m-0 mt-3 max-w-4xl leading-relaxed">
                          {definition}
                        </dd>
                        {(Boolean(jurisdiction) || Boolean(program)) && (
                          <dd className="m-0 mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                            {jurisdiction && (
                              <span>Applies to: {jurisdiction}</span>
                            )}
                            {program && <span>Program: {program}</span>}
                          </dd>
                        )}
                        <dd className="glossary-entry__sources m-0 mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-sm">
                          <span className="font-semibold text-muted-foreground">
                            Official source
                          </span>
                          {sources.map(({ label, url }) => (
                            <a
                              className="usa-link inline-flex min-h-11 items-center gap-1 font-semibold"
                              key={url}
                              href={url}
                            >
                              {label}
                              <ArrowUpRight
                                aria-hidden="true"
                                className="size-3.5"
                              />
                            </a>
                          ))}
                        </dd>
                      </div>
                    ),
                  )}
                </dl>
              ) : (
                needle && (
                  <div className="glossary-entry__empty mt-5 p-6">
                    <p className="font-semibold">Try another search</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Search a different word or part of a definition.
                    </p>
                  </div>
                )
              )}
            </>
          )}
        </section>

        <footer className="mt-10 border-t border-border pt-5 text-sm text-muted-foreground">
          <p>
            Definitions are for general information. Use the linked official
            policy for the rule that applies to a specific program.
          </p>
          {brand?.legalFooter && <p className="mt-2">{brand.legalFooter}</p>}
          {(!!brand?.helpPhone || !!brand?.helpEmail) && (
            <p className="mt-2">
              {brand.helpPhone && `Help: ${brand.helpPhone}`}
              {brand.helpPhone && brand.helpEmail && " · "}
              {brand.helpEmail && (
                <a className="underline" href={`mailto:${brand.helpEmail}`}>
                  {brand.helpEmail}
                </a>
              )}
            </p>
          )}
          {brand?.privacyUrl && (
            <p className="mt-2">
              <a className="underline" href={brand.privacyUrl}>
                Privacy
              </a>
            </p>
          )}
        </footer>
      </main>
    </div>
  );
}
