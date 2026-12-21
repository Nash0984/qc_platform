// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Verifies bounded SQL/workbook review provenance, changed-body rejection and byte-exact master delivery.
 * @module rules.sql_capture_review.test
 * @remarks
 * Data handled: saved source captures and synthetic review fixtures.
 * Access: developer test; no SQL execution, credentials or external provider calls.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("bounded SQL reads cannot drift onto changed bodies or become policy approval", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util,tempfile,json,hashlib
from pathlib import Path
spec=importlib.util.spec_from_file_location("review",Path.cwd()/"tools/dev/review_sql_capture.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as directory:
 root=Path(directory)
 text="CHECK (gross_income < threshold)"
 sha=hashlib.sha256(text.encode()).hexdigest()
 raw=json.dumps({"definitions":[{"definition":text,"definitionSha256":sha,"key":"qcp:sql-definition:"+sha}]}).encode()
 (root/Path(m.REGISTER).parent).mkdir(parents=True);(root/m.REGISTER).write_bytes(raw)
 (root/Path(m.LEDGER).parent).mkdir(parents=True);(root/m.LEDGER).write_text(json.dumps({"definitions":[]}))
 try:m.build_reviews(root);raise AssertionError("changed population accepted")
 except ValueError:pass
 m.REGISTER_SHA256=hashlib.sha256(raw).hexdigest()
 result=m.build_reviews(root);review=result["definitions"][0]
 assert review["policyAuthorityVerified"] is False
 assert result["completeSourceFilesInspected"] is False
 assert result["boundedPopulationReview"]["runtimeActivation"] is False
 assert review["evidence"]["definitionSha256"]==sha
 assert review["evidence"]["lastLine"]==1
 assert "false" in review["summary"] and "null" in review["summary"]
 (root/m.LEDGER).write_text(json.dumps(result))
 assert len(m.build_reviews(root)["definitions"])==1
 assert m.describe("8")[0]=="needs_context"
 try:m.describe("CREATE OR REPLACE FUNCTION unknown.new_body(");raise AssertionError("unread function accepted")
 except KeyError:pass
print("bounded source reads verified")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /bounded source reads verified/);
});

test("archive aliases require every member to match captured source bytes", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util,io,zipfile,hashlib
from pathlib import Path
spec=importlib.util.spec_from_file_location("alias",Path.cwd()/"tools/dev/corpus_archive_alias.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
body=b'const policy = { program: "EXAMPLE", logic: true };'
blob=hashlib.sha1(b"blob "+str(len(body)).encode()+b"\0"+body).hexdigest()
tree={"sha":"captured-revision","truncated":False,"tree":[{"type":"blob","path":"policy.ts","sha":blob}]}
buffer=io.BytesIO()
with zipfile.ZipFile(buffer,"w") as z:z.writestr("source/policy.ts",body)
result=m.verify_git_archive(buffer.getvalue(),tree)
assert result["counts"]["matchedCapturedGitBlob"]==1
assert result["members"][0]["sha256"]==hashlib.sha256(body).hexdigest()
assert result["runtimeActivation"] is False and result["ruleCount"] is None
for changed in [{**tree,"truncated":True},{**tree,"tree":[{"type":"blob","path":"policy.ts","sha":"0"*40}]}]:
 try:m.verify_git_archive(buffer.getvalue(),changed);raise AssertionError("unproven alias accepted")
 except ValueError:pass
missing={**tree,"tree":tree["tree"]+[{"type":"blob","path":"missing.ts","sha":blob}]}
try:m.verify_git_archive(buffer.getvalue(),missing);raise AssertionError("incomplete source alias accepted")
except ValueError:pass
for names in [("one/policy.ts","two/policy.ts"),("one/policy.ts","two/other.ts")]:
 mixed=io.BytesIO()
 with zipfile.ZipFile(mixed,"w") as z:
  for name in names:z.writestr(name,body)
 try:m.verify_git_archive(mixed.getvalue(),tree);raise AssertionError("mixed roots accepted")
 except ValueError:pass
special=io.BytesIO()
with zipfile.ZipFile(special,"w") as z:
 info=zipfile.ZipInfo("source/policy.ts");info.external_attr=(0o120777<<16);z.writestr(info,body)
try:m.verify_git_archive(special.getvalue(),tree);raise AssertionError("special file alias accepted")
except ValueError:pass
print("complete member equivalence verified")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /complete member equivalence verified/);
});

test("record review evidence and dependency reads retain unknowns without executing logic", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("review",Path.cwd()/"tools/dev/reconcile_workbook_reviews.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
record={"payload":{"a/b":{"~key":[{"cents":200000}]}}}
assert m.resolve_pointer(record,"/payload/a~1b/~0key/0/cents")==200000
try:m.resolve_pointer(record,"/payload/missing");raise AssertionError("invalid evidence accepted")
except KeyError:pass
p={"hasLogic":"Implies(gross <= threshold, eligible)","appliesTo":["gross"],"determines":["eligible"]}
r=m.logic_dependencies(p)
assert r["identifiersNotListedInRecordInterface"]==["threshold"]
assert r["calledSymbols"]==["Implies"]
assert m.logic_dependencies({**p,"hasLogic":"not valid syntax !?"})["state"]=="complete_text_retained_syntax_not_python"
assert m.value_hash({"a":1,"b":2})==m.value_hash({"b":2,"a":1})
print("source-relative record evidence verified")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /source-relative record evidence verified/);
});

test("container bytes cannot hide behind renamed files or nested archives", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util,io,zipfile,gzip,lzma
from pathlib import Path
def load(name):
 s=importlib.util.spec_from_file_location(name,Path.cwd()/("tools/dev/"+name+".py"))
 m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
d=load("corpus_repository");f=load("corpus_formats")
secret=b"const token = '"+b"ghp_"+b"A"*24+b"';"
inner=io.BytesIO()
with zipfile.ZipFile(inner,"w") as z:z.writestr("rule.ts",secret)
outer=io.BytesIO()
with zipfile.ZipFile(outer,"w") as z:z.writestr("renamed-policy.data",inner.getvalue())
assert d.container_kind(inner.getvalue())=="zip"
assert d.decode_saved_body(inner.getvalue(),d.PATTERNS)[0] is None
assert f.scan_container(outer.getvalue(),d)["rawExportPermitted"] is False
assert f.scan_container(gzip.compress(inner.getvalue()),d)["rawExportPermitted"] is False
safe=io.BytesIO()
with zipfile.ZipFile(safe,"w") as z:z.writestr("policy.json",b'{"threshold":2000}')
assert f.scan_container(safe.getvalue(),d)["rawExportPermitted"] is True
assert f.scan_container(lzma.compress(b"safe source text"),d)["rawExportPermitted"] is True
assert f.scan_container(b"7z\xbc\xaf\x27\x1c"+"opaque".encode(),d)["rawExportPermitted"] is False
print("recursive signature gate verified")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /recursive signature gate verified/);
});
