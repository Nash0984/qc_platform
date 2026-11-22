// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Presents plain-language benefits terms and links to official policy.
 * @module pages/public_policy_glossary
 * @remarks
 * Data handled: the public glossary response only. Search stays in the browser.
 * Access: public; does not start the staff session or query the source inventory.
 */
import {BookOpen} from 'lucide-react';
import {useEffect, useState} from 'react';
import {
  PUBLIC_POLICY_GLOSSARY_API,
  type PublicPolicyGlossary,
} from '../../shared/public_policy_glossary.js';

type GlossaryState = PublicPolicyGlossary | 'loading' | 'error';
const REQUEST_TIMEOUT_MS = 10_000;

export default function PublicPolicyGlossaryPage() {
  const [glossary, setGlossary] = useState<GlossaryState>('loading');
  const [search, setSearch] = useState('');
  const [attempt, setAttempt] = useState(0);
  const productName = typeof glossary === 'object' ? glossary.productName : '';

  useEffect(() => {
    document.title = productName
      ? `Public benefits glossary · ${productName}`
      : 'Public benefits glossary';
  }, [productName]);

  useEffect(() => {
    const request = new AbortController();
    const timeout = window.setTimeout(() => {
      request.abort();
      setGlossary('error');
    }, REQUEST_TIMEOUT_MS);
    void fetch(PUBLIC_POLICY_GLOSSARY_API, {
      credentials: 'omit',
      signal: request.signal,
    })
      .then(async response => {
        if (!response.ok) throw new Error('Glossary request failed');
        return (await response.json()) as PublicPolicyGlossary;
      })
      .then(
        data => {
          if (!request.signal.aborted) setGlossary(data);
        },
        () => {
          if (!request.signal.aborted) setGlossary('error');
        },
      )
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      request.abort();
    };
  }, [attempt]);

  const needle = search.trim().toLocaleLowerCase('en-US');
  const visible =
    typeof glossary === 'object'
      ? glossary.terms.filter(({term, definition, sources}) =>
          [term, definition, ...sources.map(source => source.label)]
            .join(' ')
            .toLocaleLowerCase('en-US')
            .includes(needle),
        )
      : [];

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-5 py-2 sm:px-8">
          <span className="font-semibold">{productName}</span>
          <a
            className="usa-link inline-flex min-h-11 items-center text-sm"
            href="/"
          >
            Staff sign-in
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-6 sm:px-8 sm:py-10">
        <div className="rounded-xl border bg-accent p-5 text-accent-foreground sm:p-7">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <BookOpen aria-hidden="true" className="size-5" />
            Benefits reference
          </div>
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl">
            Public benefits glossary
          </h1>
          <p className="mt-3 leading-relaxed">
            Get to know terms you might see when applying for benefits, asking
            for a hearing, or reading about how payments are checked. Each
            definition links to an official regulation.
          </p>
          <p className="mt-3 text-sm">
            This guide does not decide who qualifies. Rules can vary by program,
            location, and date.
          </p>
        </div>
        {glossary === 'loading' && <p role="status">Loading glossary…</p>}
        {glossary === 'error' && (
          <>
            <p role="alert">The glossary could not load.</p>
            <button
              className="usa-button usa-button--outline"
              type="button"
              onClick={() => {
                setGlossary('loading');
                setAttempt(n => n + 1);
              }}
            >
              Try again
            </button>
          </>
        )}
        {typeof glossary === 'object' && (
          <>
            <label
              className="mt-6 block font-semibold"
              htmlFor="public-glossary-search"
            >
              Search glossary
            </label>
            <input
              className="mt-2 block min-h-12 w-full rounded-md border border-input bg-background px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              id="public-glossary-search"
              type="search"
              placeholder="Try “renewal” or “proof”"
              value={search}
              onChange={event => setSearch(event.currentTarget.value)}
            />
            <p
              role="status"
              className="mb-3 mt-2 text-sm text-muted-foreground"
            >
              {visible.length
                ? `Showing ${visible.length} of ${glossary.terms.length} terms.`
                : 'No terms match your search.'}
            </p>
            {visible.length > 0 && (
              <dl className="grid gap-3">
                {visible.map(({key, term, definition, sources}) => (
                  <div
                    key={key}
                    className="rounded-lg border bg-card px-4 pt-4 text-card-foreground sm:px-5"
                  >
                    <dt className="text-lg font-semibold">{term}</dt>
                    <dd className="m-0 mt-1 leading-relaxed">{definition}</dd>
                    <dd className="m-0 mt-1 flex flex-wrap items-center gap-x-2 text-sm">
                      <span className="text-muted-foreground">
                        Official source:
                      </span>
                      {sources.map(({label, url}) => (
                        <a
                          className="usa-link inline-flex min-h-11 items-center"
                          key={url}
                          href={url}
                        >
                          {label}
                        </a>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </>
        )}
      </main>
    </div>
  );
}
