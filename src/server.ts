import { mkdirSync } from 'node:fs';
import { buildApp } from './app.js';
import { registerProvider, ConsoleProvider } from './domain/notify/providers.js';
import { loadTenantConfig } from './config.js';
import { openDb } from './db/client.js';
import { seedRules } from './rules/store.js';
import { QcRules } from './domain/qcRules.js';
import { loadDataKey } from './auth/crypto.js';
import { seedDemo } from './seed.js';
import { syncWorkflowMarks } from './domain/stages.js';
import { Audit } from './audit/chain.js';
import { AuthService } from './auth/service.js';
import { CaseService } from './domain/cases.js';

const cfg = loadTenantConfig();
if (!cfg.brand.stateCode) {
  const msg = 'brand.stateCode is not set in the state configuration, so every State-layer rule (the state\'s options and waivers) would be silently ignored.';
  if (process.env.NODE_ENV === 'production') { console.error(`Refusing to start: ${msg}`); process.exit(1); }
  console.warn(`WARNING: ${msg}`);
}
const port = Number(process.env.PORT ?? 3000);
const baseUrl = process.env.BASE_URL ?? `http://localhost:${port}`;
if (process.env.NODE_ENV === 'production' && !baseUrl.startsWith('https://')) { console.error('Refusing to start: BASE_URL must be https:// in production, so every connection is encrypted in transit.'); process.exit(1); }
const dir = process.env.QCP_DB_DIR ?? 'data/pgdata';
mkdirSync(dir, { recursive: true });
const db = await openDb(dir);
const added = await seedRules(db);
if (added) console.log(`Seeded ${added} rule records into the database`);
const key = loadDataKey();
await syncWorkflowMarks(db, cfg);

if (process.env.QCP_SEED_DEMO === '1') {
  const n = await db.query('SELECT COUNT(*)::int AS n FROM users');
  if ((n.rows[0] as any).n === 0) {
    const audit = new Audit(db, cfg.tenantId);
    await seedDemo(db, cfg, new AuthService(db, cfg, audit, key), new CaseService(db, cfg, audit, await QcRules.fromDb(db, cfg.brand.stateCode)));
    console.log('Demo data seeded');
  }
}
// The console provider only records messages. It is registered only when explicitly allowed, so a production state cannot run on it by accident.
if (process.env.NOTIFY_ALLOW_CONSOLE === '1') registerProvider(new ConsoleProvider());
const { app } = await buildApp({ db, cfg, key, baseUrl, trustedProxies: (process.env.TRUSTED_PROXIES ?? '').split(',').map((x) => x.trim()).filter(Boolean) });
await app.listen({ port, host: process.env.HOST ?? '127.0.0.1' });
console.log(`QC Platform listening on ${baseUrl}`);
