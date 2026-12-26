// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs the second-look evidence path from start to finish on invented but realistic labelled cases: prepare evidence with the delivered rule list, read the gates, record the list's source in the model source register, have a second person approve, turn the list on, and check that the accuracy monitor sees the list. The invented errors are tied to the list, so this proves the machinery, not the list's accuracy on a State's cases.
 * @module second_look_end_to_end.test
 * @see HG-10; X-16.2; docs/ML_PIPELINE_REVIEW_2026-10-14.md
 * @remarks
 * Data handled: invented cases and test users; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { SecondLookSettingsService } from "../server/domain/second_look_settings.js";
import { ModelMonitoringService } from "../server/domain/model_monitoring.js";
import { AlertService } from "../server/domain/alerts.js";
import { SecondLookEvidenceService } from "../server/domain/second_look_evidence.js";
import { ModelSourceService } from "../server/domain/model_sources.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  indexRules,
  loadDeliveredList,
  secondLookIndexed,
  SECOND_LOOK_DIR,
} from "../server/domain/second_look_rules.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import type { Principal } from "../server/policy/permissions.js";

const FILE = "blended_delivery_Delaware_2022_2024_budget05.csv";
let seed = 42;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

test("evidence, gates, approval and monitoring work end to end on realistic invented cases", async () => {
  const list = loadDeliveredList(SECOND_LOOK_DIR, FILE);
  const idx = indexRules(list, ["core"]);
  // Feature values come from the numbers the list itself tests, so some cases fall each side of every rule.
  const pool = new Map<string, number[]>();
  for (const rs of idx.byStratum.values())
    for (const r of rs)
      for (const c of r.conditions) {
        const a = pool.get(c.feature) ?? [];
        a.push(c.value, c.value - 1, c.value + 1);
        pool.set(c.feature, a);
      }
  const pick = (a: number[]) => a[Math.floor(rnd() * a.length)];
  const cases: LabelledCase[] = [];
  for (let i = 0; i < 9000; i++) {
    const features = Object.fromEntries(
      FEATURE_NAMES.map((n) => [
        n,
        {
          ok: true,
          value:
            n === "HH_size_n"
              ? 1 + Math.floor(rnd() * 6)
              : pool.has(n)
                ? pick(pool.get(n)!)
                : Math.floor(rnd() * 2),
        },
      ]),
    ) as FeatureSet;
    const r = secondLookIndexed(idx, features);
    const p = r.status === "flagged" ? 0.32 : 0.08;
    const error = rnd() < p;
    cases.push({
      key: `c${i}`,
      month: `${2022 + (i % 3)}-${String(1 + (i % 12)).padStart(2, "0")}`,
      features,
      error,
      errorDollars: error ? 20 + Math.floor(rnd() * 200) : 0,
      groups: { household: i % 2 ? "A" : "B" },
    });
  }
  const e = await apiEnv();
  const agency = e.cfg.agencyId;
  const mk = async (id: string, role: string): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ($1,$2,$3,$4,'human','active')",
      [id, agency, `${id}@example.test`, id],
    );
    await e.db.query(
      "INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)",
      [id, role],
    );
    return {
      id,
      kind: "human",
      roles: [role],
      aal: 2,
      office: null,
      mfaAt: new Date(),
    };
  };
  const admin = await mk("adm-1", "system_admin"),
    director = await mk("dir-1", "qc_director");
  const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit);
  const ev = new SecondLookEvidenceService(e.db, e.cfg, e.audit);
  const r = await ev.prepare(admin, {
    listFile: FILE,
    cases,
    groupName: "household",
    attestRandomSample: true,
  });
  const rec = await ev.get(r.id);
  console.log(
    "gates:",
    r.gates.map((g) => `${g.id}:${g.pass ? "pass" : "FAIL"}`).join(" "),
    "| warnings:",
    r.warnings.length,
    "| precision",
    JSON.stringify(rec.backtest.precision),
  );
  assert.ok(
    rec.backtest.precision.estimate! > rec.backtest.baseRate.estimate!,
    "flagged cases err more than the base rate",
  );
  assert.equal(
    r.warnings.length,
    0,
    "honest invented data draws no leakage warning",
  );
  assert.ok(
    r.pass,
    "every gate passes: " + JSON.stringify(r.gates.filter((g) => !g.pass)),
  );
  // The director records where the delivered lists come from, which turning a list on needs (X-3.5).
  const manifest = JSON.parse(
    readFileSync(join(SECOND_LOOK_DIR, "MANIFEST.json"), "utf8"),
  ) as { source: string };
  await new ModelSourceService(e.db, e.cfg, e.audit).record(director, {
    name: manifest.source,
    // settings/screening/giannella-snap-qc/SOURCE.md: Apache 2.0, with the license text in LICENSE beside it.
    basis: "open_license",
    licenseId: "Apache-2.0",
    termsUrl: "https://www.apache.org/licenses/LICENSE-2.0",
  });
  const { id } = await settings.propose(admin, {
    enabled: true,
    listFile: FILE,
    roles: "core",
    reason: "Turn the list on after the back-test",
    evidenceId: r.id,
  });
  await assert.rejects(
    settings.decide(
      { ...admin, roles: [...admin.roles, ...director.roles] },
      id,
      { approve: true, note: "Approving my own change" },
    ),
    (e: { code?: string; message: string }) =>
      e.code === "forbidden" && !e.message.includes("requires role"),
  );
  await settings.decide(director, id, {
    approve: true,
    note: "Gates pass; approved",
  });
  assert.equal((await settings.current())!.enabled, true);
  const mon = new ModelMonitoringService(
    e.db,
    e.cfg,
    e.audit,
    new AlertService(e.db, e.cfg, e.audit),
  );
  const m = await mon.view(admin);
  assert.equal(m.listFile, FILE);
  assert.ok(m.statedPrecision! > 0.2);
  assert.equal(m.months.length, 0, "nothing reviewed yet");
});
