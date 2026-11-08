// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file npm run chunks:ingest: cuts the stored policy sources into sections, embeds each new or changed section with the agency's embedding server (policyChat.search), and writes them to policy_chunks; unchanged sections are kept and removed ones deleted.
 * @module scripts/policy_chunks_ingest
 * @see docs/DATABASE.md "Change the schema" (pgvector); settings/sources
 * @remarks
 * Data handled: policy text only, sent to the embedding server at policyChat.search.baseUrl with the key in POLICY_SEARCH_API_KEY; no case or personal data.
 * Access: run by an operator with the agency's database login; writes only policy_chunks rows for the configured agency.
 */
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadStateConfig} from '../server/config.js';
import {openDbFromEnv, q, type Db} from '../server/db/client.js';
import {checkOutbound} from '../server/outbound.js';
import {sourceChunks} from '../server/domain/policy_chat/retrieval.js';
import {
  sectionsOf,
  type Section,
} from '../server/domain/policy_chat/sections.js';
import {
  httpEmbedder,
  POLICY_SEARCH_KEY_NAME,
  type Embedder,
} from '../server/domain/policy_chat/embedder.js';

const sha256 = (s: string): string =>
  createHash('sha256').update(s).digest('hex');

/** pgvector's text form of a vector: "[0.1,0.2,...]". */
const asVector = (v: readonly number[]): string => `[${v.join(',')}]`;

/** What one run changed. */
export interface IngestCounts {
  added: number;
  updated: number;
  kept: number;
  removed: number;
}

/**
 * Brings policy_chunks in line with the sections: embeds and writes a section whose text or model changed, keeps the rest,
 * and removes rows for sections that no longer exist. A section's text is matched by its SHA-256, so a run with no source
 * change sends nothing to the embedding server.
 */
export async function ingestPolicyChunks(
  db: Db,
  agencyId: string,
  embedder: Embedder,
  sections: readonly Section[],
): Promise<IngestCounts> {
  const stored = new Map(
    (
      await q<{id: string; text_sha256: string; embedding_model: string}>(
        db,
        'SELECT id, text_sha256, embedding_model FROM policy_chunks WHERE agency_id=$1',
        [agencyId],
      )
    ).map(r => [r.id, r]),
  );
  const changed = sections.filter(s => {
    const was = stored.get(s.id);
    return (
      was?.text_sha256 !== sha256(s.text) || was.embedding_model !== embedder.id
    );
  });
  const vectors = changed.length
    ? await embedder.embed(changed.map(s => s.text))
    : [];
  const wanted = new Set(sections.map(s => s.id));
  const gone = [...stored.keys()].filter(id => !wanted.has(id));
  await db.transaction(async tx => {
    await Promise.all(
      changed.map((s, i) =>
        tx.query(
          `INSERT INTO policy_chunks (id, agency_id, source_id, citation, section, jurisdiction, passage_ids, text_sha256, embedding_model, embedding)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (id) DO UPDATE SET source_id=EXCLUDED.source_id, citation=EXCLUDED.citation, section=EXCLUDED.section,
             jurisdiction=EXCLUDED.jurisdiction, passage_ids=EXCLUDED.passage_ids, text_sha256=EXCLUDED.text_sha256,
             embedding_model=EXCLUDED.embedding_model, embedding=EXCLUDED.embedding, ingested_at=now()`,
          [
            s.id,
            agencyId,
            s.sourceId,
            s.citation,
            s.heading ?? null,
            s.jurisdiction ?? null,
            s.passageIds,
            sha256(s.text),
            embedder.id,
            asVector(vectors[i]),
          ],
        ),
      ),
    );
    if (gone.length)
      await tx.query(
        'DELETE FROM policy_chunks WHERE agency_id=$1 AND id = ANY($2)',
        [agencyId, gone],
      );
  });
  const added = changed.filter(s => !stored.has(s.id)).length;
  return {
    added,
    updated: changed.length - added,
    kept: sections.length - changed.length,
    removed: gone.length,
  };
}

// Run only when started as a script, not when a test imports it.
if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) {
  const cfg = loadStateConfig();
  const search = cfg.policyChat?.search;
  if (!search?.enabled || !search.baseUrl || !search.model) {
    console.error(
      'policyChat.search is off for this agency. Turn it on and set baseUrl, model and minSimilarity before loading policy text.',
    );
    process.exit(2);
  }
  checkOutbound(search.baseUrl, cfg.outboundHosts);
  const db = await openDbFromEnv();
  try {
    const counts = await ingestPolicyChunks(
      db,
      cfg.agencyId,
      httpEmbedder({
        baseUrl: search.baseUrl,
        model: search.model,
        dimensions: search.dimensions,
        apiKey: process.env[POLICY_SEARCH_KEY_NAME],
      }),
      sectionsOf(sourceChunks()),
    );
    console.log(
      `policy_chunks: ${counts.added} added, ${counts.updated} updated, ${counts.kept} kept, ${counts.removed} removed.`,
    );
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
