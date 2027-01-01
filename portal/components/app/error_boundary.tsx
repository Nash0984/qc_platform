// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Catches render errors so one bad record or screen shows a short error message instead of a blank app.
 * @module components/app/error_boundary
 * @remarks
 * Data handled: none shown - the error text, which could include record text, goes only to the browser console; nothing is stored or sent.
 * Access: none - wraps whatever page is shown.
 */
import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** Catches render errors so one bad record cannot blank the whole app. Reset by changing resetKey (the route). */
export class ErrorBoundary extends Component<
  { children: ReactNode; resetKey?: string; fallback?: ReactNode },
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
    if (this.props.fallback) return this.props.fallback;
    return (
      <div
        role="alert"
        className="error-boundary-alert border-l-8 border-bad px-4 py-3 text-foreground"
      >
        <h1 className="text-lg font-bold">This page could not be shown</h1>
        <p className="text-base">
          Your data was not changed. Reload the page. If it happens again, tell
          your supervisor.
        </p>
        <div className="mt-2 flex flex-wrap gap-4">
          <Button
            type="button"
            variant="plain"
            size="none"
            className="underline"
            onClick={() => location.reload()}
          >
            Reload the page
          </Button>
          <a className="underline" href="#/">
            Go to Home
          </a>
        </div>
      </div>
    );
  }
}
