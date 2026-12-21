// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows the signed-in person any unread notices about their own account (for example, that their State sign-in was linked or removed), each with a "Got it" button that marks it read.
 * @module components/app/account_notices
 * @see NIST SP 800-63C-4 sec. 3.8
 * @remarks
 * Data handled: the notice text and its date for the signed-in person only; nothing about other people.
 * Access: any signed-in person, for their own notices; the server only returns and only marks the person's own.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { api, S, fmtD } from "@/lib/api";
import { Button } from "@/components/ui/button";

interface Notice {
  id: string;
  kind: string;
  message: string;
  createdAt: string;
}

export function AccountNotices() {
  const [list, setList] = useState<Notice[]>(S.me?.notices ?? []);
  if (!list.length) return null;
  const done = async (id: string) => {
    await api("POST", `/api/auth/notices/${id}/read`, {});
    setList((l) => l.filter((n) => n.id !== id));
  };
  return (
    <section
      aria-label="Notices about your account"
      className="mb-6 flex flex-col gap-3"
    >
      {list.map((n) => (
        <div key={n.id} className="usa-alert usa-alert--info usa-alert--slim">
          <div className="usa-alert__body flex flex-wrap items-center justify-between gap-3">
            <p className="usa-alert__text">
              {n.message}{" "}
              <span className="text-muted-foreground">
                ({fmtD(n.createdAt)})
              </span>
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={safely(() => done(n.id))}
            >
              Got it
            </Button>
          </div>
        </div>
      ))}
    </section>
  );
}
