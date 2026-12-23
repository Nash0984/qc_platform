// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Completes the public HEIC declarations needed by this application.
 * @module domain/documents/ts-heic
 * @remarks
 * Data handled: type declarations only; no document content.
 * Access: none.
 */
declare module "@stacksjs/ts-heic" {
  interface HeicMetadata {
    width: number;
    height: number;
    rotation: number;
    bitDepth: 8 | 10 | 12;
    hvcC?: { chromaFormatIdc: number } | null;
  }

  interface HeicImageData {
    data: Uint8Array;
    width: number;
    height: number;
    bitDepth: 8 | 10 | 12;
  }

  function isHeic(buffer: Uint8Array): boolean;
  function getHeicMetadata(buffer: Uint8Array): HeicMetadata;
  function decodeHeic(
    buffer: Uint8Array,
    options?: { applyTransforms?: boolean; strict?: boolean },
  ): HeicImageData;
}
