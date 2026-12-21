// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Pins the rules jawn commit checked out in ../rules-jawn, the folder next to this repository: copies every rules jawn record that gives a settings/rules parameter its figure into settings/rules-jawn/rules, and writes settings/rules-jawn/release-lock.json with the commit and each file's SHA-256. A record whose figure or quote differs from the settings/rules parameter is left out and listed, so a difference is reviewed before it changes a figure.
 * @module scripts/pin_rules_jawn
 * @see server/rules/rules_jawn.ts; settings/rules-jawn/release-lock.json
 * @remarks
 * Data handled: none; it copies public rule records with no personal data.
 * Access: run by a developer from the command line, with rules jawn checked out in ../rules-jawn; needs read access to that checkout and write access to settings/rules-jawn, with no credentials.
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

interface SettingsRule {
  id: string;
  jurisdiction: string;
  value?: unknown;
  effective: { from: string; to?: string };
  source: { snippetHash?: string };
}
interface JawnVersion {
  effective: { from?: string; to?: string };
  value?: unknown;
  legal_basis?: { quote_sha256?: string }[];
}
interface JawnRule {
  id: string;
  former_ids?: string[];
  jurisdiction: string;
  versions: JawnVersion[];
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SETTINGS_RULES = join(ROOT, "settings", "rules");
const PIN_DIR = join(ROOT, "settings", "rules-jawn");
const USAGE_EXIT_CODE = 2;
const JSON_INDENT = 2;

/** The rules jawn checkout is always the folder named rules-jawn next to this repository, so no command-line path is read. */
const SIBLING = join(ROOT, "..", "rules-jawn");
const checkout = existsSync(SIBLING) ? realpathSync(SIBLING) : SIBLING;
if (
  !existsSync(join(checkout, ".git")) ||
  !existsSync(join(checkout, "rules"))
) {
  console.error(
    "Clone Nash0984/rules-jawn next to this repository as ../rules-jawn, check out the commit to pin, then run npm run rules:jawn:pin.",
  );
  process.exit(USAGE_EXIT_CODE);
}
const RULES_ROOT = join(checkout, "rules");

/** Throws unless `path` is inside `root`, so no file outside the checkout or the pin folder is read or written. */
const inside = (root: string, path: string): string => {
  const full = resolve(root, path);
  if (full !== root && !full.startsWith(root + sep))
    throw new Error(`${path} is outside ${root}`);
  return full;
};

const listJson = (dir: string): string[] =>
  readdirSync(inside(RULES_ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return listJson(path);
      return entry.name.endsWith(".json") ? [path] : [];
    },
  );

const jawnFiles = listJson(".").map((file) => ({
  path: relative(RULES_ROOT, inside(RULES_ROOT, file)).split(sep).join("/"),
  bytes: readFileSync(inside(RULES_ROOT, file)),
}));
const jawnByKey = new Map(
  jawnFiles.flatMap((file) => {
    const rule = JSON.parse(file.bytes.toString("utf8")) as JawnRule;
    return [rule.id, ...(rule.former_ids ?? [])].map(
      (id): [string, { file: typeof file; rule: JawnRule }] => [
        `${id}|${rule.jurisdiction}`,
        { file, rule },
      ],
    );
  }),
);

const parameters = readdirSync(SETTINGS_RULES)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .flatMap(
    (name) =>
      (
        JSON.parse(readFileSync(join(SETTINGS_RULES, name), "utf8")) as {
          rules: SettingsRule[];
        }
      ).rules,
  )
  .filter((rule) => rule.value !== undefined);

const checked = parameters.map((rule) => {
  const jawn = jawnByKey.get(`${rule.id}|${rule.jurisdiction}`);
  const version = jawn?.rule.versions.find(
    (v) =>
      v.effective.from === rule.effective.from &&
      v.effective.to === rule.effective.to,
  );
  const sameFigure =
    version !== undefined &&
    JSON.stringify(version.value) === JSON.stringify(rule.value) &&
    (version.legal_basis ?? []).some(
      (b) => b.quote_sha256 === rule.source.snippetHash,
    );
  return { rule, jawn, version, sameFigure };
});

const held = checked.filter((x) => x.version !== undefined && !x.sameFigure);
const heldPaths = new Set(held.map((x) => x.jawn?.file.path));
const pinnedFiles = [
  ...new Map(
    checked
      .filter((x) => x.sameFigure && x.jawn && !heldPaths.has(x.jawn.file.path))
      .map((x) => [x.jawn!.file.path, x.jawn!.file]),
  ).values(),
].sort((a, b) => a.path.localeCompare(b.path));

const GIT_DIR = join(checkout, ".git");
// A full git commit id: 40 lowercase hex digits. Matches "9d2c97c9ad64707c34118a30e370bbc53bca4bbf"; rejects "9d2c97c9".
const COMMIT_ID = /^[0-9a-f]{40}$/;

/** The commit checked out in the rules jawn folder, read from .git/HEAD and its branch ref (loose or packed), so no git program runs. */
function headCommit(): string {
  const head = readFileSync(join(GIT_DIR, "HEAD"), "utf8").trim();
  if (!head.startsWith("ref: ")) return checkedCommit(head);
  const ref = head.slice("ref: ".length);
  const loose = inside(GIT_DIR, ref);
  if (existsSync(loose))
    return checkedCommit(readFileSync(loose, "utf8").trim());
  const packedRefs = join(GIT_DIR, "packed-refs");
  const packed = existsSync(packedRefs)
    ? readFileSync(packedRefs, "utf8")
        .split("\n")
        .map((line) => line.split(" "))
        .find(([, name]) => name === ref)?.[0]
    : undefined;
  return checkedCommit(packed ?? "");
}

function checkedCommit(commit: string): string {
  if (!COMMIT_ID.test(commit))
    throw new Error(`Could not read the checked-out commit in ${checkout}.`);
  return commit;
}

rmSync(join(PIN_DIR, "rules"), { recursive: true, force: true });
pinnedFiles.forEach((file) => {
  const target = inside(join(PIN_DIR, "rules"), file.path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, file.bytes);
});
writeFileSync(
  join(PIN_DIR, "release-lock.json"),
  JSON.stringify(
    {
      repository: "Nash0984/rules-jawn",
      commit: headCommit(),
      records: pinnedFiles.map((file) => ({
        path: file.path,
        id: (JSON.parse(file.bytes.toString("utf8")) as JawnRule).id,
        sha256: createHash("sha256").update(file.bytes).digest("hex"),
      })),
    },
    null,
    JSON_INDENT,
  ) + "\n",
);

const pinnedCount = checked.filter(
  (x) => x.sameFigure && x.jawn && !heldPaths.has(x.jawn.file.path),
).length;
console.log(
  `Pinned ${pinnedFiles.length} rules jawn records giving ${pinnedCount} of ${parameters.length} figures.`,
);
held.forEach((x) =>
  console.log(
    `Held: ${x.rule.id} (${x.rule.jurisdiction}, from ${x.rule.effective.from}) differs from ${x.jawn?.file.path}.`,
  ),
);
checked
  .filter((x) => x.version === undefined)
  .forEach((x) =>
    console.log(
      `Not in rules jawn: ${x.rule.id} (${x.rule.jurisdiction}, from ${x.rule.effective.from}) keeps its settings/rules figure.`,
    ),
  );
