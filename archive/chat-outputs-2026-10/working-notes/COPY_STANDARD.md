# Copy standard for qc-platform (applies to every word a person reads)

Sources, in order of authority. Where they differ, the stricter rule wins, whatever the code does today.
1. Federal Plain Language Guidelines (plainlanguage.gov; Plain Writing Act of 2010). Page was not fetchable; the New York State rules below follow it.
2. New York State plain-language rules (https://www.ny.gov/plain-language), fetched 2026-10-14.
3. GOV.UK style guide mechanical rules (skill `writing-skills:gov-uk-style`, references/REFERENCE.md). US spelling and US date style (October 14, 2026) replace UK ones.
4. Skills `writing-skills:plain-language` and `design:ux-copy` (error = what happened + why + how to fix; empty state = what this is + why empty + how to start; button = verb naming the outcome; confirmation names the action and its consequence).
5. WCAG 2.2 AA for anything that touches names, labels, errors, link text and page titles (2.4.2 page titled, 2.4.4/2.4.6 link purpose and descriptive headings and labels, 3.3.1 error identified in text, 3.3.2 labels or instructions, 3.3.3 error suggestion, 4.1.2 name/role/value, 1.3.5 input purpose).

## Rules
- Reading level: grade 8 or lower for anything on a public or staff-facing page. Sentences about 20 words, hard cap 25. Paragraphs under 5 lines. Active voice. Address the reader as "you". Common words ("use", "end", "ask", "to").
- Put the point or the action first. No throat-clearing ("Please note", "It is important to").
- Avoid jargon, legalese and figurative language. Never show internal codes (HG-2, HG-10, SOD-5, IEE, slice numbers, table or permission names).
- Acronyms: avoid; if needed spell out on first use per page, acronym in parentheses after. Well known and used by every user in daily work (SNAP, QC, FNS, ID) may stay but QC reviewers' shorthand not known to others must be explained.
- Keep, exactly, anything legally or technically load-bearing: regulation and handbook citations, form names, numbers, thresholds, program names. Explain them beside the term, do not replace them.
- Labels: one name per thing across the whole app (menu label = page title = breadcrumb = button that opens it). Name by what the person gets or does, not by system parts. No "hub", "portal", "module", "dashboard" unless it is the established name; no "click here"; link text says where it goes.
- Headings: a question the section answers, a complete statement, or a short topic. Page titles 65 characters or fewer, no trailing full stop or question mark.
- Buttons and links: start with a verb that names the result ("Send to the Federal office", "Save changes", "Start a run"). Not "Submit", "OK", "Cancel" alone. Destructive actions name what is lost.
- Errors: say what happened, why, and what to do next, in words (not color or code alone). Never blame the person. No raw status codes or stack text.
- Numbers as numerals; percent sign; "to" for ranges; dates like October 14, 2026; times like 5:30pm; no Latin (use "for example", "that is", not e.g./i.e.).
- Bold only for the single most important warning. Bullets for three or more parallel items; no semicolons inside bullets.
- Do not change meaning. If you are unsure a simpler word is accurate, keep the original and note it.

## Names decided
- "Second-look list" (formerly "Risk screen"). Say "the list", never "the screen", when you mean it.
- Permission/route/table code names are separate from copy; do not touch code identifiers.
