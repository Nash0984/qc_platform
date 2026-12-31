// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves that the household schedule's relationship, sex and race (FNS-380-1 items 48, 50 and 51) are never an input to the Recheck flagged cases list or any other model. The owner decided that race and sex never feed a model. The test reads the source of every model input path and fails when a feature name, an import of the schedule or a read of the schedule's member fields appears there. It shows the scan catches a new feature name and a new read, and it checks that the case page says the items are reported to FNS and not used to score or rank cases.
 * @module schedule_demographics_not_model_inputs.test
 * @see docs/SECOND_LOOK_DESIGN.md (race and ethnicity are never inputs); FNS-380-1 items 48, 50 and 51 (settings/sources/fns-380-1-with-instructions.txt)
 * @remarks
 * Data handled: none - reads source files and a code table; no case data.
 * Access: none - a unit test.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import {
  DEMOGRAPHIC_KEYS,
  DEMOGRAPHICS_NOTE,
  MEMBER_FIELDS,
} from "../shared/fns380_schedule_fields.js";
import {
  FEATURE_LABELS,
  FEATURE_NAMES,
} from "../server/domain/second_look_features.js";

const ROOT = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), "utf8");

/** The model input paths: every second look module, every model module, and the other modules that build model inputs. */
const NAMED = [
  "server/domain/pre_approval.ts",
  "server/domain/labelled_cases.ts",
  "server/domain/error_rate_forecast.ts",
  "server/domain/second_look_features.ts",
];
const MODEL_FILES = [
  ...readdirSync(new URL("server/domain/", ROOT))
    .filter((f) => /^(second_look_|model_).*\.ts$/.test(f))
    .map((f) => `server/domain/${f}`),
  ...NAMED,
]
  .filter((f, i, all) => all.indexOf(f) === i)
  .sort();

/** What marks a read of the schedule's demographic fields: the member keys, the preview keys, an import of the schedule, or the case's `schedule` property. Comments are removed first, because a comment that says "race is never an input" is not a read. */
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:'"`])\/\/.*$/gm, "$1");
const KEYS = [
  ...DEMOGRAPHIC_KEYS,
  ...DEMOGRAPHIC_KEYS.map((k) => MEMBER_FIELDS[k].preview),
];
const bare = (k: string) =>
  new RegExp(`(^|[^A-Za-z0-9])${k}([^A-Za-z0-9]|$)`, "i");
const READS: [string, RegExp][] = [
  ...KEYS.map((k): [string, RegExp] => [`the name "${k}"`, bare(k)]),
  ["an import of fns380_schedule", /fns380_schedule/],
  ["a read of .schedule", /\.schedule\b|\?\.schedule\b|\[['"]schedule['"]\]/],
  ["a read of schedule members", /\bschedule\??\.members\b|\.members\b/],
];
const violations = (src: string): string[] =>
  READS.filter(([, re]) => re.test(stripComments(src))).map(([what]) => what);

describe("no model input path reads relationship, sex or race", () => {
  test("the scan covers the files the owner named, and every second look and model module", () => {
    for (const f of NAMED) assert.ok(existsSync(new URL(f, ROOT)), f);
    assert.ok(MODEL_FILES.includes("server/domain/second_look_service.ts"));
    assert.ok(MODEL_FILES.includes("server/domain/second_look_features.ts"));
    assert.ok(MODEL_FILES.includes("server/domain/model_monitoring.ts"));
    assert.ok(MODEL_FILES.length >= 15, MODEL_FILES.join(", "));
  });
  for (const f of MODEL_FILES)
    test(`${f} has none of the schedule's demographic names or reads`, () => {
      assert.deepEqual(violations(read(f)), []);
    });
  test("the Python model code has none either", () => {
    const dir = new URL("ml_pipeline/", ROOT);
    const files = readdirSync(dir, {
      recursive: true,
      encoding: "utf8",
    }).filter((f) => f.endsWith(".py"));
    assert.ok(files.length > 0);
    for (const f of files) {
      const code = readFileSync(new URL(f, dir), "utf8")
        .replace(/"""[\s\S]*?"""/g, " ")
        .replace(/#.*$/gm, "");
      for (const k of KEYS)
        assert.ok(!bare(k).test(code), `ml_pipeline/${f} has "${k}"`);
    }
  });
});

describe("the feature list has no demographic feature", () => {
  test("no feature name or label holds relationship, sex or race", () => {
    assert.ok(FEATURE_NAMES.length > 0);
    for (const name of [...FEATURE_NAMES, ...Object.values(FEATURE_LABELS)])
      for (const k of KEYS)
        assert.ok(!bare(k).test(name.replace(/_/g, " ")), `${name}: ${k}`);
  });
  test("the labels cover exactly the feature names, so a new feature cannot hide from the check", () => {
    assert.deepEqual(
      Object.keys(FEATURE_LABELS).sort(),
      [...FEATURE_NAMES].sort(),
    );
  });
});

describe("the scan fails when one is introduced", () => {
  test("a new feature name for sex, race or relationship", () => {
    for (const k of DEMOGRAPHIC_KEYS) {
      const names = [...FEATURE_NAMES, `${k}_i`];
      assert.ok(
        names.some((n) => bare(k).test(n.replace(/_/g, " "))),
        k,
      );
    }
  });
  test("a read of the schedule members, the preview keys or an import of the schedule", () => {
    const bad = [
      "const s = c.data.schedule.members[0].sex;",
      "const r = m['item51_race'];",
      'const x = m.relationship === "1";',
      "import {schedulePreview} from './fns380_schedule.js';",
      "const race = member.race;",
      "const s = c.data['schedule'];",
    ];
    for (const code of bad)
      assert.ok(violations(code).length > 0, `not caught: ${code}`);
  });
  test("a comment that only says the items are not inputs is not a read", () => {
    assert.deepEqual(
      violations(
        "// race and sex are never inputs\n/* relationship too */\nconst a = 1;",
      ),
      [],
    );
  });
});

describe("the case page says what the items are for", () => {
  test("the note says the items are reported to FNS and not used to score or rank cases", () => {
    assert.match(DEMOGRAPHICS_NOTE, /reported to FNS/);
    assert.match(DEMOGRAPHICS_NOTE, /does not use them to score or rank cases/);
    assert.match(
      DEMOGRAPHICS_NOTE,
      /prioritize SNAP QC cases for human review/,
    );
  });
  test("the schedule panel shows the note to an editor and to a reader", () => {
    const src = read("portal/components/app/case/household_schedule.tsx");
    assert.equal(src.match(/\{DEMOGRAPHICS_NOTE\}/g)?.length, 2);
  });
});
