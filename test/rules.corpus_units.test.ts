// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Checks broad static extraction, full-body provenance, cache reuse and fail-closed parsing.
 * @module rules.corpus_units.test
 * @remarks
 * Data handled: synthetic code/parameters and isolated temporary files only.
 * Access: local parsers and fixtures; no source execution or remote services.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  extractTypeScript,
  extractYaml,
  extractSql,
  extractBody,
} from "../tools/dev/extract_corpus_units.mjs";

test("extracts every supported TS/JS syntax family without executing source or filtering program names", () => {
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
  assert.equal(result.state, "complete_syntax_traversal_not_semantic_review");
  for (const syntax of [
    "module_dependency",
    "interface",
    "type_alias",
    "enum",
    "variable",
    "object_literal",
    "arrow_function",
    "function",
    "class",
    "constructor",
    "method",
    "getter",
    "setter",
  ]) {
    assert.ok(
      result.units.some((unit) => unit.syntax === syntax),
      syntax,
    );
  }
  const object = result.units.find((unit) => unit.syntax === "object_literal")!;
  assert.equal(object.literalProperties?.programCode, "UNFAMILIAR_TAX");
  assert.equal(
    Reflect.get(object.literalProperties, "__proto__"),
    "preserve as data",
  );
  for (const unit of result.units) {
    const bytes = Buffer.from(text).subarray(unit.startByte, unit.endByte);
    assert.equal(bytes.toString(), unit.sourceText);
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      unit.sourceTextSha256,
    );
  }
});

test("malformed source stays unresolved rather than silently accepting parser recovery", () => {
  const result = extractTypeScript("export const broken = { ;");
  assert.equal(result.state, "syntax_unresolved");
  assert.equal(result.units.length, 0);
  assert.ok(result.diagnostics?.length);
});

test("preserves complete YAML mapping/sequence bodies and refuses duplicate keys", () => {
  const text =
    'description: "préfixe"\nvalues:\n  2026-01-01: 123\nunknown:\n  - a\n  - b\n';
  const result = extractYaml(text);
  assert.equal(result.state, "complete_syntax_traversal_not_semantic_review");
  assert.ok(
    result.units.some((unit) => unit.sourceText?.includes("2026-01-01: 123")),
  );
  assert.ok(result.units.some((unit) => unit.syntax === "yaml_sequence"));
  for (const unit of result.units)
    assert.equal(
      Buffer.from(text).subarray(unit.startByte, unit.endByte).toString(),
      unit.sourceText,
    );
  assert.equal(extractYaml("a: 1\na: 2\n").state, "syntax_unresolved");
});

test("SQL segmentation respects nested comments, quoted identifiers and dollar bodies", () => {
  const text = `/* ; /* ; */ */ CREATE FUNCTION x() RETURNS text AS $f$ SELECT ';'; $f$ LANGUAGE SQL;
SELECT 'it''s; data', "semi;colon";`;
  const result = extractSql(text);
  assert.equal(
    result.state,
    "complete_lexical_segmentation_not_semantic_review",
  );
  assert.equal(result.units.length, 2);
  assert.equal(result.units.map((unit) => unit.sourceText).join(""), text);
  assert.equal(extractSql("SELECT 'missing").state, "unterminated_sql_pending");
  assert.equal(extractSql("SELECT 'a\\b';").state, "escape_mode_sql_pending");
  assert.equal(
    extractSql("COPY x FROM stdin;\na;b\n\\.").state,
    "copy_stream_sql_pending",
  );
});

test("unknown formats remain pending and JSON retains every field without a program allowlist", () => {
  const result = extractBody(
    '{"unfamiliar":{"nullable":null,"values":[1,2]}}',
    ".unknown",
  );
  assert.equal(result.state, "complete_json_parse_not_semantic_review");
  assert.deepEqual(result.units[0].value, {
    unfamiliar: { nullable: null, values: [1, 2] },
  });
  assert.equal(
    extractBody("arbitrary unrecognized syntax", ".unknown").state,
    "preserved_format_pending_structural_extraction",
  );
});

test("whole-body indexing links exact parents, reuses extraction caches and preserves Python byte anchors", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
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
    for name in ["extract_corpus_units.mjs","corpus_units.py","corpus_formats.py"]:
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
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /whole-body-units: ok/);
});

test("nested archive reading retains full member bodies without following paths or symlinks", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util,io,tarfile,zipfile,gzip
from pathlib import Path
spec=importlib.util.spec_from_file_location("formats",Path.cwd()/"tools/dev/corpus_formats.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
buffer=io.BytesIO()
with tarfile.open(fileobj=buffer,mode="w") as t:
    for name,body in [("new/program.ts",b"export const tax={year:2026};"),("../escape",b"no")]:
        item=tarfile.TarInfo(name);item.size=len(body);t.addfile(item,io.BytesIO(body))
    link=tarfile.TarInfo("linked");link.type=tarfile.SYMTYPE;link.linkname="/etc/passwd";t.addfile(link)
rows=list(m.archive_members(gzip.compress(buffer.getvalue())))
assert rows[0][0]["state"]=="complete_member_bytes"
assert rows[0][1]==b"export const tax={year:2026};"
assert rows[1][0]["originalPathUnsafeForExtraction"] and rows[1][1]==b"no"
assert rows[2][0]["state"]=="link_reference_captured_without_following" and rows[2][1]==b"/etc/passwd"
buffer=io.BytesIO()
with zipfile.ZipFile(buffer,"w") as z:z.writestr("tax/data.json",'{"all_fields":[1,2]}')
assert list(m.archive_members(buffer.getvalue()))[0][1]==b'{"all_fields":[1,2]}'
old=m.MEMBER_LIMIT;m.MEMBER_LIMIT=1
assert list(m.archive_members(buffer.getvalue()))[0][0]["state"]=="member_size_limit_pending"
m.MEMBER_LIMIT=old
print("archive-safety: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /archive-safety: ok/);
});

test("a credential-like archive entry does not suppress unrelated source bodies", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util,io,tarfile,gzip,tempfile
from pathlib import Path
def load(name):
    spec=importlib.util.spec_from_file_location(name,Path.cwd()/("tools/dev/"+name+".py"))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
core=load("unify_rules_corpus");formats=load("corpus_formats");decoder=load("corpus_repository")
policy=b'{"program":"EXAMPLE","jurisdiction":"EXAMPLE","logic":{"x":{"lte":7}},"unknown":{"keep":true}}'
credential=b"const token = '"+b"ghp_"+b"A"*24+b"';"
buffer=io.BytesIO()
with tarfile.open(fileobj=buffer,mode="w") as archive:
    for name,body in [("policy/data.json",policy),("fixture.ts",credential)]:
        entry=tarfile.TarInfo(name);entry.size=len(body);archive.addfile(entry,io.BytesIO(body))
raw=gzip.compress(buffer.getvalue())
assert decoder.decode_saved_body(raw,decoder.PATTERNS)[1]["state"]=="withheld_possible_credentials"
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);sourcefile=root/"bundle.tar.gz";sourcefile.write_bytes(raw)
    ledger=core.Ledger(root/"out")
    source={"locator":"bundle.tar.gz","sha256":core.sha(raw),
            "sourcePath":"bundle.tar.gz","state":"withheld_possible_credentials"}
    def bind(locator):return sourcefile,sourcefile.read_bytes(),source
    result=formats.expand_saved_archives(ledger,root,{"pendingBodies":[source]},bind,core.sha,decoder)
    assert result["counts"]["native_member_body_preserved"]==1
    assert result["counts"]["credential_redacted_member_body_preserved"]==1
    exported=[(ledger.directory/name).read_bytes() for name in ledger.body_files]
    assert policy in exported
    assert credential not in exported and b"ghp_"+b"A"*24 not in b"".join(exported)
    assert b"const token = '__REDACTED__';" in exported
    assert raw not in exported
    ledger.finish([])
print("archive-localized-redaction: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /archive-localized-redaction: ok/);
});

test("PDF page text stays source-bound, non-executable and separate from visual inspection", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util,json,tempfile
from pathlib import Path
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
m=load("corpus",Path.cwd()/"tools/dev/unify_rules_corpus.py")
f=load("formats",Path.cwd()/"tools/dev/corpus_formats.py")
stream=b"BT /F1 12 Tf 72 720 Td (Synthetic tax body) Tj ET"
objects=[b"<< /Type /Catalog /Pages 2 0 R >>",b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
 b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
 b"<< /Length "+str(len(stream)).encode()+b" >>\nstream\n"+stream+b"\nendstream",
 b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
raw=b"%PDF-1.4\n";offsets=[0]
for i,obj in enumerate(objects,1):
    offsets.append(len(raw));raw+=str(i).encode()+b" 0 obj\n"+obj+b"\nendobj\n"
xref=len(raw);raw+=b"xref\n0 6\n0000000000 65535 f \n"
for offset in offsets[1:]:raw+=f"{offset:010d} 00000 n \n".encode()
raw+=b"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+str(xref).encode()+b"\n%%EOF\n"
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);ledger=m.Ledger(root/"corpus")
    name="source-bodies/"+m.sha(raw)+".pdf"
    path=ledger.directory/name;path.parent.mkdir(parents=True);path.write_bytes(raw)
    ledger.body_files[name]={"name":name,"sha256":m.sha(raw),"bytes":len(raw)}
    result=f.capture_pdf_text(ledger,root,m.sha,[])
    assert result["counts"]["pageTextOccurrences"]==1
    first=set(ledger.evidence_ids)
    assert f.capture_pdf_text(ledger,root,m.sha,[])==result
    assert set(ledger.evidence_ids)==first
    import shutil,subprocess
    if shutil.which("tesseract"):
        ocr=load("ocr",Path.cwd()/"tools/dev/corpus_ocr.py")
        prefix=root/"rendered"
        subprocess.run(["pdftoppm","-r","150","-singlefile","-png",str(path),str(prefix)],
                       capture_output=True,check=True)
        image=prefix.with_suffix(".png");imageraw=image.read_bytes()
        imagename="source-bodies/"+m.sha(imageraw)+".png"
        (ledger.directory/imagename).write_bytes(imageraw)
        ledger.body_files[imagename]={"name":imagename,"sha256":m.sha(imageraw),
                                     "bytes":len(imageraw),"mediaType":"image/png"}
        ocr_result=ocr.capture_ocr(ledger,root,m.sha,[])
        assert ocr_result["counts"]["sourceImages"]==1
        assert ocr_result["counts"]["completed"]==1
        assert ocr_result["counts"]["noTextRecognized"]==0
        again=ocr.capture_ocr(ledger,root,m.sha,[])
        assert again["counts"]["cacheReused"]==1
    ledger.finish([])
    values=[json.loads(x)["value"] for x in (ledger.directory/"contents.jsonl").read_text().splitlines()]
    assert any("Synthetic tax body" in v.get("text","") for v in values)
    assert any(v.get("visualInspection")=="not_established" for v in values)
print("pdf-source-text: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /pdf-source-text: ok/);
});

test("complete native readers retain unknown text, binary bytes, tables, markup, TOML and active SMT forms", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util,hashlib,base64
from pathlib import Path
spec=importlib.util.spec_from_file_location("formats",Path.cwd()/"tools/dev/corpus_formats.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
sha=lambda b:hashlib.sha256(b).hexdigest()
cases=[
 (b"unknown source syntax", ".novel", "text_document"),
 (b"\xff\x00", ".bin", "binary_payload"),
 (b'a,a,b\n1,2,"x,y"\n',".csv","delimited_table_document"),
 (b"year=2026\nstart=2026-01-01\n", ".toml","toml_document"),
 (b'<rules xmlns="urn:test"><rule amount="7">yes</rule></rules>',".xml","xml_document"),
 (b'<h1>Policy</h1><p>Amount &amp; units</p>',".html","html_document"),
 (b'{"rule":1}\n{"other":2}\n',".jsonl","json_lines_document"),
 (b'; (commented assertion)\n(declare-const x Int)\n(assert (> x 0))\n',".smt2","smtlib_document")]
for raw,suffix,syntax in cases:
    result=m.read_data_body(raw,suffix,sha);unit=result["units"][0]
    assert unit["syntax"]==syntax
    assert unit["sourceTextSha256"]==sha(raw)
    assert unit["startByte"]==0 and unit["endByte"]==len(raw)
    if syntax=="binary_payload":assert base64.b64decode(unit["value"]["data"])==raw
    else:assert unit["sourceText"].encode()==raw
    if syntax=="delimited_table_document":assert unit["parsedStructure"]==[["a","a","b"],["1","2","x,y"]]
    if syntax=="smtlib_document":assert len(unit["parsedStructure"]["activeTopLevelForms"])==2
bad=m.read_data_body(b"<bad>unclosed",".xml",sha)
assert bad["state"]=="complete_text_capture_structural_diagnostics_retained"
assert bad["units"][0]["sourceText"]=="<bad>unclosed"
spec=importlib.util.spec_from_file_location("ocr",Path.cwd()/"tools/dev/corpus_ocr.py")
ocr=importlib.util.module_from_spec(spec);spec.loader.exec_module(ocr)
tsv="level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n5\t1\t1\t1\t1\t1\t0\t0\t10\t10\t95\tTax\n5\t1\t1\t1\t1\t2\t11\t0\t10\t10\t94\trule\n"
r=ocr.parse_tsv(tsv)
assert r["rawTsv"]==tsv and r["plainText"]=="Tax rule"
assert len(r["wordRecords"])==2 and r["wordRecords"][0]["conf"]=="95"
spec=importlib.util.spec_from_file_location("repo",Path.cwd()/"tools/dev/corpus_repository.py")
repo=importlib.util.module_from_spec(spec);spec.loader.exec_module(repo)
import json
raw=json.dumps({"token":"ghp_"+"A"*24,"eligibility":{"logic":"x > 0"}}).encode()
clean,spans=repo.redact_source_credentials(raw)
assert json.loads(clean)["eligibility"]["logic"]=="x > 0"
assert json.loads(clean)["token"]=="__REDACTED__" and spans
key=b"-----BEGIN PRIVATE KEY-----\n"+"A".encode()*64+b"\n-----END PRIVATE KEY-----\nrule=7" # test-only synthetic redaction fixture
clean,spans=repo.redact_source_credentials(key)
assert b"A"*64 not in clean and clean.endswith(b"rule=7")
print("complete-native-readers: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /complete-native-readers: ok/);
});
