// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Loads the FNS-380-1 code tables (elements, natures, causes, discovery, occurrence, findings) from codes.json and builds an element-name lookup.
 * @module domain/codes
 * @see server/domain/codes.json (FNS-380-1 code tables)
 * @remarks
 * Data handled: none - reference code tables only.
 * Access: none - pure lookup.
 */
import raw from './codes.json' with {type: 'json'};

export const ELEMS = raw.ELEMS as [string, [number, string][]][];
export const ELNAT = raw.ELNAT as Record<string, number[]>;
export const NAT = raw.NAT as Record<string, string>;
export const CAUSE = raw.CAUSE as Record<string, string>;
export const CLIENT_C = raw.CLIENT_C as number[];
export const AGENCY_C = raw.AGENCY_C as number[];
export const DISC = raw.DISC as Record<string, string>;
export const OCC = raw.OCC as Record<string, string>;
export const FIND = raw.FIND as Record<string, string>;
export const ELNAME: Record<string, string> = {};
for (const g of ELEMS) for (const e of g[1]) ELNAME[String(e[0])] = e[1];
