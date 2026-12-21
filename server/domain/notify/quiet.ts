// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Works out whether a time falls in a client's quiet hours in their time zone, and the next time a message may be sent.
 * @module domain/notify/quiet
 * @remarks
 * Data handled: none - times and time zones only.
 * Access: none - pure computation.
 */
/** Local clock minutes (0-1439) in an IANA time zone. */
export function localMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const h = Number(parts.find((p) => p.type === "hour")!.value);
  const m = Number(parts.find((p) => p.type === "minute")!.value);
  return h * 60 + m;
}

/** Minutes after midnight of a "HH:MM" clock time. */
export function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** True when `at` falls inside the quiet window (may wrap midnight) in the client's time zone. */
export function inQuietHours(
  at: Date,
  timeZone: string,
  start: string,
  end: string,
): boolean {
  const now = localMinutes(at, timeZone),
    s = toMin(start),
    e = toMin(end);
  return s <= e ? now >= s && now < e : now >= s || now < e;
}

/** Earliest time at or after `at` that is outside quiet hours (stepped by minute, at most 24h). */
export function nextAllowed(
  at: Date,
  timeZone: string,
  start: string,
  end: string,
): Date {
  let t = new Date(at);
  for (let i = 0; i < 24 * 60 && inQuietHours(t, timeZone, start, end); i++)
    t = new Date(t.getTime() + 60_000);
  return t;
}
