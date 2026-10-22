// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Disputes and arbitration routes (Handbook 310, chapter 14) and the regional office outcomes recorded on a case.
 * @module routes/disputes
 * @remarks
 * Data handled: Dispute dates, findings and decisions about a case; no new personal data beyond the case.
 * Access: permissions are checked in the dispute and regional services.
 */
import type {Hub} from './hub.js';
import {z} from 'zod';
import {RegionalService} from '../domain/regional.js';

export function registerDisputeRoutes(h: Hub): void {
  const {app, d, audit, disputes, principalOf} = h;
  // ---------- disputes and arbitration (Handbook 310 chapter 14) ----------
  const D = z.object({
    letterReceived: z.string(),
    finding: z.string(),
    disposedOn: z.string().optional(),
  });
  app.get('/api/disputes', async req => disputes.list(await principalOf(req)));
  app.get('/api/disputes/:id', async req =>
    disputes.get(await principalOf(req), (req.params as {id: string}).id),
  );
  app.post('/api/cases/:id/disputes', async req => ({
    id: await disputes.open(
      await principalOf(req),
      (req.params as {id: string}).id,
      D.parse(req.body),
    ),
  }));
  app.post('/api/disputes/:id/revised-letter', async req => {
    await disputes.reviseLetter(
      await principalOf(req),
      (req.params as {id: string}).id,
      D.pick({letterReceived: true, finding: true}).parse(req.body),
    );
    return {ok: true};
  });
  app.put('/api/disputes/:id/packet', async req => {
    await disputes.setPacket(
      await principalOf(req),
      (req.params as {id: string}).id,
      z.record(z.string(), z.boolean()).parse(req.body),
    );
    return {ok: true};
  });
  app.post('/api/disputes/:id/arbitration-request', async req => {
    await disputes.requestArbitration(
      await principalOf(req),
      (req.params as {id: string}).id,
      z
        .object({
          requestDate: z.string(),
          basis: z.enum(['postmark', 'email received']),
          regionCopiedOn: z.string(),
          reason: z.string(),
        })
        .parse(req.body),
    );
    return {ok: true};
  });
  app.post('/api/disputes/:id/decision', async req => {
    await disputes.recordDecision(
      await principalOf(req),
      (req.params as {id: string}).id,
      z
        .object({
          decision: z.string(),
          decisionDate: z.string(),
          note: z.string(),
        })
        .parse(req.body),
    );
    return {ok: true};
  });
  app.post('/api/disputes/:id/close', async req => {
    await disputes.close(
      await principalOf(req),
      (req.params as {id: string}).id,
      z.object({reason: z.string()}).parse(req.body).reason,
    );
    return {ok: true};
  });

  const regional = new RegionalService(d.db, d.cfg, audit, disputes);
  app.get('/api/cases/:id/regional-outcomes', async req =>
    regional.list(await principalOf(req), (req.params as {id: string}).id),
  );
  app.post('/api/cases/:id/regional-outcomes', async req =>
    regional.record(
      await principalOf(req),
      (req.params as {id: string}).id,
      req.body,
    ),
  );
}
