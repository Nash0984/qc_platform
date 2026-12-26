// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that the reports stored in the container image say the same as the reports built from the source files on request.
 * @module source_reports.test
 * @remarks
 * Data handled: public policy source files and synthetic accounts in a fresh test database.
 * Access: none - test process only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import {
  fillSlots,
  inventoryExportStream,
  Slot,
  writeWithSlots,
} from "../server/rules/inventory_export.js";
import {
  JurisdictionTree,
  matchesDelivered,
  readJurisdictionFile,
} from "../server/rules/jurisdictions.js";
import {
  useSourceReports,
  writeSourceReports,
} from "../server/rules/source_reports.js";
import { loadRuleHashes, loadRuleRecords } from "../server/rules/store.js";
import { installedPayloadHash } from "../server/rules/inventory_installed.js";
import { createTestActor } from "./actor_fixture.js";
import { apiEnv } from "./support.js";

test("a stored report is filled in at the right bytes, wherever the file is cut", async () => {
  const value = (part: (name: string) => unknown) => ({
    first: part("a"),
    text: "é漢字",
    rows: [
      { on: part("b"), n: 1 },
      { on: part("a"), n: null },
    ],
    last: part("b"),
  });
  let stored = "";
  const slots = await writeWithSlots(
    value((name) => new Slot(name)),
    (text) => Promise.resolve((stored += text)),
  );
  const texts: Record<string, string> = { a: '"ü"', b: "[true]" };
  const bytes = Buffer.from(stored);
  for (const size of [1, 2, 7, bytes.length]) {
    const chunks: Buffer[] = [];
    for (let at = 0; at < bytes.length; at += size)
      chunks.push(bytes.subarray(at, at + size));
    const sent = await fillSlots(
      () => Readable.from(chunks),
      slots,
      (name) => texts[name],
    ).toArray();
    assert.equal(
      Buffer.concat(sent as Buffer[]).toString(),
      JSON.stringify(value((name) => JSON.parse(texts[name]) as unknown)),
      `cut every ${size} bytes`,
    );
  }
  let opened = false;
  const left = fillSlots(
    () => {
      opened = true;
      return Readable.from([bytes]);
    },
    slots,
    (name) => texts[name],
  );
  left.destroy();
  await finished(left, { error: false }).catch(() => undefined);
  assert.equal(opened, false, "a reader who left early opened no file");
  await assert.rejects(
    inventoryExportStream(value((name) => new Slot(name))).toArray(),
    /never filled in/,
  );
});

test("work done with the delivered jurisdictions holds only while they are unchanged", () => {
  const delivered = readJurisdictionFile();
  const county = {
    id: "XX-1",
    name: "Example County",
    type: "county",
    parents: ["US"],
  };
  const tree = (...rows: typeof delivered) => new JurisdictionTree(rows);
  assert.equal(matchesDelivered(tree(...delivered), ["DE", "ZZ"]), true);
  assert.equal(matchesDelivered(tree(...delivered, county), ["DE"]), true);
  assert.equal(
    matchesDelivered(tree(...delivered, county), ["XX-1"]),
    false,
    "a source record names the added county",
  );
  assert.equal(matchesDelivered(tree(), []), false);
  assert.equal(
    matchesDelivered(
      tree(
        ...delivered.map((j) => (j.id === "DE" ? { ...j, parents: [] } : j)),
      ),
      [],
    ),
    false,
    "a parent changed",
  );
});

test("stored source reports answer every route with the content a fresh build gives", async () => {
  const folder = await mkdtemp(join(tmpdir(), "qcp-source-reports-"));
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    await writeSourceReports(folder);
    assert.equal((await readdir(folder)).length, 4);
    const owner = await createTestActor(e, {
      name: "Report owner",
      roles: ["system_admin"],
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, owner.email);
    const jar = await owner.signIn();
    // The build time differs on each call and is not part of the comparison.
    const digestOf = async (url: string) => {
      const reply = await e.app.inject({
        method: "GET",
        url,
        headers: { cookie: jar.cookie! },
        payloadAsStream: true,
      });
      assert.equal(reply.statusCode, 200, url);
      const hash = createHash("sha256");
      let first = true;
      for await (const chunk of reply.stream()) {
        const bytes = chunk as Buffer;
        hash.update(
          first
            ? bytes
                .toString("latin1")
                .replace(/"generatedAt":"[^"]{24}"/, '"generatedAt":""')
            : bytes.toString("latin1"),
        );
        first = false;
      }
      return hash.digest("hex");
    };
    const both = async (url: string) => {
      useSourceReports(undefined);
      const fresh = await digestOf(url);
      useSourceReports(folder);
      assert.equal(await digestOf(url), fresh, url);
    };
    const importPackage = async (path: string) => {
      const preview = await e.call(jar, "GET", path);
      const done = await e.call(jar, "POST", `${path}/import`, {
        digest: (preview.json as { digest: string }).digest,
      });
      assert.equal(done.status, 200, JSON.stringify(done.json));
    };

    // A new deployment: no rules and no jurisdictions yet.
    await both("/api/rules/source-coverage");
    await both("/api/rules/inventory");
    await both("/api/captured-policy-package");

    // The delivered rules and the captured rules, imported from the stored files.
    await importPackage("/api/policy-package");
    await both("/api/rules/source-coverage");
    await both("/api/captured-policy-package");
    await both("/api/rules/inventory/tax-corrections");
    await both("/api/rules/captured-sources/axioms?limit=5");
    await importPackage("/api/captured-policy-package");
    await both("/api/rules/source-coverage");
    await both("/api/rules/inventory");
    await both("/api/rules/inventory/export");

    const records = await loadRuleRecords(e.db);
    const hashes = await loadRuleHashes(e.db);
    assert.ok(records.length > 50, "more rules than one read holds");
    assert.deepEqual(
      [...hashes.values()].sort(),
      records.map(installedPayloadHash).sort(),
    );

    const inventory = (
      (await e.call(jar, "GET", "/api/rules/inventory")) as {
        json: Record<
          "captured" | "supplemental",
          { records: { occurrenceId: string }[] }
        >;
      }
    ).json;
    const record = inventory.captured.records.at(-1)!.occurrenceId;
    const asset = inventory.supplemental.records.at(-1)!.occurrenceId;
    await both(`/api/rules/inventory/records/${record}`);
    await both(`/api/rules/inventory/assets/${asset}`);
    assert.equal(
      (
        await e.call(
          jar,
          "GET",
          `/api/rules/inventory/assets/${"0".repeat(64)}`,
        )
      ).status,
      404,
    );
  } finally {
    useSourceReports(undefined);
    await e.app.close();
    await rm(folder, { recursive: true, force: true });
  }
});
