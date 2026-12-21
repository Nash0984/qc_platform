// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the disposal deadline, days late, and the request-window rules using the Handbook chapter 14 examples (the Handbook gives no year; 2025 is used because the example dates fall on work days), and that today's date is the agency's (todayYmd at 9 pm in New York, and each service's default in a zone on a different date from UTC).
 * @module deadlines.test
 * @see Handbook 310 s.1422, 1423, 1433, chapter 14
 * @remarks
 * Data handled: none (dates only; the service check boots an empty test database).
 * Access: none - pure computation and private date helpers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arbitrationDeadline,
  daysLate,
  daysRemaining,
  disposalDeadline,
  federalHolidays,
  isTimely,
  nextWorkDay,
  todayYmd,
} from "../server/domain/deadlines.js";
import { ARB, HOLIDAYS, bootWorld } from "./support.js";
import { Audit } from "../server/audit/chain.js";
import { HearingService } from "../server/domain/hearings.js";
import { LetterService } from "../server/domain/letters.js";
import { TrainingService } from "../server/domain/training.js";
import { OpsService } from "../server/domain/ops.js";
import { NoticeClockService } from "../server/domain/notice_clocks.js";
import { LanguageAccessService } from "../server/domain/language_access.js";

// Handbook 310 chapter 14 examples. The Handbook gives no year; 2025 is used because the example dates fall on work days.
test("disposal deadline is 115 days after the end of the sample month", () => {
  assert.equal(disposalDeadline("2026-04", 115), "2026-08-23");
  assert.equal(
    disposalDeadline("2024-02", 115),
    "2024-06-23",
    "leap February ends on the 29th",
  );
  assert.equal(disposalDeadline("2025-12", 115), "2026-04-25", "year rollover");
  assert.throws(() => disposalDeadline("2026-13", 115), RangeError);
});

test("days late is zero on time, counts calendar days after the deadline", () => {
  assert.equal(daysLate("2026-08-23", "2026-08-23"), 0);
  assert.equal(daysLate("2026-08-20", "2026-08-23"), 0);
  assert.equal(daysLate("2026-08-25", "2026-08-23"), 2);
});

test("s.1422: day 1 is the day after receipt", () => {
  const c = arbitrationDeadline({ ...ARB, received: "2025-06-08" });
  assert.equal(c.firstDay, "2025-06-09");
});

test("s.1422 examples: timely and late requests", () => {
  const a = arbitrationDeadline({ ...ARB, received: "2025-03-01" });
  assert.equal(
    isTimely("2025-03-15", a),
    true,
    "received Mar 1, postmarked Mar 15",
  );
  const b = arbitrationDeadline({ ...ARB, received: "2025-03-08" });
  assert.equal(b.lastDay, "2025-03-28");
  assert.equal(
    isTimely("2025-04-11", b),
    false,
    "received Mar 8, postmarked Apr 11 is late",
  );
});

test("s.1422/1423: each day of late disposition removes a day", () => {
  const usual = arbitrationDeadline({ ...ARB, received: "2025-10-06" });
  assert.equal(usual.extendedFrom, "2025-10-26", "Oct 26, 2025 is a Sunday");
  assert.equal(usual.lastDay, "2025-10-27");
  const reduced = arbitrationDeadline({
    ...ARB,
    received: "2025-10-06",
    daysLateDisposition: 2,
  });
  assert.equal(reduced.lastDay, "2025-10-24");
  assert.equal(reduced.daysAllowed, 18);
});

test("s.1423 example: ten days late, received Nov 7, request Nov 19 is too late", () => {
  const c = arbitrationDeadline({
    ...ARB,
    received: "2025-11-07",
    daysLateDisposition: 10,
  });
  assert.equal(c.lastDay, "2025-11-17");
  assert.equal(isTimely("2025-11-19", c), false);
  assert.equal(isTimely("2025-11-17", c), true);
  assert.equal(
    isTimely("2025-11-07", c),
    false,
    "the day of receipt is not part of the period",
  );
});

test("s.1433: last day on a weekend or holiday runs to the next work day", () => {
  assert.equal(
    arbitrationDeadline({ ...ARB, received: "2025-06-08" }).lastDay,
    "2025-06-30",
    "Jun 28 is a Saturday",
  );
  assert.equal(
    arbitrationDeadline({ ...ARB, received: "2025-12-05" }).lastDay,
    "2025-12-26",
    "Dec 25 is a Federal holiday",
  );
  const s = arbitrationDeadline({
    ...ARB,
    received: "2025-03-03",
    stateHolidays: ["2025-03-23"],
  });
  assert.equal(s.extendedFrom, "2025-03-23");
  const t = arbitrationDeadline({
    ...ARB,
    received: "2025-03-04",
    stateHolidays: ["2025-03-24"],
  });
  assert.equal(
    t.lastDay,
    "2025-03-25",
    "State holiday on Monday Mar 24 moves it to Tuesday",
  );
});

test("late disposition of 20 or more days leaves no window", () => {
  const c = arbitrationDeadline({
    ...ARB,
    received: "2025-11-07",
    daysLateDisposition: 20,
  });
  assert.equal(c.windowOpen, false);
  assert.equal(isTimely("2025-11-08", c), false);
});

test("federal holidays: observance and rules for moving days", () => {
  const h25 = federalHolidays(2025, HOLIDAYS);
  for (const d of [
    "2025-01-01",
    "2025-01-20",
    "2025-02-17",
    "2025-05-26",
    "2025-06-19",
    "2025-07-04",
    "2025-09-01",
    "2025-10-13",
    "2025-11-11",
    "2025-11-27",
    "2025-12-25",
  ])
    assert.ok(h25.has(d), d);
  assert.ok(
    federalHolidays(2026, HOLIDAYS).has("2026-07-03"),
    "Jul 4, 2026 is a Saturday, observed Friday",
  );
  assert.ok(
    federalHolidays(2027, HOLIDAYS).has("2027-12-31"),
    "Jan 1, 2028 is a Saturday, observed Friday Dec 31, 2027",
  );
  assert.equal(
    nextWorkDay("2025-11-27", federalHolidays(2025, HOLIDAYS)),
    "2025-11-28",
  );
});

test("days remaining is negative when overdue", () => {
  assert.equal(daysRemaining("2026-08-23", "2026-08-20"), 3);
  assert.equal(daysRemaining("2026-08-23", "2026-08-23"), 0);
  assert.equal(daysRemaining("2026-08-23", "2026-08-25"), -2);
});

test("bad dates are rejected, not rolled over", () => {
  assert.throws(
    () => arbitrationDeadline({ ...ARB, received: "2025-02-30" }),
    RangeError,
  );
  assert.throws(
    () => arbitrationDeadline({ ...ARB, received: "06/08/2025" }),
    RangeError,
  );
});

test("today is the agency's date: 9 pm in New York on 31 Oct is still 31 Oct, while the UTC date is 1 Nov", () => {
  const evening = new Date("2026-11-01T01:00:00Z");
  assert.equal(todayYmd("America/New_York", evening), "2026-10-31");
  assert.equal(todayYmd("UTC", evening), "2026-11-01");
  assert.equal(
    todayYmd("America/Los_Angeles", new Date("2026-03-01T07:59:00Z")),
    "2026-02-28",
  );
});

test("each service's default 'today' is the agency's date when that date differs from the UTC date", async () => {
  const w = await bootWorld();
  // Pick a zone whose date differs from the UTC date right now. Pago Pago (UTC-11) is a day behind UTC
  // until 11:00 UTC; Kiritimati (UTC+14) is a day ahead from 10:00 to 24:00 UTC. Switching at 10:30 leaves
  // 30 minutes before Pago Pago's midnight and over 23 hours before Kiritimati's, so the agency date cannot
  // change between this read and the services' reads. Both dates below come from the same moment.
  const now = new Date();
  const zone =
    now.getUTCHours() * 60 + now.getUTCMinutes() < 10 * 60 + 30
      ? "Pacific/Pago_Pago"
      : "Pacific/Kiritimati";
  const expected = todayYmd(zone, now);
  assert.notEqual(
    expected,
    todayYmd("UTC", now),
    "the chosen zone must be on a different date from UTC",
  );
  const hours = w.cfg.accountManagement.workHours;
  const saved = hours.timeZone;
  hours.timeZone = zone;
  try {
    const audit = new Audit(w.db, w.cfg.agencyId);
    const lang = new LanguageAccessService(w.db, w.cfg, audit);
    const clocks = new NoticeClockService(w.db, w.cfg, audit);
    const services = {
      hearings: new HearingService(w.db, w.cfg, audit, clocks, lang, w.qc),
      letters: new LetterService(w.db, w.cfg, audit, lang, clocks),
      training: new TrainingService(w.db, w.cfg, audit),
      ops: new OpsService(w.db, w.cfg, audit),
      disputes: w.disputes,
    };
    for (const [name, s] of Object.entries(services))
      assert.equal(
        (s as unknown as { today(): string }).today(),
        expected,
        name,
      );
  } finally {
    hours.timeZone = saved;
  }
});
