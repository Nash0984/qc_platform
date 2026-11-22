// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

export const DESIGN_SYSTEMS_PATH = '/api/config/design-system';
export const DEFAULT_DESIGN_SYSTEM = 'qc-standard';

/** Installed design systems. Non-default entries have a matching CSS package in portal/design-systems. */
export const DESIGN_SYSTEMS = [
  {
    id: DEFAULT_DESIGN_SYSTEM,
    name: 'QC Standard',
    description: 'The existing QC Platform design.',
  },
  {
    id: 'harbor',
    name: 'Harbor',
    description:
      'A distinct reference design for the staff and public web experience.',
  },
] as const;

export type DesignSystemId = (typeof DESIGN_SYSTEMS)[number]['id'];
export interface DesignSystemSelection {
  active: DesignSystemId;
  unavailable: boolean;
}

export function isDesignSystemId(value: unknown): value is DesignSystemId {
  return DESIGN_SYSTEMS.some(system => system.id === value);
}
