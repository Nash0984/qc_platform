// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Combines browser observations and targeted rechecks without claiming unexercised actions passed.
 * @module scripts/browser_coverage_report
 * @remarks Data handled: synthetic role names, page addresses, visible control labels and test outcomes only.
 * Access: developer command; reads browser-test output, never application databases or credentials.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { PAGES } from "../server/domain/page_registry.js";
import { loadStateConfig } from "../server/config.js";
import { currentRoleMatrixMatchesSource } from "./role_matrix_evidence.js";

interface Observation {
  role: string;
  page?: string;
  action?: string;
  result?: string;
  controls?: {
    tag: string;
    text: string;
    disabled: boolean;
    href: string | null;
  }[];
  [key: string]: unknown;
}
interface Run {
  results: Observation[];
  failures: string[];
}
const directory = "generated-artifacts/reports/verification";
const names = [
  "rbac-browser-matrix",
  "rbac-browser-rechecks",
  "rbac-browser-fna-recheck",
  "rbac-shard-1",
  "rbac-shard-2",
  "rbac-shard-3",
  "rbac-shard-4",
];
const baselineTime = statSync(`${directory}/${names[0]}.json`).mtimeMs;
const runs = names
  .filter(
    (name, index) =>
      index === 0 ||
      (existsSync(`${directory}/${name}.json`) &&
        statSync(`${directory}/${name}.json`).mtimeMs >= baselineTime),
  )
  .map((name) => ({
    name,
    data: JSON.parse(readFileSync(`${directory}/${name}.json`, "utf8")) as Run,
  }));
let observations: Observation[] = [];
const authentication = new Map<string, Observation>();
for (const { data } of runs) {
  for (const result of data.results)
    if (result.page === undefined && result.action)
      authentication.set(`${result.role}/${result.action}`, result);
  const replaced = new Set(
    data.results
      .filter((r) => r.page !== undefined && !r.action)
      .map((r) => `${r.role}/${r.page}`),
  );
  observations = observations.filter(
    (r) => r.page === undefined || !replaced.has(`${r.role}/${r.page}`),
  );
  observations.push(...data.results.filter((r) => r.page !== undefined));
}
const cfg = loadStateConfig("demo");
const roles = Object.entries(cfg.roles)
  .filter(([, role]) => role.kind === "human")
  .map(([id]) => id);
const screens = observations.filter((r) => r.page !== undefined && !r.action);
const shards = runs.filter((run) => run.name.startsWith("rbac-shard-"));
const shardScreens = shards.flatMap(({ data }) =>
  data.results.filter((r) => r.page !== undefined && !r.action),
);
const shardKeys = shardScreens.map((r) => `${r.role}/${r.page}`);
const shardRoleSet = new Set(shardScreens.map((r) => r.role));
const shardTimes = shards.map(
  (run) => statSync(`${directory}/${run.name}.json`).mtimeMs,
);
const shardSetComplete =
  shards.length === 4 &&
  shardRoleSet.size === roles.length &&
  shardScreens.length === roles.length * PAGES.length &&
  new Set(shardKeys).size === shardKeys.length &&
  roles.every(
    (role) =>
      shardScreens.filter((r) => r.role === role).length === PAGES.length,
  ) &&
  Math.max(...shardTimes) - Math.min(...shardTimes) <= 15 * 60 * 1000;
const roleSourceFiles = [
  "server/domain/page_registry.ts",
  "portal/components/app/shell.tsx",
  "portal/components/app/jump_to.tsx",
  "test/rbac_ui.browser.ts",
  "test/software_owner_ui.browser.ts",
];
const gitOutput = (args: string[]) => {
  try {
    return execFileSync("git", args, { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};
const latestRoleSourceCommitAt = gitOutput([
  "log",
  "-1",
  "--format=%cI",
  "--",
  ...roleSourceFiles,
]);
const roleSourceHasUncommittedChanges =
  gitOutput(["status", "--porcelain", "--", ...roleSourceFiles]).length > 0;
const matrixEvidenceTime = shardSetComplete
  ? Math.max(...shardTimes)
  : Math.max(
      ...runs
        .filter((run) => !run.name.startsWith("rbac-shard-"))
        .map((run) => statSync(`${directory}/${run.name}.json`).mtimeMs),
    );
const singleFullMatrixRunPassed = runs.some(({ data }) => {
  const matrix = data.results.filter((r) => r.page !== undefined && !r.action);
  const keys = new Set(matrix.map((r) => `${r.role}/${r.page}`));
  return (
    data.failures.length === 0 &&
    matrix.length === roles.length * PAGES.length &&
    keys.size === matrix.length &&
    roles.every(
      (role) => matrix.filter((r) => r.role === role).length === PAGES.length,
    )
  );
});
const currentRoleMatrixVerified = currentRoleMatrixMatchesSource({
  completeShardedSet: shardSetComplete,
  singleFullMatrixRunPassed,
  hasUncommittedRoleSourceChanges: roleSourceHasUncommittedChanges,
  latestRoleSourceCommitAt: latestRoleSourceCommitAt || null,
  matrixEvidenceTime,
});
for (const role of roles)
  for (const page of PAGES) {
    const matches = screens.filter(
      (r) => r.role === role && r.page === page.key,
    );
    if (matches.length !== 1)
      throw new Error(
        `Missing or duplicate browser result for ${role}/${page.key}`,
      );
  }
const journeys = ["account-lifecycle-browser", "case-handoff-browser"].map(
  (name) => ({
    name,
    ...(JSON.parse(readFileSync(`${directory}/${name}.json`, "utf8")) as {
      complete: boolean;
      steps: string[];
      fixtureSetup?: string;
    }),
  }),
);
const failed = observations.filter((r) => r.result === "failed");
const supportingChecks = [
  "workflow-api-tests.log",
  "native-ui-regression-tests.log",
  "manual-ui-tests.log",
  "lifecycle-ui-tests.log",
]
  .filter((name) => existsSync(`${directory}/${name}`))
  .map((name) => ({
    file: name,
    totals: Object.fromEntries(
      [
        ...readFileSync(`${directory}/${name}`, "utf8").matchAll(
          /ℹ (tests|pass|fail|skipped) (\d+)/g,
        ),
      ].map((match) => [match[1], Number(match[2])]),
    ),
  }));
const report = {
  product: "QC Platform",
  configuration:
    "demo (all configured human role IDs; not a separate browser pass for each deployment configuration)",
  latestScenarioMatrixPass:
    failed.length === 0 && journeys.every((j) => j.complete),
  singleFullMatrixAndKeyJourneysPass:
    singleFullMatrixRunPassed && journeys.every((j) => j.complete),
  everyActionVerified: false,
  roleMatrixEvidence: {
    completeShardedSet: shardSetComplete,
    completeSingleRun: singleFullMatrixRunPassed,
    evidenceMode: shardSetComplete
      ? "four-shard"
      : singleFullMatrixRunPassed
        ? "single-full-run"
        : null,
    shardFiles: shards.map(({ name }) => `${name}.json`),
    roleScreenChecks: shardSetComplete
      ? shardScreens.length
      : singleFullMatrixRunPassed
        ? roles.length * PAGES.length
        : screens.length,
    recordedAt: new Date(matrixEvidenceTime).toISOString(),
    latestRoleSourceCommitAt: latestRoleSourceCommitAt || null,
    hasUncommittedRoleSourceChanges: roleSourceHasUncommittedChanges,
    currentSourceVerified: currentRoleMatrixVerified,
  },
  scope: {
    humanRoles: roles.length,
    serviceAccount:
      "Interactive sign-in refused in the account lifecycle browser test.",
    registeredScreenEntries: PAGES.length,
    roleScreenChecks: screens.length,
    permittedScreens: screens.filter((r) => r.expected === "allowed").length,
    refusedScreens: screens.filter((r) => r.expected === "denied").length,
    tabChecks: observations.filter((r) => r.action?.startsWith("open tab:"))
      .length,
    failedLatestObservations: failed.length,
  },
  caveats: [
    ...(runs.some((run) => run.data.failures.length)
      ? [
          "Earlier retained runs had failures. Scenario results below include the latest targeted rechecks; this is not an uninterrupted all-green full-suite run.",
        ]
      : []),
    ...(runs.some((run) =>
      run.data.failures.some((failure) => failure.startsWith("fna_reviewer:")),
    )
      ? [
          "A targeted FNA sign-in attempt timed out; review the retained failure and latest isolated result. Its cause is not established, so test stability is not certified.",
        ]
      : []),
    ...(shardSetComplete || singleFullMatrixRunPassed
      ? []
      : [
          "A complete four-shard role matrix was not found; saved shard counts are not a complete matrix.",
        ]),
    ...(shardSetComplete && !currentRoleMatrixVerified
      ? [
          "The complete saved role matrix predates a role, screen, or navigation source change (or has uncommitted source changes). It is historical evidence, not a current-code full-matrix certification.",
        ]
      : []),
    "All roles used the actual native password and Chromium virtual passkey UI. This does not certify a live agency identity provider.",
    "Browser requests executed real Fastify routes and authorization hooks in isolated synthetic databases without opening a TCP listener. This does not test TLS, proxy behavior, external services or progressive SSE delivery timing.",
    "Calls was rechecked with its runtime switch enabled and a synthetic call-hash key. No real calls or notifications were sent.",
    "Visible control inventories are observations, not proof that every button, nested dialog, data-dependent action, error state or workflow transition was exercised.",
    "Role/screen access checks do not establish that each role matches agency job duties or statutory and regulatory responsibilities; that requires a separate evidence-based role-to-work mapping.",
    "Case field-investigation and calculation gates were prepared by the existing service fixture; browser assertions cover narrative save, submission, return, resubmission, clearance and upload-file approval.",
    "No production data, real owner credentials, external submissions, deployment or publishing were used.",
  ],
  roleSummary: roles.map((role) => ({
    role,
    allowed: screens.filter((r) => r.role === role && r.expected === "allowed")
      .length,
    denied: screens.filter((r) => r.role === role && r.expected === "denied")
      .length,
    failed: screens.filter((r) => r.role === role && r.result === "failed")
      .length,
  })),
  runs: runs.map(({ name, data }) => ({
    name,
    recordedFailures: data.failures,
  })),
  journeys,
  supportingChecks,
  authentication: [...authentication.values()],
  observations,
};
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
// eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- The empty-string route is Home, not an absent value.
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QC Platform browser verification</title><style>body{font:16px/1.6 system-ui,sans-serif;color:#172b40;max-width:1100px;margin:32px auto;padding:0 20px}h1,h2{line-height:1.2}table{border-collapse:collapse;width:100%;margin:20px 0}th,td{text-align:left;vertical-align:top;padding:8px;border-bottom:1px solid #ccd6df}th{background:#edf3f8}.notice{padding:16px;background:#fff5d6;border-left:5px solid #ad7600}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}summary{cursor:pointer;padding:8px}li{margin:7px 0}</style><h1>QC Platform browser verification</h1><p class="notice"><strong>Latest saved scenario results: ${report.latestScenarioMatrixPass ? "passed" : "failures remain"}.</strong> ${currentRoleMatrixVerified ? "The complete role matrix matches current tracked source." : "The saved role matrix is historical and is not a current-code full-matrix certification."} This is not proof that every action works, nor a release certification.</p><p>${roles.length} human roles × ${PAGES.length} screen entries = ${screens.length} role/screen checks. ${report.scope.tabChecks} tab checks. Service-account interactive sign-in was refused.</p><h2>Coverage by role</h2><table><thead><tr><th>Role</th><th>Allowed screens</th><th>Denied screens</th><th>Latest failures</th></tr></thead><tbody>${report.roleSummary.map((r) => `<tr><td>${escape(r.role)}</td><td>${r.allowed}</td><td>${r.denied}</td><td>${r.failed}</td></tr>`).join("")}</tbody></table><h2>Browser actions with stored-result assertions</h2>${journeys.map((j) => `<h3>${escape(j.name)} — ${j.complete ? "passed" : "incomplete"}</h3>${j.fixtureSetup ? `<p>${escape(j.fixtureSetup)}</p>` : ""}<ul>${j.steps.map((s) => `<li>${escape(s)}</li>`).join("")}</ul>`).join("")}<h2>Limits and initial failures</h2><ul>${report.caveats.map((c) => `<li>${escape(c)}</li>`).join("")}</ul><h2>Screen and tab evidence</h2><p>Expand an entry to see observed API responses and controls. Unclicked controls are not counted as completed actions.</p>${observations.map((r) => `<details><summary>${escape(`${r.role} / ${r.page || "Home"}${r.action ? ` / ${r.action}` : ""}: ${r.result ?? "unverified"}`)}</summary><pre>${escape(JSON.stringify(r, null, 2))}</pre></details>`).join("")}<details><summary>Earlier run failures (retained)</summary><pre>${escape(JSON.stringify(report.runs, null, 2))}</pre></details></html>`;
writeFileSync(
  `${directory}/browser-verification.json`,
  JSON.stringify(report, null, 2),
);
writeFileSync(`${directory}/browser-verification.html`, html);
console.log(JSON.stringify(report.scope));
