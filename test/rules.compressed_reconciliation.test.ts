// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks deterministic source-population classification and non-executing syntax inspection.
 * @module rules.compressed_reconciliation.test
 * @remarks
 * Data handled: synthetic paths, rule fragments and search events only.
 * Access: no networks, databases, credentials or source-code execution.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  classifyRow,
  inspectObject,
} from "../tools/dev/reconcile_compressed_sources.mjs";

test("file observations are not counted as rules and extra policy fields are not discarded", () => {
  assert.equal(
    classifyRow({ path: "rules.json", kind: "file", bytes: 42 }),
    "path_metadata",
  );
  assert.equal(
    classifyRow({
      path: "rules.json",
      kind: "file",
      bytes: 42,
      logic: "income < limit",
    }),
    "other_record",
  );
  assert.equal(
    classifyRow({ path: "rules.json", kind: "file", bytes: -1 }),
    "other_record",
  );
});

test("search-log events and wrapped rule-table records remain separate populations", () => {
  assert.equal(
    classifyRow({ type: "match", data: { lines: { text: "policy excerpt" } } }),
    "search_log_event",
  );
  assert.equal(
    classifyRow({
      source: { table: "rules" },
      record: { rule_key: "synthetic", record: { logic: "x" } },
    }),
    "stored_rule_row",
  );
  assert.equal(
    classifyRow({ record: { rule_key: "synthetic", record: { logic: "x" } } }),
    "other_record",
  );
});

test("syntax inspection extracts actual object properties and literal values without running expressions", () => {
  const parsed = inspectObject(`{
    jurisdictionCode: 'US',
    programCode: 'SYNTHETIC',
    z3Logic: '(assert true)',
    dangerous: (() => { throw new Error('must never execute'); })()
  }`);
  assert.equal(parsed.state, "parsed_without_execution");
  assert.deepEqual(parsed.fields, [
    "jurisdictionCode",
    "programCode",
    "z3Logic",
    "dangerous",
  ]);
  assert.equal(parsed.literals.z3Logic, "(assert true)");
  assert.equal("dangerous" in parsed.literals, false);
});

test("invalid and non-object source fragments are recorded rather than promoted to rules", () => {
  assert.equal(inspectObject("{ z3Logic: ").state, "syntax_unresolved");
  assert.equal(inspectObject("someFunction()").state, "not_an_object_literal");
});

test("comments and quoted property-like text do not become code fields", () => {
  const parsed = inspectObject(
    '{ note: "z3Logic: fake", /* statutoryCitation: fake */ actual: 3 }',
  );
  assert.deepEqual(parsed.fields, ["note", "actual"]);
  assert.equal(parsed.fields.includes("z3Logic"), false);
});

test("native object and table units retain every field and exact parent provenance without execution", () => {
  assert.doesNotThrow(() =>
    execFileSync("python3", [
      "-I",
      "-c",
      String.raw`
import importlib.util, json, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("corpus", "tools/dev/unify_rules_corpus.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class Recorder:
    def __init__(self): self.rows = []
    def add(self, *args): self.rows.append(args)
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    out = root / "native"
    (out / "source-bodies").mkdir(parents=True)
    def dataset(value, **extra):
        raw = json.dumps(value).encode()
        name = "source-bodies/" + m.sha(raw) + ".json"
        (out / name).write_bytes(raw)
        return dict(nativeBody=name, sha256=m.sha(raw), bytes=len(raw),
                    originalCompressedSha256="b" * 64,
                    sourceAliases=["saved/source.gz"], **extra)
    ledger = Recorder()
    item = dict(path="original/rules.ts", sourceText="{logic: neverRun()}",
                extraUnknown=dict(units="cents", explanation="retained"))
    d = dataset(dict(objects=[item]), sourceObjectCandidates=1)
    assert m.index_compressed_units(ledger, root, out, d)["source_object_capture"] == 1
    assert ledger.rows[0][2] == "/objects/0"
    assert ledger.rows[0][3] == item
    assert ledger.rows[0][1]["sha256"] == d["sha256"]
    row = dict(source=dict(table="rules"), record=dict(status="captured", logic="original"))
    d = dataset([row], arrayRecords=1, tableRecordCounts=dict(rules=1))
    assert m.index_compressed_units(ledger, root, out, d)["source_table_row_capture"] == 1
    assert ledger.rows[-1][3] == row
    assert ledger.rows[-1][4]["runtimeActivation"] is False
    (out / d["nativeBody"]).write_text("changed")
    try:
        m.index_compressed_units(ledger, root, out, d)
        raise AssertionError("changed source accepted")
    except ValueError:
        pass
`,
    ]),
  );
});
