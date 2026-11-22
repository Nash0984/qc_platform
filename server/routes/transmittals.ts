// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Transmittal routes: list, draft, read, approve, and record an external upload.
 * @module routes/transmittals
 * @remarks
 * Data handled: Counts and a file hash for each transmittal; case data stays in the case service.
 * Access: permissions are checked in the case service.
 */
import type {Hub} from './hub.js';
import {z} from 'zod';
import {
  eligibilityFollowUpUrl,
  transmittalFollowUp,
} from '../domain/transmittal_follow_up.js';

const sendConfirmation = z.strictObject({confirmed: z.literal(true)});
const draftRequest = z.strictObject({
  fiscalYear: z.number().int().min(2000).max(2100),
  caseType: z.enum(['Active', 'Negative']).default('Active'),
});

export function registerTransmittalRoutes(h: Hub): void {
  const {app, d, svc, principalOf} = h;
  // ---------- transmittals ----------
  app.get('/api/transmittals', async req =>
    svc.listTransmittals(await principalOf(req)),
  );
  app.post(
    '/api/transmittals',
    {config: {openapiBody: draftRequest}},
    async req => {
      const b = draftRequest.parse(req.body);
      return svc.draftTransmittal(
        await principalOf(req),
        b.fiscalYear,
        b.caseType,
      );
    },
  );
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
  app.get('/api/transmittals/:id/eligibility-follow-up', async (req, reply) => {
    const {id} = z.object({id: z.uuid()}).parse(req.params);
    const t = await svc.getTransmittal(await principalOf(req), id);
    void reply.header('Cache-Control', 'no-store');
    const ready = t.status === 'released';
    return {
      ready,
      destination: eligibilityFollowUpUrl(
        process.env.QCP_ELIGIBILITY_FOLLOW_UP_ORIGIN,
      ),
      findings: ready
        ? await transmittalFollowUp(d.db, d.cfg.agencyId, t.id)
        : [],
    };
  });
  app.post('/api/transmittals/:id/approve', async req => {
    await svc.approveTransmittal(
      await principalOf(req),
      (req.params as {id: string}).id,
    );
    return {ok: true};
  });
  app.post(
    '/api/transmittals/:id/record-sent',
    {
      config: {openapiBody: sendConfirmation},
      schema: {
        summary: 'Record a staff-confirmed send of an approved SNAP-QCS file',
        description:
          'Records a send performed outside this system. It does not upload the file or verify federal acceptance.',
      },
    },
    async req => {
      const principal = await principalOf(req);
      const {id} = z.object({id: z.uuid()}).parse(req.params);
      sendConfirmation.parse(req.body);
      await svc.recordTransmittalSent(principal, id);
      return {ok: true};
    },
  );
}
