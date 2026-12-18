---
description: 'Draft accessibility conformance report for the staff web app against WCAG 2.1 levels A and AA, with the automated scan result and the checks nobody has done yet.'
---

# Accessibility conformance report (draft)

{% hint style="warning" %}
This is a draft. It is not a signed accessibility conformance report (VPAT). An automated scan finds only part of the problems. Most criteria below were not tested by a person.
{% endhint %}

Standard: Web Content Accessibility Guidelines (WCAG) 2.1, levels A and AA. The Americans with Disabilities Act Title II web rule uses this version. The Department of Justice moved the deadlines by one year in April 2026. Public entities that serve 50,000 people or more must comply by April 26, 2027. Smaller entities and special districts of any size have until April 26, 2028. The rule is in the Federal Register, document 2026-07663. This page was written on December 18, 2026.

The copy standard aims higher, at WCAG 2.2 AA (`docs/COPY_STANDARD.md`). This report covers 2.1 because the rule names it.

## What was scanned

- Tool: axe-core 4.14.0, with the rule tags `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa`.
- Test: `test/accessibility.browser.ts`. Run it with `npm run test:accessibility-ui`. To scan some roles only, set `QCP_A11Y_ROLES` to a comma list and `QCP_A11Y_PARTIAL=1`. The report then says `partial: true`. It also lists any screen it skipped, per role.
- Screens: every page that `/api/auth/me` lists for 10 roles, in Chromium at 1280 by 900 pixels. That is 183 page loads. The roles are `qc_reviewer`, `qc_supervisor`, `qc_director`, `policy_staff`, `trainer`, `system_admin`, `security_manager`, `security_auditor`, `fna_reviewer` and `county_staff`.
- Data: synthetic test cases and test accounts only.
- Result: the first scan found one failure type, rule `listitem`, on the Cases page. The toggle group in `portal/components/ui/toggle_group.tsx` put list items inside a group, not a list. That is fixed. The last scan found 0 failures on 183 page loads.

## What the scan did not cover

- **Pages without sign-in:** `/sign-in` and `/benefits-glossary`.
- **Page states:** open dialogs, menus, error messages, empty lists and loading states.
- **Other settings:** screen widths below 1280 pixels, zoom, and the second design system, `harbor`.
- **Other roles:** the Eligibility roles (`iee_supervisor`, `iee_worker`) and `call_center_staff`, `qa_contractor`, `qa_vendor` and `software_owner`. The Eligibility roles come from the identity provider, so the test cannot create them.
- **Judgment checks:** whether alternative text is correct, whether the reading order makes sense, and whether the focus order is right.

## Criteria

"Automated scan" means axe-core has a rule for part of the criterion and found no failure on the screens above. It does not mean the criterion is met. "Not tested" means nobody has checked it.

| Criterion                                | Level | Result                                                                                                   |
| ---------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------- |
| 1.1.1 Non-text content                   | A     | Automated scan: no failures. Alternative text quality not tested.                                        |
| 1.2.1 to 1.2.3 Audio and video           | A     | Not tested. The app has platform videos in `docs/videos`.                                                |
| 1.2.4, 1.2.5 Captions, audio description | AA    | Not tested.                                                                                              |
| 1.3.1 Info and relationships             | A     | Automated scan: no failures. Not tested by a person.                                                     |
| 1.3.2 Meaningful sequence                | A     | Not tested.                                                                                              |
| 1.3.3 Sensory characteristics            | A     | Not tested.                                                                                              |
| 1.3.4 Orientation                        | AA    | Not tested.                                                                                              |
| 1.3.5 Identify input purpose             | AA    | Automated scan: no failures.                                                                             |
| 1.4.1 Use of color                       | A     | Not tested.                                                                                              |
| 1.4.2 Audio control                      | A     | Not tested.                                                                                              |
| 1.4.3 Contrast (minimum)                 | AA    | Automated scan: no failures. Theme colors are also checked in `test/contrast.test.ts`.                   |
| 1.4.4 Resize text                        | AA    | Automated scan: no failures on the viewport rule. Zoom to 200 percent not tested.                        |
| 1.4.5 Images of text                     | AA    | Not tested.                                                                                              |
| 1.4.10 Reflow                            | AA    | Not tested. `test/start_reviewer_ui.browser.ts` checks for sideways scrolling at 390 pixels on one page. |
| 1.4.11 Non-text contrast                 | AA    | Not tested.                                                                                              |
| 1.4.12 Text spacing                      | AA    | Not tested.                                                                                              |
| 1.4.13 Content on hover or focus         | AA    | Not tested.                                                                                              |
| 2.1.1 Keyboard                           | A     | Not tested.                                                                                              |
| 2.1.2 No keyboard trap                   | A     | Not tested.                                                                                              |
| 2.1.4 Character key shortcuts            | A     | Not tested.                                                                                              |
| 2.2.1 Timing adjustable                  | A     | Automated scan: no refresh tags found. Session time limits not tested.                                   |
| 2.2.2 Pause, stop, hide                  | A     | Not tested.                                                                                              |
| 2.3.1 Three flashes                      | A     | Not tested.                                                                                              |
| 2.4.1 Bypass blocks                      | A     | Automated scan: no failures.                                                                             |
| 2.4.2 Page titled                        | A     | Automated scan: no failures.                                                                             |
| 2.4.3 Focus order                        | A     | Not tested.                                                                                              |
| 2.4.4 Link purpose in context            | A     | Automated scan: no failures. Link text quality not tested.                                               |
| 2.4.5 Multiple ways                      | AA    | Not tested.                                                                                              |
| 2.4.6 Headings and labels                | AA    | Not tested.                                                                                              |
| 2.4.7 Focus visible                      | AA    | Not tested.                                                                                              |
| 2.5.1 Pointer gestures                   | A     | Not tested.                                                                                              |
| 2.5.2 Pointer cancellation               | A     | Not tested.                                                                                              |
| 2.5.3 Label in name                      | A     | Automated scan: no failures.                                                                             |
| 2.5.4 Motion actuation                   | A     | Not tested.                                                                                              |
| 3.1.1 Language of page                   | A     | Automated scan: no failures.                                                                             |
| 3.1.2 Language of parts                  | AA    | Automated scan: no failures. Not tested by a person.                                                     |
| 3.2.1 On focus                           | A     | Not tested.                                                                                              |
| 3.2.2 On input                           | A     | Not tested.                                                                                              |
| 3.2.3 Consistent navigation              | AA    | Not tested.                                                                                              |
| 3.2.4 Consistent identification          | AA    | Not tested.                                                                                              |
| 3.3.1 Error identification               | A     | Not tested.                                                                                              |
| 3.3.2 Labels or instructions             | A     | Automated scan: no failures on form labels.                                                              |
| 3.3.3 Error suggestion                   | AA    | Not tested.                                                                                              |
| 3.3.4 Error prevention                   | AA    | Not tested.                                                                                              |
| 4.1.1 Parsing                            | A     | Not tested. axe-core 4.14.0 marks its duplicate id rules obsolete, so the scan skips them.               |
| 4.1.2 Name, role, value                  | A     | Automated scan: no failures.                                                                             |
| 4.1.3 Status messages                    | AA    | Not tested.                                                                                              |

## What a signed report still needs

1. A person tests the criteria marked "Not tested" with a keyboard, a screen reader and zoom. Use NVDA with Firefox or Chrome, and VoiceOver with Safari.
2. The scan runs on the public pages, on open dialogs and error states, at 390 and 768 pixels, and in the second design system.
3. The owner signs the report. An agency may ask for its own report format.

The open items are in `.handoff/backlog.md`.
