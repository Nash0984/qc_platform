// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the rules API: session requirement, rule listing with health and versions, the Applies to words the Rules and sources page shows for each row, evaluation with a trace, input validation, the utility-standard check, and the case utility comparison.
 * @module rules.api.test
 * @remarks
 * Data handled: synthetic test data only (invented utility facts).
 * Access: enforced by the API under test; needs a full session.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {currentJurisdictions} from '../server/rules/index.js';
import {readFileSync} from 'node:fs';

interface CoverageApiResponse {
  asOf: string;
  programCount: number;
  jurisdictionCount: number;
  limitations: {completenessCertified: boolean};
  programs: {program: string}[];
  rows: {
    program: string;
    jurisdiction: string;
    status: string;
    directRules: number;
    inheritedRules: number;
  }[];
  islandAreas: {
    source: string;
    baselineCount: number;
    missing: {code: string; name: string}[];
  };
}

test('rules API: needs a full session; lists rules with health; shows versions; evaluates with a trace', async () => {
  const e = await apiEnv();
  assert.equal((await e.call({}, 'GET', '/api/rules')).status, 401);
  assert.equal((await e.call({}, 'GET', '/api/rules/inventory')).status, 401);
  assert.equal(
    (await e.call({}, 'GET', '/api/rules/inventory/export')).status,
    401,
  );
  assert.equal(
    (await e.call({}, 'GET', `/api/rules/inventory/assets/${'0'.repeat(64)}`))
      .status,
    401,
  );
  assert.equal(
    (await e.call({}, 'GET', `/api/rules/inventory/records/${'0'.repeat(64)}`))
      .status,
    401,
  );
  const jar = await e.signin('reviewer1@demo.example');

  const list = await e.call(jar, 'GET', '/api/rules');
  assert.equal(list.status, 200);
  assert.ok(list.json.rows.length >= 50);
  assert.equal(list.json.health.total, list.json.rows.length);
  assert.equal((await e.call(jar, 'GET', '/api/rules/inventory')).status, 403);
  assert.equal(
    (await e.call(jar, 'GET', '/api/rules/inventory/export')).status,
    403,
  );
  assert.equal(
    (await e.call(jar, 'GET', `/api/rules/inventory/assets/${'0'.repeat(64)}`))
      .status,
    403,
  );
  assert.equal(
    (await e.call(jar, 'GET', `/api/rules/inventory/records/${'0'.repeat(64)}`))
      .status,
    403,
  );
  const inventoryJar = await e.signin('director@demo.example');
  const inventory = await e.call(inventoryJar, 'GET', '/api/rules/inventory');
  assert.equal(inventory.status, 200);
  assert.equal(inventory.json.schemaVersion, 2);
  const parameterAsset = inventory.json.supplemental.records.find(
    (item: {kind: string}) => item.kind === 'parameter_value',
  );
  assert.ok(parameterAsset);
  const parameterDetail = await e.call(
    inventoryJar,
    'GET',
    `/api/rules/inventory/assets/${parameterAsset.occurrenceId}`,
  );
  assert.equal(parameterDetail.status, 200);
  assert.equal(
    parameterDetail.json.asset.occurrenceId,
    parameterAsset.occurrenceId,
  );
  assert.equal(parameterDetail.json.asset.authorityVerified, false);
  assert.equal(parameterDetail.json.asset.installed, false);
  assert.ok(
    parameterDetail.json.fieldDefinitions.some(
      (entry: {term: string; definition: string}) =>
        entry.term === 'value_cents' && entry.definition.includes('cents'),
    ),
  );
  const parameterDefinition =
    parameterDetail.json.sourceRecord.sourceRecord.payload[parameterAsset.name];
  assert.equal(typeof parameterDefinition.description, 'string');
  assert.ok(
    parameterDefinition.values.some(
      (value: unknown) =>
        JSON.stringify(value) ===
        JSON.stringify(parameterDetail.json.asset.capturedValue),
    ),
  );
  assert.equal(
    (
      await e.call(
        inventoryJar,
        'GET',
        `/api/rules/inventory/assets/${'0'.repeat(64)}`,
      )
    ).status,
    404,
  );
  assert.equal(inventory.json.installed.totalRecords, list.json.health.total);
  assert.ok(inventory.json.scope.includes('tax preparation and filing'));
  assert.ok(inventory.json.sources.length > 0);
  const capturedRule = inventory.json.captured.records.find(
    (record: {id: string}) => record.id === 'fr_al_snap_gross_income_130fpl',
  );
  assert.ok(capturedRule, 'the source register contains the Alabama SNAP rule');
  assert.ok(Array.isArray(inventory.json.glossary));
  const inventoryTerms = new Map(
    inventory.json.glossary.map((term: {key: string; definition: string}) => [
      term.key,
      term.definition,
    ]),
  );
  for (const record of inventory.json.captured.records) {
    for (const termKey of Object.values(record.termKeys) as (string | null)[]) {
      if (termKey) assert.ok(inventoryTerms.get(termKey));
    }
  }
  for (const [domain, value] of [
    ['program', capturedRule.program],
    ['jurisdiction', capturedRule.jurisdiction],
    ['kind', capturedRule.kind],
    ['status', capturedRule.status],
    ['representation', capturedRule.representation],
  ]) {
    const termKey = capturedRule.termKeys[domain];
    const entry = inventory.json.glossary.find(
      (term: {key: string}) => term.key === termKey,
    );
    assert.ok(termKey.startsWith('qcp:rules:'), `${domain} has a common key`);
    assert.ok(entry?.definition, `${domain} has a plain-language definition`);
    assert.ok(entry.aliases.includes(value));
  }
  assert.equal(
    'sourceDetails' in inventory.json.captured,
    false,
    'the summary remains compact and fetches complete source records on demand',
  );
  const sourceDetail = await e.call(
    inventoryJar,
    'GET',
    `/api/rules/inventory/records/${capturedRule.occurrenceId}`,
  );
  assert.equal(sourceDetail.status, 200);
  assert.equal(sourceDetail.json.occurrenceId, capturedRule.occurrenceId);
  assert.equal(
    sourceDetail.json.sourceRecord.statutoryCitation,
    'Ala. Code § 38-8-1; 7 CFR 273.10(e)(1)(i)',
  );
  assert.ok(sourceDetail.json.sourceRecord.z3Logic);
  assert.ok(sourceDetail.json.sourceRecord.payload);
  assert.ok(sourceDetail.json.citationFields.length > 0);
  const citationTerm = inventory.json.glossary.find(
    (term: {key: string}) =>
      term.key === sourceDetail.json.citationFields[0].termKey,
  );
  assert.ok(citationTerm?.definition);
  assert.ok(sourceDetail.json.logicFields.length > 0);
  assert.ok(sourceDetail.json.sourceDocumentMetadata);
  assert.equal(inventory.json.sourceRecords, undefined);
  assert.ok(
    inventory.json.supplemental.records.every(
      (record: {capturedValue?: unknown}) => record.capturedValue === undefined,
    ),
  );
  const exported = await e.call(
    inventoryJar,
    'GET',
    '/api/rules/inventory/export',
  );
  assert.equal(exported.status, 200);
  assert.equal(
    exported.json.sourceRecords.length,
    exported.json.captured.totalOccurrences,
  );
  const exportedRule = exported.json.sourceRecords.find(
    (record: {occurrenceId: string}) =>
      record.occurrenceId === capturedRule.occurrenceId,
  );
  assert.deepEqual(exportedRule.sourceRecord, sourceDetail.json.sourceRecord);
  assert.deepEqual(exportedRule.logicFields, sourceDetail.json.logicFields);
  assert.ok(
    exported.json.supplemental.records.every(
      (record: {capturedValue?: unknown}) => record.capturedValue !== undefined,
    ),
  );
  assert.ok(exported.json.supplemental.sourceRecords.length > 0);
  assert.ok(
    exported.json.supplemental.sourceRecords.some(
      (item: {sourceRecord: {payload?: unknown}}) =>
        JSON.stringify(item.sourceRecord.payload) ===
        JSON.stringify(parameterDetail.json.sourceRecord.sourceRecord.payload),
    ),
  );
  assert.equal(exported.json.sqlReconciliation.evidenceFreshness, 'current');
  assert.equal(
    exported.json.sqlReconciliation.completeSemanticInspectionAccepted,
    false,
  );
  assert.equal(
    exported.json.sqlDefinitionGroups.length,
    exported.json.sqlReconciliation.counts.distinctDefinitionTexts,
  );
  assert.equal(
    exported.json.sqlDefinitionGroups.reduce(
      (n: number, group: {occurrences: unknown[]}) =>
        n + group.occurrences.length,
      0,
    ),
    exported.json.sqlReconciliation.counts.definitionOccurrences,
  );
  assert.equal(exported.json.sqlReconciliation.downloadableRegister, undefined);
  assert.equal(
    exported.json.sqlDefinitionGroups.filter(
      (group: {technicalReview: unknown}) => group.technicalReview !== null,
    ).length,
    (
      JSON.parse(
        readFileSync(
          'research/rules-inventory/sql-content-reviews.json',
          'utf8',
        ),
      ) as {definitions: unknown[]}
    ).definitions.length,
  );
  const historicalGuard = exported.json.sqlDefinitionGroups.find(
    (group: {definition: string}) =>
      group.definition ===
      'CHECK (decided_by IS NULL OR decided_by <> user_id)',
  );
  assert.equal(historicalGuard.technicalReview.category, 'access_control');
  assert.match(
    historicalGuard.technicalReview.limitations,
    /software-owner exception/,
  );
  assert.ok(
    'ownerApprovalForReuse' in sourceDetail.json.sourceDocumentMetadata,
    'source-document provenance remains available beside the full rule record',
  );
  assert.equal(
    (
      await e.call(
        inventoryJar,
        'GET',
        `/api/rules/inventory/records/${'0'.repeat(64)}`,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await e.call(
        inventoryJar,
        'GET',
        '/api/rules/inventory/records/not-a-hash',
      )
    ).status,
    400,
  );
  assert.equal(list.json.health.hashMismatch, 0);
  assert.equal(list.json.health.lintProblems, 0);
  assert.deepEqual(list.json.health.overlaps, []);
  const tfp = list.json.rows.find(
    (r: {id: string; inForce: boolean}) =>
      r.id === 'snap.param.tfp' && r.inForce,
  );
  assert.ok(tfp, 'the food plan cost is in force today');
  assert.equal(tfp.jurisdiction, 'US');
  assert.equal(typeof tfp.tier, 'number');
  // The Applies to column (place() and jurisdictionName() in the web app) names each row from its jurisdiction id and the jurisdiction list: "Federal" for a root, the name otherwise. Nov 6, 2026: rows read a removed layer field and showed "US · undefined". The web app's own files cannot be imported here (the server type check refuses their browser imports), so this checks the data the names come from.
  const {rows} = list.json as {rows: {jurisdiction: string}[]};
  const tree = currentJurisdictions();
  for (const r of rows) {
    assert.ok(tree.has(r.jurisdiction), `${r.jurisdiction} is in the list`);
    assert.ok(!('layer' in r) && !('office' in r), 'no layer or office field');
  }
  assert.deepEqual(tree.get('US').parents, [], 'US is a root: Federal');
  assert.equal(tree.get('NYC').name, 'New York City');
  const tolerance = list.json.rows.find(
    (r: {id: string; inForce: boolean}) =>
      r.id === 'snap.param.tolerance' && r.inForce,
  );
  assert.ok(tolerance, 'the FY2027 tolerance is in force today');

  const one = await e.call(jar, 'GET', '/api/rules/snap.param.tolerance');
  assert.equal(one.status, 200);
  assert.ok(
    one.json.versions.length >= 2,
    'tolerance has several fiscal years',
  );
  assert.ok(
    one.json.versions.every(
      (v: {problems: unknown; source: {citation: string}}) =>
        Array.isArray(v.problems) && v.source.citation,
    ),
  );
  assert.equal(
    (await e.call(jar, 'GET', '/api/rules/no.such.rule')).status,
    404,
  );

  // FY2026 tolerance is $58 = 5800 cents (PM 25-04)
  const ev = await e.call(jar, 'POST', '/api/rules/evaluate', {
    rulesInForceOn: '2026-03-01',
    facts: {},
    targets: ['snap.param.tolerance'],
  });
  assert.equal(ev.status, 200);
  assert.equal(ev.json.values['snap.param.tolerance'], 5800);
  assert.equal(ev.json.trace[0].tier, 0);
});

test('rules coverage API: inventory is signed-in, date-aware, and explicit about its limits', async () => {
  const e = await apiEnv();
  assert.equal((await e.call({}, 'GET', '/api/rules/coverage')).status, 401);
  const jar = await e.signin('reviewer1@demo.example');
  const response = await e.call(
    jar,
    'GET',
    '/api/rules/coverage?asOf=2026-10-01',
  );
  assert.equal(response.status, 200, JSON.stringify(response.json));
  const coverage = response.json as CoverageApiResponse;
  assert.equal(coverage.asOf, '2026-10-01');
  assert.equal(coverage.programCount, 2);
  assert.equal(coverage.jurisdictionCount, currentJurisdictions().all().length);
  assert.equal(coverage.limitations.completenessCertified, false);
  assert.equal(coverage.islandAreas.baselineCount, 5);
  assert.deepEqual(
    coverage.islandAreas.missing.map(area => area.code),
    ['AS', 'MP', 'PR'],
  );
  assert.ok(coverage.programs.some(x => x.program === 'SNAP'));
  const ca = coverage.rows.find(
    x => x.program === 'SNAP' && x.jurisdiction === 'CA',
  );
  assert.ok(ca);
  assert.equal(ca.status, 'rules_found');
  assert.ok(ca.directRules > 0);
  assert.ok(ca.inheritedRules > 0);
  const inheritedRules = coverage.rows.find(
    x => x.program === 'SNAP-QC' && x.jurisdiction === 'NYC',
  );
  assert.ok(inheritedRules);
  assert.equal(inheritedRules.status, 'rules_found');
  assert.equal(inheritedRules.directRules, 0);
  assert.ok(inheritedRules.inheritedRules > 0);
  assert.equal(
    (await e.call(jar, 'GET', '/api/rules/coverage?asOf=2026-02-30')).status,
    400,
  );
});

test('rules API: bad input is rejected and a missing fact is a 422 that names the rule', async () => {
  const e = await apiEnv();
  const jar = await e.signin('reviewer1@demo.example');
  assert.equal(
    (
      await e.call(jar, 'POST', '/api/rules/evaluate', {
        rulesInForceOn: '2026-02-30',
        facts: {},
        targets: ['x'],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await e.call(jar, 'POST', '/api/rules/evaluate', {
        rulesInForceOn: '2026-03-01',
        facts: {},
        targets: [],
      })
    ).status,
    400,
  );
  const noRule = await e.call(jar, 'POST', '/api/rules/evaluate', {
    rulesInForceOn: '2026-03-01',
    facts: {},
    targets: ['no.such.rule'],
  });
  assert.equal(noRule.status, 422);
  assert.equal(noRule.json.error, 'no_rule');
  const noCsrf = await e.call(
    {cookie: jar.cookie},
    'POST',
    '/api/rules/evaluate',
    {
      rulesInForceOn: '2026-03-01',
      facts: {},
      targets: ['snap.param.tolerance'],
    },
  );
  assert.equal(noCsrf.status, 403);
});

test('rules API: utility standard resolves from the State rules and says plainly when it cannot', async () => {
  const e = await apiEnv();
  const jar = await e.signin('reviewer1@demo.example');
  const facts = {
    hh: 2,
    ed: true,
    heatCool: false,
    energyAssistance: true,
    otherUtility: false,
    phone: false,
  };
  const ok = await e.call(jar, 'POST', '/api/rules/utility-standard', {
    rulesInForceOn: '2026-10-01',
    jurisdiction: 'CA',
    facts,
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(
    [ok.json.status, ok.json.basis, ok.json.amount, ok.json.ruleId],
    ['resolved', 'heating_cooling', 68600, 'snap.state.hcsua'],
  );
  const noEd = await e.call(jar, 'POST', '/api/rules/utility-standard', {
    rulesInForceOn: '2026-10-01',
    jurisdiction: 'CA',
    facts: {...facts, ed: false},
  });
  assert.deepEqual(
    [noEd.json.status, noEd.json.basis, noEd.json.amount],
    ['resolved', 'none', 0],
  );
  const none = await e.call(jar, 'POST', '/api/rules/utility-standard', {
    rulesInForceOn: '2026-10-01',
    jurisdiction: 'DE',
    facts: {...facts, heatCool: true, energyAssistance: false},
  });
  assert.deepEqual(
    [none.status, none.json.status, none.json.amount],
    [200, 'no_rule', null],
  );
  assert.equal(
    (
      await e.call(jar, 'POST', '/api/rules/utility-standard', {
        rulesInForceOn: '2026-10-01',
        jurisdiction: 'CA',
        facts: {...facts, hh: 0},
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await e.call(
        {cookie: jar.cookie},
        'POST',
        '/api/rules/utility-standard',
        {rulesInForceOn: '2026-10-01', jurisdiction: 'CA', facts},
      )
    ).status,
    403,
  );
});

test('case utility check: needs the facts, then compares the entered utilities with the State standard', async () => {
  const e = await apiEnv(c => {
    c.brand.jurisdictionId = 'CA';
  });
  const rev = await e.signin('reviewer1@demo.example');
  const mine = (await e.call(rev, 'GET', '/api/cases')).json.find(
    (x: {stage: number}) => x.stage < 99,
  );
  const c = (await e.call(rev, 'GET', `/api/cases/${mine.id}`)).json;
  const first = await e.call(rev, 'GET', `/api/cases/${mine.id}/utility-check`);
  assert.equal(first.status, 200);
  assert.equal(first.json.status, 'facts_missing');
  const uf = {
    heatCool: true,
    energyAssistance: false,
    otherUtility: false,
    phone: false,
  };
  const set = await e.call(rev, 'PATCH', `/api/cases/${mine.id}`, {
    version: c.summary.version,
    patch: {sq: {...c.data.sq, uf}},
  });
  assert.equal(set.status, 200, JSON.stringify(set.json));
  const chk = (await e.call(rev, 'GET', `/api/cases/${mine.id}/utility-check`))
    .json;
  assert.ok(['resolved', 'no_rule'].includes(chk.status), JSON.stringify(chk));
  assert.equal(chk.entered, c.data.sq.util);
  assert.equal(
    chk.rulesInForceOn,
    c.summary.sampleMonth + '-01',
    JSON.stringify(chk),
  );
  if (chk.status === 'resolved')
    assert.equal(
      chk.relation,
      chk.amount === chk.entered ? 'equals' : 'differs',
    );
  else assert.equal(chk.relation, 'unknown');
});
