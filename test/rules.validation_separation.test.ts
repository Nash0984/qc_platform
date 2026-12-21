// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Separates corpus graph validation from checkout and delivery freshness.
 * @module rules.validation_separation.test
 * @remarks
 * Data handled: synthetic graph and temporary files only.
 * Access: offline; no live databases, credentials or external sources.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

test("stale inputs do not invalidate preserved evidence, while corruption and broken links still fail", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util, json, tempfile, zipfile, collections
from pathlib import Path
spec=importlib.util.spec_from_file_location("corpus",Path.cwd()/"tools/dev/unify_rules_corpus.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as tmp:
 root=Path(tmp); ledger=m.Ledger(root/"graph")
 ledger.add("rule",{"locator":"synthetic.json","sha256":"a"*64},"/rule",{"program":"synthetic","parameter":7})
 ledger.finish([])
 payloads={n:(root/"graph"/n).read_bytes() for n in ["contents.jsonl","sources.jsonl","evidence.jsonl"]}
 payloads["register-catalog.jsonl"]=b""
 payloads["DATASET-OVERVIEW.md"]=b"saved overview"
 summary={"archiveLocator":"generated-artifacts/master.zip","projectionLocator":"projection.json",
  "projectionSha256":m.projection_hash({"value":1}),
  "inputFiles":[{"locator":"input.txt","sha256":m.sha(b"original"),"bytes":8}],
  "outputFiles":[{"name":n,"sha256":m.sha(b),"bytes":len(b)} for n,b in payloads.items()],
  "distinctContentNodes":1,"sourceSnapshots":1,"evidenceOccurrences":1,
  "byEvidenceKind":{"rule":1},"registerConsolidation":{"sourceRegisterDocuments":0},
  "sourceFrontier":{"unmatchedDistinctProviderByteHashes":42}}
 index=root/m.INDEX;index.parent.mkdir(parents=True);index.write_text(json.dumps(summary))
 archive=root/summary["archiveLocator"];archive.parent.mkdir()
 def save():
  with zipfile.ZipFile(archive,"w") as z:
   for n,b in payloads.items():z.writestr(n,b)
   z.writestr("manifest.json",json.dumps(summary))
 save()
 # Missing local captures must not erase a usable, internally consistent snapshot.
 result=m.check(root)
 assert result["evidenceIntegrity"]=="passed"
 assert result["contentInspectionComplete"] is None
 assert result["snapshotFreshness"]=="not_checked"
 assert result["sourceFrontierAssessment"]["unmatchedProviderHashes"]==42
 assert result["sourceFrontierAssessment"]["uninspectedSourceCount"] is None
 assert result["sourceFrontierAssessment"]["additionalRuleCount"] is None
 freshness=m.snapshot_freshness(root,summary)
 assert freshness["status"]=="stale" and "input.txt" in freshness["missingLocators"]
 assert freshness["requiresContentReinspection"] is None
 (root/"projection.json").write_text('{"value":1}')
 (root/"input.txt").write_bytes(b"original")
 (index.parent/"README.md").write_bytes(b"saved overview")
 assert m.snapshot_freshness(root,summary)["status"]=="current"
 (root/"input.txt").write_bytes(b"edited")
 (index.parent/"README.md").write_text("new presentation")
 assert m.snapshot_freshness(root,summary)["status"]=="stale"
 assert m.check(root)["graphConsistency"]=="passed"
 # A damaged payload is still rejected, independent of freshness.
 original=payloads["contents.jsonl"];payloads["contents.jsonl"]=b"corrupt";save()
 try:m.check(root)
 except ValueError:pass
 else:raise AssertionError("corrupt evidence accepted")
 payloads["contents.jsonl"]=original
 # Updating checksums cannot legitimize an unresolved source reference.
 node=json.loads(payloads["evidence.jsonl"]);node["sourceId"]="missing"
 payloads["evidence.jsonl"]=(json.dumps(node)+"\n").encode()
 for row in summary["outputFiles"]:
  if row["name"]=="evidence.jsonl":
   row.update(sha256=m.sha(payloads["evidence.jsonl"]),bytes=len(payloads["evidence.jsonl"]))
 index.write_text(json.dumps(summary));save()
 try:m.check(root)
 except ValueError:pass
 else:raise AssertionError("broken evidence accepted")
print("separation: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /separation: ok/);
});
