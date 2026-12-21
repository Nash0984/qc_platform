// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lets staff enter Medicaid and CHIP renewal facts and review the resulting procedural and policy checks.
 * @module pages/eligibility/renewal_review
 * @remarks
 * Data handled: household member facts, income and agency renewal dates and decisions for the current review.
 * Access: the review endpoint requires `iee:read`; proposal access is separately controlled.
 */
import { useRef, useState, type FormEvent } from "react";
import { Banner, Chip, ErrorBox, Loading, Panel } from "@/components/app/bits";
import { PickField, TextField } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { api, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import ruleProposals from "@/assets/medicaid-chip-renewal-rule-proposals.json";
import type {
  RenewalReviewInput,
  RenewalReviewMember as Member,
  RenewalCheckResult as Check,
  RenewalReviewResult,
} from "../../../contracts/renewal_review";
import { RenewalPolicyCoverage } from "./renewal_policy_coverage";

type Results = RenewalReviewResult & { reviewId: string };
const initial = (): Member => ({
  program: "medicaid",
  group: "",
  action: "pending",
});
const programName = { medicaid: "Medicaid", chip: "Separate CHIP" } as const;
const choices = (values: Record<string, string>) =>
  Object.entries(values).map(([value, label]) => ({ value, label }));
const boolChoices = choices({ yes: "Yes", no: "No" });
const proposalBundle = (parameters: boolean) =>
  `data:application/json;charset=utf-8,${encodeURIComponent(
    JSON.stringify(
      {
        rules: ruleProposals.rules.filter(
          (rule) => (rule.kind === "parameter") === parameters,
        ),
      },
      null,
      2,
    ),
  )}`;
const parameterBundle = proposalBundle(true);
const checkBundle = proposalBundle(false);
const checkLabels: Record<Check["check"], string> = {
  income: "Published income screen",
  ex_parte: "Renewal using available records",
  renewal_form: "Renewal form and response time",
  notice: "Adverse notice",
  continuation: "Continuation during a pending hearing or review",
  chip_review_path: "Separate CHIP review process in the state plan",
  chip_review_request: "Separate CHIP review request requirements",
  determination_authority: "Authority to determine Medicaid eligibility",
  review_independence: "Independence of the hearing or review official",
  appeal_referral: "Servicing agency forwarded the Medicaid appeal",
  noncompliance_data_check: "Data checked before the work requirement notice",
  noncompliance_response_period:
    "Time to respond to the work requirement notice",
  noncompliance_other_bases:
    "Other ways to qualify checked before coverage ended",
};
const statusLabels = {
  consistent: { label: "Consistent", tone: "ok" },
  discrepancy: { label: "Discrepancy to review", tone: "bad" },
  not_verified: { label: "Not verified", tone: "warn" },
  not_applicable: { label: "Not applicable", tone: "neutral" },
} as const;

function MemberFields({
  member,
  number,
  onChange,
  onRemove,
}: {
  member: Member;
  number: number;
  onChange: (next: Member) => void;
  onRemove?: () => void;
}) {
  const set = <K extends keyof Member>(key: K, value: Member[K]) =>
    onChange({ ...member, [key]: value });
  const pickBoolean = (
    key: {
      [K in keyof Member]-?: Member[K] extends boolean | undefined ? K : never;
    }[keyof Member],
    label: string,
    hint?: string,
  ) => (
    <PickField
      label={label}
      hint={hint}
      value={member[key] === undefined ? "" : member[key] ? "yes" : "no"}
      placeholder="Not recorded"
      options={boolChoices}
      onChange={(value) => set(key, value === "" ? undefined : value === "yes")}
    />
  );
  const day = (
    key:
      | "formSentOn"
      | "formDueOn"
      | "noticeSentOn"
      | "noncomplianceNoticeSentOn"
      | "noncomplianceResponseDueOn"
      | "actionOn"
      | "reviewRequestedOn"
      | "reviewDecisionOn"
      | "priorDecisionOn",
    label: string,
  ) => (
    <TextField
      label={label}
      type="date"
      value={member[key] ?? ""}
      onChange={(e) => set(key, e.target.value || undefined)}
    />
  );
  const reviewed =
    member.reviewStatus === "pending" || member.reviewStatus === "decided";
  const ended = member.action === "coverage_ended";
  const hasForm =
    member.action === "form_requested" ||
    (ended && member.endReason === "missing_information");
  return (
    <fieldset className="min-w-0 border border-border p-3 sm:p-4">
      <legend className="px-1 font-bold">Member {number}</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <PickField
          label="Program"
          value={member.program}
          options={choices(programName)}
          onChange={(value) => {
            if (value === "medicaid" || value === "chip")
              onChange({ ...initial(), program: value });
          }}
        />
        <TextField
          label="Coverage group code"
          placeholder="children"
          value={member.group}
          hint="Use the code in the approved jurisdiction rule, for example children."
          required
          pattern="[a-z][a-z0-9_]*"
          maxLength={48}
          onChange={(e) => set("group", e.target.value)}
        />
        {member.program === "medicaid" && (
          <PickField
            label="Medicaid income basis"
            value={member.medicaidBasis ?? ""}
            options={choices({
              magi: "Modified adjusted gross income (MAGI)",
              non_magi: "Non-MAGI",
            })}
            onChange={(value) =>
              set(
                "medicaidBasis",
                value === "magi" || value === "non_magi" ? value : undefined,
              )
            }
          />
        )}
        <TextField
          label="Verified household size for this member"
          type="number"
          min="1"
          max="100"
          step="1"
          value={member.householdSize ?? ""}
          onChange={(e) =>
            set(
              "householdSize",
              e.target.value === "" ? undefined : e.target.valueAsNumber,
            )
          }
        />
        <TextField
          label="Verified countable monthly income (whole dollars)"
          type="number"
          min="0"
          max="100000000"
          step="1"
          hint="Enter the dollar amount used for the published income screen; leave missing information blank."
          value={member.monthlyIncomeDollars ?? ""}
          onChange={(e) =>
            set(
              "monthlyIncomeDollars",
              e.target.value === "" ? undefined : e.target.valueAsNumber,
            )
          }
        />
        <TextField
          label="Verified countable income (% of applicable poverty guideline)"
          type="number"
          min="0"
          max="100000"
          step="any"
          value={member.countableIncomeFplPercent ?? ""}
          hint="For percentage-based rules only. Enter the verified figure after any required disregard, without rounding across the limit. For example, enter 275 for 275%."
          onChange={(e) =>
            set(
              "countableIncomeFplPercent",
              e.target.value === "" ? undefined : e.target.valueAsNumber,
            )
          }
        />
        {pickBoolean(
          "agencyIncomeMet",
          "Agency found that the income criterion was met",
        )}
        <PickField
          label="Recorded renewal action"
          value={member.action}
          options={choices({
            pending: "No completed action",
            renewed_ex_parte: "Renewed without contacting member",
            form_requested: "Sent a renewal form",
            coverage_ended: "Ended coverage at renewal",
          })}
          onChange={(value) => {
            if (
              value &&
              value in
                {
                  pending: 1,
                  renewed_ex_parte: 1,
                  form_requested: 1,
                  coverage_ended: 1,
                }
            )
              onChange({
                program: member.program,
                group: member.group,
                medicaidBasis: member.medicaidBasis,
                householdSize: member.householdSize,
                monthlyIncomeDollars: member.monthlyIncomeDollars,
                countableIncomeFplPercent: member.countableIncomeFplPercent,
                agencyIncomeMet: member.agencyIncomeMet,
                action: value as Member["action"],
              });
          }}
        />
        {member.action !== "pending" && (
          <>
            {member.program === "medicaid" && (
              <PickField
                label="Agency that made the Medicaid eligibility decision"
                value={member.medicaidDecisionMaker ?? ""}
                options={choices({
                  state_agency: "State Medicaid agency",
                  delegated_agency: "Delegated eligibility agency",
                })}
                placeholder="Not recorded"
                onChange={(value) =>
                  set(
                    "medicaidDecisionMaker",
                    value
                      ? (value as Member["medicaidDecisionMaker"])
                      : undefined,
                  )
                }
              />
            )}
            {member.program === "medicaid" &&
              member.medicaidDecisionMaker === "delegated_agency" &&
              pickBoolean(
                "medicaidDelegationDocumented",
                "The approved state plan and written agreement authorize this delegated agency for this member’s eligibility group",
              )}
            {pickBoolean(
              "reliableDataChecked",
              "Agency checked reliable available data",
            )}
            {pickBoolean(
              "canRenewFromData",
              "Available data supported continued eligibility without contact",
            )}
          </>
        )}
        {ended && (
          <PickField
            label="Reason coverage ended"
            value={member.endReason ?? ""}
            options={choices({
              missing_information: "Missing renewal information",
              community_engagement: "Work requirement not shown",
              other: "Another reason",
            })}
            placeholder="Not recorded"
            onChange={(value) =>
              set(
                "endReason",
                value === "missing_information" ||
                  value === "community_engagement" ||
                  value === "other"
                  ? value
                  : undefined,
              )
            }
          />
        )}
        {member.program === "medicaid" && (
          <>
            {day(
              "noncomplianceNoticeSentOn",
              "Date the work requirement notice was sent, if one was sent",
            )}
            {member.noncomplianceNoticeSentOn && (
              <>
                {day(
                  "noncomplianceResponseDueOn",
                  "Deadline the work requirement notice gave",
                )}
                {pickBoolean(
                  "allReliableDataChecked",
                  "Agency checked all reliable data for every month before the notice",
                )}
              </>
            )}
            {ended &&
              member.endReason === "community_engagement" &&
              pickBoolean(
                "otherBasesConsidered",
                "Agency checked every other way to qualify before coverage ended",
              )}
          </>
        )}
        {hasForm && (
          <>
            {day("formSentOn", "Date of the renewal form")}
            {day("formDueOn", "Response deadline")}
            {pickBoolean(
              "formPrepopulated",
              "Form was prepopulated with information available to the agency",
            )}
          </>
        )}
        {ended && (
          <>
            {day("noticeSentOn", "Date adverse notice was sent")}
            {day("actionOn", "Effective date of the action")}
            {pickBoolean(
              "noticeBasis",
              "Notice states the action, reason, and effective date",
            )}
            {pickBoolean(
              "noticeRights",
              member.program === "medicaid"
                ? "Notice explains the right to request a fair hearing"
                : "Notice explains the separate CHIP review process",
            )}
            {member.program === "medicaid" && (
              <>
                {pickBoolean(
                  "noticeAuthority",
                  "Notice states the specific supporting law or regulation",
                )}
                {pickBoolean(
                  "noticeContinuation",
                  "Notice explains when coverage continues after a hearing request",
                )}
                {pickBoolean(
                  "noticeException",
                  "An exception to the usual advance notice applies",
                )}
              </>
            )}
            <PickField
              label={
                member.program === "medicaid"
                  ? "Fair hearing status"
                  : "Separate CHIP review status"
              }
              value={member.reviewStatus ?? ""}
              options={choices({
                none: "No request",
                pending: "Requested and pending",
                decided: "Decision made",
              })}
              placeholder="Not recorded"
              onChange={(value) =>
                set(
                  "reviewStatus",
                  value ? (value as Member["reviewStatus"]) : undefined,
                )
              }
            />
            {member.program === "chip" && (
              <PickField
                label="Review process recorded in the separate CHIP state plan"
                value={member.chipReviewPath ?? ""}
                options={choices({
                  program_specific: "CHIP program-specific review",
                  statewide_standard: "Statewide standard review",
                })}
                placeholder="Not recorded"
                onChange={(value) =>
                  set(
                    "chipReviewPath",
                    value ? (value as Member["chipReviewPath"]) : undefined,
                  )
                }
              />
            )}
            {member.reviewStatus === "decided" && (
              <>
                {day("reviewDecisionOn", "Date hearing or review was decided")}
                {pickBoolean(
                  "reviewerIndependent",
                  "An impartial reviewer who was not directly involved in the original matter conducted the review",
                )}
              </>
            )}
            {member.program === "chip" && reviewed && (
              <>
                <PickField
                  label="Separate CHIP review request stage"
                  value={member.chipReviewStage ?? ""}
                  options={choices({
                    informal: "Informal review",
                    administrative: "Administrative review",
                    formal: "Formal review",
                  })}
                  placeholder="Not recorded"
                  onChange={(value) =>
                    onChange({
                      ...member,
                      chipReviewStage: value
                        ? (value as Member["chipReviewStage"])
                        : undefined,
                      priorDecisionOn: undefined,
                      reviewRequestedOn: undefined,
                      chipReviewRequestedInWriting: undefined,
                    })
                  }
                />
                {day(
                  "reviewRequestedOn",
                  member.chipReviewStage === "formal"
                    ? "Date the formal request was submitted"
                    : member.chipReviewStage === "administrative"
                      ? "Date the administrative request was received"
                      : "Date CHIP review was requested",
                )}
                {member.chipReviewStage &&
                  day(
                    "priorDecisionOn",
                    member.chipReviewStage === "formal"
                      ? "Date of the final administrative review decision"
                      : member.chipReviewStage === "administrative"
                        ? "Date of the final informal review decision"
                        : "Date of the original decision being challenged",
                  )}
                {(member.chipReviewStage === "administrative" ||
                  member.chipReviewStage === "formal") &&
                  pickBoolean(
                    "chipReviewRequestedInWriting",
                    "The review request was made in writing",
                  )}
              </>
            )}
            {member.program === "medicaid" &&
              (member.reviewStatus === "pending" ||
                member.reviewStatus === "decided") && (
                <>
                  {pickBoolean(
                    "appealFiledWithServicingAgency",
                    "The Medicaid appeal was filed with a servicing agency",
                  )}
                  {member.appealFiledWithServicingAgency === true && (
                    <>
                      {member.reviewStatus === "decided" &&
                        day("reviewRequestedOn", "Date hearing was requested")}
                      {pickBoolean(
                        "appealForwardedToHearingOffice",
                        "The servicing agency forwarded the appeal to the hearing office",
                      )}
                    </>
                  )}
                </>
              )}
            {member.reviewStatus === "pending" && (
              <>
                {member.program === "medicaid" ? (
                  <>
                    {day("reviewRequestedOn", "Date hearing was requested")}
                    {pickBoolean(
                      "continuationException",
                      "An exception to continuing coverage applies",
                    )}
                    {pickBoolean(
                      "coverageContinued",
                      "Coverage continued while the hearing was pending",
                    )}
                  </>
                ) : (
                  pickBoolean(
                    "continuationOffered",
                    "Opportunity to continue coverage during review was offered",
                  )
                )}
              </>
            )}
          </>
        )}
      </div>
      {onRemove && (
        <Button
          type="button"
          variant="outline"
          className="mt-4"
          onClick={onRemove}
        >
          Remove member {number}
        </Button>
      )}
    </fieldset>
  );
}

export function RenewalReview() {
  const {
    data,
    loading,
    error: jurisdictionsError,
  } = useApi<{ id: string; name: string }[]>(
    "/api/iee/renewal-review/jurisdictions",
  );
  const [jurisdiction, setJurisdiction] = useState("");
  const [renewalOn, setRenewalOn] = useState("");
  const [members, setMembers] = useState([{ key: 1, member: initial() }]);
  const nextKey = useRef(2);
  const [result, setResult] = useState<Results>();
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const discard = () => {
    setResult(undefined);
    setError(undefined);
  };
  const run = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (inFlight.current) return;
    discard();
    inFlight.current = true;
    setBusy(true);
    try {
      setResult(
        await api<Results>("POST", "/api/iee/renewal-review", {
          jurisdiction,
          renewalOn,
          members: members.map((row) => row.member),
        } satisfies RenewalReviewInput),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err : new Error("The review could not run."),
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  return (
    <Panel
      title="Medicaid and CHIP renewal review"
      className="mb-4"
      hint="Compare a recorded renewal against the rules approved for its date, jurisdiction, and program. This does not make or change an eligibility decision."
    >
      <p className="mb-3 text-sm">
        Use only the structured evidence below. The review does not retain
        member inputs, request data from another product, file a hearing, send a
        notice, or run an agency renewal sweep.
      </p>
      {has("param:propose") && (
        <p className="mb-4 text-sm">
          In Rules and sources → Changes, first upload and approve the{" "}
          <a
            className="usa-link"
            href={parameterBundle}
            download="medicaid-chip-renewal-income-parameters.json"
          >
            income parameter proposals
          </a>
          . Then upload the{" "}
          <a
            className="usa-link"
            href={checkBundle}
            download="medicaid-chip-renewal-check-proposals.json"
          >
            renewal check proposals
          </a>
          . Nothing is in force until approved.
        </p>
      )}
      {loading ? (
        <Loading />
      ) : jurisdictionsError ? (
        <ErrorBox e={jurisdictionsError} />
      ) : (
        data && (
          <form
            className="grid gap-4"
            onSubmit={(event) => void run(event)}
            aria-busy={busy}
          >
            <fieldset disabled={busy} className="grid min-w-0 gap-4">
              <legend className="sr-only">Renewal review evidence</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <PickField
                  label="Jurisdiction"
                  value={jurisdiction}
                  options={data
                    .map(({ id, name }) => ({ value: id, label: name }))
                    .sort((a, b) => a.label.localeCompare(b.label))}
                  onChange={(value) => {
                    discard();
                    setJurisdiction(value);
                  }}
                />
                <TextField
                  label="Renewal date"
                  type="date"
                  value={renewalOn}
                  required
                  onChange={(e) => {
                    discard();
                    setRenewalOn(e.target.value);
                  }}
                />
              </div>
              <RenewalPolicyCoverage
                jurisdiction={jurisdiction}
                on={renewalOn}
              />
              {members.map((row, i) => (
                <MemberFields
                  key={row.key}
                  member={row.member}
                  number={i + 1}
                  onChange={(member) => {
                    discard();
                    setMembers((rows) =>
                      rows.map((r) =>
                        r.key === row.key ? { ...r, member } : r,
                      ),
                    );
                  }}
                  onRemove={
                    members.length > 1
                      ? () => {
                          discard();
                          setMembers((rows) =>
                            rows.filter((r) => r.key !== row.key),
                          );
                        }
                      : undefined
                  }
                />
              ))}
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={members.length >= 30}
                  onClick={() => {
                    discard();
                    const key = nextKey.current++;
                    setMembers((rows) => [...rows, { key, member: initial() }]);
                  }}
                >
                  Add household member
                </Button>
                <Button type="submit" disabled={busy || !jurisdiction}>
                  {busy ? "Checking renewal…" : "Check renewal evidence"}
                </Button>
              </div>
            </fieldset>
            {error && <ErrorBox e={error} />}
            <div role="status" aria-live="polite">
              {busy
                ? "Checking the approved rules."
                : result
                  ? "Renewal checks finished."
                  : null}
            </div>
          </form>
        )
      )}
      {result && (
        <section
          aria-label="Renewal evidence results"
          className="mt-4 space-y-3"
        >
          <Banner tone="info">
            A consistent check is not a finding of eligibility, full notice
            compliance, or the outcome of an appeal. Use the sources and case
            record to make the independent review.
          </Banner>
          {result.members.map((row) => (
            <div className="border border-border p-3" key={row.member}>
              <h3 className="font-bold">
                Member {row.member} · {programName[row.program]}
              </h3>
              <ul className="divide-y">
                {row.checks.map((check) => (
                  <li className="py-2 text-sm" key={check.check}>
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{checkLabels[check.check]}</strong>
                      <Chip tone={statusLabels[check.status].tone}>
                        {statusLabels[check.status].label}
                      </Chip>
                    </div>
                    <p>{check.message}</p>
                    {check.incomeCriterionMet !== undefined && (
                      <p>
                        Income criterion:{" "}
                        {check.incomeCriterionMet ? "met" : "not met"}.
                      </p>
                    )}
                    {check.rules?.map((rule) => (
                      <p
                        key={rule.id}
                        className="break-words text-muted-foreground"
                      >
                        {rule.title}: {rule.citation} · {rule.jurisdiction} ·
                        effective {rule.effectiveFrom}
                        {rule.effectiveTo && ` through ${rule.effectiveTo}`}
                        {rule.sourceVerifiedOn &&
                          ` · Source checked ${rule.sourceVerifiedOn}`}
                        {rule.sourceApprovedBy &&
                          ` · Approved by ${rule.sourceApprovedBy}`}
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </Panel>
  );
}
