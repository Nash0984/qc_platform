// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Checks broad static extraction, full-body provenance, cache reuse and fail-closed parsing.
 * @module rules.corpus_units.test
 * @remarks
 * Data handled: synthetic code/parameters and isolated temporary files only.
 * Access: local parsers and fixtures; no source execution or remote services.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {
  extractTypeScript,
  extractYaml,
  extractSql,
  extractBody,
} from '../tools/dev/extract_corpus_units.mjs';

test('extracts every supported TS/JS syntax family without executing source or filtering program names', () => {
  const text = `
import {x} from 'unavailable-provider';
interface Filing { unknown: boolean }
type Benefit = Filing | null;
enum Phase { Intake, Filing }
const label = 'préfixe 🏛️';
const rule = {programCode:'UNFAMILIAR_TAX', jurisdictionCode:'synthetic-tribe',
  '__proto__': 'preserve as data', arbitraryParameter: 17,
  expression: () => { throw new Error('MUST NOT EXECUTE'); }};
export function determine(): boolean { return false; }
class Service { constructor() {} check() { return rule; } get value() {return 1;} set value(v) {} }
`;
  const result = extractTypeScript(text);
  assert.equal(result.state, 'complete_syntax_traversal_not_semantic_review');
  for (const syntax of [
    'module_dependency',
    'interface',
    'type_alias',
    'enum',
    'variable',
    'object_literal',
    'arrow_function',
    'function',
    'class',
    'constructor',
    'method',
    'getter',
    'setter',
  ]) {
    assert.ok(
      result.units.some(unit => unit.syntax === syntax),
      syntax,
    );
  }
  const object = result.units.find(unit => unit.syntax === 'object_literal')!;
  assert.equal(object.literalProperties?.programCode, 'UNFAMILIAR_TAX');
  assert.equal(Reflect.get(object.literalProperties!, '__proto__'), 'preserve as data');
  for (const unit of result.units) {
    const bytes = Buffer.from(text).subarray(unit.startByte, unit.endByte);
    assert.equal(bytes.toString(), unit.sourceText);
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      unit.sourceTextSha256,
    );
  }
});

test('malformed source stays unresolved rather than silently accepting parser recovery', () => {
  const result = extractTypeScript('export const broken = { ;');
  assert.equal(result.state, 'syntax_unresolved');
  assert.equal(result.units.length, 0);
  assert.ok(result.diagnostics?.length);
});

test('preserves complete YAML mapping/sequence bodies and refuses duplicate keys', () => {
  const text =
    'description: "préfixe"\nvalues:\n  2026-01-01: 123\nunknown:\n  - a\n  - b\n';
  const result = extractYaml(text);
  assert.equal(result.state, 'complete_syntax_traversal_not_semantic_review');
  assert.ok(
    result.units.some(unit => unit.sourceText?.includes('2026-01-01: 123')),
  );
  assert.ok(result.units.some(unit => unit.syntax === 'yaml_sequence'));
  for (const unit of result.units)
    assert.equal(
      Buffer.from(text).subarray(unit.startByte, unit.endByte).toString(),
      unit.sourceText,
    );
  assert.equal(extractYaml('a: 1\na: 2\n').state, 'syntax_unresolved');
});

test('SQL segmentation respects nested comments, quoted identifiers and dollar bodies', () => {
  const text = `/* ; /* ; */ */ CREATE FUNCTION x() RETURNS text AS $f$ SELECT ';'; $f$ LANGUAGE SQL;
SELECT 'it''s; data', "semi;colon";`;
  const result = extractSql(text);
  assert.equal(
    result.state,
    'complete_lexical_segmentation_not_semantic_review',
  );
  assert.equal(result.units.length, 2);
  assert.equal(result.units.map(unit => unit.sourceText).join(''), text);
  assert.equal(extractSql("SELECT 'missing").state, 'unterminated_sql_pending');
  assert.equal(extractSql("SELECT 'a\\b';").state, 'escape_mode_sql_pending');
  assert.equal(
    extractSql('COPY x FROM stdin;\na;b\n\\.').state,
    'copy_stream_sql_pending',
  );
});

test('unknown formats remain pending and JSON retains every field without a program allowlist', () => {
  const result = extractBody(
    '{"unfamiliar":{"nullable":null,"values":[1,2]}}',
    '.unknown',
  );
  assert.equal(result.state, 'complete_json_parse_not_semantic_review');
  assert.deepEqual(result.units[0].value, {
    unfamiliar: {nullable: null, values: [1, 2]},
  });
  assert.equal(
    extractBody('arbitrary unrecognized syntax', '.unknown').state,
    'preserved_format_pending_structural_extraction',
  );
});

test('whole-body indexing links exact parents, reuses extraction caches and preserves Python byte anchors', () => {
  const output = execFileSync(
    'python3',
    [
      '-I',
      '-c',
      String.raw`
import importlib.util,json,tempfile
from pathlib import Path
workspace=Path.cwd()
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
m=load("corpus",workspace/"tools/dev/unify_rules_corpus.py")
u=load("units",workspace/"tools/dev/corpus_units.py")
raw="const prefix='é'; const rule={programCode:'synthetic-tax',jurisdictionCode:'XX',value:7};\n".encode()
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    tools=root/"tools/dev";tools.mkdir(parents=True)
    for name in ["extract_corpus_units.mjs","corpus_units.py"]:
        (tools/name).symlink_to(workspace/"tools/dev"/name)
    def bind(locator):
        p=root/locator;data=p.read_bytes()
        return p,data,{"locator":locator,"sha256":m.sha(data)}
    ids=[]
    for iteration in range(2):
        ledger=m.Ledger(root/("out"+str(iteration)))
        name="source-bodies/"+m.sha(raw)+".ts"
        p=ledger.directory/name;p.parent.mkdir(parents=True);p.write_bytes(raw)
        ledger.body_files[name]={"name":name,"sha256":m.sha(raw),"bytes":len(raw)}
        parent=ledger.add("repository_source_body",{"locator":"original.ts","sha256":m.sha(raw)},
            "source.ts",{"bodyFile":name,"originalByteSha256":m.sha(raw)})
        result=u.index_units(ledger,root,None,bind,m.sha)
        assert result["bodyFilesAccounted"]==1 and result["unitOccurrences"]>0
        assert result["unchangedBodyCachesReused"]==iteration
        ledger.finish([])
        evidence=[json.loads(x) for x in (ledger.directory/"evidence.jsonl").read_text().splitlines()]
        units=[x for x in evidence if x["kind"]=="reusable_source_unit"]
        assert all(x["originalMetadata"]["parentEvidence"][0]["evidenceId"]==parent for x in units)
        assert all(x["runtimeActivation"] is False for x in units)
        ids.append([x["id"] for x in units])
    assert ids[0]==ids[1]
py="label='é'\ndef calculate(value):\n    return value + 1\n".encode()
result=u.python_units(py)
assert result["state"]=="complete_python_syntax_traversal_not_semantic_review"
for unit in result["units"]:
    assert py[unit["startByte"]:unit["endByte"]].decode()==unit["sourceText"]
print("whole-body-units: ok")
`,
    ],
    {encoding: 'utf8', timeout: 30_000},
  );
  assert.match(output, /whole-body-units: ok/);
});
