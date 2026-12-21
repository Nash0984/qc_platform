// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The command line shared by the guards that hold a count at or below a committed baseline (scripts/check_portal_ui.ts and scripts/check_copy.ts): it reads --root, --baseline and --write-baseline, scans the tree, writes the baseline when asked, and otherwise compares the counts with the baseline file, printing each failure, a reminder when a count fell, and a one-line summary, and exiting 1 when a count rose or the baseline is missing.
 * @module scripts/ratchet
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: reads and writes the baseline file the caller names; it holds file names and counts, never personal data.
 * Access: run through a guard script from the repository root; needs read access and, with --write-baseline, write access to the baseline file. No credentials.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

/** The value of a command-line option such as `--root DIR`, or undefined. */
export function option(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

export interface Guard<Counts, Baseline> {
  /** The command name shown in messages, such as "check:ui". */
  name: string;
  /** The baseline path under the root, such as "scripts/portal_ui_baseline.json". */
  baselineFile: string;
  /** What a failure names in its closing line, such as "place(s)" or "file(s)". */
  unit: string;
  scan: (root: string) => Counts;
  compare: (
    current: Counts,
    baseline: Baseline,
  ) => { failures: string[]; reminder: string };
  baselineText: (counts: Counts) => Promise<string>;
  /** The closing line of a passing run. */
  summary: (counts: Counts) => string;
}

/** Runs a guard from the command line: scan, then write the baseline or compare with it. */
export async function runGuard<Counts, Baseline>(
  guard: Guard<Counts, Baseline>,
  args: string[],
) {
  const root = resolve(option(args, "--root") ?? ".");
  const baselineFile = resolve(
    option(args, "--baseline") ?? join(root, guard.baselineFile),
  );
  const counts = guard.scan(root);
  if (args.includes("--write-baseline")) {
    writeFileSync(baselineFile, await guard.baselineText(counts));
    console.log(
      `${guard.name}: wrote ${relative(process.cwd(), baselineFile).split(sep).join("/")}`,
    );
    return;
  }
  if (!existsSync(baselineFile)) {
    console.error(
      `${guard.name}: no baseline at ${baselineFile}. Create it with npm run ${guard.name} -- --write-baseline.`,
    );
    process.exit(1);
  }
  const baseline = JSON.parse(readFileSync(baselineFile, "utf8")) as Baseline;
  const { failures, reminder } = guard.compare(counts, baseline);
  if (failures.length) {
    for (const f of failures) console.error(f);
    console.error(
      `${guard.name}: ${failures.length} ${guard.unit} above the baseline. Fix ${guard.unit === "place(s)" ? "them" : "the text"}, or ask the owner before raising the baseline.`,
    );
    process.exit(1);
  }
  if (reminder) console.log(reminder);
  console.log(`${guard.name}: ${guard.summary(counts)}`);
}
