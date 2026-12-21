// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Date arithmetic for QC clocks in calendar days on dates held as UTC midnight, plus today's date in the agency's time zone (todayYmd): the 115-day disposition deadline, the 20-day arbitration window (with late-disposition reduction and weekend/holiday extension), and days remaining.
 * @module domain/deadlines
 * @see 7 CFR 275.21(b)(2); Handbook 310 ss.1410, 1420, 1422, 1423, 1433
 * @remarks
 * Data handled: none - dates and holiday rules only.
 * Access: none - pure computation.
 */
/**
 * Notes on the QC clocks (calendar days on UTC YYYY-MM-DD strings):
 *
 * Disposition: 115 days after the end of the sample month (parameter `dispositionDays`; 7 CFR 275.21(b)(2); Handbook 310 s.1423).
 * Arbitration: 20 calendar days; day 1 is the day AFTER the State receives the regional findings letter (s.1422).
 *   - Each day the disposition was late removes a day from the arbitration period (s.1423).
 *   - If the last day is a Saturday, Sunday, or Federal or State holiday, the period runs to the end of the next work day (s.1433).
 *   - Informal resolution does not stop the clock (s.1410). A revised regional findings letter starts a new 20 days (s.1410, s.1420).
 *   - A mailed request counts on its postmark; an emailed request counts on the day it reaches the arbitrator's inbox (s.1422).
 *
 * INTERPRETATION (the Handbook does not say): the weekend/holiday extension is applied to the last day AFTER the late-disposition reduction.
 * NOTE: the Handbook's own example in s.1422 gives August 3 as the disposition deadline for an April sample month; 115 days after April 30 is August 23.
 * That example is not used here. Checked against FNA Handbook 310, last updated October 2026 (QC PM 26-06; settings/sources/fna-handbook-310-2026.txt): ss.1410, 1420, 1422, 1423 and 1433 say what this note cites, and the s.1422 example still gives August 3.
 */
const DAY = 864e5;

export const parseYmd = (s: string): Date => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s))
    throw new RangeError(`Date must be YYYY-MM-DD: ${s}`);
  const d = new Date(s + "T00:00:00Z");
  if (Number.isNaN(+d) || d.toISOString().slice(0, 10) !== s)
    throw new RangeError(`Not a real date: ${s}`);
  return d;
};
export const toYmd = (d: Date): string => d.toISOString().slice(0, 10);
/** One date formatter per time zone, built once: Intl.DateTimeFormat is slow to construct and a report calls this per event. */
const ymdFormatters = new Map<string, Intl.DateTimeFormat>();
/** Today's date as YYYY-MM-DD in the agency's time zone (accountManagement.workHours.timeZone), so a date never jumps to tomorrow in the evening. */
export const todayYmd = (timeZone: string, now = new Date()): string => {
  let f = ymdFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    ymdFormatters.set(timeZone, f);
  }
  return f.format(now);
};
export const addDays = (s: string, n: number): string =>
  toYmd(new Date(+parseYmd(s) + n * DAY));
export const diffDays = (a: string, b: string): number =>
  Math.round((+parseYmd(a) - +parseYmd(b)) / DAY);

/** Last day of the sample month plus the disposition period. */
export function disposalDeadline(sampleMonth: string, days: number): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(sampleMonth))
    throw new RangeError("Sample month must be YYYY-MM");
  const [y, m] = sampleMonth.split("-").map(Number);
  return addDays(toYmd(new Date(Date.UTC(y, m, 0))), days);
}

/** Days past the disposition deadline; zero when on time. */
export const daysLate = (disposedOn: string, deadline: string): number =>
  Math.max(0, diffDays(disposedOn, deadline));

const nth = (y: number, m: number, dow: number, n: number): string => {
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
  return toYmd(
    new Date(Date.UTC(y, m, 1 + ((dow - first + 7) % 7) + (n - 1) * 7)),
  );
};
const lastDow = (y: number, m: number, dow: number): string => {
  const last = new Date(Date.UTC(y, m + 1, 0));
  return toYmd(
    new Date(
      Date.UTC(y, m, last.getUTCDate() - ((last.getUTCDay() - dow + 7) % 7)),
    ),
  );
};

/** Holiday rules as data (parameter `holidayRules`): fixed month/day dates observed on Friday/Monday when on a weekend, and nth-weekday dates (n=-1 is the last). */
export interface HolidayRules {
  fixed: [number, number][];
  nth: { m: number; dow: number; n: number }[];
}

/** Federal legal public holidays for the year and its neighbours, from the supplied rules. */
export function federalHolidays(
  year: number,
  rules: HolidayRules,
): Set<string> {
  const out = new Set<string>();
  const p2 = (n: number) => String(n).padStart(2, "0");
  for (const y of [year - 1, year, year + 1]) {
    for (const [m, d] of rules.fixed) {
      const f = `${y}-${p2(m)}-${p2(d)}`;
      out.add(f);
      const dow = parseYmd(f).getUTCDay();
      if (dow === 6) out.add(addDays(f, -1));
      else if (dow === 0) out.add(addDays(f, 1));
    }
    for (const r of rules.nth)
      out.add(
        r.n > 0 ? nth(y, r.m - 1, r.dow, r.n) : lastDow(y, r.m - 1, r.dow),
      );
  }
  return out;
}

export function nextWorkDay(s: string, holidays: Set<string>): string {
  let d = s;
  for (let i = 0; i < 14; i++) {
    const dow = parseYmd(d).getUTCDay();
    if (dow !== 0 && dow !== 6 && !holidays.has(d)) return d;
    d = addDays(d, 1);
  }
  throw new Error("No work day found within 14 days");
}

export interface ArbitrationClock {
  received: string;
  firstDay: string;
  daysAllowed: number;
  lastDay: string;
  extendedFrom: string | null;
  windowOpen: boolean;
}

/** Arbitration request deadline. `stateHolidays` are the State's own holidays as YYYY-MM-DD. */
export function arbitrationDeadline(a: {
  received: string;
  daysLateDisposition?: number;
  stateHolidays?: string[];
  periodDays: number;
  holidayRules: HolidayRules;
}): ArbitrationClock {
  const period = a.periodDays;
  const late = Math.max(0, Math.floor(a.daysLateDisposition ?? 0));
  const allowed = Math.max(0, period - late);
  const firstDay = addDays(a.received, 1);
  if (allowed === 0)
    return {
      received: a.received,
      firstDay,
      daysAllowed: 0,
      lastDay: a.received,
      extendedFrom: null,
      windowOpen: false,
    };
  const base = addDays(a.received, allowed);
  const hol = federalHolidays(parseYmd(base).getUTCFullYear(), a.holidayRules);
  for (const h of a.stateHolidays ?? []) {
    parseYmd(h);
    hol.add(h);
  }
  const last = nextWorkDay(base, hol);
  return {
    received: a.received,
    firstDay,
    daysAllowed: allowed,
    lastDay: last,
    extendedFrom: last === base ? null : base,
    windowOpen: true,
  };
}

/** A request is timely if it is dated after the day of receipt and no later than the last day. */
export const isTimely = (
  requestDate: string,
  clock: ArbitrationClock,
): boolean =>
  clock.windowOpen &&
  diffDays(requestDate, clock.received) >= 1 &&
  diffDays(requestDate, clock.lastDay) <= 0;

/** Positive: days left. Zero: due today. Negative: days overdue. */
export const daysRemaining = (deadline: string, today: string): number =>
  diffDays(deadline, today);
