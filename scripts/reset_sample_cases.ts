// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs the reset of sample data once, now, whether or not one is due. It is the by-hand way to run what the server's timer runs, and the way to reset after a failed run. It refuses in production, outside a training or test deployment, and when the agency setting sampleReset.enabled is off.
 * @module scripts/reset_sample_cases
 * @see docs/TRAINING_ENVIRONMENT.md
 * @remarks
 * Data handled: invented sample users, cases and related rows in the training or test database; prints counts only.
 * Access: connects with DATABASE_URL (the agency's app login) or the embedded database, as the system. It writes one audit entry, sample_data.reset.
 */
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Audit} from '../server/audit/chain.js';
import {loadStateConfig} from '../server/config.js';
import {openDbFromEnv} from '../server/db/client.js';
import {
  SampleResetRefused,
  SampleResetService,
} from '../server/domain/sample_reset.js';

async function main() {
  const cfg = loadStateConfig();
  const db = await openDbFromEnv(process.env, {production: false});
  try {
    const audit = new Audit(
      db,
      cfg.agencyId,
      cfg.softwareOwnership.soloApproval,
    );
    const r = await new SampleResetService(db, cfg, audit).reset({force: true});
    console.log(
      r.ran
        ? `Reset done: ${r.restored} rows restored, ${r.removed} visitor rows removed, ${r.lockedCases} cases locked by the database.`
        : `Nothing was reset (${r.reason}).`,
    );
    for (const k of r.kept ?? []) console.log(`Kept rows in ${k.table}.`);
  } finally {
    await db.close();
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = e instanceof SampleResetRefused ? 2 : 1;
  });
}
