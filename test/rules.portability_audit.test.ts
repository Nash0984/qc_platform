// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Verifies excluded-asset classifications and byte-exact archive checks.
 * @module rules.portability_audit.test
 * @remarks
 * Data handled: synthetic files only.
 * Access: developer-only test; no live databases or provider calls.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("portability audit protects private state and rejects incomplete or corrupt archives", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import hashlib, importlib.util, tempfile, zipfile
from pathlib import Path
spec=importlib.util.spec_from_file_location("audit", "tools/dev/audit_portable_assets.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
assert m.category("data/replit-owner/base/1")=="local_database_or_key_do_not_copy_live"
assert m.category("data/.devkey")=="local_database_or_key_do_not_copy_live"
assert m.category(".env.production")=="installed_dependency_or_private_tool_state"
assert m.category("secrets/private.pem")=="installed_dependency_or_private_tool_state"
assert m.category("portal/node_modules/a/index.js")=="installed_dependency_or_private_tool_state"
assert m.category("generated-artifacts/source-census/body.json")=="project_artifact_requires_preservation_assessment"
assert m.category("unknown/source.ts")=="unresolved_requires_content_review"
assert m.should_hash("generated-artifacts/portable-rules-corpus/source-bodies/synthetic.lock")
assert not m.should_hash("generated-artifacts/portable-rules-corpus.lock")
assert not m.should_hash("generated-artifacts/reports/repository-portability-audit.json")
assert not m.should_hash("data/replit-owner/base/1")
with tempfile.TemporaryDirectory() as temp:
 path=Path(temp)/"corpus.zip"
 body=b"synthetic source"
 row={"name":"source-bodies/a.ts","sha256":hashlib.sha256(body).hexdigest(),"bytes":len(body)}
 with zipfile.ZipFile(path,"w") as z:z.writestr(row["name"],body)
 assert m.verify_archive(path,[row])==1
 for bad in [dict(row,bytes=0),dict(row,sha256="0"*64),dict(row,name="missing"),None]:
  try:
   m.verify_archive(path,[row,row] if bad is None else [bad])
   raise AssertionError("invalid archive accepted")
  except ValueError:pass
print("ok")
`,
    ],
    { encoding: "utf8" },
  );
  assert.equal(output.trim(), "ok");
});
