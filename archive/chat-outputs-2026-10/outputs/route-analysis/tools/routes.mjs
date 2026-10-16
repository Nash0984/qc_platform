import ts from '/tmp/run2/node_modules/typescript/lib/typescript.js'; import fs from 'node:fs'; import path from 'node:path';
const DIR = '/tmp/rt'; const out = { routes: [], files: {}, edges: [], tables: {} };
const GATES = /^(requireAuth|requireRole|requireMinimumRole|requireStaff|requirePlatformAdmin|requireApiKey|requireVerifiedTurnstile|requireRecentMfa|attachExecutionContext|requireAdminKey|requireScope|requireProductPrincipal|requireJurisdictionAdmin|requireSupervisor)$/;
for (const f of fs.readdirSync(DIR).filter(x => x.endsWith('.ts') && !x.includes('.test.'))) {
  const text = fs.readFileSync(path.join(DIR, f), 'utf8'); const sf = ts.createSourceFile(f, text, ts.ScriptTarget.ES2022, true); const L = n => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1; const E = n => sf.getLineAndCharacterOfPosition(n.getEnd()).line + 1;
  const imports = []; sf.forEachChild(n => { if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) imports.push(n.moduleSpecifier.text); });
  out.files[f] = { lines: text.split('\n').length, imports }; for (const i of imports) out.edges.push([f, i]);
  const useGates = []; const routes = []; const RV = new Set(['router']); (function f(n){ if (ts.isVariableDeclaration(n) && n.initializer && /\bRouter\(\)/.test(n.initializer.getText()) && ts.isIdentifier(n.name)) RV.add(n.name.text); ts.forEachChild(n, f); })(sf);
  const gateName = a => { if (ts.isIdentifier(a)) return a.text; if (ts.isCallExpression(a) && ts.isIdentifier(a.expression)) return a.expression.text + '(' + a.arguments.map(x => x.getText().replace(/\s+/g, ' ')).join(',').slice(0, 90) + ')'; return null; };
  const visit = n => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression) && RV.has(n.expression.expression.text)) {
      const m = n.expression.name.text;
      if (m === 'use') for (const a of n.arguments) { const g = gateName(a); if (g && GATES.test(g.split('(')[0])) useGates.push({ g, line: L(n) }); }
      if (['get', 'post', 'put', 'patch', 'delete'].includes(m) && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) {
        const args = [...n.arguments]; const p = args[0].text; const mids = args.slice(1, -1).map(gateName).filter(Boolean); const h = args[args.length - 1]; const ht = h.getText();
        // JSDoc @apiDoc just above
        const pre = text.slice(Math.max(0, n.getFullStart() - 600), n.getStart()); const ad = /@apiDoc\s+(\{[^\n]*\})/.exec(pre.split('\n').slice(-8).join('\n')); let docAuth = null; if (ad) { try { docAuth = JSON.parse(ad[1]).auth; } catch { const q = /"auth":"([^"]+)"/.exec(ad[1]); docAuth = q && q[1]; } }
        const tables = [...new Set([...ht.matchAll(/(?:FROM|JOIN|UPDATE|INTO)\s+([a-z_][\w.]*)/g)].map(x => x[1].toLowerCase()).filter(x => !['the', 'a', 'this'].includes(x)))];
        routes.push({ file: f, method: m.toUpperCase(), path: p, line: L(n), endLine: E(n), useGates: useGates.filter(g => g.line < L(n)).map(g => g.g), inline: mids, docAuth,
          validates: /\.safeParse\(|\.parse\(/.test(ht), tenant: /tenantId|tenant_id/.test(ht), nullTenantFallsOpen: /tenantId\s*\?[^:]*:\s*sql|tenantId\s*\?\s*eq|\?\?\s*null/.test(ht) && /tenantId/.test(ht), audit: /auditLogService|auditLog\b/.test(ht), auditFireAndForget: /auditLogService\s*\.log\([^)]*\)\s*\.catch|auditLogService\s*\n?\s*\.log/.test(ht) && /\.catch\(/.test(ht), db: /\bdb\b/.test(ht), rawSql: /db\.execute\(\s*sql`/.test(ht), tables,
          bodyAfterValidate: /safeParse\(req\.body\)/.test(ht) && /=\s*req\.body\b/.test(ht), swallowSuccess: /catch[^{]*\{[^}]*(logger\.(warn|error)|log\.(warn|error))[^}]*\}/s.test(ht) && /res\.json\(\{\s*success:\s*true/.test(ht) && !/res\.status\(5/.test(ht) });
      }
    }
    ts.forEachChild(n, visit);
  }; visit(sf);
  for (const r of routes) { r.gates = [...r.useGates, ...r.inline]; out.routes.push(r); }
  out.files[f].topGates = useGates.map(g => g.g);
}
fs.writeFileSync('an/routes.json', JSON.stringify(out, null, 1));
const pub = out.routes.filter(r => r.gates.length === 0);
console.log("route files:", Object.keys(out.files).length, "| routes:", out.routes.length, "| with NO gate in the file (public or gated at mount):", pub.length);
const by = {}; for (const r of out.routes) (by[r.file] ||= []).push(r);
for (const [f, rs] of Object.entries(by)) console.log(`\n${f}  (${out.files[f].lines} lines, ${rs.length} routes) router-level gates: ${out.files[f].topGates.join(' | ') || 'none'}`);
