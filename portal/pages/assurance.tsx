// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Read-only page for the independent QA contractor. It shows the deployment configuration, rule editions, test and scan evidence, and change history, and no case records.
 * @module pages/assurance
 * @remarks
 * Data handled: none. The server sends configuration and evidence records with no case data and no client personal data.
 * Access: assurance:read, held by the QA contractor role. The server checks it on every read and records each read in the audit log.
 */
import { useState, type ReactNode } from "react";
import { fmtD } from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import {
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Configuration {
  agencyId: string;
  environment: string;
  stages: string[];
  roles: Record<
    string,
    {
      kind: string;
      readOnly: boolean;
      casework: boolean;
      permissions: string[];
    }
  >;
  roleExclusions: [string, string][];
  humanGates: { id: string; requiredRole: string }[];
  switches: { key: string; enabled: boolean }[];
}

interface RuleEditions {
  health: { rulesInForceOn: string; inForce: number; total: number };
  editions: {
    id: string;
    title: string;
    jurisdiction: string;
    program: string;
    citation: string;
    from: string;
    to: string | null;
    inForce: boolean;
    status: string;
    tier: number;
    approvedBy: string | null;
    problems: number;
    hash: string;
  }[];
}

interface Check {
  kind: string;
  result: "pass" | "fail" | "findings";
  performedOn: string;
  findingsOpen: number | null;
  restoreMinutes: number | null;
  notifyMinutes: number | null;
  reportRef: string;
  summary: string;
}

interface Changes {
  ruleChanges: {
    id: string;
    ruleKey: string;
    status: string;
    proposedAt: string;
    decidedAt: string | null;
  }[];
  policyDocuments: {
    identifier: string;
    title: string;
    issuer: string;
    status: string;
    effectiveOn: string | null;
  }[];
  releases: {
    action: string;
    version: string;
    rolledBackTo: string | null;
    fromEnvironment: string | null;
    createdAt: string;
  }[];
}

const label = (key: string) => key.replaceAll("_", " ");

function ReadSection<T>({
  section,
  children,
}: {
  section: string;
  children: (data: T) => ReactNode;
}) {
  const { data, error, loading, reload } = useApi<T>(
    `/api/assurance/${section}`,
  );
  if (loading) return <Loading />;
  if (error)
    return <ErrorBox e={error} what="section" retry={() => void reload()} />;
  return data === null ? (
    <Empty>No record was returned.</Empty>
  ) : (
    children(data)
  );
}

function ConfigurationSection() {
  return (
    <ReadSection<Configuration> section="configuration">
      {(data) => (
        <Panel title="Deployment configuration">
          <p className="mb-4 break-words">
            <strong>Agency:</strong> {data.agencyId} ·{" "}
            <strong>Environment:</strong> {data.environment}
          </p>
          <h3 className="font-bold">Case stages</h3>
          <ol className="mb-4 list-decimal space-y-1 pl-6">
            {data.stages.map((stage) => (
              <li key={stage}>{stage}</li>
            ))}
          </ol>
          <h3 className="mb-2 font-bold">Configured roles</h3>
          <div className="mb-4 divide-y rounded-md border px-3">
            {Object.entries(data.roles).map(([role, details]) => (
              <details key={role} className="break-words">
                <summary className="cursor-pointer py-3 font-medium">
                  {label(role)}
                </summary>
                <p className="mb-2 text-sm">
                  {details.kind === "service"
                    ? "Service account"
                    : "Staff account"}{" "}
                  · {details.readOnly ? "Read only" : "Not marked read only"} ·{" "}
                  {details.casework ? "Casework role" : "Not a casework role"}
                </p>
                <p className="mb-3 text-sm">
                  <strong>Configured permissions:</strong>{" "}
                  {details.permissions.join(", ") || "None specified"}
                </p>
              </details>
            ))}
          </div>
          <h3 className="font-bold">Roles that cannot be combined</h3>
          {data.roleExclusions.length ? (
            <ul className="mb-4 list-disc pl-6">
              {data.roleExclusions.map(([a, b]) => (
                <li key={`${a}/${b}`}>
                  {label(a)} and {label(b)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-4">None recorded.</p>
          )}
          <h3 className="font-bold">Required human review</h3>
          <ul className="mb-4 list-disc pl-6">
            {data.humanGates.map((g) => (
              <li key={g.id}>
                {g.id}: {label(g.requiredRole)}
              </li>
            ))}
          </ul>
          <h3 className="font-bold">Feature switches</h3>
          {data.switches.length ? (
            <ul className="list-disc pl-6">
              {data.switches.map((s) => (
                <li key={s.key}>
                  {label(s.key)}: {s.enabled ? "On" : "Off"}
                </li>
              ))}
            </ul>
          ) : (
            <p>No feature switches recorded.</p>
          )}
        </Panel>
      )}
    </ReadSection>
  );
}

function RuleSection() {
  const [filter, setFilter] = useState("");
  return (
    <ReadSection<RuleEditions> section="rules">
      {({ health, editions }) => {
        const query = filter.trim().toLowerCase();
        const visible = editions.filter((e) =>
          [e.title, e.jurisdiction, e.program, e.citation].some((value) =>
            value.toLowerCase().includes(query),
          ),
        );
        return (
          <Panel
            title="Rule editions and source citations"
            hint={`${health.inForce} of ${health.total} recorded editions in force on ${fmtD(health.rulesInForceOn)}.`}
          >
            <Label
              htmlFor="assurance-rule-search"
              className="mb-1 block font-medium"
            >
              Filter by rule, program, jurisdiction or citation
            </Label>
            <Input
              id="assurance-rule-search"
              type="search"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              className="mb-3 max-w-lg"
            />
            <p role="status" className="mb-2 text-sm text-muted-foreground">
              {visible.length} {visible.length === 1 ? "edition" : "editions"}
            </p>
            {!visible.length ? (
              <Empty>
                {editions.length
                  ? "No matching rule editions."
                  : "No rule editions are recorded."}
              </Empty>
            ) : (
              <div className="divide-y rounded-md border px-3">
                {visible.map((rule) => (
                  <details key={rule.id} className="break-words">
                    <summary className="cursor-pointer py-3 font-medium">
                      {rule.title} · {rule.jurisdiction} · {rule.program}
                    </summary>
                    <p className="mb-2 text-sm">
                      {rule.inForce ? "In force" : "Not in force"} ·{" "}
                      {label(rule.status)} ·{" "}
                      {rule.approvedBy
                        ? `Approved by ${rule.approvedBy}`
                        : "No approver recorded"}
                    </p>
                    <p className="mb-2 text-sm">
                      <strong>Effective:</strong> {fmtD(rule.from)}
                      {rule.to ? ` through ${fmtD(rule.to)}` : " onward"}
                    </p>
                    <p className="mb-2 text-sm">
                      <strong>Source:</strong> {rule.citation}
                    </p>
                    <p className="mb-3 text-sm">
                      <strong>Source fingerprint:</strong> {label(rule.hash)} ·{" "}
                      {rule.problems} recorded rule check issues
                    </p>
                  </details>
                ))}
              </div>
            )}
          </Panel>
        );
      }}
    </ReadSection>
  );
}

function TestsSection() {
  return (
    <ReadSection<Check[]> section="tests">
      {(checks) => (
        <Panel
          title="Recorded tests and scans"
          hint="Shows test evidence already on file. This screen does not run a test or certify the result."
        >
          {!checks.length ? (
            <Empty>No tests or scans are recorded.</Empty>
          ) : (
            <ul className="divide-y">
              {checks.map((check, i) => (
                <li
                  key={`${check.reportRef}/${i}`}
                  className="break-words py-3 first:pt-0"
                >
                  <h3 className="font-bold capitalize">
                    {label(check.kind)} · {fmtD(check.performedOn)}
                  </h3>
                  <p className="text-sm">
                    <strong>Recorded result:</strong> {check.result}
                    {check.findingsOpen !== null
                      ? ` · ${check.findingsOpen} open findings`
                      : ""}
                  </p>
                  {check.restoreMinutes !== null && (
                    <p className="text-sm">
                      Restore time: {check.restoreMinutes} minutes
                    </p>
                  )}
                  {check.notifyMinutes !== null && (
                    <p className="text-sm">
                      Notification time: {check.notifyMinutes} minutes
                    </p>
                  )}
                  <p className="text-sm">
                    <strong>Report:</strong> {check.reportRef}
                  </p>
                  {check.summary && (
                    <p className="mt-1 text-sm">{check.summary}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </ReadSection>
  );
}

function ChangeSection() {
  return (
    <ReadSection<Changes> section="changes">
      {(data) => (
        <div className="grid min-w-0 gap-4">
          <Panel
            title="Rule changes"
            hint="Recorded status and decision dates."
          >
            {data.ruleChanges.length ? (
              <ul className="divide-y">
                {data.ruleChanges.map((change) => (
                  <li key={change.id} className="break-words py-2">
                    <strong>{change.ruleKey}</strong> · {label(change.status)} ·
                    proposed {fmtD(change.proposedAt)}
                    {change.decidedAt
                      ? ` · decided ${fmtD(change.decidedAt)}`
                      : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No rule changes are recorded.</Empty>
            )}
          </Panel>
          <Panel title="Policy documents">
            {data.policyDocuments.length ? (
              <ul className="divide-y">
                {data.policyDocuments.map((doc) => (
                  <li key={doc.identifier} className="break-words py-2">
                    <strong>{doc.title}</strong> · {doc.issuer} ·{" "}
                    {label(doc.status)}
                    {doc.effectiveOn
                      ? ` · effective ${fmtD(doc.effectiveOn)}`
                      : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No policy documents are recorded.</Empty>
            )}
          </Panel>
          <Panel title="Releases and rollbacks">
            {data.releases.length ? (
              <ul className="divide-y">
                {data.releases.map((release, i) => (
                  <li
                    key={`${release.version}/${release.createdAt}/${i}`}
                    className="break-words py-2"
                  >
                    <strong>{release.version}</strong> · {label(release.action)}{" "}
                    · {fmtD(release.createdAt)}
                    {release.fromEnvironment
                      ? ` · from ${release.fromEnvironment}`
                      : ""}
                    {release.rolledBackTo
                      ? ` · restored ${release.rolledBackTo}`
                      : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No release events are recorded.</Empty>
            )}
          </Panel>
        </div>
      )}
    </ReadSection>
  );
}

const sections = [
  { id: "configuration", name: "Configuration", View: ConfigurationSection },
  { id: "rules", name: "Rule editions", View: RuleSection },
  { id: "tests", name: "Tests and scans", View: TestsSection },
  { id: "changes", name: "Change history", View: ChangeSection },
];

export default function Assurance() {
  const [tab, setTab] = useUrlTab(
    "configuration",
    sections.map((s) => s.id),
  );
  return (
    <>
      <PageHead
        title="Independent assurance"
        sub="Read deployment configuration, rule sources and recorded evidence. This view does not include case records."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList
          className="mb-4 flex h-auto flex-wrap justify-start"
          aria-label="Assurance sections"
        >
          {sections.map((s) => (
            <TabsTrigger key={s.id} value={s.id} className="min-h-11">
              {s.name}
            </TabsTrigger>
          ))}
        </TabsList>
        {sections.map(({ id, View }) => (
          <TabsContent key={id} value={id}>
            <View />
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}
