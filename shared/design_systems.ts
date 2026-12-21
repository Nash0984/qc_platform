// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lists the installed design systems (name, fonts, colors, checked screens), the default, the API path, a check that a value is a known design system id, and the closed list of tokens every theme file must define (THEME_TOKENS). The server, the web app, the build and the tests read it.
 * @module shared/design_systems
 * @remarks
 * Data handled: none - design names and colors only.
 * Access: none - pure data and checks.
 */
export const DESIGN_SYSTEMS_PATH = "/api/config/design-system";
export const DEFAULT_DESIGN_SYSTEM = "qc-standard";

/** Installed design systems. Every entry has a matching theme file, portal/design-systems/<id>.css. */
export const DESIGN_SYSTEMS = [
  {
    id: DEFAULT_DESIGN_SYSTEM,
    name: "QC Standard",
    description: "The existing QC Platform design.",
    bodyFont: "Public Sans",
    headingFont: "Public Sans",
    licenseSummary:
      "Project-owned configuration using the installed U.S. Web Design System assets; upstream asset terms remain in force.",
    verifiedSurfaces: [
      "staff workspace",
      "sign-in",
      "public glossary",
      "policy manual",
      "policy chat",
    ],
    swatches: [
      { name: "Navigation", color: "#162e51" },
      { name: "Actions", color: "#005ea2" },
      { name: "Page surface", color: "#f0f0f0" },
    ],
  },
  {
    id: "harbor",
    name: "Harbor",
    description:
      "A warm paper, deep teal, and serif-heading design for staff and public pages.",
    bodyFont: "Public Sans",
    headingFont: "Georgia",
    licenseSummary:
      "Project-owned theme CSS; bundled U.S. Web Design System assets retain their upstream license terms.",
    verifiedSurfaces: [
      "staff workspace",
      "sign-in",
      "public glossary",
      "policy manual",
      "policy chat",
    ],
    swatches: [
      { name: "Navigation", color: "#17383b" },
      { name: "Actions", color: "#075b5a" },
      { name: "Page surface", color: "#e6eee9" },
    ],
  },
] as const;

/**
 * The theme contract: every token each theme file (portal/design-systems/<id>.css) must define, so a new theme cannot
 * leave a screen un-themed. The list follows the layers in portal/index.css (docs/DESIGN_TOKENS.md). A test keeps it
 * equal to the font, radius and --color-* names in index.css, and checks every theme file against it.
 */
export const THEME_TOKENS = [
  // Type and shape. Shared components read these two font names; --radius is the corner radius of controls and panels.
  "--design-font-body",
  "--design-font-heading",
  "--radius",
  // Layer 1, raw USWDS values. Agency accent colors replace the --uswds-primary group at run time.
  "--uswds-white",
  "--uswds-ink",
  "--uswds-base-darker",
  "--uswds-base-dark",
  "--uswds-base-lightest",
  "--uswds-base-lighter",
  "--uswds-border",
  "--uswds-primary",
  "--uswds-primary-dark",
  "--uswds-primary-darker",
  "--uswds-primary-lighter",
  "--uswds-focus",
  "--uswds-error",
  "--uswds-error-bg",
  "--uswds-warning",
  "--uswds-warning-bg",
  "--uswds-success",
  "--uswds-success-bg",
  "--uswds-info",
  "--uswds-info-bg",
  // Layer 2, meaning: page surfaces, text and borders.
  "--color-surface",
  "--color-surface-subtle",
  "--color-text",
  "--color-text-muted",
  "--color-border",
  "--color-border-input",
  // Layer 2, meaning: actions and the focus ring.
  "--color-action",
  "--color-action-hover",
  "--color-action-on",
  "--color-action-soft",
  "--color-action-soft-text",
  "--color-focus",
  // Layer 2, meaning: error, warning, success and info states, each as text and background.
  "--color-error",
  "--color-error-bg",
  "--color-warning",
  "--color-warning-bg",
  "--color-success",
  "--color-success-bg",
  "--color-info",
  "--color-info-bg",
  // Layer 2, meaning: workspace navigation states.
  "--color-nav-footer",
  "--color-nav-footer-text",
  "--color-nav-muted",
  "--color-nav-hover",
  "--color-nav-hover-text",
  "--color-nav-active",
  "--color-nav-active-text",
  "--color-nav-border",
  "--color-nav-count",
  "--color-nav-count-text",
  // Layer 2, meaning: the featured page heading and the page header.
  "--color-featured-surface",
  "--color-featured-text",
  "--color-header-surface",
  "--color-header-text",
  // Layer 2b, fixed colors: surfaces that stay white, overlays, code blocks and the brand block.
  "--color-paper",
  "--color-scrim",
  "--color-code-block",
  "--color-on-brand-light",
  "--color-on-brand-dark",
  "--color-brand-ink",
  // Layer 2b, fixed colors: page background fade and the featured heading.
  "--color-workspace-top",
  "--color-workspace-bottom",
  "--color-featured-end",
  "--color-featured-border",
  "--color-featured-subtitle",
  // Layer 2b, fixed colors: the workspace side rail and the reference-data note.
  "--color-rail-focus",
  "--color-rail-hover",
  "--color-rail-scroll",
  "--color-rail-muted",
  "--color-rail-border",
  "--color-rail-current",
  "--color-rail-current-bar",
  "--color-rail-current-text",
  "--color-rail-current-focus",
  "--color-note-border",
  // Layer 2b, fixed colors: a link the person has already opened.
  "--color-link-visited",
] as const;

export type ThemeToken = (typeof THEME_TOKENS)[number];

export type DesignSystemId = (typeof DESIGN_SYSTEMS)[number]["id"];
export interface DesignSystemSelection {
  active: DesignSystemId;
  unavailable: boolean;
  installed: readonly DesignSystemId[];
}

export function isDesignSystemId(value: unknown): value is DesignSystemId {
  return DESIGN_SYSTEMS.some((system) => system.id === value);
}
