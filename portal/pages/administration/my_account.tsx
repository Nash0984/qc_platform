// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Displays the signed-in account and its agency or recovery security controls, and the duties of the person's roles.
 * @module pages/administration/my_account
 * @remarks Data handled: signed-in account and agency access information, and role duty text from /api/how-it-works.
 * Access: server-authorized pages; audit verification additionally requires audit:verify.
 */
import { PageHead, Panel } from "@/components/app/bits";
import { RoleResponsibilities } from "@/components/app/role_responsibilities";
import { PasskeyHelp } from "@/components/app/passkey_help";
import { Button } from "@/components/ui/button";
import { S, passkeyRegister, roleName } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { useState, type ComponentProps } from "react";

export function Account({ go }: { go: (to: string) => void }) {
  const m = S.me!;
  const stepUp = useStepUp();
  const how = useApi<{
    roles: ComponentProps<typeof RoleResponsibilities>["definitions"];
  }>("/api/how-it-works");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  return (
    <>
      <PageHead title="My account" />
      {m.softwareOwner?.enabled && (
        <Panel
          title="Software owner access"
          hint={
            m.softwareOwner.soloApproval
              ? "Explicitly authorized solo approval is enabled. Any such action is recorded as a single-owner exception, not an independent review."
              : "Independent approval requirements remain in force. Owner actions do not replace the required independent approval."
          }
          className="mb-4"
        >
          <Button variant="outline" onClick={() => go("/")}>
            Open owner workspace
          </Button>
        </Panel>
      )}
      <Panel className="mb-4">
        <div>
          <b>{m.user!.name}</b> · {m.user!.email}
        </div>
        <div className="text-sm text-muted-foreground">
          Roles: {m.user!.roles.map(roleName).join(", ")}
        </div>
      </Panel>
      {m.stepUpProvider && (
        <Panel title="Agency sign-in security" className="mb-4">
          <p>
            Your agency sign-in verifies your identity. You can use{" "}
            {m.stepUpProvider.label} again to confirm sensitive actions without
            setting up another QC authenticator.
          </p>
        </Panel>
      )}
      {(!m.stepUpProvider || m.softwareOwner?.enabled) && (
        <Panel
          title="Security keys and passkeys"
          hint={
            m.stepUpProvider
              ? "The software owner can retain a QC passkey for the separately enabled local recovery path."
              : "Add a security key or passkey to complete sign-in and confirm decisions."
          }
          className="mb-4"
        >
          <PasskeyHelp />
          <Button
            onClick={() => {
              void stepUp(() => passkeyRegister("Passkey"))
                .then(() =>
                  setMsg({ ok: true, t: "Security key or passkey added." }),
                )
                .catch((error: unknown) =>
                  setMsg({
                    ok: false,
                    t:
                      error instanceof Error
                        ? error.message
                        : "The security key or passkey could not be added.",
                  }),
                );
            }}
          >
            Add a security key or passkey
          </Button>
          {msg && (
            <p
              role="status"
              className={`mt-2 text-sm ${msg.ok ? "text-ok" : "text-bad"}`}
            >
              {msg.t}
            </p>
          )}
        </Panel>
      )}
      <RoleResponsibilities
        roleIds={m.user!.roles}
        definitions={how.data?.roles}
        jobFunctions={m.jobFunctions}
      />
    </>
  );
}
