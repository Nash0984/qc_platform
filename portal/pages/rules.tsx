// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Rules workspace: rule list, version detail, a what-if evaluator, proposed changes, and the element, nature and cause code lists.
 * @module pages/rules
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: none - rule configuration only.
 * Access: Open to any signed-in user; the Changes tab needs config:read or param:propose. The server enforces the rest.
 */
import { useState } from "react";
import { useApi, useUrlParam, useUrlTab } from "@/lib/hooks";
import { PageHead, Loading, ErrorBox } from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RulesList } from "./rules/rules_list";
import { RuleDetail } from "./rules/rule_detail";
import { TryIt } from "./rules/try_it";
import { Codes } from "./rules/codes";
import { ChangeForm } from "./rules/change_form";
import { ChangesTab } from "./rules/changes_tab";
import { CoverageTab } from "./rules/coverage_tab";
import { PolicyDocumentsTab } from "./rules/policy_documents_tab";
import { has, hasAny } from "@/lib/api";
import { S } from "@/lib/api";
import { PolicyPackageImport } from "@/components/app/policy_package_import";
import type {
  Health,
  RuleChangeRow,
  RuleRow,
  RuleVersion,
} from "./rules/rule_display";

/** Rules workspace: what is in force, how well each rule is sourced, a what-if evaluator, and the reviewer code lists. */
export default function Rules() {
  const changeFocus = useUrlParam("change");
  const { data, error, loading, reload } = useApi<{
    rows: RuleRow[];
    health: Health;
  }>("/api/rules");
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useUrlTab("rules", [
    "rules",
    "coverage",
    ...(hasAny("config:read", "param:propose") ? ["documents"] : []),
    "try",
    "el",
    "na",
    "ca",
    ...(hasAny("config:read", "param:propose") ? ["changes"] : []),
  ]);
  const [form, setForm] = useState<{
    mode: "revise" | "new";
    base: RuleVersion;
  } | null>(null);
  const canSee = hasAny("config:read", "param:propose");
  const pending = useApi<RuleChangeRow[]>(
    canSee ? "/api/rule-changes?status=proposed" : null,
  );
  void has;
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return null;
  return (
    <>
      <PageHead
        title="Rules and sources"
        sub="Every rule the review uses, where it comes from, and how far it has been checked against that source. Versions from each jurisdiction (Federal, State, territory, tribal nation, county or city) are kept side by side with their effective dates."
      />
      {S.me?.softwareOwner?.enabled && (
        <>
          <details className="mb-4">
            <summary>Delivered policy package</summary>
            <PolicyPackageImport
              onInstalled={() => {
                location.reload();
              }}
            />
          </details>
          <details className="mb-4">
            <summary>Captured rules corpus</summary>
            <PolicyPackageImport
              endpoint="/api/captured-policy-package"
              title="Review captured rules for import"
              description="This package contains executable proposals prepared from captured registry and workbook sources, plus separately packaged education-credit rules. It is not the full source corpus. Importing adds missing rules, preserves existing rules, and records the action in the audit trail. Active rules can affect QC calculations, so review the counts and conflicts before approving."
              approvalLabel="I approve importing the captured rules package into this agency database."
              importLabel="Import captured policy rules"
              onInstalled={() => {
                location.reload();
              }}
            />
          </details>
        </>
      )}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 h-auto max-w-full flex-wrap justify-start">
          <TabsTrigger value="rules">Rules ({data.health.inForce})</TabsTrigger>
          <TabsTrigger value="coverage">Coverage and gaps</TabsTrigger>
          {canSee && (
            <TabsTrigger value="documents">Policy documents</TabsTrigger>
          )}
          <TabsTrigger value="try">Try it</TabsTrigger>
          {canSee && (
            <TabsTrigger value="changes">
              Changes{pending.data?.length ? ` (${pending.data.length})` : ""}
            </TabsTrigger>
          )}
          <TabsTrigger value="el">Elements</TabsTrigger>
          <TabsTrigger value="na">Nature of error</TabsTrigger>
          <TabsTrigger value="ca">Cause of error</TabsTrigger>
        </TabsList>
        <TabsContent value="rules">
          <RulesList rows={data.rows} health={data.health} onOpen={setOpen} />
        </TabsContent>
        <TabsContent value="coverage">
          <CoverageTab />
        </TabsContent>
        {canSee && (
          <TabsContent value="documents">
            <PolicyDocumentsTab />
          </TabsContent>
        )}
        <TabsContent value="try">
          <TryIt
            ids={[...new Set(data.rows.map((r) => r.id))].sort((a, b) =>
              a.localeCompare(b),
            )}
          />
        </TabsContent>
        {canSee && (
          <TabsContent value="changes">
            <ChangesTab
              focus={changeFocus}
              onChanged={() => {
                void reload();
                void pending.reload();
              }}
            />
          </TabsContent>
        )}
        <TabsContent value="el">
          <Codes kind="el" />
        </TabsContent>
        <TabsContent value="na">
          <Codes kind="na" />
        </TabsContent>
        <TabsContent value="ca">
          <Codes kind="ca" />
        </TabsContent>
      </Tabs>
      <RuleDetail
        id={open}
        onClose={() => setOpen(null)}
        onPropose={(mode, base) => {
          setOpen(null);
          setForm({ mode, base });
        }}
      />
      {form && (
        <ChangeForm
          base={form.base}
          mode={form.mode}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            setTab("changes");
            void pending.reload();
          }}
        />
      )}
    </>
  );
}
