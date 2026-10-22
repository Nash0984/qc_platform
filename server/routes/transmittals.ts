// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Transmittal routes: list, draft for a fiscal year, read, and approve.
 * @module routes/transmittals
 * @remarks
 * Data handled: Counts and a file hash for each transmittal; case data stays in the case service.
 * Access: permissions are checked in the case service.
 */
import type {Hub} from './hub.js';
import {z} from 'zod';

export function registerTransmittalRoutes(h: Hub): void {
  const {app, svc, principalOf} = h;
  // ---------- transmittals ----------
  app.get('/api/transmittals', async req =>
    svc.listTransmittals(await principalOf(req)),
  );
  app.post('/api/transmittals', async req => {
    const b = z.object({fiscalYear: z.number().int()}).parse(req.body);
    return svc.draftTransmittal(await principalOf(req), b.fiscalYear);
  });
  app.get('/api/transmittals/:id', async req => {
    const t = await svc.getTransmittal(
      await principalOf(req),
      (req.params as {id: string}).id,
    );
    return {
      id: t.id,
      status: t.status,
      count: t.review_count,
      hash: t.file_hash,
      file: t.file_text,
    };
  });
  app.post('/api/transmittals/:id/approve', async req => {
    await svc.approveTransmittal(
      await principalOf(req),
      (req.params as {id: string}).id,
    );
    return {ok: true};
  });
}
