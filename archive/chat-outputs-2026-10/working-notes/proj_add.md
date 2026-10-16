
## Read later on 2026-10-14 (notice, hearing, interpreter, outreach files)
- noticeDeliveryAuthorization: a notice may be delivered only when its saved status is APPROVED; translated notices need an approved human-reviewed translation or delivery stops (no English fallback). Copied: translation review gate.
- abawdTerminationSweep: 10-day advance notice (7 CFR 273.13(a)(2)); daily sweep closes the case once the effective date passes, with audit entry and supervisor alert in one transaction; idempotent. Not yet copied (needs the case-closing path).
- Other files read (interpreterBooking, renewalReminder, printDispatch, lepTagline, fairHearing, outreach schemas): patterns listed in the build summary: stub/fail-closed import, aid paid pending freeze, reminder milestones 60/30/14/7/3 with dedupe, print dispatch with undeliverable hold, household language with a source field.
- Too large to read: noticeGeneration.service.ts and the 13 portal locale files. Still needed from the user.

## Built in qc-platform (2026-10-14)
- Language access module: languages, State-entered legal wording sections with a source, reading limit, editable word list, household language choices, interpreter requests (record only), right-to-left setting per language, report. No fixed lists in code for the word list or direction.
- Translation review gate; delivered language and a saved check per letter; no silent English.
- Notice clocks in one place (notice_settings): 90 / 10 / 10 / 60 / 30 / 3 federal defaults, editable. Adverse-action letter kind anchors the notice.
- Fair hearing workflow: request with window and duplicate checks, aid paid pending freeze with written opt-out and a guard, scheduling, continuances (cap, different person), interpreter request, held record, decision approved by a second person, 30-day carry-out clock.
- Not built: alerts for late decisions, renewal reminder milestones and channel rules, live interpreter vendor, State-system import adapter, ABAWD termination sweep, portal translations.
- Defaults to confirm: advance notice 10 days (7 CFR 273.13) versus the 15 days Replit used as a federal constant; 60-day decision clock.
