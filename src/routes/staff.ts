import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Principal } from '../policy/permissions.js';
import type { StaffService } from '../domain/staff.js';

/** Reviewer grades, assignment workload and the access-review report. */
export function registerStaffRoutes(app: FastifyInstance, d: { svc: StaffService; principalOf: (req: FastifyRequest) => Promise<Principal> }): void {
  app.get('/api/grades', async () => d.svc.grades());
  app.put('/api/users/:id/grade', async (req) => { await d.svc.setGrade(await d.principalOf(req), (req.params as { id: string }).id, z.object({ grade: z.string().max(40).nullable() }).parse(req.body).grade); return { ok: true }; });
  app.get('/api/workload', async (req) => d.svc.workload(await d.principalOf(req), z.object({ grade: z.string().max(40).optional() }).parse(req.query).grade));
  app.get('/api/reports/access', async (req) => d.svc.accessReport(await d.principalOf(req)));
}
