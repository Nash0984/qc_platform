// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Classifies sandbox previews without implying application installation.
 * @module preview-status
 * @remarks
 * Data handled: static component labels and source paths only.
 * Access: no network, records or account access.
 */

export interface PreviewStatus {
  title: string;
  status: 'historical' | 'design-reference' | 'unreviewed';
  applicationPath?: string;
}

const previews: Record<string, PreviewStatus> = {
  'policy-manual/Current': {
    title: 'Historical — original policy manual',
    status: 'historical',
    applicationPath: 'portal/pages/manual.tsx',
  },
  'policy-manual/Modern': {
    title: 'Design reference — modern policy manual',
    status: 'design-reference',
    applicationPath: 'portal/pages/manual.tsx',
  },
};

export function previewStatus(path: string): PreviewStatus {
  return Object.hasOwn(previews, path)
    ? {...previews[path]}
    : {title: 'Unreviewed sandbox preview', status: 'unreviewed'};
}
