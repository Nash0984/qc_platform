// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lists the tests and screens whose `@see` lines name a manual or regulation section, as a JSON file a person with the right permission can send to the manual link import. Run it from the project folder.
 * @module tools/manual-link-candidates
 * @see X-19.1
 * @remarks
 * Data handled: header text of test and page files; no personal data.
 * Access: none - reads the project files and writes docs/manual-link-candidates.json.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { citedSections, seeText } from "../src/manual/citations.js";

const out: {
  kind: "test" | "screen";
  ref: string;
  label: string;
  sections: string[];
}[] = [];
const label = (src: string, fallback: string) =>
  (/@module\s+(\S+)/.exec(src)?.[1] ?? fallback).slice(0, 120);

for (const f of readdirSync("test")
  .filter((x) => x.endsWith(".test.ts"))
  .sort()) {
  const src = readFileSync(`test/${f}`, "utf8");
  const sections = citedSections(seeText(src));
  if (sections.length)
    out.push({
      kind: "test",
      ref: `test/${f}`,
      label: label(src, f),
      sections,
    });
}

// A screen address comes from the route table in App.tsx: the route name whose component is imported from pages/<File>.
const app = readFileSync("web/src/App.tsx", "utf8");
const fileOf = new Map(
  [...app.matchAll(/import\s+(\w+)\s+from\s+"@\/pages\/(\w+)"/g)].map((m) => [
    m[1]!,
    m[2]!,
  ]),
);
for (const m of app.matchAll(/(?:"([\w-]+)"|(\b[a-z]\w*)):\s*\[(\w+),/g)) {
  const route = m[1] ?? m[2]!;
  const file = fileOf.get(m[3]!);
  if (!file) continue;
  let src: string;
  try {
    src = readFileSync(`web/src/pages/${file}.tsx`, "utf8");
  } catch {
    continue;
  }
  const sections = citedSections(seeText(src));
  if (sections.length)
    out.push({
      kind: "screen",
      ref: `#/${route}`,
      label: label(src, file),
      sections,
    });
}
writeFileSync(
  "docs/manual-link-candidates.json",
  JSON.stringify(out, null, 2) + "\n",
);
console.log(
  `${out.filter((x) => x.kind === "test").length} tests and ${out.filter((x) => x.kind === "screen").length} screens name a section.`,
);
