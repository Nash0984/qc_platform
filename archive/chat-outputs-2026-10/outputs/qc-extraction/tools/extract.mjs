import ts from '/tmp/run2/node_modules/typescript/lib/typescript.js';
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR = '/tmp/qc';
// unique source files (the same upload may exist under two names)
const seen = new Map(); const files = [];
for (const f of fs.readdirSync(DIR).filter(x => x.endsWith('.ts')).sort()) { const t = fs.readFileSync(path.join(DIR, f), 'utf8'); const h = crypto.createHash('sha1').update(t).digest('hex'); if (!seen.has(h)) { seen.set(h, f); files.push(f); } }
const strip = s => s.replace(/^['"`]|['"`]$/g, '');
const R = { files, elements: [], params: [], trees: [], interfaces: [], functions: {} };
for (const f of files) {
  const text = fs.readFileSync(path.join(DIR, f), 'utf8'); const sf = ts.createSourceFile(f, text, ts.ScriptTarget.ES2022, true);
  const ln = n => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1; const eln = n => sf.getLineAndCharacterOfPosition(n.getEnd()).line + 1;
  const fnName = n => { for (let p = n.parent; p; p = p.parent) { if ((ts.isFunctionDeclaration(p) || ts.isMethodDeclaration(p)) && p.name) return p.name.getText(); } return null; };
  const condChain = n => { const chain = []; for (let c = n, p = n.parent; p && !(ts.isFunctionLike(p) && !ts.isArrowFunction(p)); c = p, p = p.parent) { if (ts.isIfStatement(p)) { if (c === p.thenStatement) chain.unshift(p.expression.getText().replace(/\s+/g, ' ')); else if (c === p.elseStatement) chain.unshift('!(' + p.expression.getText().replace(/\s+/g, ' ') + ')'); } } return chain; };
  function visit(n) {
    // element rules: X.push({ code, probability, ... })
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'push' && n.arguments[0] && ts.isObjectLiteralExpression(n.arguments[0])) {
      const props = {}; for (const p of n.arguments[0].properties) if (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) props[p.name.getText()] = ts.isPropertyAssignment(p) ? p.initializer.getText().replace(/\s+/g, ' ') : p.name.getText();
      if ('code' in props && 'probability' in props) R.elements.push({ file: f, fn: fnName(n), line: ln(n), endLine: eln(n), conds: condChain(n), code: strip(props.code), probability: props.probability, description: props.description ? strip(props.description) : null, citation: props.citation ? strip(props.citation) : null, field: props.fieldName ? strip(props.fieldName) : null, observed: props.observedValue || null });
    }
    // top-level literal parameters
    if (ts.isVariableStatement(n) && n.parent === sf) for (const d of n.declarationList.declarations) { const init = d.initializer; if (!init || !ts.isIdentifier(d.name)) continue;
      const lit = ts.isNumericLiteral(init) || ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init) || ts.isObjectLiteralExpression(init) || ts.isArrayLiteralExpression(init) || ts.isPrefixUnaryExpression(init) || init.kind === ts.SyntaxKind.TrueKeyword || init.kind === ts.SyntaxKind.FalseKeyword;
      if (lit && !/Schema$|^logger$|^_logger$/.test(d.name.text)) R.params.push({ file: f, name: d.name.text, line: ln(d), endLine: eln(d), exported: !!(n.modifiers || []).some(m => m.kind === ts.SyntaxKind.ExportKeyword), value: init.getText().replace(/\s+/g, ' ').slice(0, 1400) }); }
    // interfaces / type aliases for the data catalog
    if (ts.isInterfaceDeclaration(n)) R.interfaces.push({ file: f, name: n.name.text, line: ln(n), endLine: eln(n), fields: n.members.filter(ts.isPropertySignature).map(m => ({ name: m.name.getText(), type: m.type ? m.type.getText().replace(/\s+/g, ' ') : 'unknown', optional: !!m.questionToken })) });
    // decision trees
    if (ts.isFunctionDeclaration(n) && n.name && /^traverse[A-Z][a-z]Tree$/.test(n.name.text)) {
      const leaves = [];
      const returnsAlways = s => { if (!s) return false; if (ts.isReturnStatement(s) || ts.isThrowStatement(s)) return true; if (ts.isBlock(s)) return s.statements.some(returnsAlways); if (ts.isIfStatement(s)) return !!s.elseStatement && returnsAlways(s.thenStatement) && returnsAlways(s.elseStatement); return false; };
      const walk = (stmt, conds) => {
        const list = ts.isBlock(stmt) ? [...stmt.statements] : [stmt]; let cur = [...conds];
        for (const s of list) {
          if (ts.isIfStatement(s)) { const c = s.expression.getText().replace(/\s+/g, ' '); walk(s.thenStatement, [...cur, c]); if (s.elseStatement) walk(s.elseStatement, [...cur, '!(' + c + ')']); if (returnsAlways(s.thenStatement) && !s.elseStatement) cur = [...cur, '!(' + c + ')']; }
          else if (ts.isReturnStatement(s) && s.expression && ts.isObjectLiteralExpression(s.expression)) { const pr = {}; for (const p of s.expression.properties) if (ts.isPropertyAssignment(p)) pr[p.name.getText()] = p.initializer.getText(); if ('meanErrorDollars' in pr) leaves.push({ conds: cur, meanErrorDollars: Number(pr.meanErrorDollars), leafN: Number(pr.leafN), line: ln(s) }); }
          else if (ts.isBlock(s)) walk(s, cur);
        }
      };
      walk(n.body, []); R.trees.push({ file: f, fn: n.name.text, state: n.name.text.slice(8, 10).toUpperCase(), line: ln(n), endLine: eln(n), leaves });
    }
    // keep the text of functions that carry formulas
    if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.name && /^(compute|resolve|calibrate|derive|compose|build|compare|classify|score|compute|compute)/i.test(n.name.getText()) && n.body) R.functions[f + '::' + n.name.getText()] = { file: f, name: n.name.getText(), line: ln(n), endLine: eln(n) };
    ts.forEachChild(n, visit);
  }
  visit(sf);
}
fs.writeFileSync('/tmp/qc/ex/extracted.json', JSON.stringify(R, null, 1));
const byFn = {}; for (const e of R.elements) byFn[e.fn] = (byFn[e.fn] || 0) + 1;
console.log("files:", files.length, "| element rules:", R.elements.length, byFn, "| literal parameters:", R.params.length, "| trees:", R.trees.length, "leaves:", R.trees.reduce((a, t) => a + t.leaves.length, 0), "| interfaces:", R.interfaces.length, "| formula-like functions:", Object.keys(R.functions).length);
const odd = R.trees.filter(t => t.leaves.length < 2 || t.leaves.some(l => !Number.isFinite(l.meanErrorDollars))); console.log("trees with <2 leaves or non-numeric leaf:", odd.map(t => t.state + ':' + t.leaves.length));
