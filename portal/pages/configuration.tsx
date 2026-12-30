// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Jurisdiction configuration: decisions still open before go-live with who decides and how each is set, case stages, and the agency rules beside the Federal rules they replace.
 * @module pages/configuration
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: none - agency and rule configuration only.
 * Access: Any signed-in user (open in the route table); the server enforces what its endpoints return.
 */
import { useApi } from "@/lib/hooks";
import { has } from "@/lib/api";
import { DesignSystemPicker } from "./configuration/design_system_picker";
import { WhiteLabelSettings } from "./configuration/white_label_settings";
import { PasswordMinimumSetting } from "./configuration/password_minimum_setting";
import {
  PageHead,
  Panel,
  Loading,
  ErrorBox,
  Chip,
  Empty,
  Banner,
} from "@/components/app/bits";
import { TIER } from "./rules/rule_display";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Dep {
  agencyId: string;
  brand: {
    agency: string;
    jurisdictionName: string;
    jurisdictionId?: string;
    jurisdictionFips: string;
    federalOnly?: boolean;
  };
  environment: string;
  roles: string[];
  stages: string[];
  openDecisions: {
    key: string;
    label: string;
    why: string;
    blocksGoLive: boolean;
    who?: string;
    how?: string;
    page?: string;
  }[];
}
interface Row {
  id: string;
  title: string;
  authority: string | null;
  unit: string;
  stateValue: unknown;
  federalId: string;
  federalValue: unknown;
  federalCitation: string | null;
  differs: boolean | null;
  citation: string;
  tier: number;
}
const show = (v: unknown, unit: string) =>
  v === null || v === undefined
    ? "not set"
    : unit === "cents" && typeof v === "number"
      ? `$${(v / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`
      : typeof v === "string" ||
          typeof v === "number" ||
          typeof v === "boolean" ||
          typeof v === "bigint"
        ? `${v}${unit === "percent" ? "%" : unit === "days" || unit === "months" ? " " + unit : ""}`
        : JSON.stringify(v);

/** What this deployment is, what its jurisdiction still has to decide, and the jurisdiction's rules beside the Federal rules they stand in for. */
export default function Configuration() {
  const dep = useApi<Dep>("/api/config/deployment");
  const code = dep.data?.brand.jurisdictionId;
  const cmp = useApi<{ rulesInForceOn: string; rules: Row[] }>(
    code ? `/api/rules/jurisdiction-comparison?jurisdiction=${code}` : null,
    [code],
  );
  if (dep.loading) return <Loading />;
  if (dep.error) return <ErrorBox e={dep.error} />;
  const d = dep.data!;
  const blockers = d.openDecisions.filter((x) => x.blocksGoLive);
  return (
    <>
      <PageHead
        title="Jurisdiction configuration"
        sub={`Decisions ${d.brand.jurisdictionName} must make before go-live, and how this system is set up for ${d.brand.agency}. ${d.brand.jurisdictionId ? `Jurisdiction: ${d.brand.jurisdictionName} (${d.brand.jurisdictionId}).` : d.brand.federalOnly ? "Federal rules only (no jurisdiction code set)." : "No jurisdiction code is set yet."} ${d.roles.length} roles are set up.`}
      />
      {has("config:admin") && <DesignSystemPicker />}
      {has("config:admin") && <WhiteLabelSettings />}
      {has("software:own") && <PasswordMinimumSetting />}
      <Panel
        title="Decisions still open"
        hint={`${blockers.length === 0 ? "Nothing blocks go-live." : blockers.length === 1 ? "1 decision blocks go-live." : `${blockers.length} decisions block go-live.`} Read from the settings themselves. A sample value counts as undecided.`}
        className="mb-4"
      >
        {d.openDecisions.length === 0 ? (
          <Empty>Nothing is open. Every go-live decision has been made.</Empty>
        ) : (
          <ul className="usa-collection">
            {d.openDecisions.map((o) => (
              <li key={o.key} className="usa-collection__item">
                <div className="usa-collection__body">
                  <h3 className="usa-collection__heading">{o.label}</h3>
                  <p className="usa-collection__description">{o.why}</p>
                  <ul className="usa-collection__meta" aria-label="Details">
                    <li className="usa-collection__meta-item">
                      <Chip tone={o.blocksGoLive ? "bad" : "warn"}>
                        {o.blocksGoLive ? "Blocks go-live" : "Before go-live"}
                      </Chip>
                    </li>
                    {o.who && (
                      <li className="usa-collection__meta-item">
                        Who decides: {o.who}
                      </li>
                    )}
                  </ul>
                  {o.how && (
                    <p className="usa-collection__description">
                      {o.page ? (
                        <a className="usa-link" href={`#/${o.page}`}>
                          {o.how}
                        </a>
                      ) : (
                        o.how
                      )}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel
        title="Case stages"
        hint="Every case moves through these stages in order."
        className="mb-4"
      >
        <ol className="usa-list">
          {d.stages.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </Panel>
      <Panel
        title="Jurisdiction rules beside Federal rules"
        hint={
          code
            ? `${code} rules in force on ${cmp.data?.rulesInForceOn ?? "today"}, each next to the Federal rule it stands in for.`
            : "This deployment has no jurisdiction code, so no jurisdiction rules apply."
        }
        className="overflow-x-auto p-0"
      >
        {cmp.loading ? (
          <Loading />
        ) : cmp.error ? (
          <ErrorBox e={cmp.error} />
        ) : !cmp.data?.rules.length ? (
          <Empty>No jurisdiction rule is paired with a Federal rule yet.</Empty>
        ) : (
          <Table aria-label="Jurisdiction rules beside Federal rules">
            <TableHeader>
              <TableRow>
                <TableHead>Rule</TableHead>
                <TableHead className="text-right">{code} value</TableHead>
                <TableHead className="text-right">Federal value</TableHead>
                <TableHead>Compared</TableHead>
                <TableHead>Where it comes from</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cmp.data.rules.map((r) => (
                <TableRow key={r.id} className="hover:bg-accent/30">
                  <TableCell>
                    <div className="font-medium">{r.title}</div>
                  </TableCell>
                  <TableCell className="text-right font-bold">
                    {show(r.stateValue, r.unit)}
                  </TableCell>
                  <TableCell className="text-right">
                    {show(r.federalValue, r.unit)}
                  </TableCell>
                  <TableCell>
                    {r.differs === null ? (
                      <Chip>Not comparable</Chip>
                    ) : r.differs ? (
                      <Chip tone="warn">
                        Differs{r.authority ? ` (${r.authority})` : ""}
                      </Chip>
                    ) : (
                      <Chip tone="ok">Same</Chip>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">
                    {r.citation}
                    <div className="text-xs text-muted-foreground">
                      Federal: {r.federalCitation ?? "not set"} ·{" "}
                      {TIER[r.tier]?.short ?? "Not checked"}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {code &&
        cmp.data &&
        cmp.data.rules.length > 0 &&
        !cmp.data.rules.some((r) => r.differs) && (
          <div className="mt-3">
            <Banner tone="info">
              Every active {code} value stored today equals its Federal
              counterpart. A difference appears here only when a sourced
              jurisdiction rule says otherwise.
            </Banner>
          </div>
        )}
    </>
  );
}
