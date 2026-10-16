import { build } from '/tmp/run2/node_modules/esbuild/lib/main.js';
import fs from 'node:fs';
const R = JSON.parse(fs.readFileSync('extracted.json', 'utf8'));
const srcCache = new Map(); const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function namesFor(importer, spec) { if (!srcCache.has(importer)) srcCache.set(importer, fs.readFileSync(importer, 'utf8')); const src = srcCache.get(importer); const names = new Set();
  const re = new RegExp("import\\s+(type\\s+)?([^;]*?)\\s+from\\s+['\"]" + esc(spec) + "['\"]", 'g'); let m;
  while ((m = re.exec(src))) { if (m[1]) continue; const br = /\{([^}]*)\}/.exec(m[2]); if (br) for (const part of br[1].split(',')) { const t = part.trim(); if (!t || /^type\s/.test(t)) continue; const nm = t.split(/\s+as\s+/)[0].trim(); if (/^[A-Za-z_$][\w$]*$/.test(nm)) names.add(nm); } }
  return [...names]; }
const plugin = { name: 'stub', setup(b) {
  b.onResolve({ filter: /.*/ }, a => { if (a.kind === 'entry-point' || a.path.startsWith('node:')) return; return { path: a.path + '::' + namesFor(a.importer, a.path).join(','), namespace: 'stub' }; });
  b.onLoad({ filter: /.*/, namespace: 'stub' }, a => { const names = a.path.split('::')[1].split(',').filter(Boolean);
    return { contents: `const p = new Proxy(function(){}, { get(_, k){ if (k === Symbol.toPrimitive) return () => ''; if (k === 'then') return undefined; return p; }, apply(){ return p; }, construct(){ return p; } }); export default p;` + names.map(n => `export const ${n} = p;`).join(''), loader: 'js' }; });
} };
const load = async (f, out) => { await build({ entryPoints: ['/tmp/qc/' + f], bundle: true, platform: 'node', format: 'esm', outfile: '/tmp/qc/ex/' + out, logLevel: 'error', plugins: [plugin] }); return import('/tmp/qc/ex/' + out); };
const T = await load('snapQcTrees.ts', 'trees.bundle.mjs'); const F = await load('featureEngineering.service.ts', 'fe.bundle.mjs');
const V = { trees: {}, elements: {}, lines: {}, formulas: {} };
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
// ---------- 1) decision trees: line check, witness for every leaf, real function returns the same leaf, random differential
const srcLines = f => fs.readFileSync('/tmp/qc/' + f, 'utf8').split('\n');
let leafOk = 0, leafBad = [], diffBad = 0, diffN = 0, unreached = [];
for (const t of R.trees) {
  const feats = [...new Set(t.leaves.flatMap(l => l.conds.flatMap(c => [...c.matchAll(/fv\.(\w+)/g)].map(m => m[1]))))];
  const nums = {}; for (const f of feats) nums[f] = new Set([0, 1, 2, 3, 4, 5, 10]); for (const l of t.leaves) for (const c of l.conds) { const fs_ = [...c.matchAll(/fv\.(\w+)/g)].map(m => m[1]); for (const m of c.matchAll(/(-?\d+\.?\d*)/g)) { const v = Number(m[1]); for (const f2 of fs_) [v, v - 1e-6, v + 1e-6, v * 0.5, v * 2 + 1].forEach(x => nums[f2].add(x)); } }
  const pool = Object.fromEntries(Object.entries(nums).map(([k, s]) => [k, [...s]]));
  const preds = t.leaves.map(l => new Function('fv', 'return ' + (l.conds.length ? l.conds.map(c => '(' + c + ')').join(' && ') : 'true')));
  const fn = T[t.fn]; const sample = () => Object.fromEntries(feats.map(f => [f, pool[f][Math.floor(rnd() * pool[f].length)]]));
  const hit = new Set();
  for (let i = 0; i < 4000; i++) { const fv = sample(); const m = preds.map((p, j) => p(fv) ? j : -1).filter(j => j >= 0); const real = fn(fv); diffN++;
    if (m.length !== 1) { diffBad++; continue; } const leaf = t.leaves[m[0]]; hit.add(m[0]); if (real.meanErrorDollars !== leaf.meanErrorDollars || real.leafN !== leaf.leafN) diffBad++; }
  t.leaves.forEach((l, j) => { if (hit.has(j)) leafOk++; else { leafBad.push(t.state + ':' + l.line); } });
  const L = srcLines(t.file); for (const l of t.leaves) { const seg = L.slice(l.line - 1, l.line + 12).join(' '); V.lines['tree:' + t.state + ':' + l.line] = seg.includes(String(l.meanErrorDollars)) && seg.includes(String(l.leafN)); }
}
V.trees = { trees: R.trees.length, leaves: R.trees.reduce((a, t) => a + t.leaves.length, 0), leavesReachedAndMatchingRealFunction: leafOk, leavesNeverReached: leafBad, randomInputs: diffN, mismatchesOrNonUniquePaths: diffBad, leafLinesConfirmed: Object.entries(V.lines).filter(([k, v]) => k.startsWith('tree:') && v).length };
// ---------- 2) element rules: cited lines contain the code and probability; real functions are observed to emit them; nothing emitted is missing from the extraction
const byFn = {}; for (const e of R.elements) (byFn[e.fn] ||= []).push(e);
const pools = { bool: [true, false], num: [-30, -5, 0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 17, 19, 20, 60, 100, 1000, 20000, 80000, 150001, 250000, 300000, 500000, 1e6], str: ['magi', 'bbce', 'broad_based', 'expanded_categorical', 'other', 'MD', 'PA', 'US', 'DC'], nul: [null, undefined] };
const field = n => { const r = []; r.push(...pools.bool, ...pools.num, ...pools.num, ...pools.str, ...pools.nul); return r[Math.floor(rnd() * r.length)]; };
V.elements = {};
for (const fn of ['buildSnapElements', 'buildTanfElements', 'buildMedicaidElements', 'buildVitaElements']) {
  const rules = byFn[fn] || []; const FL = R.functions['featureEngineering.service.ts::' + fn]; const fsrc = fs.readFileSync('/tmp/qc/featureEngineering.service.ts', 'utf8').split('\n').slice(FL.line - 1, FL.endLine).join('\n'); const fm = [...new Set([...fsrc.matchAll(/fm\.(\w+)/g)].map(m => m[1]))]; const th = [...new Set([...fsrc.matchAll(/thresholds\.(\w+)/g)].map(m => m[1]))];
  const obs = new Map(); let ok = 0, thrown = 0; const real = F[fn];
  for (let i = 0; i < 60000; i++) { const f = Object.fromEntries(fm.map(k => [k, field()])); f.jurisdictionCode = ['MD', 'PA', 'US', 'DC'][Math.floor(rnd() * 4)]; const t = Object.fromEntries(th.map(k => [k, [0, 100000, 275000, 400000, 150000][Math.floor(rnd() * 5)]]));
    try { const out = real(f, t); ok++; for (const e of out) { const k = e.code + '|' + e.probability; obs.set(k, (obs.get(k) || 0) + 1); } } catch { thrown++; } }
  const extractedLiteral = new Set(rules.filter(r => /^-?\d*\.?\d+$/.test(r.probability)).map(r => r.code + '|' + Number(r.probability)));
  const extractedCodes = new Set(rules.map(r => r.code));
  const unexplained = [...obs.keys()].filter(k => { const [c, p] = k.split('|'); return !(extractedLiteral.has(c + '|' + Number(p))) && !rules.some(r => r.code === c && !/^-?\d*\.?\d+$/.test(r.probability)); });
  const notObserved = rules.filter(r => /^-?\d*\.?\d+$/.test(r.probability) && !obs.has(r.code + '|' + Number(r.probability))).map(r => r.code + '@' + r.line);
  const L = srcLines(rules[0]?.file || 'featureEngineering.service.ts'); let lineOk = 0; for (const r of rules) { const seg = L.slice(r.line - 1, r.endLine).join(' '); const good = seg.includes(`'${r.code}'`) && seg.includes(r.probability.split(' ')[0]); V.lines['el:' + r.line] = good; lineOk += good; }
  V.elements[fn] = { rules: rules.length, runsWithoutError: ok, runsThatThrew: thrown, distinctCodeProbabilityPairsObserved: obs.size, observedButNotInExtraction: unexplained, extractedLiteralRulesNeverObserved: notObserved, citedLinesConfirmed: lineOk };
}
// ---------- 3) formulas: run the real exported scoring functions against hand-computed expectations from the code
const f = F.computeSignalRiskScore; const cs = [
 [{ incomeChangesLast60Days: 0, householdInstabilityScore: 0, priorDenialsCount: 0, abawdMonthsUsed: 0, shelterToIncomeRatio: 0 }, 0],
 [{ incomeChangesLast60Days: 5, householdInstabilityScore: 1, priorDenialsCount: 5, abawdMonthsUsed: 3, shelterToIncomeRatio: 1 }, 100],
 [{ incomeChangesLast60Days: 2, householdInstabilityScore: 0.4, priorDenialsCount: 1, abawdMonthsUsed: 1, shelterToIncomeRatio: 0.5 }, 20 + 10 + 10 + 8 + 5],
 [{ incomeChangesLast60Days: 3, householdInstabilityScore: 0, priorDenialsCount: 0, abawdMonthsUsed: 2, shelterToIncomeRatio: 0 }, 30 + 15]];
V.formulas.computeSignalRiskScore = cs.map(([fv, want]) => ({ got: f(fv), want, ok: f(fv) === want }));
fs.writeFileSync('verified.json', JSON.stringify(V, null, 1));
const sumEl = Object.fromEntries(Object.entries(V.elements).map(([k, v]) => [k, `${v.rules} rules | lines ok ${v.citedLinesConfirmed} | pairs observed ${v.distinctCodeProbabilityPairsObserved} | observed-not-extracted ${JSON.stringify(v.observedButNotInExtraction)} | literal rules never observed ${JSON.stringify(v.extractedLiteralRulesNeverObserved)} | threw ${v.runsThatThrew}/60000`]));
console.log("TREES:", JSON.stringify(V.trees)); console.log("ELEMENTS:"); for (const [k, v] of Object.entries(sumEl)) console.log("  ", k, "->", v); console.log("FORMULA computeSignalRiskScore:", JSON.stringify(V.formulas.computeSignalRiskScore.map(x => x.ok)));
