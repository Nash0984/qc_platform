# Copy standard for qc-platform

This standard covers every word a person reads in the app: web pages, API messages, letters, notifications, exports and docs for staff. When two sources differ, the stricter rule wins, whatever the code says today.

## Sources

Each rule below comes from one of these. Rules we added ourselves are marked "house rule".

1. Federal Plain Language Guidelines (plainlanguage.gov, GSA). Required by the Plain Writing Act of 2010.
2. 18F Content Guide (federal digital service team): interface writing, specific words and phrases.
3. U.S. Web Design System (USWDS) content and component guidance.
4. GOV.UK style guide and design system patterns for errors, validation and dates (used for patterns the U.S. sources do not cover). US spelling and US date style replace UK ones.
5. UK Government Analysis Function: writing about statistics, and communicating quality, uncertainty and change. Used for the numbers on the extra check list.
6. New York State plain-language rules (ny.gov/plain-language): grade 8 target, acronym rule.
7. WCAG 2.2 level AA. Names, labels, errors, link text and page titles count: 2.4.2, 2.4.4, 2.4.6, 3.3.1, 3.3.2, 3.3.3, 4.1.2, 1.3.5.
8. ADA Title II web rule (28 CFR Part 35, subpart H). Public entities that serve 50,000 people or more must meet WCAG 2.1 AA by April 26, 2027. Smaller entities and special districts have until April 26, 2028. We target WCAG 2.2 AA, which is stricter.
9. USDA nondiscrimination statement requirements for FNS-funded programs.
10. OMB M-25-21 for automated decision support (disclosure that the list is a starting point, human decision, appeal path).

## Rules

### Reading level and sentences

- Aim for grade 8 or lower. Average 15 to 20 words a sentence. Hard cap 25. (Sources 1, 4, 6)
- Paragraphs under five lines. One idea per sentence. (1, 4)
- Active voice. Say who does what. Use passive only when the actor is unknown or does not matter. (1)
- Address the reader as "you". Call the agency "we" only in letters and public pages. Staff screens say what the tool does, not "we". (1)
- Put the point or the action first. No "Please note" or "It is important to". (1, 4)
- Use common words: "use" not "utilize", "end" not "terminate", "ask" not "request", "about" not "regarding". (1)
- Positive wording: "Sign in to continue", not "You cannot continue without signing in". (2)

### Terms that must stay

- Keep, exactly, anything legally or technically load-bearing: regulation and handbook citations (7 CFR 275, FNS Handbook 310), form names, numbers, thresholds, program names. Explain the term beside it. Do not replace it. (1, house rule)
- QC reviewers' own terms stay: sample month, active case, negative case, variance, disposition, payment error rate, arbitration. Give a short plain meaning where a non-reviewer will read it (glossary below).

### Names and labels

- One name per thing. The menu label, page title, breadcrumb and the button that opens it are the same words. (2, house rule)
- Name a page by what the person gets or does, not by system parts. Avoid "hub", "portal", "module", "dashboard" unless it is the established name. (2)
- Sentence case for headings, labels and buttons. (2)
- Link text says where the link goes. Never "click here". (1, 2, WCAG 2.4.4)
- Page titles 65 characters or fewer, no final period. Each page has a unique title (WCAG 2.4.2).
- Capitalize "State" and "Federal" when they mean the government (State QC director, Federal office, Regional Office). Write acronyms in all capitals (SNAP, QC, MFA, PDF, CSV) and never as "Snap" or "Qc". Write "fiscal year 2026" in sentences and "FY2026" in tables and chips. (2, house rule, user decision 2026-10-14)
- Use "sign in", "sign out" (verb) and "sign-in" (noun or adjective) throughout. Use "email", "homepage", "percent" in running text and "%" in tables and stats. (2)

### Buttons and actions

- Start with a verb that names the result: "Save changes", "Send to the Federal office", "Start a run". Avoid "Submit", "OK" and a bare "Cancel". (2, 3)
- Destructive actions name what is lost. Confirmations name the action and what happens next. (3, house rule)
- Tell people what to do with a clear verb: "choose" from lists, "select" checkboxes, "open" links. (2)

### Errors and empty states

- An error says what happened, why, and what to do next, in words. Do not rely on color or a code. (4, WCAG 3.3.1, 3.3.3)
- Never blame the person. No raw status codes, stack text or table names. Keep the `code` field for programs only.
- Say what is missing or wrong at the field, in the field's own words. Example: "Enter the review number" not "Invalid input". (4)
- An empty state says what this area is, why it is empty and how to start. "No open cases" alone is not enough where the person can act. (3, house rule)
- Every input has a visible label and, where needed, a hint. Do not use placeholder text as the label. (3, WCAG 3.3.2)

### Numbers, dates and statistics

- Use numerals for numbers. Use "to" for ranges. Show the unit. (1, 2, 4)
- Dates: "October 14, 2026". In dense tables you may use "Oct 14, 2026". Never write only numbers like 10/14/26. (house rule)
- Times: "5:30 pm" with the time zone on first use on a page. State whether a deadline counts calendar days or business days. (house rule)
- Statistics on the list: say what was counted, over what period, and how many cases. Give the interval or range with the estimate. Say "the true value is probably between X and Y", not "X". Say what the number does not show. (5)
- Do not call a list score a finding or a decision. Say it is a starting point for a human reviewer. (10, house rule)
- Explain differences between groups as differences in how often cases are listed, not as a judgment about people. (5, house rule)

### Words to avoid

- Latin: "e.g.", "i.e.", "etc.", "via" (use "for example", "that is", "through"). (4)
- Words from the jargon list: utilize, leverage, facilitate, commence, pursuant to, aforementioned, in the event that, with regard to. (1)
- Internal codes in anything a person reads: gate ids (HG-2, HG-10), SOD-5, slice numbers, table or permission names. These stay in code and design docs.
- Acronyms: spell out on first use per page with the acronym in parentheses. Acronyms every user knows from daily work (SNAP, QC, ID, PDF) may stay. (1, 6)

### Emphasis and lists

- Bold only the single most important warning on a page. (4)
- Bullets for three or more parallel items. No semicolons inside bullets. (4)

### Accessibility in copy

- Every page has one `h1` that matches the menu label. Headings are in order. (WCAG 1.3.1, 2.4.6)
- Messages that appear after an action are announced to screen readers (live region or focus move). (WCAG 4.1.3)
- Tables have captions or an `aria-label`; scrollable regions are keyboard-focusable and labeled. (WCAG 2.1.1, 1.3.1)
- The page language is set. Plain-language letters are available in the languages our State's language-access plan requires. (WCAG 3.1.1, Title VI; the State plan decides which languages)

## Glossary for staff pages

Use these plain meanings beside the terms. The regulation or handbook section is the authority, not this list.

| Term                        | Plain meaning shown to staff                                                                                                             |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Sample month                | The month whose cases are drawn for review                                                                                               |
| Active case                 | A household that received SNAP benefits in the sample month                                                                              |
| Negative case               | A household that was denied or ended in the sample month                                                                                 |
| Variance                    | A difference between what the household got and what it should have got                                                                  |
| Disposition                 | The final decision on a reviewed case                                                                                                    |
| Payment error rate          | The share of benefit dollars issued wrongly, found by sample review                                                                      |
| Arbitration                 | A neutral review of a disagreement between State and Federal reviewers                                                                   |
| Element                     | A part of a case that can be wrong, such as wages, shelter costs or household members (an FNS Handbook 310 element code)                 |
| Extra check before approval | A note that a case looks like past cases where an element was wrong. A starting point for the worker. It never delays or blocks approval |
| Checked, no change needed   | The worker looked at the element and the case was right as it was                                                                        |
| Checked and fixed           | The worker looked at the element and corrected the case                                                                                  |
| Not needed                  | The worker judged the check did not apply. A reason is needed                                                                            |
| Not checked                 | Extra check list only: the case was on the list but no one has looked at it yet                                                          |
| State figure                | The amount the State issued, as the eligibility worker authorized it                                                                     |
| QC figure                   | The amount the QC reviewer finds correct                                                                                                 |
| Call center staff           | Staff who answer calls and may read the extra check note for a case. They cannot record an answer                                        |
| No check yet                | The list has not found a pattern for this element, or has too few cases. The reason is shown beside it                                   |

Page-specific meanings that are not in the table must be added here before use.

## Names decided

- The list screen is "Extra check list". Say "the list" for it, never "the screen".
- USDA renamed the Food and Nutrition Service (FNS) the Food and Nutrition Administration (FNA) on June 1, 2026. On first use on a page write "Food and Nutrition Administration (FNA, formerly FNS)". Regulation and handbook titles keep the name printed in the source. Open question for Graham: how long to keep "formerly FNS".

- One name per thing (decided 2026-10-17). Screens read these from `portal/lib/terms.ts`, so a word changes in one place:
  - The stage where a supervisor clears or returns a finished review is "Supervisory review", the regulation's name for it (7 CFR 275.10(c)(3)) and the default in `workflow.stageKinds.supervisory_review`. Menu, page title, buttons ("Send to supervisory review", "Clear the case"), banners and history use it. The decision words are "clear" and "cleared", from FNS-380 item 21 "Date Cleared". "Second-party review" names an optional extra pass a State may add (Handbook 310 section 154.6), so it never labels this stage.
  - The extra step after the password is the "second sign-in step" (authenticator code, passkey or security key). Never "second factor", "second step" or "MFA" alone.
  - The State's amount is the "State figure" (what the eligibility worker authorized). The reviewer's amount is the "QC figure". Never "EW", "Certified" or "Authorized" as a label.
  - The Federal side is the "Federal office". On first use on a page, name the agency as above. Cases are "sent to the Federal office".
  - The file this app makes for SNAP-QCS is the "Federal upload file". The app makes and approves it. It does not send it, so no label says it does. The menu page is "Federal upload file".
  - An account that cannot sign in is "turned off", never "switched off".
  - Permission names never show as labels. `portal/lib/permission_labels.ts` holds the plain label for each; the name stays in the tooltip.
- Never call the code that decides who may do what an "engine". It is the "access rules" (page: Access settings). "Engine" is kept for the eligibility engine only, so the two are never confused. (user decision 2026-10-14)

## Letters and notices

Letters to households follow the same rules plus the notice content set by 7 CFR 273.2 and 273.13 (adverse action and fair hearing rights). Required wording comes from the regulation and the State's approved notices, not from this file. Do not shorten or reword it without a legal check. Add the USDA nondiscrimination statement where the State's notices already carry it.

## How we check

- Review steps for any changed text: read it aloud, find the longest sentence, search the jargon list, confirm one name per thing, confirm every error has what happened, why and what to do.
- Tests that assert wording are updated with the copy. Error `code` values, routes and permissions do not change for wording.
- Open items need a person: wording of the FNA transition, State language-access languages, and any change to required notice text.

## Term help (designed, not built)

Pulled in from earlier design and planning artifacts on 2026-10-16 (spec, Open work tracker, items A16). A defined term gets a dotted underline. Selecting it shows the plain definition, its citation, "approved by policy staff", and a link to ask the policy chat.
