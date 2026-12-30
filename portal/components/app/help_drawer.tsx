// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The "Help and contacts" panel: who this user contacts for help, what they can ask about, a link to Policy chat, and the agency's accessibility, privacy and language-access lines. Opens from the menu and from the footer.
 * @module components/app/help_drawer
 * @remarks
 * Data handled: work contact names, phone numbers and email addresses the agency approved; no household data.
 * Access: any signed-in user; the server returns only the help for that user's own roles.
 */
import { useEffect, useState } from "react";
import { LifeBuoy, Mail, MessageSquare, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { S } from "@/lib/api";
import { useApi } from "@/lib/hooks";

interface Help {
  source: "approved" | "default";
  contacts: {
    name: string;
    phone?: string;
    email?: string;
    url?: string;
    hours?: string;
  }[];
  topics: string[];
  policyChat: boolean;
}

const EVENT = "qcp:help";
/** Opens the help panel from anywhere on the page. */
export const openHelp = () => window.dispatchEvent(new Event(EVENT));

/** A button that opens the help panel. */
export function HelpButton({ className }: { className?: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={openHelp}
      className={className}
    >
      <LifeBuoy className="mr-1 inline h-4 w-4" aria-hidden="true" />
      Help and contacts
    </Button>
  );
}

export function HelpDrawer() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const { data, error } = useApi<Help>(open ? "/api/help/me" : null, [open]);
  const b = S.pub?.brand;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Help and contacts</SheetTitle>
          <SheetDescription>Who to ask, for your role.</SheetDescription>
        </SheetHeader>
        {error && (
          <p className="mt-4 text-sm">
            Help could not load. Try again, or call{" "}
            {b?.helpPhone ?? "your supervisor"}.
          </p>
        )}
        {data && (
          <div className="mt-4 flex flex-col gap-6 text-sm">
            {data.policyChat && (
              <Button
                asChild
                className="margin-0 flex items-center justify-center"
              >
                <a href="#/manual" onClick={() => setOpen(false)}>
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  Ask Policy chat
                </a>
              </Button>
            )}
            <section aria-labelledby="help-contacts">
              <h3 id="help-contacts" className="mb-2 font-bold">
                Your contacts
              </h3>
              {data.contacts.length === 0 && (
                <p>
                  No contacts are set for your role yet. Ask your supervisor.
                </p>
              )}
              <ul className="flex flex-col gap-3">
                {data.contacts.map((c) => (
                  <li key={c.name} className="rounded border p-3">
                    <p className="font-medium">{c.name}</p>
                    {c.phone && (
                      <p>
                        <Phone
                          className="mr-1 inline h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <a className="underline" href={`tel:${c.phone}`}>
                          {c.phone}
                        </a>
                      </p>
                    )}
                    {c.email && (
                      <p>
                        <Mail
                          className="mr-1 inline h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <a className="underline" href={`mailto:${c.email}`}>
                          {c.email}
                        </a>
                      </p>
                    )}
                    {c.url && (
                      <p>
                        <a className="underline" href={c.url}>
                          Website
                        </a>
                      </p>
                    )}
                    {c.hours && (
                      <p className="text-muted-foreground">{c.hours}</p>
                    )}
                    {!c.phone && !c.email && !c.url && (
                      <p className="text-muted-foreground">
                        Contact details not set yet
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            {data.topics.length > 0 && (
              <section aria-labelledby="help-topics">
                <h3 id="help-topics" className="mb-2 font-bold">
                  They can help with
                </h3>
                <ul className="list-disc pl-5">
                  {data.topics.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </section>
            )}
            {(Boolean(b?.languageAccessNotice) ||
              Boolean(b?.accessibilityUrl) ||
              Boolean(b?.privacyUrl)) && (
              <section aria-labelledby="help-more" className="border-t pt-4">
                <h3 id="help-more" className="sr-only">
                  More help
                </h3>
                {b?.languageAccessNotice && <p>{b?.languageAccessNotice}</p>}
                <p className="mt-2 flex gap-4">
                  {b?.accessibilityUrl && (
                    <a className="underline" href={b?.accessibilityUrl}>
                      Accessibility
                    </a>
                  )}
                  {b?.privacyUrl && (
                    <a className="underline" href={b?.privacyUrl}>
                      Privacy
                    </a>
                  )}
                </p>
              </section>
            )}
            {data.source === "default" && (
              <p className="text-xs text-muted-foreground">
                These are the standard contacts. Your agency has not added its
                own yet.
              </p>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
