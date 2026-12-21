// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Evaluates workspace transfer blockers and advisory readiness medians.
 * @module workspace_performance_budget
 * @remarks Data handled: timing and asset paths only; no sessions or user records.
 * Access: browser benchmark and unit tests; limits approved in docs/WORKSPACE_PERFORMANCE.md.
 */
import { z } from "zod";
import budgets from "./workspace_performance_budgets.json" with { type: "json" };

const measurement = z.number().finite().nonnegative();
const resource = z.object({
  path: z.string().startsWith("/"),
  transferBytes: measurement,
  encodedBytes: measurement,
  decodedBytes: measurement,
});
const actions = [
  "cases-first",
  "account-first",
  "home-return",
  "cases-repeat",
] as const;
const sample = z.object({
  profile: z.string(),
  run: z.number().int().min(1).max(3),
  signinReadyMs: measurement.positive(),
  startupReadyMs: measurement.positive(),
  signinResources: z.array(resource).nonempty(),
  startupResources: z.array(resource).nonempty(),
  switches: z.array(
    z.object({
      action: z.enum(actions),
      readyMs: measurement.positive(),
      resources: z.array(resource),
    }),
  ),
});
export type WorkspaceSample = z.infer<typeof sample>;
type Resource = z.infer<typeof resource>;
const isJavaScript = (r: Resource) => /\.(?:js|mjs)$/.test(r.path);
const jsBytes = (resources: Resource[]) =>
  resources.filter(isJavaScript).reduce((n, r) => n + r.encodedBytes, 0);
const forbiddenStartup =
  /\/(?:cases|case_page|accounts|audit_log|access_explanation|my_account|rules|pdf_viewer|pdf\.worker)[-.]/;

export function evaluateWorkspacePerformance(
  input: unknown,
  selectedProfiles = Object.keys(budgets.readinessBaselineMs),
) {
  const failures: string[] = [];
  const warnings: string[] = [];
  const medians: {
    profile: string;
    action: string;
    actualMs: number;
    warningMs: number;
  }[] = [];
  const parsed = z.array(sample).safeParse(input);
  if (!parsed.success)
    return {
      failures: ["Invalid measurement data: " + parsed.error.message],
      warnings,
      medians,
    };
  const samples = parsed.data;
  const expected = selectedProfiles.flatMap((profile) =>
    [1, 2, 3].map((run) => `${profile}/${run}`),
  );
  const actual = samples.map((s) => `${s.profile}/${s.run}`);
  if (
    !selectedProfiles.length ||
    new Set(selectedProfiles).size !== selectedProfiles.length ||
    selectedProfiles.some((p) => !(p in budgets.readinessBaselineMs)) ||
    expected.length !== actual.length ||
    new Set(actual).size !== actual.length ||
    expected.some((key) => !actual.includes(key))
  )
    failures.push(
      "Incomplete or duplicate measurements: require three runs per selected profile",
    );
  const limit = (label: string, actual: number, maximum: number) => {
    if (actual > maximum)
      failures.push(`${label}: ${actual} bytes exceeds ${maximum} bytes`);
  };
  for (const s of samples) {
    const label = `${s.profile}/${s.run}`;
    for (const [stage, assets] of [
      ["signin", s.signinResources],
      ["startup", s.startupResources],
    ] as const) {
      limit(
        `${label} ${stage} transfer`,
        assets.reduce((n, r) => n + r.transferBytes, 0),
        budgets.startupTransferBytes,
      );
      limit(
        `${label} ${stage} JavaScript`,
        jsBytes(assets),
        budgets.startupJavaScriptBytes,
      );
      if (!assets.some(isJavaScript) || jsBytes(assets) === 0)
        failures.push(
          `${label} ${stage}: missing JavaScript transfer evidence`,
        );
      for (const r of assets.filter((r) => forbiddenStartup.test(r.path)))
        failures.push(
          `${label} ${stage}: unopened workspace download ${r.path}`,
        );
    }
    if (
      s.switches.length !== actions.length ||
      actions.some((a, i) => s.switches[i]?.action !== a)
    )
      failures.push(
        `${label}: missing, duplicate or out-of-order workspace switch`,
      );
    for (const sw of s.switches) {
      if (sw.action === "cases-first" || sw.action === "account-first") {
        if (!sw.resources.some(isJavaScript) || jsBytes(sw.resources) === 0)
          failures.push(
            `${label} ${sw.action}: missing first-visit JavaScript transfer evidence`,
          );
        limit(
          `${label} ${sw.action} JavaScript`,
          jsBytes(sw.resources),
          sw.action === "cases-first"
            ? budgets.firstCasesJavaScriptBytes
            : budgets.firstAccountJavaScriptBytes,
        );
      } else if (sw.resources.some(isJavaScript)) {
        failures.push(
          `${label} ${sw.action}: repeat visit downloaded JavaScript`,
        );
      }
    }
  }
  for (const [profile, baseline] of Object.entries(
    budgets.readinessBaselineMs,
  )) {
    if (!selectedProfiles.includes(profile)) continue;
    const group = samples.filter((s) => s.profile === profile);
    if (group.length !== 3) continue;
    for (const [action, baselineMs] of Object.entries(baseline)) {
      const values = group
        .map((s) =>
          action === "signin"
            ? s.signinReadyMs
            : action === "startup"
              ? s.startupReadyMs
              : (s.switches.find((sw) => sw.action === action)?.readyMs ??
                Number.NaN),
        )
        .sort((a, b) => a - b);
      if (values.some((v) => !Number.isFinite(v))) continue;
      const actualMs = values[1];
      const warningMs = baselineMs * budgets.readinessWarningMultiplier;
      medians.push({ profile, action, actualMs, warningMs });
      if (actualMs > warningMs)
        warnings.push(
          `${profile} ${action}: median ${actualMs.toFixed(1)} ms exceeds advisory ${warningMs.toFixed(1)} ms; timing is not a merge blocker`,
        );
    }
  }
  return { failures, warnings, medians };
}
