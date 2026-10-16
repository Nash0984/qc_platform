import { build } from '/tmp/run2/node_modules/esbuild/lib/main.js';
import express from '/tmp/run2/node_modules/express/index.js'; import http from 'node:http'; import fs from 'node:fs';
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); const cache = new Map();
const names = (importer, spec) => { if (!cache.has(importer)) cache.set(importer, fs.readFileSync(importer, 'utf8')); const src = cache.get(importer); const set = new Set(); const re = new RegExp("import\\s+(type\\s+)?([^;]*?)\\s+from\\s+['\"]" + esc(spec) + "['\"]", 'g'); let m; while ((m = re.exec(src))) { if (m[1]) continue; const br = /\{([^}]*)\}/.exec(m[2]); if (br) for (const p of br[1].split(',')) { const t = p.trim(); if (!t || /^type\s/.test(t)) continue; const nm = t.split(/\s+as\s+/).pop().trim(); if (/^[A-Za-z_$][\w$]*$/.test(nm)) set.add(t.split(/\s+as\s+/)[0].trim()); } } return [...set]; };
const PROXY = `const p = new Proxy(function(){}, { get(_, k){ if (k === Symbol.toPrimitive) return () => ''; if (k === 'then') return undefined; return p; }, apply(){ return p; }, construct(){ return p; } });`;
// ---- shared fakes, injected through globalThis.__F so each test controls them
const SPECIAL = [
  [/middleware\/errorHandler$/, `export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);`],
  [/middleware\/auth$/, `const pass = (req, res, next) => next(); export const requireAuth = pass, requireStaff = pass, requirePlatformAdmin = pass; export const requireMinimumRole = () => pass, requireRole = () => pass;`],
  [/middleware\/executionContext$/, `export const attachExecutionContext = (req, res, next) => next();`],
  [/shared\/logger\.service$/, `const l = { info() {}, warn() {}, error() {}, debug() {} }; export const logger = l; export const createLogger = () => l;`],
  [/utils\/safeErrorMessage$/, `export const safeError = (e, d) => d || 'error'; export const asLogError = e => e;`],
  [/utils\/castTo$/, `export const castTo = v => v;`],
  [/^drizzle-orm$/, `const sqlTag = (strings, ...vals) => ({ __sql: true, text: strings.reduce((a, s, i) => a + s + (i < vals.length ? (vals[i] && vals[i].__sql ? vals[i].text : '?') : ''), '') });
     export const sql = Object.assign(sqlTag, { raw: s => ({ __sql: true, text: s }) }); const id = () => ({}); export const eq = id, and = id, or = id, not = id, isNull = id, desc = id, asc = id, like = id, inArray = id, gte = id, lte = id, count = () => ({}); export default {};`],
  [/\/db$/, `const chain = () => new Proxy({}, { get(_, k) { if (k === 'then') return (res, rej) => globalThis.__F.dbSelect().then(res, rej); return () => chain(); } });
     export const db = { select: chain, update: chain, insert: chain, delete: chain, execute: (...a) => globalThis.__F.dbExecute(...a), transaction: async f => f(db) }; export const getTenantDb = () => db;`],
  [/auditLog\.service$/, `export const auditLogService = { log: async (...a) => globalThis.__F.audit('log', a), logSensitiveAccess: async (...a) => globalThis.__F.audit('sensitive', a) };`],
];
export async function load(file, extra = []) {
  const plugin = { name: 's', setup(b) {
    b.onResolve({ filter: /.*/ }, a => { if (a.kind === 'entry-point' || a.path.startsWith('node:') || a.path === 'express' || a.path === 'zod') return; return { path: a.path + '::' + names(a.importer, a.path).join(','), namespace: 's' }; });
    b.onLoad({ filter: /.*/, namespace: 's' }, a => { const [spec, nm] = a.path.split('::'); const nms = nm.split(',').filter(Boolean);
      for (const [re, code] of [...extra, ...SPECIAL]) if (re.test(spec)) return { contents: code, loader: 'js' };
      return { contents: PROXY + 'export default p;' + nms.map(n => `export const ${n} = p;`).join(''), loader: 'js' }; });
  } };
  const out = '/tmp/rt/an/' + file.replace(/\W+/g, '_') + '.mjs';
  await build({ entryPoints: ['/tmp/rt/' + file], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error', external: ['express', 'zod'], plugins: [plugin], nodePaths: ['/tmp/run2/node_modules'] });
  return import(out + '?' + Math.random());
}
export async function call(router, { method = 'GET', path, user, body, mount = '/' }) {
  const app = express(); app.use(express.json()); app.use((req, _res, next) => { if (user) req.user = user; next(); }); app.use(mount, router);
  const server = http.createServer(app); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  try { const res = await fetch(`http://127.0.0.1:${port}${mount === '/' ? '' : mount}${path}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await res.json(); } catch {} return { status: res.status, body: j }; }
  finally { server.close(); }
}
globalThis.__F = { dbSelect: async () => [], dbExecute: async () => ({ rows: [] }), audit: async () => {} };
