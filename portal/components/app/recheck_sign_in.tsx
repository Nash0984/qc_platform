// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The hourly check with the State's sign-in: a notice from 10 minutes before it is due with a "Check now" button, announced to screen readers through a status region, and a dialog when the server has started refusing requests until the check is done.
 * @module components/app/recheck_sign_in
 * @see DE-7.4; docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: the sign-in provider's display name and the time the check is due, for the signed-in person only. No case data.
 * Access: any signed-in person whose session came from a State sign-in; shows nothing for other sessions. The server enforces the check.
 */
import { useEffect, useState } from "react";
import { recheck, recheckSoon, recheckTrip } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** "2:30 pm EDT": the viewer's time with its zone named. */
const time = (iso: string) =>
  new Date(iso)
    .toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    })
    .replace(" AM", " am")
    .replace(" PM", " pm");

/**
 * The hourly check with the State's sign-in (DE-7.4).
 * From 10 minutes before it is due, a notice says when, with a "Check now" button (WCAG 2.2.1: warned in advance, one action to continue).
 * Once it is due, the server refuses other requests; the first refusal opens a dialog over the page, which stays as it was so unsaved work can be copied first.
 */
export function RecheckSignIn() {
  const r = recheck();
  const [now, setNow] = useState(() => Date.now());
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!r) return;
    // Re-render when the notice should appear and when the check falls due; the 30-second tick covers a sleeping laptop.
    const at = [r.earlyAt, r.dueAt].map((x) =>
      setTimeout(
        () => setNow(Date.now()),
        Math.max(0, Date.parse(x) - Date.now()) + 500,
      ),
    );
    const t = setInterval(() => setNow(Date.now()), 30_000);
    const on = () => setBlocked(true);
    window.addEventListener("qc:reauth", on);
    return () => {
      at.forEach(clearTimeout);
      clearInterval(t);
      window.removeEventListener("qc:reauth", on);
    };
  }, [r]);
  if (!r) return null;
  return (
    <>
      {/* WCAG 2.2.1 and 4.1.3: the status region is always on the page, so a screen reader announces the notice when it appears and again when the check falls due. */}
      <div role="status">
        {recheckSoon() && (
          <section aria-label="Sign-in check" className="mb-6">
            <div className="usa-alert usa-alert--warning usa-alert--slim">
              <div className="usa-alert__body flex flex-wrap items-center justify-between gap-3">
                <p className="usa-alert__text">
                  Once an hour, {r.label} checks that your account is still
                  active.{" "}
                  {now >= Date.parse(r.dueAt)
                    ? "The check is due now."
                    : `The next check is at ${time(r.dueAt)}.`}{" "}
                  Save your work, then select Check now. It takes a few seconds
                  and brings you back here.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => recheckTrip()}
                >
                  Check now
                </Button>
              </div>
            </div>
          </section>
        )}
      </div>
      <Dialog open={blocked} onOpenChange={setBlocked}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Check your sign-in to keep working</DialogTitle>
            <DialogDescription>
              Once an hour, {r.label} checks that your account is still active.
              Changes you have not saved on this page will be lost, so copy
              anything you need first. Until the check is done, you can read and
              copy on this page but not save. You will come back to this page.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBlocked(false)}>
              Stay to copy my work
            </Button>
            <Button onClick={() => recheckTrip()}>Continue to {r.label}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
