// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Loads the design that the agency chose, applies it and the agency brand color to the staff app, and supports a preview before saving.
 * @module design-systems/apply
 * @remarks
 * Data handled: none. It handles only the agency design choice and brand color. Both come from public settings routes.
 * Access: none. The settings routes it reads are public, so it also runs on the sign-in screen.
 */
import {
  DEFAULT_DESIGN_SYSTEM,
  DESIGN_SYSTEMS_PATH,
  isDesignSystemId,
  type DesignSystemSelection,
} from '../../shared/design_systems.js';

// Load the chosen package from this build, never from URLs an agency supplies.
const packages = import.meta.glob('./*.css');

let savedDesign: DesignSystemSelection['active'] = DEFAULT_DESIGN_SYSTEM;
let previewDesign: DesignSystemSelection['active'] | null = null;

const PREVIEW_EVENT = 'qcp:design-system-preview';

export function getDesignSystemPreview() {
  return previewDesign;
}

export async function prepareDesignSystem(id: DesignSystemSelection['active']) {
  if (id === DEFAULT_DESIGN_SYSTEM) return;
  const load = packages[`./${id}.css`];
  if (!load) throw new Error('This design is not in the application build.');
  await load();
}

export function setSavedDesignSystem(id: unknown) {
  savedDesign = isDesignSystemId(id) ? id : DEFAULT_DESIGN_SYSTEM;
  previewDesignSystem();
}

export function previewDesignSystem(id?: DesignSystemSelection['active']) {
  previewDesign = id ?? null;
  document.documentElement.dataset.designSystem = previewDesign ?? savedDesign;
  window.dispatchEvent(new Event(PREVIEW_EVENT));
}

export function subscribeToDesignSystemPreview(listener: () => void) {
  window.addEventListener(PREVIEW_EVENT, listener);
  return () => window.removeEventListener(PREVIEW_EVENT, listener);
}

function mix(hex: string, target: 0 | 255, amount: number) {
  const channels = hex
    .slice(1)
    .match(/.{2}/g)!
    .map(channel => parseInt(channel, 16));
  return `#${channels
    .map(channel =>
      Math.round(channel * (1 - amount) + target * amount)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** Apply the saved, server-validated agency color to both USWDS and shared semantic tokens. */
export function applyAgencyAccent(accent?: string | null) {
  const root = document.documentElement;
  const properties = [
    '--uswds-primary',
    '--uswds-primary-dark',
    '--uswds-primary-darker',
    '--uswds-primary-lighter',
    '--color-action',
    '--color-action-hover',
    '--color-action-soft',
    '--color-action-soft-text',
    '--color-focus',
    '--color-nav-footer',
    '--color-nav-hover',
    '--color-nav-active',
    '--color-nav-active-text',
    '--color-nav-count',
    '--color-nav-count-text',
  ];
  if (!accent || !/^#[0-9a-f]{6}$/i.test(accent)) {
    for (const property of properties) root.style.removeProperty(property);
    return;
  }
  const dark = mix(accent, 0, 0.18);
  const darker = mix(accent, 0, 0.3);
  const light = mix(accent, 255, 0.9);
  const deepLight = mix(accent, 0, 0.18);
  root.style.setProperty('--uswds-primary', accent);
  root.style.setProperty('--uswds-primary-dark', dark);
  root.style.setProperty('--uswds-primary-darker', darker);
  root.style.setProperty('--uswds-primary-lighter', light);
  root.style.setProperty('--color-action', accent);
  root.style.setProperty('--color-action-hover', dark);
  root.style.setProperty('--color-action-soft', light);
  root.style.setProperty('--color-action-soft-text', deepLight);
  root.style.setProperty('--color-focus', accent);
  root.style.setProperty('--color-nav-footer', dark);
  root.style.setProperty('--color-nav-hover', darker);
  root.style.setProperty('--color-nav-active', light);
  root.style.setProperty('--color-nav-active-text', deepLight);
  root.style.setProperty('--color-nav-count', light);
  root.style.setProperty('--color-nav-count-text', deepLight);
}

/** Keep signed-out and signed-in entry points on the same agency design. */
export async function loadDesignSystem() {
  try {
    const [response, brandResponse] = await Promise.all([
      fetch(DESIGN_SYSTEMS_PATH, {signal: AbortSignal.timeout(2000)}),
      fetch('/api/config/public', {signal: AbortSignal.timeout(2000)}),
    ]);
    if (!response.ok) throw new Error('Could not read agency design system');
    if (!brandResponse.ok) throw new Error('Could not read agency brand');
    const selection = (await response.json()) as DesignSystemSelection;
    const publicConfig = (await brandResponse.json()) as {
      brand: {accent?: string};
    };
    if (!isDesignSystemId(selection.active))
      throw new Error('Invalid agency design system');
    await prepareDesignSystem(selection.active);
    setSavedDesignSystem(selection.active);
    applyAgencyAccent(publicConfig.brand.accent);
  } catch {
    // Appearance service errors must not prevent people from opening the app.
    setSavedDesignSystem(DEFAULT_DESIGN_SYSTEM);
    applyAgencyAccent();
  }
}
