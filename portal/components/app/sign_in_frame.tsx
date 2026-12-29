// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Wraps the sign-in form in the agency-branded sign-in screen, with the product name, logo and a notice that activity is recorded.
 * @module components/app/sign_in_frame
 * @remarks
 * Data handled: none. It shows only the product name, agency name and logo that its caller passes in.
 * Access: none. The sign-in screen shows before anyone signs in.
 */
import type { ReactNode } from "react";
import { ArrowUpRight, BookOpen, ShieldCheck } from "lucide-react";
import "./sign_in_frame.css";
import { PUBLIC_POLICY_GLOSSARY_PATH } from "../../../shared/public_policy_glossary.js";

export function SignInFrame({
  product = "QC Platform",
  agency,
  logoUrl,
  children,
}: {
  product?: string;
  agency?: string;
  logoUrl?: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-frame grid min-h-[100dvh] grid-rows-[auto_1fr] lg:grid-cols-[1.04fr_1fr] lg:grid-rows-1">
      <a
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2 focus:text-foreground focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <div className="auth-frame__mobile-brand flex min-h-14 items-center gap-2 px-5 text-sm font-semibold lg:hidden">
        {logoUrl ? (
          <img src={logoUrl} alt="" className="h-7 max-w-40 object-contain" />
        ) : (
          <ShieldCheck aria-hidden="true" className="h-5 w-5 shrink-0" />
        )}
        {product}
      </div>
      <aside
        aria-label="Staff sign-in information"
        className="auth-frame__rail relative hidden flex-col justify-between gap-12 overflow-hidden p-12 text-rail-fg lg:flex xl:p-16"
      >
        <img
          src="/login-plate.png"
          alt=""
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover opacity-30"
        />
        <div className="relative flex items-center gap-3 text-sm font-semibold">
          <span className="grid size-10 shrink-0 place-items-center rounded-md border border-rail-fg/30 bg-rail-fg/10">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt=""
                className="h-7 max-w-40 object-contain"
              />
            ) : (
              <ShieldCheck aria-hidden="true" className="h-5 w-5" />
            )}
          </span>
          <span>{product}</span>
        </div>
        <div className="relative">
          <p className="auth-frame__eyebrow mb-5">
            {agency?.length ? agency : "Agency operations"}
          </p>
          <p className="auth-frame__statement">
            Every review, decision and clearance is recorded and tied to its
            source.
          </p>
        </div>
        <div className="relative max-w-sm">
          <p className="mb-3 text-sm leading-relaxed opacity-80">
            Staff workspace · Activity is recorded.
          </p>
          <a
            className="auth-frame__public-link hidden min-h-14 items-center gap-3 rounded-md border border-rail-fg/30 px-4 py-3 text-sm font-semibold text-rail-fg lg:flex"
            href={PUBLIC_POLICY_GLOSSARY_PATH}
          >
            <BookOpen aria-hidden="true" className="size-5 shrink-0" />
            <span className="min-w-0 flex-1">Public benefits glossary</span>
            <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
          </a>
        </div>
      </aside>
      <main
        id="main-content"
        tabIndex={-1}
        className="flex min-w-0 items-center px-3 lg:px-8 lg:py-10 xl:px-12"
      >
        <div className="auth-frame__content">
          {children}
          <a
            className="auth-frame__public-link mt-6 flex min-h-12 items-center gap-2 border-t border-border pt-4 text-sm font-semibold text-primary lg:hidden"
            href={PUBLIC_POLICY_GLOSSARY_PATH}
          >
            <BookOpen aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">Public benefits glossary</span>
            <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
          </a>
          <footer className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
            <a
              className="underline"
              href="https://appliedpolicysystems.com/tools"
            >
              Applied Policy Systems tools
            </a>
          </footer>
        </div>
      </main>
    </div>
  );
}
