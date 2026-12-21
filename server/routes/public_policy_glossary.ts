// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Serves selected shared definitions with public regulations as examples.
 * @module routes/public_policy_glossary
 * @remarks
 * Data handled: fixed policy vocabulary and official citations, never records,
 * captures, aliases, or labels obtained from an inventory.
 * Access: public read-only reference; no database, files, or session required.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import publicTerms from "../../settings/public-benefits-glossary.json" with { type: "json" };
import {
  PUBLIC_POLICY_GLOSSARY_API,
  type PublicPolicyGlossary,
} from "../../shared/public_policy_glossary.js";
import {
  inventoryTermDefinition,
  inventoryTermKey,
} from "../rules/inventory_glossary.js";
import { q, type Db } from "../db/client.js";

const source = {
  label: z.string().trim().min(1),
  url: z.url({ protocol: /^https$/ }),
};
const termFields = { term: z.string().trim().min(1), ...source };
const termId = z.string().regex(/^[a-z][a-z0-9_]*$/);
const catalog = z.array(
  z.union([
    z.strictObject({
      ...termFields,
      sharedTerm: termId,
      example: z.string().trim().min(1).optional(),
    }),
    z.strictObject({
      ...termFields,
      id: termId,
      definition: z.string().trim().min(1),
    }),
  ]),
);

const publicResponse = z.object({
  brand: z.object({
    agency: z.string(),
    product: z.string(),
    accent: z.string(),
    logoUrl: z.string().optional(),
    legalFooter: z.string().optional(),
    helpPhone: z.string().optional(),
    helpEmail: z.string().optional(),
    languageAccessNotice: z.string().optional(),
    accessibilityUrl: z.string().optional(),
    privacyUrl: z.string().optional(),
    webAddress: z.string().optional(),
  }),
  terms: z.array(
    z.object({
      key: z.string(),
      term: z.string(),
      definition: z.string(),
      sources: z.array(z.object(source)).min(1),
      jurisdiction: z.string().optional(),
      program: z.string().optional(),
    }),
  ),
}) satisfies z.ZodType<PublicPolicyGlossary>;

export function registerPublicPolicyGlossary(
  app: FastifyInstance,
  brand: () => PublicPolicyGlossary["brand"],
  options: { db: Db; agencyId: string; jurisdiction?: string },
): void {
  const terms = catalog.parse(publicTerms).map((entry) => {
    const { term, label, url } = entry;
    const sources = [{ label, url }];
    if ("sharedTerm" in entry) {
      const { sharedTerm, example } = entry;
      const { definition, definitionBasis } = inventoryTermDefinition(
        "kind",
        sharedTerm,
      );
      if (definitionBasis !== "curated_common_vocabulary")
        throw new Error(
          `Public glossary term has no shared definition: ${sharedTerm}`,
        );
      return {
        key: inventoryTermKey("kind", sharedTerm),
        term,
        definition: example ? `${definition} ${example}` : definition,
        sources,
      };
    }
    return {
      key: inventoryTermKey("concept", entry.id),
      term,
      definition: entry.definition,
      sources,
    };
  });
  if (new Set(terms.map((term) => term.key)).size !== terms.length)
    throw new Error("Public glossary term IDs must be unique");
  app.get(
    PUBLIC_POLICY_GLOSSARY_API,
    {
      config: { public: true },
      schema: {
        summary: "Read the public benefits glossary",
        response: { 200: publicResponse },
      },
    },
    async (_req, reply) => {
      const custom = await q<{
        key: string;
        term: string;
        definition: string;
        sources: { label: string; url: string }[];
        jurisdiction: string;
        program: string;
        version: number;
      }>(
        options.db,
        `SELECT DISTINCT ON (entry_key)
                entry_key AS key, term, definition, sources, jurisdiction,
                program, version
           FROM public_glossary_versions
          WHERE agency_id=$1 AND status='approved'
            AND (jurisdiction='US' OR jurisdiction=$2)
          ORDER BY entry_key, version DESC`,
        [options.agencyId, options.jurisdiction ?? "US"],
      );
      const body = publicResponse.parse({
        brand: brand(),
        terms: [
          ...terms,
          ...custom.map((entry) => ({
            ...entry,
            key: entry.key.includes(":")
              ? entry.key
              : `agency:${entry.key}:v${entry.version}`,
          })),
        ],
      });
      return reply.send(body);
    },
  );
}
