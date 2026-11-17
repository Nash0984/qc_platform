// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the platform's OpenAPI contract from the route schemas and writes it to openapi.json, formatted by Prettier so the format check agrees. With --check it builds the contract in memory and fails when the checked-in file differs. It always prints how many operations have request and reply schemas, by tag.
 * @module scripts/api_spec
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none; it starts the app on an empty in-memory database with the demonstration State and reads only the route table.
 * Access: run by a developer, the commit hook or CI from the repository root; needs write access to openapi.json (read only with --check) and no credentials.
 */
import {randomBytes} from 'node:crypto';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import prettier from 'prettier';
import {buildApp} from '../server/app.js';
import {loadStateConfig} from '../server/config.js';
import {openLocalDb} from '../server/db/client.js';
import {webRootFromEnv} from '../server/routes/web.js';

const OUT = 'openapi.json';
interface Operation {
  tags?: string[];
  security?: unknown[];
  requestBody?: unknown;
  parameters?: unknown[];
  responses?: Record<string, {content?: unknown} | undefined>;
}
interface Contract {
  openapi: string;
  info: Record<string, unknown>;
  servers: unknown;
  security: unknown;
  paths: Record<string, Record<string, Operation | undefined>>;
  components: {securitySchemes: Record<string, unknown>} & Record<
    string,
    unknown
  >;
}
const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'query'] as const;

/** The contract as a State-neutral file: the serving deployment fills in its own name, contact and address (routes/api_docs.ts). */
export async function buildContract(): Promise<Contract> {
  const db = await openLocalDb();
  await db.query(
    "INSERT INTO db_login_agency (role_name, agency_id, purpose) VALUES (session_user, 'demo-state', 'migration') ON CONFLICT (role_name) DO UPDATE SET agency_id = 'demo-state'",
  );
  const cfg = loadStateConfig('demo');
  const {app} = await buildApp({
    db,
    cfg,
    key: randomBytes(32),
    baseUrl: 'http://localhost:3999',
    webRoot: webRootFromEnv(),
    // Keep the route table stable in CI and local builds without requiring Clerk credentials.
    clerkVerifier: () => Promise.resolve(null),
  });
  await app.ready();
  const doc = structuredClone(app.swagger()) as unknown as Contract;
  await app.close();
  await db.close();
  doc.info.title = 'SNAP QC Platform API';
  doc.info.summary =
    'The SNAP QC Platform API for SNAP quality control reviews.';
  doc.info.contact = {name: 'Applied Policy Systems LLC'};
  doc.servers = [
    {url: '/', description: 'The State deployment serving this file'},
  ];
  return doc;
}

export async function contractText(doc: Contract): Promise<string> {
  const repoStyle = await prettier.resolveConfig(OUT); // the repo's .prettierrc.json, so the file passes the format check
  return prettier.format(JSON.stringify(doc), {...repoStyle, parser: 'json'});
}

/** Operations by tag: how many there are, and how many declare a request schema and a reply schema. */
export function coverage(doc: Contract) {
  const byTag = new Map<
    string,
    {ops: number; request: number; reply: number}
  >();
  for (const item of Object.values(doc.paths ?? {}))
    for (const m of METHODS) {
      const op = item[m];
      if (!op) continue;
      const tag = op.tags?.[0] ?? '(no tag)';
      const t = byTag.get(tag) ?? {ops: 0, request: 0, reply: 0};
      t.ops++;
      if (op.requestBody || (op.parameters ?? []).length) t.request++;
      if (Object.values(op.responses ?? {}).some(r => r?.content)) t.reply++;
      byTag.set(tag, t);
    }
  return byTag;
}

if (process.argv[1]?.endsWith('api_spec.ts')) {
  const doc = await buildContract();
  const text = await contractText(doc);
  let total = 0;
  for (const [tag, t] of [...coverage(doc)].sort()) {
    total += t.ops;
    console.log(
      `${tag.padEnd(14)} ${String(t.ops).padStart(4)} operations, ${t.request} with request schema, ${t.reply} with reply schema`,
    );
  }
  console.log(`api-spec: ${total} operations, OpenAPI ${doc.openapi}`);
  if (process.argv.includes('--check')) {
    const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
    if (current !== text) {
      console.error(
        `api-spec: ${OUT} is out of date with the routes; run npm run api:spec and commit the result`,
      );
      process.exit(1);
    }
    console.log(`api-spec: ${OUT} is current`);
  } else {
    writeFileSync(OUT, text);
    console.log(`api-spec: wrote ${OUT}`);
  }
}
