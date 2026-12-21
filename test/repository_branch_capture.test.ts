// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies complete branch pagination and revision-bound source captures.
 * @module repository_branch_capture.test
 * @remarks
 * Data handled: fabricated public-rule bytes in temporary directories.
 * Access: no network, accounts or database; GitHub responses are test fixtures.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

test("branch capture preserves duplicate tips, checks every page and detects moved tips", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import gzip, hashlib, importlib.util, io, json, tarfile, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("capture", Path.cwd() / "tools/dev/capture_repository_sources.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
revision = "1" * 40
rows = [{"name": f"branch/{i:03}", "commit": {"sha": revision}} for i in range(101)]
rows[-1]["commit"]["sha"] = "2" * 40
calls = []
def pages(args, **kwargs):
    calls.append(args)
    page = int(args[2].rsplit("=", 1)[1])
    return json.dumps(rows[(page-1)*100:page*100])
m.subprocess.check_output = pages
branches = m.list_branches("Nash0984/fixture")
assert len(branches) == 101 and len(calls) == 2
assert all(c[:2] == ["gh", "api"] for c in calls)
for bad in (
    [{"name": "a", "commit": {"sha": revision}}] * 2,
    [{"name": "a", "commit": {"sha": "../escape"}}],
    {"message": "not a branch page"},
):
    m.subprocess.check_output = lambda *args, **kwargs: json.dumps(bad)
    try:
        m.list_branches("Nash0984/fixture")
    except ValueError:
        pass
    else:
        raise AssertionError("Invalid branch page passed")
try:
    m.list_branches("../outside")
except ValueError:
    pass
else:
    raise AssertionError("Invalid repository passed")
with tempfile.TemporaryDirectory() as directory:
    m.ROOT = Path(directory)
    m.CACHE = m.ROOT / "generated-artifacts/source-census"
    cache = m.CACHE / "git-blobs"
    cache.mkdir(parents=True)
    body = b"rule body\n"
    oid = hashlib.sha1(b"blob 10\0" + body).hexdigest()
    (cache / oid).write_bytes(body)
    tree_body = b"100644 rule.txt\0" + bytes.fromhex(oid)
    tree_id = hashlib.sha1(b"tree " + str(len(tree_body)).encode() + b"\0" + tree_body).hexdigest()
    tree = {"truncated": False, "tree": [
        {"path": "rule.txt", "mode": "100644", "type": "blob", "sha": oid, "size": len(body)}
    ]}
    tree_path = m.CACHE / f"fixture-branches/{revision}.json"
    tree_path.parent.mkdir()
    tree_path.write_text(json.dumps(tree))
    tree_path.with_name("2" * 40 + ".json").write_text(json.dumps(tree))
    m.subprocess.check_output = lambda *args, **kwargs: tree_id + "\n"
    m.list_branches = lambda repo: branches
    checked = []
    original_check = m.check_cached_blob
    def checked_blob(item, blobs):
        checked.append(item["sha"])
        return original_check(item, blobs)
    m.check_cached_blob = checked_blob
    report = m.capture_branches("Nash0984/fixture", True)
    assert report["complete"] is True
    assert report["uniqueBlobsCaptured"] == 1
    assert len(report["branches"]) == 101 and len(report["revisions"]) == 2
    assert checked == [oid]
    def snapshot():
        return {str(p): (p.read_bytes(), p.stat().st_mtime_ns) for p in m.ROOT.rglob("*") if p.is_file()}
    before = snapshot()
    m.capture_branches("Nash0984/fixture", False)
    assert snapshot() == before
    register = m.ROOT / "research/rules-mining/fixture-branch-capture.json"
    saved = register.read_bytes()
    count = [0]
    def moved(repo):
        count[0] += 1
        return branches if count[0] == 1 else [{"name": "main", "revision": "2" * 40}]
    m.list_branches = moved
    try:
        m.capture_branches("Nash0984/fixture", True)
    except ValueError as error:
        assert "changed during capture" in str(error)
    else:
        raise AssertionError("Moving branches passed")
    assert register.read_bytes() == saved
    m.list_branches = lambda repo: branches
    (cache / oid).unlink()
    try:
        m.capture_branches("Nash0984/fixture", False)
    except ValueError:
        pass
    else:
        raise AssertionError("Incomplete source capture passed")
    assert register.read_bytes() == saved
print("branch-capture: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /branch-capture: ok/);
});

test("durable rule-source export retains versions and deduplicates identical bodies", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import gzip, hashlib, importlib.util, io, json, tarfile, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("capture", Path.cwd() / "tools/dev/capture_repository_sources.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as directory:
    m.ROOT = Path(directory)
    m.CACHE = m.ROOT / "generated-artifacts/source-census"
    body = b"export const AXIOMS = [] as const;\n"
    workbook_body = b'{"sheet":"Rules (Z3 Axioms)","value":"candidate"}\n' * 2500
    git_blob = hashlib.sha1(b"blob " + str(len(body)).encode() + b"\0" + body).hexdigest()
    workbook_git_blob = hashlib.sha1(
        b"blob " + str(len(workbook_body)).encode() + b"\0" + workbook_body
    ).hexdigest()
    body_sha = hashlib.sha256(body).hexdigest()
    cache = m.CACHE / "git-blobs"
    cache.mkdir(parents=True)
    (cache / git_blob).write_bytes(body)
    (cache / workbook_git_blob).write_bytes(workbook_body)
    archive_bytes = io.BytesIO()
    with tarfile.open(fileobj=archive_bytes, mode="w:gz") as archive:
        member = tarfile.TarInfo("artifacts/jawn-iee/source/api/db/seeds/seedAxioms.ts")
        member.size = len(body)
        archive.addfile(member, io.BytesIO(body))
    archive_body = archive_bytes.getvalue()
    archive_git_blob = hashlib.sha1(
        b"blob " + str(len(archive_body)).encode() + b"\0" + archive_body
    ).hexdigest()
    (cache / archive_git_blob).write_bytes(archive_body)
    revisions = []
    for index, revision in enumerate(("1" * 40, "2" * 40)):
        manifest = {
            "repository": "Nash0984/jawnarch",
            "revision": revision,
            "filesExpected": 3,
            "filesCaptured": 3,
            "entries": [
                {
                    "path": "artifacts/jawn-iee/source/api/db/authority/rulesAsCodeSourceRegistry.ts",
                    "gitBlob": git_blob,
                    "sha256": body_sha,
                    "bytes": len(body),
                },
                {
                    "path": "governance/workbook/cells.jsonl",
                    "gitBlob": workbook_git_blob,
                    "sha256": hashlib.sha256(workbook_body).hexdigest(),
                    "bytes": len(workbook_body),
                },
                {
                    "path": "outputs/policy-content-capture-2026-10-19/rule-seed-migration-and-axiom-source-bundle.tar.gz",
                    "gitBlob": archive_git_blob,
                    "sha256": hashlib.sha256(archive_body).hexdigest(),
                    "bytes": len(archive_body),
                },
            ],
        }
        manifest_path = m.CACHE / f"manifest-{revision}.json"
        manifest_path.parent.mkdir(parents=True, exist_ok=True)
        raw = json.dumps(manifest).encode()
        manifest_path.write_bytes(raw)
        revisions.append({
            "revision": revision,
            "manifest": str(manifest_path.relative_to(m.ROOT)),
            "manifestSha256": hashlib.sha256(raw).hexdigest(),
        })
    branches = [
        {"name": "main", "revision": "1" * 40},
        {"name": "work", "revision": "2" * 40},
    ]
    (m.ROOT / "research/rules-mining").mkdir(parents=True)
    register = {
        "repository": "Nash0984/jawnarch",
        "complete": True,
        "observedAt": "2026-12-04T00:00:00Z",
        "branches": branches,
        "revisions": revisions,
    }
    (m.ROOT / "research/rules-mining/jawnarch-branch-capture.json").write_text(json.dumps(register))
    result = m.export_jawnarch_rule_sources()
    assert result["branchCount"] == 2
    assert result["revisionCount"] == 2
    assert result["occurrenceCount"] == 3
    assert result["branchTipOccurrenceCount"] == 4
    assert result["distinctPathBodyVersionCount"] == 2
    assert result["distinctBodyCount"] == 2
    assert result["embeddedMemberOccurrenceCount"] == 2
    assert result["embeddedArchives"][0]["selectedMemberCount"] == 1
    occurrence = next(
        row for row in result["occurrences"]
        if row.get("path") == "artifacts/jawn-iee/source/api/db/authority/rulesAsCodeSourceRegistry.ts"
    )
    assert occurrence["branches"] == ["main", "work"]
    assert occurrence["revisions"] == ["1" * 40, "2" * 40]
    exported = m.ROOT / "research/rules-mining/jawnarch-axioms" / occurrence["body"]
    assert exported.read_bytes() == body
    workbook = next(
        row for row in result["occurrences"]
        if row.get("path") == "governance/workbook/cells.jsonl"
    )
    assert workbook["bodyEncoding"] == "gzip"
    workbook_path = m.ROOT / "research/rules-mining/jawnarch-axioms" / workbook["body"]
    assert gzip.decompress(workbook_path.read_bytes()) == workbook_body
    register["complete"] = False
    (m.ROOT / "research/rules-mining/jawnarch-branch-capture.json").write_text(json.dumps(register))
    try:
        m.export_jawnarch_rule_sources()
    except ValueError as error:
        assert "complete" in str(error)
    else:
        raise AssertionError("Incomplete source capture passed")
print("rule-source-export: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /rule-source-export: ok/);
});

test("GitHub reads accept only one Git blob or tree named by a full object id", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import importlib.util, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("capture", Path.cwd() / "tools/dev/capture_repository_sources.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
sha = "a" * 40
calls = []
def run(args, **kwargs):
    calls.append(args)
m.subprocess.run = run
with tempfile.TemporaryDirectory() as directory:
    target = Path(directory) / "out.json"
    for good in (
        f"repos/Nash0984/fixture/git/blobs/{sha}",
        f"repos/Nash0984/fixture/git/trees/{sha}",
        f"repos/Nash0984/fixture/git/trees/{sha}?recursive=1",
    ):
        m.github(good, target)
    assert [c[3] for c in calls] == [
        f"repos/Nash0984/fixture/git/blobs/{sha}",
        f"repos/Nash0984/fixture/git/trees/{sha}",
        f"repos/Nash0984/fixture/git/trees/{sha}?recursive=1",
    ]
    calls.clear()
    for bad in (
        "",
        "-X",
        "--method=DELETE",
        f"repos/Nash0984/fixture/git/blobs/{'A' * 40}",
        f"repos/Nash0984/fixture/git/blobs/{'a' * 39}",
        f"repos/Nash0984/fixture/git/blobs/{sha}/../../../user",
        f"repos/Nash0984/fixture/git/trees/{sha}?recursive=1&x=1",
        f"repos/Nash0984/fixture/contents/{sha}",
        f"user/repos",
        f"repos/Nash0984/fixture/git/blobs/{sha}\n--hostname=evil",
    ):
        try:
            m.github(bad, target)
        except ValueError:
            pass
        else:
            raise AssertionError(f"Bad GitHub path passed: {bad!r}")
    assert calls == []
print("ok")
`,
    ],
    { cwd: process.cwd(), encoding: "utf8" },
  );
  assert.equal(output.trim(), "ok");
});
