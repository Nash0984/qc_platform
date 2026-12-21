// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the eligibility-system (IEE) layer: view mappings and extracts, propose, approve, reject and withdraw a State's mapping, load an extract under the approved mapping, set up and run scheduled loads, and read why rows were rejected.
 * @module routes/iee
 * @see docs/IEE_ADAPTERS_DESIGN.md; X-4.4; gate HG-11
 * @remarks
 * Data handled: layout descriptions, reasons, user ids, extract counts and reject reasons; an uploaded extract passes through memory and only canonical facts keyed by a keyed digest are stored; no names or case numbers are kept.
 * Access: enforced in `MappingRegistry` and `IeeExtractStore` (iee:read, iee:load, iee:configure, gate HG-11).
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { MappingRegistry } from "../iee/field_mapping_approvals.js";
import type { IeeExtractStore } from "../iee/saved_extracts.js";
import type { IeeRecompute } from "../iee/recompute.js";
import type { IeeScheduleService } from "../iee/schedule.js";
import { prepareLoad } from "../iee/load_extract.js";
import { ExtractRefused } from "../iee/readers.js";
import { DomainError } from "../domain/errors.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const upload = z.object({
  stateCode: z.string().regex(/^[A-Za-z]{2}$/),
  sourceLabel: z.string().min(1).max(120),
  cases: z.string().min(1),
  members: z.string().min(1),
});

export function registerIeeRoutes(
  app: FastifyInstance,
  d: {
    registry: MappingRegistry;
    store: IeeExtractStore;
    recompute: IeeRecompute;
    schedules: IeeScheduleService;
    caseKey: () => string;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  const note = (req: FastifyRequest) =>
    z
      .object({ approve: z.boolean().optional(), note: z.string().optional() })
      .parse(req.body ?? {});
  app.get("/api/iee", async (req) => {
    const p = await d.principalOf(req);
    const changes = await d.registry.list(p);
    const states = [...new Set(changes.map((c) => c.stateCode))].sort(
      comparePaths,
    );
    const active = Object.fromEntries(
      await Promise.all(
        states.map(async (s) => {
          const a = await d.registry.active(s);
          return [
            s,
            a
              ? {
                  version: a.version,
                  mappingId: a.mapping.id,
                  mappingVersion: a.mapping.version,
                  sha256: a.sha256,
                }
              : null,
          ];
        }),
      ),
    );
    // A person who may read mappings but not extracts sees none. Any other failure, such as the database being down, is an error, never an empty list.
    const extracts = await d.store.list(p).catch((e: unknown) => {
      if (e instanceof DomainError && e.status === 403) return [];
      throw e;
    });
    return { changes, active, extracts };
  });
  app.post("/api/iee/mappings", async (req) => {
    const b = z
      .object({
        stateCode: z.string(),
        mapping: z.unknown(),
        reason: z.string(),
      })
      .parse(req.body);
    return d.registry.propose(await d.principalOf(req), b);
  });
  app.post("/api/iee/mappings/:id/approve", async (req) =>
    d.registry.decide(await d.principalOf(req), id(req), {
      approve: true,
      note: note(req).note,
    }),
  );
  app.post("/api/iee/mappings/:id/reject", async (req) =>
    d.registry.decide(await d.principalOf(req), id(req), {
      approve: false,
      note: note(req).note,
    }),
  );
  app.post("/api/iee/mappings/:id/withdraw", async (req) => {
    await d.registry.withdraw(await d.principalOf(req), id(req));
    return { ok: true };
  });
  app.post(
    "/api/iee/extracts",
    { bodyLimit: 64 * 1024 * 1024 },
    async (req) => {
      const p = await d.principalOf(req);
      await d.store.assertCanLoad(p);
      const b = upload.parse(req.body);
      const active = await d.registry.active(b.stateCode.toUpperCase());
      if (!active)
        throw new DomainError(
          "no_mapping",
          `No mapping is approved for ${b.stateCode.toUpperCase()}. A director must approve one before an extract can be loaded`,
          409,
        );
      let input;
      try {
        input = prepareLoad(
          active.mapping,
          { cases: b.cases, members: b.members },
          b.sourceLabel,
          d.caseKey(),
        );
      } catch (e) {
        if (e instanceof ExtractRefused)
          throw new DomainError(
            "extract_refused",
            `The extract was refused and nothing was loaded: ${e.reason.replace(/_/g, " ")}`,
            422,
          );
        throw e;
      }
      return d.store.record(p, input);
    },
  );
  app.get("/api/iee/schedules", async (req) =>
    d.schedules.list(await d.principalOf(req)),
  );
  app.post("/api/iee/schedules", async (req) =>
    d.schedules.create(await d.principalOf(req), req.body),
  );
  app.post("/api/iee/schedules/:id/enable", async (req) => {
    await d.schedules.setEnabled(
      await d.principalOf(req),
      id(req),
      z.object({ enabled: z.boolean() }).parse(req.body).enabled,
    );
    return { ok: true };
  });
  app.post("/api/iee/schedules/:id/run", async (req) =>
    d.schedules.runNow(await d.principalOf(req), id(req)),
  );
  app.get("/api/iee/extracts/:id/rejects", async (req) =>
    d.store.rejects(await d.principalOf(req), id(req)),
  );
  app.post("/api/iee/extracts/:id/recompute", async (req) => {
    const b = z
      .object({ stateCode: z.string(), sampleMonth: z.string() })
      .parse(req.body);
    return d.recompute.start(
      await d.principalOf(req),
      id(req),
      b.stateCode,
      b.sampleMonth,
    );
  });
  app.post("/api/iee/runs/:id/resume", async (req) =>
    d.recompute.resume(await d.principalOf(req), id(req)),
  );
  app.get("/api/iee/extracts/:id/runs", async (req) =>
    d.recompute.runs(await d.principalOf(req), id(req)),
  );
  app.get("/api/iee/runs/:id/results", async (req) =>
    d.recompute.results(await d.principalOf(req), id(req)),
  );
}
