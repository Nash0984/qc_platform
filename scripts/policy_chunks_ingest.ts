// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file npm run chunks:ingest: cuts the stored policy sources into sections, embeds each section with new text with the agency's embedding server (policyChat.search), copies the embedding of a stored section with the same text, and writes them to policy_chunks; unchanged sections are kept with their passage ids brought up to date, and removed ones deleted. It changes nothing when a source file cannot be read.
 * @module scripts/policy_chunks_ingest
 * @see docs/DATABASE.md "Change the schema" (pgvector); settings/sources
 * @remarks
 * Data handled: policy text only, sent to the embedding server at policyChat.search.baseUrl (checked against outboundHosts on every call) with the key in POLICY_SEARCH_API_KEY; no case or personal data.
 * Access: run by an operator with the agency's database login; writes only policy_chunks rows for the configured agency.
 */
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadStateConfig } from "../server/config.js";
import { openDbFromEnv, q, type Db } from "../server/db/client.js";
import { loadSourceManifest } from "../server/rules/sources.js";
import { sourceChunks } from "../server/domain/policy_chat/retrieval.js";
import {
  sectionsOf,
  type Section,
} from "../server/domain/policy_chat/sections.js";
import {
  httpEmbedder,
  POLICY_SEARCH_KEY_NAME,
  type Embedder,
} from "../server/domain/policy_chat/embedder.js";

const sha256 = (s: string): string =>
  createHash("sha256").update(s).digest("hex");

/** pgvector's text form of a vector: "[0.1,0.2,...]". */
const asVector = (v: readonly number[]): string => `[${v.join(",")}]`;

/** What one run changed. `reused` counts the added or updated sections whose embedding was copied from a stored row with the same text and model, so nothing was sent for them. */
export interface IngestCounts {
  added: number;
  updated: number;
  kept: number;
  removed: number;
  reused: number;
}

/** The number of values the policy_chunks.embedding column holds. The column type in schema.sql is the one place the size is set; pgvector keeps it as the column's type modifier. */
export async function embeddingDimensions(db: Db): Promise<number> {
  const [row] = await q<{ dims: number }>(
    db,
    "SELECT atttypmod AS dims FROM pg_attribute WHERE attrelid = 'policy_chunks'::regclass AND attname = 'embedding'",
  );
  return row.dims;
}

/**
 * Brings policy_chunks in line with the sections. A section whose id keeps the same text and model keeps its embedding, and its
 * passage ids, citation, heading and jurisdiction are brought up to date. A section with new text is matched to any stored row
 * with the same text SHA-256 and model, so an edit that renumbers later sections copies their embeddings and sends nothing for
 * them; only text with no stored match goes to the embedding server. Rows for sections that no longer exist are removed.
 * An empty list is refused: it would remove every row, and it means the sources could not be read.
 */
export async function ingestPolicyChunks(
  db: Db,
  agencyId: string,
  embedder: Embedder,
  sections: readonly Section[],
): Promise<IngestCounts> {
  if (!sections.length)
    throw new Error(
      "No policy text sections to load, so nothing was changed. Check that the files in settings/sources can be read.",
    );
  const stored = new Map(
    (
      await q<{ id: string; text_sha256: string; embedding_model: string }>(
        db,
        "SELECT id, text_sha256, embedding_model FROM policy_chunks WHERE agency_id=$1",
        [agencyId],
      )
    ).map((r) => [r.id, r]),
  );
  const hashed = sections.map((s) => ({ ...s, sha: sha256(s.text) }));
  const changed = hashed.filter((s) => {
    const was = stored.get(s.id);
    return was?.text_sha256 !== s.sha || was.embedding_model !== embedder.id;
  });
  const kept = hashed.filter((s) => !changed.includes(s));
  // Embeddings already stored for the same text and model, read before any row is written.
  const reusable = new Map(
    (
      await q<{ text_sha256: string; embedding: string }>(
        db,
        "SELECT DISTINCT ON (text_sha256) text_sha256, embedding::text AS embedding FROM policy_chunks WHERE agency_id=$1 AND embedding_model=$2 AND text_sha256 = ANY($3)",
        [agencyId, embedder.id, changed.map((s) => s.sha)],
      )
    ).map((r) => [r.text_sha256, r.embedding]),
  );
  const toEmbed = changed.filter((s) => !reusable.has(s.sha));
  const fresh = toEmbed.length
    ? await embedder.embed(toEmbed.map((s) => s.text))
    : [];
  const vectorOf = new Map(toEmbed.map((s, i) => [s.id, asVector(fresh[i])]));
  const wanted = new Set(sections.map((s) => s.id));
  const gone = [...stored.keys()].filter((id) => !wanted.has(id));
  await db.transaction(async (tx) => {
    for (const s of changed)
      await tx.query(
        `INSERT INTO policy_chunks (id, agency_id, source_id, citation, section, jurisdiction, passage_ids, text_sha256, embedding_model, embedding)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (agency_id, id) DO UPDATE SET source_id=EXCLUDED.source_id, citation=EXCLUDED.citation, section=EXCLUDED.section,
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
          s.sha,
          embedder.id,
          vectorOf.get(s.id) ?? reusable.get(s.sha),
        ],
      );
    // Same text, but a passage added before it renumbers its passages, and a citation can be corrected in the manifest.
    for (const s of kept)
      await tx.query(
        `UPDATE policy_chunks SET source_id=$3, citation=$4, section=$5, jurisdiction=$6, passage_ids=$7
         WHERE agency_id=$1 AND id=$2 AND (source_id, citation, section, jurisdiction, passage_ids)
           IS DISTINCT FROM ($3::text, $4::text, $5::text, $6::text, $7::text[])`,
        [
          agencyId,
          s.id,
          s.sourceId,
          s.citation,
          s.heading ?? null,
          s.jurisdiction ?? null,
          s.passageIds,
        ],
      );
    if (gone.length)
      await tx.query(
        "DELETE FROM policy_chunks WHERE agency_id=$1 AND id = ANY($2)",
        [agencyId, gone],
      );
  });
  const added = changed.filter((s) => !stored.has(s.id)).length;
  return {
    added,
    updated: changed.length - added,
    kept: kept.length,
    removed: gone.length,
    reused: changed.length - toEmbed.length,
  };
}

/** The ids of the manifest's documents that gave no section, because their text file is missing or cannot be read. */
export const unreadSources = (
  docs: readonly { id: string }[],
  sections: readonly Section[],
): string[] => {
  const seen = new Set(sections.map((s) => s.sourceId));
  return docs.map((d) => d.id).filter((id) => !seen.has(id));
};

// Run only when started as a script, not when a test imports it.
if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) {
  const cfg = loadStateConfig();
  const search = cfg.policyChat?.search;
  if (!search?.enabled || !search.baseUrl || !search.model) {
    console.error(
      "policyChat.search is off for this agency. Turn it on and set baseUrl, model and minSimilarity before loading policy text.",
    );
    process.exit(2);
  }
  const docs = loadSourceManifest();
  const sections = sectionsOf(sourceChunks(docs));
  const unread = unreadSources(docs, sections);
  if (unread.length) {
    console.error(
      `These source documents could not be read, so nothing was changed: ${unread.join(", ")}. Restore their files in settings/sources, then run npm run chunks:ingest again.`,
    );
    process.exit(2);
  }
  const db = await openDbFromEnv();
  try {
    const counts = await ingestPolicyChunks(
      db,
      cfg.agencyId,
      httpEmbedder({
        baseUrl: search.baseUrl,
        model: search.model,
        dimensions: await embeddingDimensions(db),
        outboundHosts: cfg.outboundHosts,
        apiKey: process.env[POLICY_SEARCH_KEY_NAME],
      }),
      sections,
    );
    console.log(
      `policy_chunks: ${counts.added} added, ${counts.updated} updated, ${counts.kept} kept, ${counts.removed} removed; ${counts.reused} embeddings copied from stored rows with the same text.`,
    );
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
