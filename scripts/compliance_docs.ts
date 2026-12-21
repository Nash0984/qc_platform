// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Writes docs/NIST_800_53_MAP.md from settings/compliance/nist-800-53-moderate.json so the readable control matrix never drifts from the data the security review package uses. Run with --check to fail when the document is out of date.
 * @module scripts/compliance_docs
 * @see S-9
 * @remarks
 * Data handled: control names, statuses and evidence file names only; no case data.
 * Access: run by a developer from the command line; it reads and writes files in this repository.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { loadControls } from "../server/domain/security_review.js";

/** The NIST SP 800-53 family names, from the Revision 5 catalog. */
const FAMILY_NAMES: Record<string, string> = {
  AC: "Access control",
  AT: "Awareness and training",
  AU: "Audit and accountability",
  CA: "Assessment, authorization and monitoring",
  CM: "Configuration management",
  CP: "Contingency planning",
  IA: "Identification and authentication",
  IR: "Incident response",
  MP: "Media protection",
  PE: "Physical and environmental protection",
  PL: "Planning",
  PS: "Personnel security",
  RA: "Risk assessment",
  SA: "System and services acquisition",
  SC: "System and communications protection",
  SI: "System and information integrity",
  SR: "Supply chain risk management",
};
/** The words shown for each status in the status column. */
const STATUS_WORDS: Record<string, string> = {
  implemented: "Implemented",
  partial: "Partial",
  inherited: "Inherited from the host",
  organizational: "Organizational",
  not_built: "Not built",
};
const EVIDENCE_WORDS: Record<string, string> = {
  code: "code",
  test: "test",
  doc: "page",
  ops: "operations record",
};

export function renderControlMap(): string {
  const { controls, baseline, scope, statuses, sourceCheck } =
    loadControls() as ReturnType<typeof loadControls> & {
      statuses: Record<string, string>;
      sourceCheck: { release: string; checkedOn: string; source: string };
    };
  const count = (s: string) => controls.filter((c) => c.status === s).length;
  const L = [
    "---",
    `description: "Maps the ${baseline} controls to what the platform does, with the code, tests and records that prove each one."`,
    "---",
    "",
    "# NIST SP 800-53 control map",
    "",
    '{% hint style="info" %}',
    "This page is generated. Do not edit it by hand. To change it, edit `settings/compliance/nist-800-53-moderate.json` or `scripts/compliance_docs.ts`, then run `npm run docs:compliance`.",
    "{% endhint %}",
    "",
    `Baseline: ${baseline}. We checked it on ${sourceCheck.checkedOn} against the [NIST publication page](${sourceCheck.source}). It lists ${sourceCheck.release} as the latest.`,
    "",
    `${scope}`,
    "",
    `The map lists ${controls.length} controls.`,
    "",
    "| Status | Meaning | Controls |",
    "| --- | --- | --- |",
    ...Object.entries(statuses).map(
      ([k, v]) => `| ${STATUS_WORDS[k] ?? k} | ${v} | ${count(k)} |`,
    ),
    "",
    'In the evidence column, "code" is a source file, "test" is an automated test, "page" is a page in `docs/`, and "operations record" is a kind of record the platform keeps for the security review.',
    "",
  ];
  for (const fam of [...new Set(controls.map((c) => c.family))]) {
    L.push(
      `## ${fam}: ${FAMILY_NAMES[fam] ?? fam}`,
      "",
      "| Control | Title | Status | What the product does | Evidence |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const c of controls.filter((x) => x.family === fam))
      L.push(
        `| ${c.id} | ${c.title} | ${STATUS_WORDS[c.status] ?? c.status} | ${c.how} | ${c.evidence.length ? c.evidence.map((e) => `${EVIDENCE_WORDS[e.type] ?? e.type}: \`${e.ref}\``).join("<br>") : "Host or jurisdiction evidence"} |`,
      );
    L.push("");
  }
  L.push(
    "## GovRAMP readiness",
    "",
    '{% hint style="warning" %}',
    "GovRAMP authorizes a cloud product for jurisdiction use after an approved third party assessor reviews it. The gaps below are the ones the product team can see today. Check each against the current GovRAMP Moderate baseline and process before you rely on this list. The GovRAMP program office has not reviewed it.",
    "{% endhint %}",
    "",
    "| Gap | Why it matters | Who closes it |",
    "| --- | --- | --- |",
    "| No third party assessment | GovRAMP authorization requires one | Product owner, with an approved assessor |",
    "| No FIPS 140 validated cryptographic module claimed (SC-13) | Federal and jurisdiction baselines expect validated modules to protect data | Engineering, or the host through its platform |",
    "| No key management service or rotation tool (SC-12) | The data key lives in an environment variable | Engineering and host |",
    "| No scheduled continuous monitoring (CA-7) | GovRAMP expects monthly vulnerability scan reports | Engineering: schedule the scans and store the results as evidence |",
    "| No software bill of materials (CM-8) | Supply chain review needs one | Engineering |",
    "| No penetration test on file (CA-8) | Authorization requires one | Product owner |",
    "| No real backup restore on file (CP-4, CP-10) | The restore test proves the recovery time target | Host and engineering |",
    "| Host attestations missing (PE, MP, SC-7, CP-9) | Inherited controls need the host provider's own authorization letter | Product owner |",
    "| No written system security plan (PL-2) | The plan is the core authorization document | Product owner, using this map as its control section |",
    "| Provisional operating targets (CA-7, IR-6) | The jurisdiction has not agreed availability, recovery and notice targets | The jurisdiction |",
    "",
  );
  return L.join("\n");
}
if (process.argv[1]?.endsWith("compliance_docs.ts")) {
  const out = renderControlMap();
  if (process.argv.includes("--check")) {
    const cur = (() => {
      try {
        return readFileSync("docs/NIST_800_53_MAP.md", "utf8");
      } catch {
        return "";
      }
    })();
    if (cur !== out) {
      console.error(
        "docs/NIST_800_53_MAP.md is out of date. Run: npx tsx scripts/compliance_docs.ts",
      );
      process.exit(1);
    }
    console.log("control map is current");
  } else {
    writeFileSync("docs/NIST_800_53_MAP.md", out);
    console.log("wrote docs/NIST_800_53_MAP.md");
  }
}
