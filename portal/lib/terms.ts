// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The chosen name for each thing that screens name in more than one place, plus helpers for counts with the right plural, day counts and long dates. docs/COPY_STANDARD.md lists the same names.
 * @module lib/terms
 * @see docs/COPY_STANDARD.md
 * @remarks
 * Data handled: none - words and number formatting only.
 * Access: none - display text.
 */
import {S, agencyZone, marks} from './api';

/** One name per thing. Change a word here, not on each page. */
export const TERMS = {
  /** The amount the State issued, as the eligibility worker authorized it. Never "EW", "Certified" or "Authorized". */
  stateFigure: 'State figure',
  /** The amount the QC reviewer finds correct. */
  qcFigure: 'QC figure',
  /** The extra step after the password: authenticator code, passkey or security key. Never "second factor", "second step" or "MFA" alone. */
  secondStep: 'second sign-in step',
  /** The Federal side that gets the upload. First use on a page: "Federal office (FNA)". */
  federal: 'Federal office',
  /** The file this app makes for SNAP-QCS. The app does not send it. */
  uploadFile: 'Federal upload file',
} as const;

/** The name of the supervisory review stage (7 CFR 275.10(c)(3)), as the State's settings call it ("Supervisory review" by default). Buttons, menus and banners use this word. */
export const supervisoryReviewStage = (): string =>
  (S.ref?.stages as string[] | undefined)?.[marks().supervisory_review] ??
  'Supervisory review';

/** A label inside a sentence: "Supervisory review" becomes "supervisory review", while an acronym such as "QC review" stays as it is. */
export const inSentence = (t: string): string =>
  /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;

/** "1 day", "3 days". Pass the plural when it is not the word plus "s". */
export const plural = (n: number, one: string, many = one + 's'): string =>
  `${n} ${Math.abs(n) === 1 ? one : many}`;

/** Days until a due date, in words: "3 days late", "Due today", "1 day left". */
export const daysText = (d: number): string =>
  d < 0
    ? `${plural(-d, 'day')} late`
    : d === 0
      ? 'Due today'
      : `${plural(d, 'day')} left`;

/** "October 14, 2026" for sentences and subtitles. Tables use fmtD ("Oct 14, 2026"). */
export const fmtLong = (d: string): string =>
  new Date(d).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: /^\d{4}-\d{2}-\d{2}$/.test(d) ? 'UTC' : agencyZone(),
  });

/** "Oct 14, 2026, 1:05 pm ET" style date and time in the viewer's time zone, with the zone named. */
export const fmtDateTime = (d: string): string =>
  new Date(d)
    .toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    })
    .replace(' AM', ' am')
    .replace(' PM', ' pm');
