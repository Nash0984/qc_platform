// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Test helper for the second-look service: a rule list that flags every household, and a service whose case-record facts are all present, so the flagged path runs without invented case data.
 * @module second_look_flagged_fixture
 * @remarks
 * Data handled: synthetic rule list and facts only; no real data.
 * Access: none - test support only.
 */
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  SecondLookService,
  MODEL_ID,
  type SecondLookModel,
} from "../server/domain/second_look_service.js";
import { loadRuleList } from "../server/domain/second_look_rules.js";
import type { CertFacts } from "../server/domain/second_look_features.js";

const HEAD =
  "rank,role,rule,hh,pool,precision_train,precision_train_lcb,dollars_per_flag_train,n_flagged_state";
/** A list that flags every household, so the flagged path can be tested without inventing case-record facts. */
export function everyoneModel(): SecondLookModel {
  const text =
    [
      HEAD,
      ...(["1", "2-3", "4+"] as const).map(
        (s, i) => `${i + 1},core,"HH_size_n >= 1",${s},national,0.6,0.5,100,10`,
      ),
    ].join("\n") + "\n";
  const f = join(mkdtempSync(join(tmpdir(), "ss-")), "all.csv");
  writeFileSync(f, text);
  return {
    id: MODEL_ID,
    version: "test",
    listFile: "all_budget05.csv",
    budget: "05",
    roles: ["core"],
    list: loadRuleList(f, createHash("sha256").update(text).digest("hex")),
  };
}
export class FullFacts extends SecondLookService {
  protected override certFacts(): CertFacts {
    return {
      monthsSinceCert: 5,
      expedited: false,
      memberAbawd: undefined,
      married: false,
      children: true,
      bbce: true,
      suaAnchorCents: 40000,
      reportedAmountsCents: [],
    };
  }
}
