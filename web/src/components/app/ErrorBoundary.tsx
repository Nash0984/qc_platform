// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Catches render errors so one bad record or screen shows a short error message instead of a blank app.
 * @module components/app/ErrorBoundary
 * @remarks
 * Data handled: Shows the error message text, which could include record text; nothing is stored or sent.
 * Access: none - wraps whatever page is shown.
 */
import { Component, type ReactNode } from "react";

/** Catches render errors so one bad record cannot blank the whole app. Reset by changing resetKey (the route). */
export class ErrorBoundary extends Component<
  { children: ReactNode; resetKey?: string },
  { err: Error | null }
> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.err)
      this.setState({ err: null });
  }
  componentDidCatch(err: Error) {
    console.error("render error", err);
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div
        role="alert"
        className="border-l-8 border-bad bg-bad-soft px-4 py-3 text-foreground"
      >
        <h1 className="text-lg font-bold">This page could not be shown</h1>
        <p className="text-base">
          Something in this record or screen failed to load. Your data was not
          changed.
        </p>
        <p className="mono text-sm break-all">{this.state.err.message}</p>
        <a className="underline" href="#/cases">
          Back to cases
        </a>
      </div>
    );
  }
}
