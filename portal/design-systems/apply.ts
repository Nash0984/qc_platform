// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import {
  DEFAULT_DESIGN_SYSTEM,
  DESIGN_SYSTEMS_PATH,
  isDesignSystemId,
  type DesignSystemSelection,
} from '../../shared/design_systems.js';

// Load the chosen package from this build, never from tenant-supplied URLs.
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

/** Keep signed-out and signed-in entry points on the same tenant design. */
export async function loadDesignSystem() {
  try {
    const response = await fetch(DESIGN_SYSTEMS_PATH, {
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) throw new Error('Could not read agency design system');
    const selection = (await response.json()) as DesignSystemSelection;
    if (!isDesignSystemId(selection.active))
      throw new Error('Invalid agency design system');
    await prepareDesignSystem(selection.active);
    setSavedDesignSystem(selection.active);
  } catch {
    // Appearance service errors must not prevent people from opening the app.
    setSavedDesignSystem(DEFAULT_DESIGN_SYSTEM);
  }
}
