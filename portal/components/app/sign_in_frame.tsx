// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Wraps the sign-in form in the agency-branded sign-in screen, with the product name, logo and a notice that activity is recorded.
 * @module components/app/sign_in_frame
 * @remarks
 * Data handled: none. It shows only the product name, agency name and logo that its caller passes in.
 * Access: none. The sign-in screen shows before anyone signs in.
 */
import type {ReactNode} from 'react';
import {ShieldCheck} from 'lucide-react';
import './sign_in_frame.css';

export function SignInFrame({
  product = 'QC Platform',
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
          <span className="grid size-10 shrink-0 place-items-center rounded-md border border-white/30 bg-white/10">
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
            {agency?.length ? agency : 'Agency operations'}
          </p>
          <p className="auth-frame__statement">
            Every review, decision and clearance is recorded and tied to its
            source.
          </p>
        </div>
        <p className="relative max-w-sm text-sm leading-relaxed opacity-80">
          For authorized staff only. Activity is recorded.
        </p>
      </aside>
      <main className="flex min-w-0 items-center px-3 lg:px-8 lg:py-10 xl:px-12">
        <div className="auth-frame__content">{children}</div>
      </main>
    </div>
  );
}
