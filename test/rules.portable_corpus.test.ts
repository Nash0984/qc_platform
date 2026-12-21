// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks product-neutral corpus identities and lossless body reconstruction.
 * @module rules.portable_corpus.test
 * @remarks
 * Data handled: synthetic rules, workbook segments and temporary local files only.
 * Access: no networks, databases, credentials or policy execution.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

test("holistic overview separates whole-corpus measures from scoped coverage and escapes source labels", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("corpus", Path.cwd()/"tools/dev/unify_rules_corpus.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
summary=dict(scope="All programs and jurisdictions", evidenceOccurrences=12345,
 distinctContentNodes=12000,sourceSnapshots=4,sourceBodyFiles=7,sharedDefinitions=8,
 byEvidenceKind={"canonical_candidate":2,"synthetic_kind":12343},workbooks=[],
 repositoryBodyAudit={"counts":{"pending":1}},unavailableSources=[])
inventory={"captured":{"records":[{"jurisdiction":"Tribe|A","program":"Tax\nCredit"},
 {"jurisdiction":None,"program":None}],"identitiesWithDifferentPayloads":1},
 "sources":[{"inspection":"content_read_partial"}]}
text=m.dataset_overview(summary,inventory,None)
assert "12,345" in text and "| synthetic_kind | 12343 |" in text
assert "Tribe\\|A" in text and "Tax Credit" in text and "[unrecorded]" in text
assert "subset contains 2 observations" in text
assert "not all source-body" in text and "Unique legal rules | Not established" in text
assert "content_read_partial" in text and "not a separate register" in text
assert text==m.dataset_overview(summary,inventory,None)
assert inventory["captured"]["records"][0]["program"]=="Tax\nCredit"
population={"totalJsonlRows":10,"counts":{},"typescript":{
 "objects":4,"distinctExactSourceBodies":3,"nonemptyLiteralSolverBodies":2,
 "distinctExactLiteralSolverBodies":1,"literalProgramLabels":{"Other":4},
 "literalJurisdictionLabels":{"XX":4}}}
text=m.dataset_overview(summary,inventory,population)
assert "| Other | 4 |" in text and "not a joint coverage matrix" in text
assert "string deduplication does not determine legal-rule identity" in text
print("holistic-overview: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /holistic-overview: ok/);
});

test("portable graph retains unknown programs, all fields, overlap and separate jurisdiction layers", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util, json, tempfile
from pathlib import Path
spec=importlib.util.spec_from_file_location("corpus", Path.cwd()/"tools/dev/unify_rules_corpus.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as tmp:
    ledger=m.Ledger(Path(tmp))
    body={"novelField":{"program":"not_in_any_list","jurisdiction":"synthetic-tribe",
          "parameter":{"units":"cents","value":7},"citation":"synthetic only"},
          "unrecognizedExpression":"DO NOT EXECUTE"}
    federal={"locator":"federal.json","sha256":"a"*64}
    local={"locator":"tribal.json","sha256":"b"*64}
    first=ledger.add("rule",federal,"/1",body)
    assert first==ledger.add("rule",federal,"/1",body)
    assert first!=ledger.add("rule",local,"/1",body)
    assert len(ledger.evidence_ids)==2 and len(ledger.content_ids)==1
    ledger.add("rule",local,"/2",{**body,"exception":True})
    ledger.finish([])
    nodes=[json.loads(r) for r in (Path(tmp)/"contents.jsonl").read_text().splitlines()]
    assert nodes[0]["value"]==body
    assert all(not json.loads(r)["runtimeActivation"] for r in (Path(tmp)/"evidence.jsonl").read_text().splitlines())
    assert m.term_key("field","PROGRAM")==m.term_key("field","program")
    assert m.term_key("program","city")!=m.term_key("jurisdiction","city")
    glossary=[json.loads(r) for r in (Path(tmp)/"glossary.jsonl").read_text().splitlines()]
    assert any("unrecognizedExpression" in v["labels"] for v in glossary)
    assert m.projection_hash({"generatedAt":"one","a":1})==m.projection_hash({"generatedAt":"two","portableCorpus":{},"a":1})
    assert m.projection_hash({"a":1})!=m.projection_hash({"a":2})
    try:m.safe_path(Path(tmp),"../outside")
    except ValueError:pass
    else:raise AssertionError("path traversal accepted")
print("portable-guards: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /portable-guards: ok/);
});

test("segmented source bodies are reconstructed exactly and incomplete sequences fail closed", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util, tempfile, json
from pathlib import Path
from types import SimpleNamespace
spec=importlib.util.spec_from_file_location("corpus",Path.cwd()/"tools/dev/unify_rules_corpus.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as tmp:
    m.ROOT=Path(tmp)
    path=Path(tmp)/"synthetic.xlsx";path.write_bytes(b"synthetic")
    rows=[
      {"row":1,"cells":{"A":"Exact path","B":"Representation","C":"Complete original YAML source","F":"segment"}},
      {"row":2,"cells":{"A":"any/program.yaml","B":"raw YAML","C":"value: 1\n","F":"1/2"}},
      {"row":3,"cells":{"A":"any/program.yaml","B":"raw YAML","C":"unknown: true\n","F":"2/2"}},
    ]
    sheet={"rows":rows,"name":"not_a_scope_filter","member":"xl/worksheets/s1.xml","state":"hidden","nonGridXml":[]}
    extractor=SimpleNamespace(sheets=lambda p:[sheet],values=lambda r:r["cells"])
    ledger=m.Ledger(Path(tmp)/"out")
    result=m.workbook_observations(ledger,path,m.sha(b"synthetic"),extractor)
    ledger.finish([])
    assert result["rows"]==2 and result["reconstructedBodies"]==1
    nodes=[json.loads(r) for r in (Path(tmp)/"out/contents.jsonl").read_text().splitlines()]
    assert any(n["value"].get("originalBody")=="value: 1\nunknown: true\n" for n in nodes)
    rows[2]["cells"]["A"]="different/program.yaml"
    bad=m.Ledger(Path(tmp)/"bad")
    try:m.workbook_observations(bad,path,m.sha(b"synthetic"),extractor)
    except ValueError:pass
    else:raise AssertionError("mismatched source segments accepted")
    finally:bad.finish([])
print("portable-segments: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /portable-segments: ok/);
});

test("repository bodies are content-inspected without filename filters and flagged credentials stay unexported", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util, tempfile, json, hashlib, gzip
from pathlib import Path
def load(name):
    spec=importlib.util.spec_from_file_location(name,Path.cwd()/("tools/dev/"+name+".py"))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
m=load("unify_rules_corpus");r=load("corpus_repository")
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);entries=[]
    bodies=[("no_extension",b'{"previousRegistry":{"unexpectedProgram":{"logic":"x > 0"}}}'),
            ("policy.sql",b"SELECT 1; -- synthetic policy source\n"),
            ("synthetic_auth.txt",("token = '"+ "ghp_"+"A"*24+"'").encode()),
            ("diagram.bin",b"\xff\x00"),
            ("existing.jsonl",b'{"a":null,"context":{"unknown":7}}\n{"b":false}\n'),
            ("historical.jsonl.gz",gzip.compress(b'{"a":null,"context":{"unknown":7}}\n{"b":false}\n'))]
    for name,raw in bodies:
        blob=hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()
        (root/blob).write_bytes(raw)
        entries.append({"path":name,"blob":blob,"gitBlob":blob,"sha256":m.sha(raw),"captureStatus":"complete"})
    manifest={"revision":"a"*40,"repository":"synthetic/any","entries":entries}
    (root/"manifest.json").write_text(json.dumps(manifest))
    def bind(locator):
        p=m.safe_path(root,locator);raw=p.read_bytes()
        return p,raw,{"locator":locator,"sha256":m.sha(raw),"bytes":len(raw)}
    ledger=m.Ledger(root/"out")
    audit=r.scan_saved_repositories(ledger,root,[{"manifest":"manifest.json","revision":"a"*40}],bind,m.safe_path,m.sha)
    ledger.finish([])
    assert audit["counts"]["uniqueJsonBlobs"]==1
    assert audit["counts"]["uniquePreservedTextBlobs"]==4
    assert audit["counts"]["uniqueWithheldBlobs"]==1
    assert audit["counts"]["uniqueBinaryBlobs"]==1
    assert audit["counts"]["uniqueCompressedDecodedBlobs"]==1
    assert audit["counts"]["compressedJsonlRecords"]==2
    assert audit["counts"]["existingNativeBodiesReused"]==1
    assert len(ledger.body_files)==5
    exported=b"".join((root/"out"/p).read_bytes() for p in ledger.body_files)
    assert ("ghp_"+"A"*24).encode() not in exported
    assert b"token = '__REDACTED__'" in exported
    assert bodies[0][1] in exported and bodies[1][1] in exported and bodies[3][1] in exported
    assert any("unexpectedProgram" in x["labels"] for x in ledger.fields.values())
print("repository-bodies: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /repository-bodies: ok/);
});

test("refresh inherits prior evidence and native bodies without duplicating unchanged observations", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util, tempfile, json, zipfile
from pathlib import Path
spec=importlib.util.spec_from_file_location("corpus",Path.cwd()/"tools/dev/unify_rules_corpus.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);old=m.Ledger(root/"old");source={"locator":"prior.json","sha256":"a"*64}
    key=old.add("rule",source,"/1",{"arbitraryField":"historic value"});old.finish([])
    raw=b"historic: true\n";body_name="source-bodies/"+m.sha(raw)+".yaml"
    (root/"old/source-bodies").mkdir()
    (root/"old"/body_name).write_bytes(raw)
    summary={"outputFiles":[{"name":body_name,"sha256":m.sha(raw),"bytes":len(raw),"mediaType":"application/yaml"}]};archive=root/"old.zip"
    with zipfile.ZipFile(archive,"w") as z:
        for name in ["contents.jsonl","evidence.jsonl","sources.jsonl","glossary.jsonl"]:
            z.write(root/"old"/name,name)
        z.write(root/"old"/body_name,body_name)
        z.writestr("manifest.json",json.dumps(summary))
    new=m.Ledger(root/"new");new.inherit(archive,summary)
    assert (root/"new"/body_name).read_bytes()==raw
    assert new.add("rule",source,"/1",{"arbitraryField":"historic value"})==key
    assert len(new.evidence_ids)==1
    new.add("rule",{"locator":"prior.json","sha256":"b"*64},"/1",{"arbitraryField":"new value"})
    assert len(new.evidence_ids)==2
    new.finish([])
    text=(root/"new/contents.jsonl").read_text()
    assert "historic value" in text and "new value" in text
print("history-retention: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /history-retention: ok/);
});

test("compressed sources preserve complete payloads and reject secrets, corruption, expansion overflow and TAR containers", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util, gzip, io, tarfile
from pathlib import Path
spec=importlib.util.spec_from_file_location("repo",Path.cwd()/"tools/dev/corpus_repository.py")
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
spec=importlib.util.spec_from_file_location("corpus",Path.cwd()/"tools/dev/unify_rules_corpus.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
raw=b'{"program":"synthetic","unknown":{"axiom":"x > 0","context":null}}\n'
decoded,metadata=r.decode_saved_body(gzip.compress(raw),r.PATTERNS)
assert decoded==raw and metadata["expandedBytes"]==len(raw)
assert metadata["expandedByteSha256"]!=metadata["compressedByteSha256"]
assert m.native_body_digest({**metadata,"originalByteSha256":metadata["compressedByteSha256"]})==m.sha(raw)
try:m.native_body_digest({**metadata,"originalByteSha256":"a"*64})
except ValueError:pass
else:raise AssertionError("conflicting compressed provenance accepted")
secret=("token = '"+ "ghp_"+"A"*24+"'").encode()
assert r.decode_saved_body(gzip.compress(secret),r.PATTERNS)[0] is None
assert r.decode_saved_body(gzip.compress(b"x"*100),[],limit=10)[1]["state"]=="expanded_size_limit_pending"
assert r.decode_saved_body(gzip.compress(raw)[:-4],[])[1]["state"]=="invalid_compressed_source_pending"
assert r.decode_saved_body(b"\x1f\x8bbad",[])[0] is None
stream=io.BytesIO()
with tarfile.open(fileobj=stream,mode="w") as archive:
    member=tarfile.TarInfo("synthetic.txt");member.size=1;archive.addfile(member,io.BytesIO(b"x"))
assert r.decode_saved_body(gzip.compress(stream.getvalue()),[])[1]["state"]=="archive_container_pending"
print("compressed-guards: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /compressed-guards: ok/);
});
