---
description: 'The color, type and shared-part rules the web app follows, with contrast ratios computed from the token values.'
---

# Design tokens

The default design is QC Standard. Its theme file is `portal/design-systems/qc-standard.css`. `portal/index.css` keeps the same values, so the first paint is themed before the theme file loads. It uses the U.S. Web Design System (USWDS) 3.14.0 precompiled CSS and Public Sans. A dark theme is not built.

## Installing an agency-selectable design

1. Add a stable ID, display name and description to `shared/design_systems.ts`.
2. Add `portal/design-systems/<id>.css`. Scope selectors to `:root[data-design-system='<id>']`; map the design to the tokens below, including `--design-font-body` and `--design-font-heading` when needed. The package can also style shared components, page layouts, and the public and sign-in frames. Bundle any licensed assets locally. Do not add unscoped selectors or change access, validation, or workflow controls.
3. Build the app and verify the package at phone, tablet and desktop widths, including visible keyboard focus, readable alert and form states, and contrast in both signed-in and signed-out views. Set every layer 2b token in the package, `--color-link-visited` included. Add the package to the build before letting tenants choose it.

An authorized administrator chooses a package in **Administration → Jurisdiction configuration → Design system**. The browser loads only the selected or previewed package. An unsaved preview follows the administrator across staff pages in that browser tab and shows a persistent notice; ending the preview restores the saved package. Public and sign-in pages continue to show the saved package. Saving updates the agency's database and audit log, and other visitors see that saved design the next time they load the app. The agency's identity and existing permission and policy settings stay independent. Harbor is the bundled reference package, not an import from another project.

## Token layers

The tokens have two layers, and a third group of fixed colors.

1. **Layer 1, raw values** (`--uswds-*`). These are USWDS hex values. Nothing in the web app uses them directly.
2. **Layer 2, meaning** (`--color-*`). They name the job of a color: surface, text, action, error, warning, success, info, focus, border, navigation states, featured surfaces, and page headers. Components use these shared roles rather than keeping their own brand palettes.
3. **Layer 2b, fixed colors** (`--color-paper`, `--color-scrim`, `--color-rail-*`, `--color-brand-ink` and the others listed in `portal/index.css`). They color the workspace side rail, overlays, the brand block and the page fade. An agency accent color does not change them. Every design package must set each one. Tailwind's own color palette is off, so these tokens and layer 2 are the only color names.

The older shadcn-style names point at layer 2, so existing classes keep working. The names are `--primary`, `--foreground`, `--muted-foreground`, `--ok`, `--warn`, `--bad`, `--info`, `--rail`, `--ring`, `--input` and `--border`. The `@theme inline` block in `portal/index.css` maps each one to a Tailwind color name, and Tailwind 4 adds the opacity for classes such as `bg-primary/10`.

To change what a color means, change the layer 2 token. Components stay the same.

## Theme contract

Each design system is a theme: one file, `portal/design-systems/<id>.css`, that defines every token in `THEME_TOKENS` (`shared/design_systems.ts`). The list holds the two font names, `--radius`, the layer 1 values, the layer 2 meanings and the layer 2b fixed colors. A theme that leaves one out would show QC Standard's value in that spot, so the build fails and names the theme and the missing tokens. To add a theme:

1. Add the ID, name and description to `shared/design_systems.ts`.
2. Copy `portal/design-systems/qc-standard.css` to `portal/design-systems/<id>.css`. Change the selector to `:root[data-design-system='<id>']` and the header to describe the new theme.
3. Change the values. Keep every token. Add rules for shared parts below the token block only if the design needs them.
4. Run `node --import tsx --test test/design_theme_contract.test.ts` and `npm run build`. The test checks that every token is defined and that these pairs pass WCAG 2.2 AA: text on surface, muted text on surface and on the subtle surface, link on surface, text on the action color (rest and hover), and focus ring on surface (3 to 1).

A pair that fails today goes in `KNOWN_GAPS` in the test with its ratio. That list may only get shorter. It is empty now. When you add a token, add it to `THEME_TOKENS`, `portal/index.css` and every theme file; the test fails until all three agree.

## USWDS bridge

USWDS 3.14.0 paints its parts with fixed Sass colors. Its compiled CSS has one custom property (`--scrolltop`), so a theme cannot reach it through variables (checked in `uswds.min.css` of `@uswds/uswds` 3.14.0, 2026-12-01). `portal/uswds_bridge.css` is the one adapter. `portal/index.css` loads it into the `components` layer, above USWDS (`base`) and below Tailwind utilities. A rule there beats any USWDS rule, so each rule also repeats the USWDS states it hides: hover, pressed, visited, disabled, the last list item and the joined button group.

- It covers every `usa-*` class in the portal code: buttons (default, outline, secondary, base, unstyled, big, group), links, alerts (info, warning, error, success, emergency), tags, inputs, selects, text areas, input groups, hints, error messages, radios and radio tiles, checkboxes, the modal dialog, tables, pagination, summary box, process list, step indicator, collection and prose headings.
- Colors read layer 2 tokens. Pressed and finished-step colors read `--uswds-primary-darker`, and the tag fill reads `--uswds-base-dark`, because layer 2 has no name for them. Corner radius reads `--radius` (a tag uses half of it). Headings read `--design-font-heading`.
- `--color-link-visited` is the one token the bridge added (layer 2b). USWDS shows a visited link in violet; each theme now sets its own.
- No color value and no color word appears in the bridge. `test/uswds_bridge.test.ts` reads the portal code, lists the USWDS classes it uses, and fails with the list of classes that USWDS paints and the bridge does not. It also checks text, link and ring contrast of the bridged parts in each installed theme.
- Colors USWDS paints with no matching token take the nearest one: disabled fill `--color-border`, hint text `--color-text-muted`, alert bar the state text color, destructive button `--color-error`, neutral button `--color-text-muted`, summary box edge 40% of `--color-info`. Not bridged: the select arrow and the sort arrows of a sortable table header (image files), and the focus ring of a USWDS part that `portal/index.css` already colors with `--color-focus`.
- Under forced colors (Windows high contrast) the whole bridge is switched off (`@media not (forced-colors: active)`), so the USWDS system-color rules apply as USWDS wrote them. In print the bridge restates the USWDS print rule for a checked radio with the action token. `test/uswds_bridge.browser.ts` (`npm run test:bridge-ui`) checks both under emulation, and that an invalid field edge shows the error color in each theme.
- `npm test` checks each class and each state USWDS paints (hover, active, visited, disabled, checked, first and last child), not only each class name. A missing state rule fails with the class and state.
- To use a new USWDS class, add its rule to the bridge in the same change. A theme needs no change.

### QC Standard colors that the bridge changed

USWDS painted these with a color that no token names. The bridge gives each the nearest token, so QC Standard differs from the USWDS default here. Everything else is the same value. The owner decides which to keep; a layer 2b token with the old value keeps one.

| Part                                                           | USWDS default    | Now              |
| -------------------------------------------------------------- | ---------------- | ---------------- |
| Destructive button, rest and hover                             | #d83933, #b50909 | #b50909, #960d0d |
| Neutral (`--base`) button, rest and hover                      | #71767a, #565c65 | #454545, #3d3d3d |
| Alert bar, info                                                | #00bde3          | #2e6276          |
| Alert bar, warning                                             | #ffbe2e          | #5c4809          |
| Alert bar, error                                               | #d54309          | #b50909          |
| Alert bar, success                                             | #00a91c          | #216e1f          |
| Emergency alert (unused in the portal)                         | #9c3d10          | #b50909          |
| Hint text and input prefix and suffix                          | #71767a          | #454545          |
| Summary box edge                                               | #99deea          | #9dbbc4          |
| Disabled fill (button, field, affix) and disabled outline ring | #c9c9c9          | #c6cace          |
| Disabled text with no fill (outline and unstyled button)       | #757575          | #737373          |
| Radio tile edge, not checked                                   | #c9c9c9          | #c6cace          |
| Unfinished step bar and ring                                   | #919191          | #7d7d7d          |

The old destructive (4.61:1), neutral (4.59:1) and hint (4.59:1) colors already passed 4.5:1, so those three changes are visual only. The warning and error bars now differ by 1.26:1 and the info and success bars by 1.06:1 (before: 2.73:1 and 1.40:1; the warning bar was gold), so the bar color no longer tells the states apart; the icon and the text do.

## Type

- QC Standard uses Public Sans for body text and headings. Harbor uses Public Sans for body text and Georgia for headings. Shared components read `--design-font-body` and `--design-font-heading`.
- Roboto Mono is the font for codes (the `.mono` class and `.field-mono` fields).
- Body text is 16px. The smallest text is 14px. `text-xs` and `text-sm` both map to 0.875rem in the `@theme` block of `portal/index.css`.

## Contrast

Each ratio was computed on October 23, 2026 from the hex values in `portal/index.css`, using the WCAG relative luminance formula. The pass mark is 4.5 to 1 for text, and 3 to 1 for borders, focus rings and other non-text parts.

| Pair (foreground on background)     | Ratio | Pass mark |
| ----------------------------------- | ----- | --------- |
| text on surface                     | 17.22 | 4.5       |
| text-muted on surface               | 9.59  | 4.5       |
| text-muted on surface-subtle        | 8.41  | 4.5       |
| action-on on action                 | 6.72  | 4.5       |
| action on surface (links)           | 6.72  | 4.5       |
| action-soft-text on action-soft     | 10.90 | 4.5       |
| error on error-bg                   | 5.60  | 4.5       |
| warning on warning-bg               | 7.88  | 4.5       |
| success on success-bg               | 5.61  | 4.5       |
| info on info-bg                     | 6.06  | 4.5       |
| error on surface                    | 6.98  | 4.5       |
| success on surface                  | 6.34  | 4.5       |
| input border on surface             | 6.74  | 3         |
| focus on surface                    | 4.62  | 3         |
| focus on surface-subtle (`#f0f0f0`) | 4.06  | 3         |
| focus on `#dfe1e2`                  | 3.52  | 3         |

The installed-theme test in `test/design_system_packages.test.ts` recomputes contrast from each package's palette values. The browser test in `test/agency_design_system.browser.ts` checks the resulting application tokens and typography during preview and after saving.

{% hint style="info" %}
Open question for Graham: the old page gave 7.71 for action-soft-text on action-soft. The hex values in `portal/index.css` give 10.90. This page uses 10.90. Please confirm that the old figure came from a value that has since changed.
{% endhint %}

## Charts

Start-page charts are drawn with plain SVG and HTML in `portal/components/app/charts/`, with no chart library. A line chart with a range band and horizontal bars are the only forms used, so a library would add a dependency (and its lock file and license check) for the 466 lines of the four files in that folder (counted 2026-12-01).

- Every chart color is a theme token named in `portal/components/app/charts/chart_colors.ts`: lines, dots and bars use `--color-action`, the baseline `--color-border-input`, values and axis numbers `--color-text` and `--color-text-muted`. Each pair has its WCAG 2.2 minimum there (3 to 1 for lines and bars, 4.5 to 1 for text). `test/chart_colors.test.ts` checks every pair in every installed design, and fails if a chart part holds any literal color: a hex value, a color function or a named color such as `white`.
- Meaning never rests on color alone. A forecast is a hollow dot on a dashed line with a shaded range, each value is written as text, and every chart has a "Show as table" section with the same numbers.
- Chart text is 14px when the chart box is at least 240px wide (the line chart is drawn no narrower than 240px). The line chart is drawn at the width of its box and thins its month labels on a phone; the bars are markup and wrap. A month with no rate leaves a gap in the line and a "No rate" row with its reason in the table.

## Shared parts

`portal/components/app/bits.tsx` holds the shared parts. Each part uses a USWDS class where one exists and the tokens above.

| Part       | Use it for                                                                     | Built on          | Keyboard and screen reader                                         |
| ---------- | ------------------------------------------------------------------------------ | ----------------- | ------------------------------------------------------------------ |
| Banner     | An event the reader should know about now (a warning, a result, an error)      | `usa-alert`       | An error banner has `role="alert"`. Other tones are read in place. |
| SummaryBox | A rule that stays true on the page (for example "advice only"). Not for events | `usa-summary-box` | A labelled region, so a screen reader can jump to it.              |
| Disclosure | Detail most readers skip (for example "Why this check is suggested")           | Native `details`  | Enter and Space open it. The summary is at least 44px tall.        |
| Chip       | A short status next to a name                                                  | `usa-tag`         | Text carries the meaning, never color alone.                       |
| Panel      | A titled group of content                                                      | `border-2` box    | The title is an `h2`.                                              |

Rules for using the parts:

- Use one Banner per event.
- Use at most one SummaryBox per page.
- Never let a Disclosure hide an action the reader must take.

## USWDS rules in the code

- **Focus color.** The focus color is blue-50v `#2672de`, set in `portal/index.css`. USWDS lets a theme pick its focus color. The default `#2491ff` is below 3 to 1 on light gray surfaces.
- **Focus ring.** The ring is 0.25rem (4px) solid with no offset.
- **Corner radius.** The intended steps are 0, 2px, 4px, 8px or a pill. `--radius` is 0.25rem. This is a convention, not a check.
- **Borders.** Decoration uses gray-cool-20 `#c6cace`. Control edges use base-dark `#565c65`.
- **Brand color.** The menu color is `brand.accent` in an agency's settings. `server/config.ts` accepts only a USWDS system color from `settings/design/uswds-system-colors.json`.
- **Radios and checkboxes.** `RadioGroupItem` and `Checkbox` (`portal/components/ui/radio_group.tsx`, `checkbox.tsx`) render the USWDS `usa-radio` and `usa-checkbox` markup. A real input sits over a 24px box and takes every click and key press, so a wrapping label or a `Label` with `htmlFor` names it. A radio is 20px with a 2px edge and no shadow; a checkbox is 20px with a 2px edge and a USWDS check mark. The input keeps `role` and `data-state` because tests find a checkbox by them. A `RadioGroup` is a `radiogroup` whose items share one `name`, so the arrow keys move between them. `CheckRow` and `RadioRow` in `portal/components/app/form.tsx` add the 44px label row. `test/uswds_primitives.browser.ts` (`npm run test:uswds-ui`) checks the checkbox, radio group, segmented choice and dialog in the built app: roles and names, the 24px box, the Space and arrow keys, the 4px focus ring, the 44px Close button and no sideways scroll at 390px.
- **Dialogs.** `DialogContent` (`portal/components/ui/dialog.tsx`) uses `usa-modal-wrapper`, `usa-modal-overlay`, `usa-modal`, `usa-modal__main` and `usa-modal__close`. Radix supplies what USWDS does with script: the focus trap, Escape, the dialog role and focus return. The overlay scrolls, so a tall dialog scrolls inside the dimmed frame.
- **Segmented choice.** `ToggleGroup` (`portal/components/ui/toggle_group.tsx`) is a `usa-button-group--segmented` list of `usa-button` items; an item turns from outline to solid while it is on.
- **No USWDS part exists** for tabs, the on and off switch, the side drawer (`Sheet`), the command list or the toast in USWDS 3.14.0 (checked in `@uswds/uswds/packages`, 2026-12-11). `tabs.tsx`, `switch.tsx`, `sheet.tsx`, `command.tsx` and `sonner.tsx` keep their Radix, cmdk and Sonner parts and read the tokens above.
- **Close buttons.** The dialog and sheet close buttons are 44px targets. Buttons have a minimum height of 44px: `portal/index.css` sets it on `.usa-button` (all but `usa-button--unstyled`, which reads as a link), on pagination buttons and links, and `portal/components/ui/toggle.tsx` on every toggle size.
- **Field widths.** A width class on a form field (`w-*`, `max-w-*`, except `w-full`) sizes the box only. The label and hint keep a readable line, up to `max-w-xl` (36rem), so a short date box no longer squeezes its hint into a 12rem column (`splitWidth` in `portal/components/app/form.tsx`).
- **Tables.** On a phone each row stacks into a block (`usa-table--stacked` in `portal/components/ui/table.tsx`).

## Known defects

- `server/config.ts` does not check contrast for `brand.accent`. A system color on the menu could fall below the 4.5 to 1 pass mark.

## Candidates, not adopted

These came from earlier design and planning notes dated October 16, 2026. None is in use until the owner chooses a design system.

- Role accents: reviewer `#0f6460`, supervisor `#4a50c4`, admin `#a72f10` and policy `#783cb9`. On the dark menu, use the 20 grade of the same hue.
- A focus ring with a dark inner edge. The code has a single 4px ring.
- Content width of 1200px and tap targets of 48px on phones.
- Money right-aligned in a monospace face.
- A rule that lets an agency change only primary, primary-hover and menu-active colors, and only when every contrast pair still passes (spec S-46).
