# Design tokens

Source of truth: `portal/src/index.css`. Built on USWDS 3.14.0 (precompiled CSS) with Public Sans. Light theme only for now; the dark theme is built last and is not yet defined.

## Two layers

1. **Layer 1, raw values** (`--uswds-*`): the USWDS hex values. Nothing in the UI uses these directly.
2. **Layer 2, meaning** (`--color-*`): surface, text, action, error, warning, success, info, focus, border, nav footer. Components use only these.

The older shadcn-style names (`--primary`, `--foreground`, `--muted-foreground`, `--ok`, `--warn`, `--bad`, `--info`, `--rail`, `--ring`, `--input`, `--border`) point at layer 2 so existing classes keep working. Tailwind colours wrap them in `color-mix` so opacity classes such as `bg-primary/10` still work.

A state changes its colour by changing a layer 2 token. A dark theme will do the same, without touching components.

## Type

Public Sans for all text; Roboto Mono for codes. Smallest text is 14px (`text-xs` and `text-sm` are both 0.875rem).

## Contrast (WCAG 2.1, computed from the token values, light theme)

| Pair (fg on bg)                   | Ratio                                                       |
| --------------------------------- | ----------------------------------------------------------- |
| text on surface                   | 17.22 ✓                                                     |
| text-muted on surface             | 9.59 ✓                                                      |
| text-muted on surface-subtle      | 8.41 ✓                                                      |
| action-on on action               | 6.72 ✓                                                      |
| action on surface (links)         | 6.72 ✓                                                      |
| error on error-bg                 | 5.60 ✓                                                      |
| warning on warning-bg             | 7.88 ✓                                                      |
| success on success-bg             | 5.61 ✓                                                      |
| info on info-bg                   | 6.06 ✓                                                      |
| error on surface                  | 6.98 ✓                                                      |
| success on surface                | 6.34 ✓                                                      |
| input border on surface (needs 3) | 6.74 ✓                                                      |
| focus on surface (needs 3)        | 4.62 ✓ (blue-50v #2672de; 4.06 on #f0f0f0, 3.52 on #dfe1e2) |
| action-soft-text on action-soft   | 7.71 ✓                                                      |

Pass mark is 4.5:1 for text and 3:1 for borders, focus rings and other non-text parts.

## Shared parts (components/app/bits.tsx)

Each part is built on a U.S. Web Design System class where one exists, uses the tokens above, and works without a mouse.

| Part       | Use it for                                                                     | Built on          | Keyboard and screen reader                                       |
| ---------- | ------------------------------------------------------------------------------ | ----------------- | ---------------------------------------------------------------- |
| Banner     | An event the reader should know about now (a warning, a result, an error)      | `usa-alert`       | Errors are announced at once. Other tones are read in place      |
| SummaryBox | A rule that stays true on the page (for example "advice only"). Not for events | `usa-summary-box` | A labelled region, so a screen reader can jump to it             |
| Disclosure | Detail most readers skip (for example "Why this check is suggested")           | Native `details`  | Enter and Space open it. Summary is 44px tall. Focus ring is 4px |
| Chip       | A short status next to a name                                                  | `usa-tag`         | Text carries the meaning, never colour alone                     |
| Panel      | A titled group of content                                                      | `border-2` box    | Title is an `h2`                                                 |

Rules: one Banner per event, one SummaryBox per page at most, and a Disclosure never hides an action the reader must take.

## USWDS rules held by code (2026-10-16)

- Focus color is blue-50v `#2672de`, set by theme. USWDS lets a theme pick its focus color; the default `#2491ff` falls under 3:1 on light gray surfaces.
- Corner radius uses only USWDS steps: 0, 2px, 4px, 8px or pill.
- Borders: decoration uses gray-cool-20 `#c6cace`; control edges use base-dark `#565c65`.
- A State brand color must be a USWDS system color; `server/config.ts` refuses others (list in `settings/design/uswds-system-colors.json`).
- Radios follow the usa-radio look: 20px, 2px edge, no shadow. Close buttons are 44px targets.

## Candidates, not adopted

Pulled in from earlier design and planning artifacts on 2026-10-16 (spec, Open work tracker, items A19, A21). None is in use until a design system is chosen (Open work tracker item 1).

- Role accents: reviewer #0f6460, supervisor #4a50c4, admin #a72f10, policy #783cb9; on the dark menu, the 20 grade of the same hue.
- Focus ring 4px with a dark inner edge. Today: #2672de, 4.62:1 on white.
- Sizes: controls 44px high, content 1200px wide, tap targets 48px on phones.
- Tables become stacked cards below 768px. Money is right-aligned in a monospace face.
- A State may change only primary, primary-hover and chrome-active, and only if every contrast pair still passes (spec S-46).
