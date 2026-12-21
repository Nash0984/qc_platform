// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lets one server at a time run each background job, with a short database lease per job, and skips a tick while the last run of the same job is still going.
 * @module jobs/lease
 * @see docs/DATABASE.md
 * @remarks Data handled: job names, a server run id and an expiry time; no personal data.
 * Access: internal; runs as the system with the app database role.
 */
import { randomUUID } from "node:crypto";
import { one, type Queryable } from "../db/client.js";

/** Takes the lease for a job when nobody holds it or the holder's lease has ended. One statement, so two servers cannot both win. */
export async function acquireLease(
  db: Queryable,
  agencyId: string,
  job: string,
  holder: string,
  leaseSeconds: number,
): Promise<boolean> {
  const won = await one<{ job: string }>(
    db,
    `INSERT INTO background_job_leases (agency_id, job, held_by, held_until)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4))
     ON CONFLICT (agency_id, job) DO UPDATE
       SET held_by = EXCLUDED.held_by, held_until = EXCLUDED.held_until
       WHERE background_job_leases.held_until <= now()
          OR background_job_leases.held_by = EXCLUDED.held_by
     RETURNING job`,
    [agencyId, job, holder, leaseSeconds],
  );
  return !!won;
}

/** Ends the holder's own lease so the next tick on any server can run at once. A lease already taken over by another server is left alone. */
export async function releaseLease(
  db: Queryable,
  agencyId: string,
  job: string,
  holder: string,
): Promise<void> {
  await db.query(
    `UPDATE background_job_leases SET held_until = now()
     WHERE agency_id = $1 AND job = $2 AND held_by = $3`,
    [agencyId, job, holder],
  );
}

/**
 * Builds the tick function for one job. A tick does nothing while this server's last run of the job is going, or while another server holds the lease.
 * A failed lease check is logged and skips the tick: running with no lease could double a send.
 */
export function leasedTicks(
  db: Queryable,
  agencyId: string,
  leaseSeconds: number,
  log: (message: string, err: unknown) => void,
  holder: string = randomUUID(),
) {
  return (job: string, run: () => Promise<unknown>) => {
    let running = false;
    return async () => {
      if (running) return;
      running = true;
      let held = false;
      try {
        held = await acquireLease(db, agencyId, job, holder, leaseSeconds);
        if (held) await run();
      } catch (e) {
        log(`${job} failed`, e);
      } finally {
        if (held) {
          await releaseLease(db, agencyId, job, holder).catch((e) =>
            log(`${job} lease release failed`, e),
          );
        }
        running = false;
      }
    };
  };
}
