// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Times the everyday case calls at twice the spec's monthly review volume on a demo database.
 * @see DB-1
 * @module scripts/load-check
 * @remarks
 * Data handled: synthetic demo cases only; nothing leaves the process.
 * Access: run by a developer from the command line; it uses demo accounts in memory.
 */
/**
 * Volume check for DB-1. Loads twice the monthly case volume the spec names (95 active and 65 negative reviews a month, so 320), then times the
 * calls a reviewer and a supervisor make all day. It prints timings only: the spec leaves the response target to be set, so nothing here passes or fails.
 * Run: npx tsx scripts/load-check.ts [cases]
 */
import { bootWorld } from "../test/support.js";
import { seedDemo } from "../tools/demo/seed.js";
import { ReviewerTaskService } from "../src/domain/reviewerTasks.js";

const n = Number(process.argv[2] ?? 320);
const { cfg, db, audit, auth, svc } = await bootWorld();
const t0 = performance.now();
const seeded = await seedDemo(db, cfg, auth, svc, n);
console.log(`loaded ${n} cases in ${Math.round(performance.now() - t0)} ms`);
const sup = await auth.principalOf(
  seeded.ids["supervisor@demo.example"],
  2,
  new Date(),
);
const rev = await auth.principalOf(
  seeded.ids["reviewer1@demo.example"],
  2,
  new Date(),
);
const tasks = new ReviewerTaskService(db, cfg, audit);
async function time(label: string, fn: () => Promise<unknown>, runs = 5) {
  const ms: number[] = [];
  for (let i = 0; i < runs; i++) {
    const s = performance.now();
    await fn();
    ms.push(performance.now() - s);
  }
  ms.sort((a, b) => a - b);
  console.log(
    `${label.padEnd(34)} median ${ms[Math.floor(ms.length / 2)].toFixed(0)} ms, slowest ${ms[ms.length - 1].toFixed(0)} ms`,
  );
}
const list: any[] = await svc.list(sup);
await time("case list (supervisor)", () => svc.list(sup));
await time("case list (reviewer)", () => svc.list(rev));
await time("open one case", () => svc.get(sup, list[0].id));
await time("reviewer task list", () => tasks.mine(rev));
await time("analytics", () => svc.analytics(sup));
process.exit(0);
