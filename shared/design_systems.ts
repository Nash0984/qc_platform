// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lists the installed design systems (name, fonts, colors, checked screens), the default, the API path, and a check that a value is a known design system id. The server and the web app both read it.
 * @module shared/design_systems
 * @remarks
 * Data handled: none - design names and colors only.
 * Access: none - pure data and checks.
 */
export const DESIGN_SYSTEMS_PATH = '/api/config/design-system';
export const DEFAULT_DESIGN_SYSTEM = 'qc-standard';

/** Installed design systems. Non-default entries have a matching CSS package in portal/design-systems. */
export const DESIGN_SYSTEMS = [
  {
    id: DEFAULT_DESIGN_SYSTEM,
    name: 'QC Standard',
    description: 'The existing QC Platform design.',
    bodyFont: 'Public Sans',
    headingFont: 'Public Sans',
    licenseSummary:
      'Project-owned configuration using the installed U.S. Web Design System assets; upstream asset terms remain in force.',
    verifiedSurfaces: [
      'staff workspace',
      'sign-in',
      'public glossary',
      'policy manual',
      'policy chat',
    ],
    swatches: [
      {name: 'Navigation', color: '#162e51'},
      {name: 'Actions', color: '#005ea2'},
      {name: 'Page surface', color: '#f0f0f0'},
    ],
  },
  {
    id: 'harbor',
    name: 'Harbor',
    description:
      'A warm paper, deep teal, and serif-heading design for staff and public pages.',
    bodyFont: 'Public Sans',
    headingFont: 'Georgia',
    licenseSummary:
      'Project-owned theme CSS; bundled U.S. Web Design System assets retain their upstream license terms.',
    verifiedSurfaces: [
      'staff workspace',
      'sign-in',
      'public glossary',
      'policy manual',
      'policy chat',
    ],
    swatches: [
      {name: 'Navigation', color: '#17383b'},
      {name: 'Actions', color: '#075b5a'},
      {name: 'Page surface', color: '#e6eee9'},
    ],
  },
] as const;

export type DesignSystemId = (typeof DESIGN_SYSTEMS)[number]['id'];
export interface DesignSystemSelection {
  active: DesignSystemId;
  unavailable: boolean;
  installed: readonly DesignSystemId[];
}

export function isDesignSystemId(value: unknown): value is DesignSystemId {
  return DESIGN_SYSTEMS.some(system => system.id === value);
}
