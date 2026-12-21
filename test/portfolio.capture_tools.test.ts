// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests source-capture integrity and conservative semantic-review gates.
 * @module portfolio.capture_tools.test
 * @remarks
 * Data handled: temporary synthetic source bytes only.
 * Access: no network, credentials or databases; GitHub metadata is stubbed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

function python(body: string) {
  const output = execFileSync("python3", ["-I", "-c", body], {
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.match(output, /guard-tests: ok/);
}

test("Git checks bind the commit and reject corruption without changing evidence", () => {
  python(String.raw`
import hashlib, importlib.util, json, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("capture", Path.cwd() / "tools/dev/capture_repository_sources.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as directory:
    m.ROOT = Path(directory)
    m.CACHE = m.ROOT / "generated-artifacts/source-census"
    (m.CACHE / "github").mkdir(parents=True)
    blobs = m.CACHE / "git-blobs"
    blobs.mkdir()
    body = b"hello\n"
    blob_id = "ce013625030ba8dba906f756967f9e9ca394464a"
    (blobs / blob_id).write_bytes(body)
    tree_body = b"100644 source.txt\0" + bytes.fromhex(blob_id)
    root_id = hashlib.sha1(b"tree " + str(len(tree_body)).encode() + b"\0" + tree_body).hexdigest()
    revision = "1" * 40
    tree = {"sha": revision, "truncated": False, "tree": [
        {"path": "source.txt", "mode": "100644", "type": "blob", "sha": blob_id, "size": len(body)}
    ]}
    (m.CACHE / "github/synthetic-tree.json").write_text(json.dumps(tree))
    calls = []
    def commit_read(args, **kwargs):
        calls.append(args)
        return root_id + "\n"
    m.subprocess.check_output = commit_read
    source = {"repository": "Nash0984/synthetic", "revision": revision}
    m.capture_repository(source, True)
    def snapshot():
        return {str(p): (p.read_bytes(), p.stat().st_mtime_ns) for p in m.ROOT.rglob("*") if p.is_file()}
    before = snapshot()
    m.capture_repository(source, False)
    assert snapshot() == before
    assert len(calls) == 2 and all("/git/commits/" in c[2] for c in calls)
    for bad in ({**tree, "tree": []}, {**tree, "tree": tree["tree"] * 2}):
        try:
            m.verify_tree(bad, root_id)
        except ValueError:
            pass
        else:
            raise AssertionError("Omitted or duplicate tree entry passed")
    (blobs / blob_id).write_bytes(b"wrong\n")
    before = snapshot()
    try:
        m.capture_repository(source, False)
    except ValueError:
        pass
    else:
        raise AssertionError("Corrupt source blob passed")
    assert snapshot() == before
    assert not list(m.ROOT.rglob("*.incoming"))
print("guard-tests: ok")
`);
});

test("SQL proposal reuse binds unchanged logic to its source and retains review limits", () => {
  python(String.raw`
import importlib.util, json, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("reconcile", Path.cwd() / "tools/dev/reconcile_portfolio_captures.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as directory:
    m.ROOT = Path(directory)
    m.CACHE = m.ROOT / "generated-artifacts/source-census"
    m.OUTPUT = m.ROOT / "research/rules-mining"
    m.SQL_REVIEW = m.CACHE / "sql-review"
    base = m.OUTPUT / "portfolio-captures/neon/synthetic"
    base.mkdir(parents=True)
    register = m.ROOT / "research/rules-inventory/reviews.json"
    register.parent.mkdir(parents=True)
    register.write_text(json.dumps({"reviews": []}))
    source = {"connector": "Neon", "projectId": "synthetic", "branchId": "br-one", "database": "one"}
    obj = {"object_kind": "constraint", "schema_name": "public", "object_name": "amount",
           "definition": "CHECK (amount >= 0)", "observedAt": "first", "transactionSnapshot": "one"}
    (base / "first.json").write_text(json.dumps({"source": source, "objects": [obj]}))
    m.prepare_sql_reviews()
    old = m.SQL_REVIEW / m.load(m.SQL_REVIEW / "current.json")["run"]
    original = {"fileIndices": [0], "units": [
        {"index": 0, "category": "storage_integrity", "firstLine": 1, "lastLine": 1,
         "summary": "Requires a nonnegative amount, without establishing benefit eligibility.",
         "limitations": "Does not establish authority or semantic approval."}]}
    m.emit(old / "output-000.json", original, False)
    original_bytes = (old / "output-000.json").read_bytes()
    (base / "second.json").write_text(json.dumps({
        "source": source, "objects": [{**obj, "observedAt": "second", "transactionSnapshot": "two"}]}))
    m.prepare_sql_reviews()
    current = m.SQL_REVIEW / m.load(m.SQL_REVIEW / "current.json")["run"]
    reused = m.load(current / "output-000.json")
    assert len(reused["units"]) == 2
    assert all(x["run"] == old.name for x in reused["reusedProposals"])
    assert reused["completeSemanticInspectionAccepted"] is False
    assert register.read_text() == json.dumps({"reviews": []})
    assert (old / "output-000.json").read_bytes() == original_bytes
    # Verification must reject invented provenance and semantic-acceptance claims.
    good_output = (current / "output-000.json").read_bytes()
    before_register = register.read_bytes()
    for bad in (
        {**reused, "completeSemanticInspectionAccepted": True},
        {**reused, "reusedProposals": []},
        {**reused, "reusedProposals": [
            {**p, "outputSha256": "0" * 64} for p in reused["reusedProposals"]]},
        {**reused, "reusedProposals": [
            {**p, "sourceSha256": "0" * 64} for p in reused["reusedProposals"]]},
        {**reused, "reusedProposals": [
            {**p, "unit": 999} for p in reused["reusedProposals"]]},
    ):
        m.emit(current / "output-000.json", bad, False)
        try:
            m.verify_sql_reviews()
        except ValueError:
            pass
        else:
            raise AssertionError("Tampered reuse or semantic acceptance passed")
        assert register.read_bytes() == before_register
    (current / "output-000.json").write_bytes(good_output)
    m.verify_sql_reviews()
    audit_path = m.ROOT / "research/rules-inventory/sql-proposal-accounting.json"
    audit = m.load(audit_path)
    assert audit["completeSemanticInspectionAccepted"] is False
    assert sum(len(s["citations"]) for s in audit["sources"]) == 2
    assert all(
        r["evidence"]["sha256"] == m.sha256(audit_path.read_bytes())
        for r in m.load(register)["reviews"]
    )
    register.write_bytes(before_register)
    key = m.sql_proposal_key({"context": {"source": source}, "locator": "old"}, {"object": obj})
    for changed_source, changed_obj in [
        ({**source, "database": "another"}, obj),
        ({**source, "branchId": "br-another"}, obj),
        (source, {**obj, "definition": "CHECK (amount > 100)"}),
        (source, {**obj, "object_name": "other_amount"}),
    ]:
        assert m.sql_proposal_key(
            {"context": {"source": changed_source}, "locator": "new"},
            {"object": changed_obj}) != key
    (base / "changed.json").write_text(json.dumps({
        "source": source, "objects": [{**obj, "definition": "CHECK (amount > 100)"}]}))
    m.prepare_sql_reviews()
    changed = m.SQL_REVIEW / m.load(m.SQL_REVIEW / "current.json")["run"]
    assert not (changed / "output-000.json").exists()
    assert register.read_text() == json.dumps({"reviews": []})
    # A rejected source-relative citation must not be revived by reuse.
    target = m.SQL_REVIEW / ("f" * 64)
    m.emit(target / "manifest.json", {"batches": 1}, False)
    m.emit(target / "input-000.json", m.load(old / "input-000.json"), False)
    invalid = {**original, "units": [{**original["units"][0], "lastLine": 99}]}
    m.emit(old / "output-000.json", invalid, False)
    assert m.reuse_sql_proposals(old.name, target) == 0
    assert not (target / "output-000.json").exists()
print("guard-tests: ok")
`);
});

test("SQL proposal gates reject omissions and never certify complete semantic inspection", () => {
  python(String.raw`
import importlib.util, json, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("reconcile", Path.cwd() / "tools/dev/reconcile_portfolio_captures.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as directory:
    m.ROOT = Path(directory)
    m.CACHE = m.ROOT / "generated-artifacts/source-census"
    m.OUTPUT = m.ROOT / "research/rules-mining"
    m.SQL_REVIEW = m.CACHE / "sql-review"
    base = m.OUTPUT / "portfolio-captures/neon/synthetic"
    base.mkdir(parents=True)
    (base / "empty.json").write_text(json.dumps({"objects": [], "source": "synthetic"}))
    (base / "definitions.json").write_text(json.dumps({"source": "synthetic", "objects": [
        {"definition": "CHECK (synthetic_amount >= 0)"},
        {"definition": "CREATE FUNCTION synthetic() RETURNS boolean\nLANGUAGE sql\nAS $$ SELECT true $$"},
    ]}))
    register = m.ROOT / "research/rules-inventory/reviews.json"
    register.parent.mkdir(parents=True)
    register.write_text(json.dumps({"reviews": []}))
    m.prepare_sql_reviews()
    run = m.SQL_REVIEW / m.load(m.SQL_REVIEW / "current.json")["run"]
    manifest = m.load(run / "manifest.json")
    outputs = []
    for index in range(manifest["batches"]):
        source = m.load(run / f"input-{index:03}.json")
        output = {"fileIndices": [f["index"] for f in source["files"]], "units": [
            {"index": u["index"], "category": "needs_context", "firstLine": 1, "lastLine": 1,
             "summary": "Synthetic source declaration; remaining behavior needs review.",
             "limitations": "No policy correctness or complete semantic review is certified."}
            for u in source["units"]
        ]}
        path = run / f"output-{index:03}.json"
        path.write_text(json.dumps(output))
        outputs.append((path, output))
    extra = base / "omitted.json"
    extra.write_text(json.dumps({"objects": [{"definition": "SELECT true"}]}))
    before = register.read_bytes()
    try:
        m.verify_sql_reviews()
    except ValueError as error:
        assert "omitted" in str(error)
    else:
        raise AssertionError("Fresh source omitted from the prepared manifest passed")
    assert register.read_bytes() == before
    extra.unlink()
    target, valid = next((p, v) for p, v in outputs if v["units"])
    target.write_text(json.dumps({**valid, "units": valid["units"][:-1]}))
    try:
        m.verify_sql_reviews()
    except ValueError:
        pass
    else:
        raise AssertionError("Missing source unit passed")
    assert register.read_bytes() == before
    target.write_text(json.dumps(valid))
    m.verify_sql_reviews()
    result = m.load(register)
    assert len(result["reviews"]) == 2
    assert all(r["inspection"] == "content_read_partial" for r in result["reviews"])
    assert m.load(run / "verified.json")["completeSemanticInspectionAccepted"] is False
with tempfile.TemporaryDirectory() as directory:
    m.ROOT = Path(directory)
    m.CACHE = m.ROOT / "generated-artifacts/source-census"
    m.OUTPUT = m.ROOT / "research/rules-mining"
    m.OUTPUT.mkdir(parents=True)
    identity = {"projectId": "synthetic", "branchId": "br-synthetic", "database": "synthetic"}
    (m.OUTPUT / "neon-catalog.json").write_text(json.dumps({"entries": [identity]}))
    pages = m.CACHE / "neon/definitions/synthetic"
    pages.mkdir(parents=True)
    for index in range(2):
        row = {"kind": "constraint", "namespace": "public", "name": f"synthetic_{index}",
               "identity": str(index), "definition": "CHECK (true)", "source_object_count": 2,
               "observed_at": "synthetic observation", "transaction_snapshot": f"snapshot-{index}"}
        (pages / f"synthetic-{index}.json").write_text(json.dumps({
            "source": identity, "offset": index, "total": 2, "rows": [row]}))
    observed = m.reconcile_neon(False)[0]
    assert observed["observedSnapshots"] == 2
    assert observed["captureConsistency"] == "separate_statement_observations"
    assert observed["completeDatabaseInspection"] is False
print("guard-tests: ok")
`);
});
