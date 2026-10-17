// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Replaces names, numbers and addresses in a copy of the database with fake values so it can be used for testing. Refuses to run when NODE_ENV is production.
 * @module db/mask
 * @see DE-6.9
 * @remarks
 * Data handled: rewrites personal data (emails, display names, household names and addresses, letters, contact details) to fake values and deletes the call log.
 * Access: enforced by caller; must be run only on a copy of production data.
 */
import type { Db } from "./client.js";

/**
 * DE-6.9: replace names, numbers and addresses with fake values so a copy of production can be used for testing.
 * Refuses to run when NODE_ENV is production. Run it on the copy, never on the live database.
 */
export async function maskForNonProduction(db: Db): Promise<{
  users: number;
  cases: number;
  letters: number;
  contacts: number;
}> {
  if (process.env.NODE_ENV === "production")
    throw new Error(
      "Refusing to mask a production database. Run this on a copy.",
    );
  const users = await db.query(
    `UPDATE users SET email = 'user-' || substr(md5(id),1,8) || '@example.invalid', display_name = 'User ' || substr(md5(id),1,6)`,
  );
  const rows = (
    await db.query<{ id: string; data: string }>("SELECT id, data FROM cases")
  ).rows;
  for (const r of rows) {
    const d = JSON.parse(r.data);
    if (d.face) {
      d.face.head = `Household ${r.id.slice(0, 6)}`;
      if (d.face.address)
        d.face.address = `${100 + (r.id.charCodeAt(0) % 800)} Test St, Anytown, ZZ 00000`;
    }
    d.history = (d.history ?? []).map((h: any) => ({
      ...h,
      text: String(h.text ?? "").replace(
        /\d{3}[-.\s]?\d{2}[-.\s]?\d{4}/g,
        "[removed]",
      ),
    }));
    await db.query(
      "UPDATE cases SET data=$2, case_number = 'T' || substr(md5(id),1,9) WHERE id=$1",
      [r.id, JSON.stringify(d)],
    );
  }
  const letters = await db.query(
    `UPDATE letters SET address = '100 Test St, Anytown, ZZ 00000', rendered = '[masked letter text]'`,
  );
  const contacts = await db.query(`UPDATE contacts SET outcome = '[masked]'`);
  await db.query(
    `UPDATE contact_preferences SET address = 'masked-' || substr(md5(case_ref || channel),1,8) || '@example.invalid', address_hash = NULL`,
  );
  await db.query(`UPDATE notification_messages SET body = '[masked]'`);
  await db.query(`UPDATE alert_emails SET body = '[masked]'`);
  await db.query(`DELETE FROM call_records`);
  return {
    users: users.affectedRows ?? 0,
    cases: rows.length,
    letters: letters.affectedRows ?? 0,
    contacts: contacts.affectedRows ?? 0,
  };
}
