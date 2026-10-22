// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Serves the published API contract: the checked-in openapi.json, with this State's name, contact and address filled in, at /api/openapi.json, and a Swagger UI reference page at /api/docs that reads the same document. Neither builds the contract from the routes at runtime. When the State sets apiDocs.public to false, neither is served.
 * @module routes/api_docs
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none; the contract lists routes and field shapes, never case data.
 * Access: public by design (GSA API Standards), so the gate lets both paths through without sign-in; the State can turn them off.
 */
import {existsSync, readFileSync} from 'node:fs';
import type {FastifyInstance} from 'fastify';
import swaggerUi from '@fastify/swagger-ui';
import type {AgencyConfig} from '../config.js';
import {documentHead} from '../api/openapi.js';

const CONTRACT = new URL('../../openapi.json', import.meta.url);

export async function registerApiDocsRoutes(
  app: FastifyInstance,
  cfg: AgencyConfig,
  baseUrl: string,
): Promise<void> {
  if (!cfg.apiDocs.public || !existsSync(CONTRACT)) return;
  // Read once at start: the file is the published contract, and the build check keeps it equal to the routes.
  // The checked-in file is State-neutral; this deployment fills in its own name, contact and address, and nothing else.
  const file = JSON.parse(readFileSync(CONTRACT, 'utf8')) as {
    info: Record<string, unknown>;
  } & Record<string, unknown>;
  const head = documentHead(cfg, baseUrl);
  const doc = {
    ...file,
    info: {
      ...file.info,
      title: head.info.title,
      summary: head.info.summary,
      contact: head.info.contact,
    },
    servers: head.servers,
  };
  const text = JSON.stringify(doc);
  app.get(
    '/api/openapi.json',
    {
      schema: {hide: true} as Record<string, unknown>,
      config: {public: true},
    },
    async (_req, reply) =>
      reply.type('application/openapi+json; charset=utf-8').send(text),
  );
  // Every route the reference page adds is public too: mark them as they are added, in this plugin's own scope.
  await app.register(async scope => {
    scope.addHook('onRoute', route => {
      route.config = {...(route.config ?? {}), public: true};
    });
    await scope.register(swaggerUi, {
      routePrefix: '/api/docs',
      staticCSP: true,
      transformSpecification: () => doc,
      transformSpecificationClone: true,
      uiConfig: {docExpansion: 'list', deepLinking: true},
    });
  });
}
