---
description: "The plain-language rules for every word a person reads in qc-platform, with the sources behind each rule, a glossary for staff pages and the names the owner decided."
---

# Copy standard

This standard covers every word a person reads in the app: web pages, API messages, letters, notifications, exports and docs for staff. When two sources differ, the stricter rule wins, whatever the code says today.

## Sources

Each rule below cites one or more of these sources by number. A rule marked "house rule" is one we added ourselves.

1. [Federal Plain Language Guidelines](https://digital.gov/guides/plain-language/) (digital.gov, GSA). The Plain Writing Act of 2010 requires them. The older address, plainlanguage.gov, redirects to digital.gov (checked 2026-10-23).
2. 18F Content Guide (federal digital service team): interface writing, specific words and phrases.
3. U.S. Web Design System (USWDS) content and component guidance.
4. GOV.UK style guide and design system patterns for errors, validation and dates. We use them for patterns the U.S. sources do not cover. US spelling and US date style replace UK ones.
5. UK Government Analysis Function: writing about statistics, and communicating quality, uncertainty and change. We use it for the numbers on Recheck flagged cases.
6. New York State plain-language rules (ny.gov/plain-language): grade 8 target, acronym rule.
7. WCAG 2.2 level AA. Names, labels, errors, link text and page titles count: 2.4.2, 2.4.4, 2.4.6, 3.3.1, 3.3.2, 3.3.3, 4.1.2, 1.3.5.
8. ADA Title II web rule (28 CFR Part 35, subpart H). Public entities that serve 50,000 people or more must meet WCAG 2.1 AA by April 26, 2027. Smaller entities and special districts have until April 26, 2028. We target WCAG 2.2 AA, which is stricter.
9. USDA nondiscrimination statement requirements for FNS-funded programs.
10. OMB M-25-21 for automated decision support: disclose that the list is a starting point, a human decides, and an appeal path exists.
11. [Google developer documentation style guide](https://developers.google.com/style) (Google; the page says last updated 2026-10-09). We use it for documentation pages.
12. [Federal Plain Language Guidelines](https://digital.gov/guides/plain-language/), current edition (digital.gov, GSA; published 2025-09-23). Source 1 and source 12 are the same guide at the same address. Cite 12 for the current edition.

## Rules

### Reading level and sentences

- Aim for grade 8 or lower. Average 15 to 20 words a sentence. Never go past 25. (Sources 1, 4, 6)
- Keep paragraphs under five lines. Put one idea in each sentence. (1, 4)
- Use active voice. Say who does what. Use passive only when the actor is unknown or does not matter. (1)
- Call the reader "you". Call the agency "we" only in letters and public pages. Staff screens say what the tool does, not "we". (1)
- Put the point or the action first. Do not write "Please note" or "It is important to". (1, 4)
- Use common words: "use" not "utilize", "end" not "terminate", "ask" not "request", "about" not "regarding". (1)
- Use positive wording: "Sign in to continue", not "You cannot continue without signing in". (2)

### Terms that must stay

- Keep, exactly, anything legally or technically load-bearing: regulation and handbook citations (7 CFR 275, FNS Handbook 310), form names, numbers, thresholds and program names. Explain the term beside it. Do not replace it. (1, house rule)
- Keep QC reviewers' own terms: sample month, active case, negative case, variance, disposition, payment error rate, arbitration. Give a short plain meaning where a non-reviewer will read it (see the glossary below).

### Names and labels

- Use one name per thing. The menu label, page title, breadcrumb and the button that opens it are the same words. (2, house rule)
- Name a page by what the person gets or does, not by system parts. Avoid "hub", "portal", "module" and "dashboard" unless it is the established name. (2)
- Use sentence case for headings, labels and buttons. (2)
- Write link text that says where the link goes. Never write "click here". (1, 2, WCAG 2.4.4)
- Keep page titles to 65 characters or fewer, with no final period. Give each page a unique title (WCAG 2.4.2).
- Capitalize "State" and "Federal" when they mean the government (State QC director, Federal office, Regional Office). Write acronyms in all capitals (SNAP, QC, MFA, PDF, CSV) and never as "Snap" or "Qc". Write "fiscal year 2026" in sentences and "FY2026" in tables and chips. (2, house rule, user decision 2026-10-14)
- Write "sign in" and "sign out" as verbs, and "sign-in" as a noun or adjective. Write "email", "homepage" and "percent" in running text, and "%" in tables and stats. (2)

{% hint style="warning" %}
Open question for Graham: the "State" capitalization rule above conflicts with your wording rule. You say "jurisdiction" for any governing unit and "agency" for the body that runs the platform. The rule (user decision 2026-10-14) still tells writers to use "State". Should it say "jurisdiction" and "agency" instead? Until you decide, the rule stays as written, and every other page on this site uses "jurisdiction" and "agency".
{% endhint %}

### Buttons and actions

- Start a button with a verb that names the result: "Save changes", "Send to the Federal office", "Start a run". Avoid "Submit", "OK" and a bare "Cancel". (2, 3)
- Make destructive actions name what is lost. Make confirmations name the action and what happens next. (3, house rule)
- Tell people what to do with a clear verb: "choose" from lists, "select" checkboxes, "open" links. (2)

### Errors and empty states

- Write each error to say what happened, why, and what to do next, in words. Do not rely on color or a code. (4, WCAG 3.3.1, 3.3.3)
- Never blame the person. Show no raw status codes, stack text or table names. Keep the `code` field for programs only.
- Say what is missing or wrong at the field, in the field's own words. Write "Enter the review number", not "Invalid input". (4)
- Write each empty state to say what the area is, why it is empty and how to start. "No open cases" alone is not enough where the person can act. (3, house rule)
- Give every input a visible label and, where needed, a hint. Do not use placeholder text as the label. (3, WCAG 3.3.2)

### Numbers, dates and statistics

- Use numerals for numbers. Use "to" for ranges. Show the unit. (1, 2, 4)
- Write dates as "October 14, 2026". In dense tables you may write "Oct 14, 2026". Never write only numbers, such as 10/14/26. (house rule)
- Write times as "5:30 pm" and give the time zone on first use on a page. Say whether a deadline counts calendar days or business days. (house rule)
- For statistics on the list, say what you counted, over what period, and how many cases. Give the interval or range with the estimate. Write "the true value is probably between X and Y", not "X". Say what the number does not show. (5)
- Do not call a list score a finding or a decision. Say it is a starting point for a human reviewer. (10, house rule)
- Explain differences between groups as differences in how often cases are listed, not as a judgment about people. (5, house rule)

### Words to avoid

- Latin: avoid "e.g.", "i.e.", "etc." and "via". Write "for example", "that is", "and so on" and "through". (4)
- Jargon: utilize, leverage, facilitate, commence, pursuant to, aforementioned, in the event that, with regard to. (1)
- Internal codes in anything a person reads: gate ids (HG-2, HG-10), SOD-5, slice numbers, and table or permission names. These stay in code and design docs.
- Claims: say what a list does and what was measured. Do not call a list or model "calibrated", "FNS-certified", "FNA-approved", "market-ready" or "proven". Use these words only after the agency holds the approval and the screen shows its reference. (10, house rule)
- Acronyms: spell out on first use per page, with the acronym in parentheses. Acronyms every user knows from daily work (SNAP, QC, ID, PDF) may stay. (1, 6)

### Emphasis and lists

- Bold only the single most important warning on a page. (4)
- Use bullets for three or more parallel items. Put no semicolons inside bullets. (4)

### Accessibility in copy

- Give every page one `h1` that matches the menu label. Keep headings in order. (WCAG 1.3.1, 2.4.6)
- Announce messages that appear after an action to screen readers, with a live region or a focus move. (WCAG 4.1.3)
- Give tables captions or an `aria-label`. Make scrollable regions keyboard-focusable and labeled. (WCAG 2.1.1, 1.3.1)
- Set the page language. Make plain-language letters available in the languages the jurisdiction's language-access plan requires. The plan decides which languages. (WCAG 3.1.1, Title VI)

## Documentation pages

These rules apply to the pages in `docs/`, which GitBook publishes. They add to the rules above. The sources are the Google developer documentation style guide (source 11) and the Federal Plain Language Guidelines (source 12). Where a rule above is stricter, the stricter rule wins.

- Write headings that name the task or the thing: "Add a setting", "Running the tests". Do not write "Overview of settings". (11)
- Write headings in sentence case. Capitalize only the first word and proper nouns. (11)
- Write procedures as numbered lists. Put one action in each step, and start it with a verb. Use bullets when order does not matter. (11, 12)
- Put the point first. Say what a page covers in its first sentence, and give it in the `description` line of the page header. (12)
- Write to "you". Use present tense and active voice. (11, 12)
- Give every table a header row. Use a table only for items that share the same attributes. (11)
- Write link text that names the target page, such as "[Database](DATABASE.md)". Do not write "here" or "this page". (11, WCAG 2.4.4)
- Do not write "simply" or "just". They make a step sound easy when it is not. (11)
- Define a term the first time a page uses it. Use the same word for the same thing on every page. (11, 12)
- Use a callout (a GitBook `hint` block) only for a warning or a decision the reader must make. (11, house rule)

## Glossary for staff pages

Use these plain meanings beside the terms. The regulation or handbook section is the authority, not this list.

| Term                        | Plain meaning shown to staff                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sample month                | The month whose cases are drawn for review                                                                                                        |
| Active case                 | A household that received SNAP benefits in the sample month                                                                                       |
| Negative case               | A household that was denied or ended in the sample month                                                                                          |
| Variance                    | A difference between what the household got and what it should have got                                                                           |
| Disposition                 | The final decision on a reviewed case                                                                                                             |
| Payment error rate          | The share of benefit dollars issued wrongly, found by sample review                                                                               |
| Arbitration                 | A neutral review of a disagreement between State and Federal reviewers                                                                            |
| Element                     | A part of a case that can be wrong, such as wages, shelter costs or household members (an FNS Handbook 310 element code)                          |
| Extra check before approval | A note that a case looks like past cases where an element was wrong. A starting point for the worker. It never delays or blocks approval          |
| Work requirement            | The Medicaid rule that some adults show work, school or service hours each month. Federal name: community engagement requirement (42 CFR 435.552) |
| Checked, no change needed   | The worker looked at the element and the case was right as it was                                                                                 |
| Checked and fixed           | The worker looked at the element and corrected the case                                                                                           |
| Not needed                  | The worker judged the check did not apply. A reason is needed                                                                                     |
| Not checked                 | Recheck flagged cases only: the case was on the list but no one has looked at it yet                                                              |
| Agency figure               | The amount the agency issued, as the eligibility worker authorized it                                                                             |
| QC figure                   | The amount the QC reviewer finds correct                                                                                                          |
| Call center staff           | Staff who answer calls and may read the extra check note for a case. They cannot record an answer                                                 |
| No check yet                | The list has not found a pattern for this element, or has too few cases. The reason is shown beside it                                            |

Page-specific meanings that are not in the table must be added here before use.

## Names decided

- The feature is "Recheck flagged cases". Say "the review list" in running text, never "the screen".
- USDA renamed the Food and Nutrition Service (FNS) the Food and Nutrition Administration (FNA) on June 1, 2026. On first use on a page write "Food and Nutrition Administration (FNA, formerly FNS)". Regulation and handbook titles keep the name printed in the source. Open question for Graham: how long to keep "formerly FNS".

- One name per thing (decided 2026-10-17). Screens read these from `portal/lib/terms.ts`, so a word changes in one place:
  - The stage where a supervisor clears or returns a finished review is "Supervisory review". That is the regulation's name for it (7 CFR 275.10(c)(3)) and the default in `workflow.stageKinds.supervisory_review`. Menu, page title, buttons ("Send to supervisory review", "Clear the case"), banners and history use it. The decision words are "clear" and "cleared", from FNS-380 item 21 "Date Cleared". "Second-party review" names an optional extra pass a State may add (Handbook 310 section 154.6), so it never labels this stage.
  - The extra step after the password is the "second sign-in step" (authenticator code, passkey or security key). Never "second factor", "second step" or "MFA" alone.
  - The agency's amount is the "Agency figure" (what the eligibility worker authorized). The reviewer's amount is the "QC figure". Never "EW", "Certified" or "Authorized" as a label.
  - The Federal side is the "Federal office". On first use on a page, name the agency as above. Cases are "sent to the Federal office".
  - The file this app makes for SNAP-QCS is the "Federal upload file". The app makes and approves it. It does not send it, so no label says it does. The menu page is "Federal upload file".
  - The box that shows the one thing to do now is "Your next step", on Home and on every start page. A start page lists the person's own open work under "My cases" (reviewer page). The supervisor's start page lists the unit's open cases under "Unit work". Cases in "Waiting for supervisory review" come first (the stage name comes from `terms`). The groups are "Unassigned", "Returned" and "Assigned". A group or list with no cases is left out. The "Unassigned" group is shared by all supervisors. "Unit workload" stays the name of the page with the reviewer table. Home never lists the other pages. The menu and the tabs do that. The role duties are "Your job duties" on My account.
  - The director's Home shows "Your next step" and four facts. Each fact is a link to its page. They are "Payment error rate", "Most common error", "Corrective action plans" and "Federal upload file". When a month has no count of active cases, Home asks for it there ("How many active cases were there in November 2026?"). Each chart sits on the page it is about, and not on Home. The monthly chart is on Payment error rate. Its name is "Finished reviews with an error, by month". The chart, the key, the table and the notes use the one name "finished reviews with an error". The "Jurisdiction's own rate" above it counts dollars, so the page says the two differ. The estimate of next month is a "forecast" (never "planning estimate"). Its range is "probably between X and Y" (never "likely between"). The forecast row of the table has no counts and says "None, this is a forecast". A month with no rate shows "No rate" and why. Every chart has a "Show as table" section with the same numbers. With no rate it says "No rate yet" and why (a count of active cases is missing for the named months). It never shows 0%. The published rate tile names the fiscal year of the newest published rate, because FNA publishes a year after it ends. A file counts as "recorded as sent" only after staff confirm it; the app does not send it.
  - The policy staff start page has two sections, in this order: "Your next step" and "Rules and sources". "Rules and sources" is the page name, so the section, the menu label and the button ("Open rules and sources") use the same words. Its counts are "Rules in force", "Ending soon", "No version in force" and "Rule changes waiting". The tile and the list use the one name "Ending soon", and the tile note gives the days. Only people who may read rule changes see "Rule changes waiting". A rule "ends soon" only when nothing follows it; "No version in force" means it ended and no later version has started. The counts cover the deployment's jurisdiction and the Federal rules, not other States. Policy staff cannot decide a rule change, so the next step for them is the rules that ended, with the button "Open rules and sources". Each rule shows its citation exactly as the rule record gives it, and rules that cite the Code of Federal Regulations (CFR) come first. (Proposed 2026-12-01, waits for the owner's approval.)
  - The menu has six sections: "Home", "Cases", "Quality checks", "Results", "Policy" and "Settings". "Messages" and "Help and contacts" are in the top bar. The pages of a section are tabs at the top of the page. A person sees only the sections and tabs they may open. `server/domain/page_registry.ts` holds the sections and their pages.
  - An account that cannot sign in is "turned off", never "switched off".
  - Who to ask is named by job (decided by Graham O'Neill 2026-11-08). The "agency administrator" changes what the agency controls: turning a list or feature on or off, wording, roles, accounts and settings. The "platform team" fixes a fault in the system itself. Examples are a failed save, a scanner or solver that did not answer, and a record that could not be read. "System administrator" and "system admin" are not used in any text a person reads. The role `system_admin` shows as "Agency administrator" (`vocabulary` in `settings/policy/base.json`).
  - Permission names never show as labels. `portal/lib/permission_labels.ts` holds the plain label for each; the name stays in the tooltip.
- Never call the code that decides who may do what an "engine". It is the "access rules" (page: Access settings). "Engine" is kept for the eligibility engine only, so the two are never confused. (user decision 2026-10-14)

## Letters and notices

Letters to households follow the same rules plus the notice content set by 7 CFR 273.2 and 273.13 (adverse action and fair hearing rights). Required wording comes from the regulation and the agency's approved notices, not from this file. Do not shorten or reword it without a legal check. Add the USDA nondiscrimination statement where the agency's notices already carry it.

## How we check

- Review changed text in these steps. Read it aloud. Find the longest sentence. Search the jargon list. Confirm one name per thing. Confirm every error says what happened, why and what to do.
- ESLint checks the web app's shown text (JSX text, string literals and template text in `portal/`, outside `portal/components/ui/`) with the `no-restricted-syntax` rule in `eslint.config.js`. It fails these:
  - the Latin words and the jargon list
  - "click here", "Please note" and "It is important to"
  - "second factor", "switched off", "system admin", "system administrator" and "tenant"
  - a bare "Submit", "OK" or "Cancel" on a button
  - the claim words in "Words to avoid"
  - an email address or web address on a .gov domain outside a link target (use `.example`, RFC 2606)

  A pattern cannot judge the rest, so a reader checks it. That covers "State" as the general idea and "hub", "portal", "module" and "dashboard" outside an established name. It also covers gate ids (the code compares them as values), "engine", label words such as "EW", and the server's API messages.

- `npm run check:copy` (`scripts/check_copy.ts`) fails any new screen sentence over 25 words. It reads JSX text, the attributes `title`, `aria-label`, `alt`, `placeholder`, `label`, `description` and `hint`, and strings that read as a sentence. It covers `portal/` outside `portal/components/ui/`.
- The same check counts two things in the pages of `docs/`. One is sentences over 25 words. The other is the words "e.g.", "i.e.", "etc.", "simply", "just" and "click here" outside quotation marks. It skips `docs/CHANGELOG.md`, a log for maintainers, and `docs/task-history/`, which GitBook does not publish. The docs counts start at the committed numbers in `scripts/copy_baseline.json` and may only fall. When one falls, run `npm run check:copy -- --write-baseline` and commit the lower baseline.
- Update tests that assert wording together with the copy. Error `code` values, routes and permissions do not change for wording.
- These open items need a person: wording of the FNA transition, the languages the jurisdiction's language-access plan requires, and any change to required notice text.

## Term help (designed, not built)

This design came from earlier planning artifacts on 2026-10-16 (the spec, the Open work tracker, item A16). A defined term gets a dotted underline. Selecting it shows the plain definition, its citation, "approved by policy staff", and a link to ask the policy chat.
