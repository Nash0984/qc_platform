// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the side-menu grouping: the full registry menu without a short menu, and the main tasks first with "More" holding the rest.
 * @module menu_groups.test
 * @remarks Data handled: configured role ids, permissions and page keys only.
 * Access: pure configuration test; no database or user records.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadStateConfig} from '../server/config.js';
import {pagesFor} from '../server/domain/page_registry.js';
import {Policy} from '../server/policy/permissions.js';
import {
  MORE_GROUP,
  OWNER_GROUP,
  activeEntry,
  blockEntries,
  menuBlocks,
  type MenuPage,
} from '../portal/lib/menu_groups.js';

const cfg = loadStateConfig('demo');
const policy = new Policy(cfg);

/** The pages the server lists for a role, as /api/auth/me sends them. */
function pagesOf(roleId: string): MenuPage[] {
  const permissions = policy.permissionsOf({
    id: `menu-test-${roleId}`,
    kind: cfg.roles[roleId].kind,
    roles: [roleId],
    aal: 0,
  });
  return pagesFor(permissions, {callCenter: true, policyChat: true});
}

const keys = (pages: readonly MenuPage[]) =>
  pages.filter(p => p.group).map(p => p.key);
/** The keys the menu lists: legacy chat is dropped when the manual is listed. */
const listed = (pages: readonly MenuPage[]) =>
  keys(pages).filter(k => !(k === 'chat' && keys(pages).includes('manual')));
const allKeys = (blocks: ReturnType<typeof menuBlocks>) =>
  blocks.flatMap(b => blockEntries(b).map(e => e.key));

test('without a short menu the menu is the registry groups, as before', () => {
  const pages = pagesOf('qc_supervisor');
  const blocks = menuBlocks({pages, menu: null, counts: {}});
  assert.deepEqual(
    blocks.map(b => b.group),
    [...new Set(pages.filter(p => p.group).map(p => p.group))],
  );
  assert.ok(blocks.every(b => b.subgroups === undefined));
  assert.deepEqual(allKeys(blocks).sort(), listed(pages).sort());
  assert.equal(blocks[0].items[0].key, '', 'Home stays first');
});

test('the role main tasks come first, in order, after Home, with no heading', () => {
  const pages = pagesOf('qc_supervisor');
  const main = ['review', 'cases', 'board'];
  const blocks = menuBlocks({
    pages,
    menu: {start: 'manager', main},
    counts: {open: 4, review: 2},
  });
  assert.equal(blocks[0].group, null);
  assert.deepEqual(
    blocks[0].items.map(e => e.key),
    ['', ...main],
  );
  assert.equal(blocks[0].items.find(e => e.key === 'cases')?.badge, 4);
  assert.equal(blocks[0].items.find(e => e.key === 'review')?.badge, 2);
});

test('unknown keys, hidden pages and repeats in main are ignored', () => {
  const pages = pagesOf('qc_reviewer');
  assert.ok(!keys(pages).includes('accounts'));
  const blocks = menuBlocks({
    pages,
    menu: {
      start: 'reviewer',
      main: ['no-such-page', 'accounts', 'cases', 'cases', 'case'],
    },
    counts: {},
  });
  assert.deepEqual(
    blocks[0].items.map(e => e.key),
    ['', 'cases'],
  );
  assert.deepEqual(allKeys(blocks).sort(), listed(pages).sort());
});

test('every page the user may open appears exactly once, and More holds the rest', () => {
  for (const roleId of Object.keys(cfg.roles)) {
    if (cfg.roles[roleId].kind !== 'human') continue;
    const pages = pagesOf(roleId);
    const main = keys(pages)
      .filter(k => k)
      .slice(0, 3);
    for (const softwareOwner of [false, true]) {
      const blocks = menuBlocks({
        pages,
        menu: {start: 'reviewer', main},
        softwareOwner,
        counts: {},
      });
      const shown = allKeys(blocks);
      assert.equal(new Set(shown).size, shown.length, `${roleId} no repeats`);
      assert.deepEqual(
        shown.sort(),
        listed(pages).sort(),
        `${roleId} owner=${softwareOwner} shows every page`,
      );
      const more = blocks.find(b => b.group === MORE_GROUP);
      const rest = (more?.subgroups ?? []).flatMap(s =>
        s.items.map(i => i.key),
      );
      for (const k of main) assert.ok(!rest.includes(k), `${k} is a main task`);
      if (more) assert.equal(blocks.at(-1), more, 'More is last');
      for (const sub of more?.subgroups ?? [])
        assert.ok(
          sub.items.every(i => i.group === sub.group),
          'More sub-headings are the registry groups',
        );
    }
  }
});

test('More keeps the registry order of its sub-headings', () => {
  const pages = pagesOf('qc_director');
  const blocks = menuBlocks({
    pages,
    menu: {start: 'director', main: ['reports']},
    counts: {},
  });
  const more = blocks.find(b => b.group === MORE_GROUP);
  assert.ok(more);
  assert.deepEqual(
    more.subgroups?.map(s => s.group),
    [...new Set(more.subgroups?.map(s => s.group))],
  );
  assert.deepEqual(more.items, []);
});

test('software-owner pages stay in Owner workspace, even when named in main', () => {
  const pages = pagesOf('system_admin');
  const owner = ['accounts', 'audit', 'ops'].filter(k =>
    keys(pages).includes(k),
  );
  assert.ok(owner.length > 0);
  const blocks = menuBlocks({
    pages,
    menu: {start: 'manager', main: ['accounts', 'cases']},
    softwareOwner: true,
    counts: {},
  });
  const ownerBlock = blocks.find(b => b.group === OWNER_GROUP);
  assert.ok(ownerBlock);
  for (const k of owner)
    assert.ok(
      ownerBlock.items.some(i => i.key === k),
      `${k} in Owner workspace`,
    );
  assert.ok(!blocks[0].items.some(i => i.key === 'accounts'));
  const plain = menuBlocks({
    pages,
    menu: {start: 'manager', main: ['accounts']},
    softwareOwner: false,
    counts: {},
  });
  assert.ok(plain[0].items.some(i => i.key === 'accounts'));
  assert.ok(!plain.some(b => b.group === OWNER_GROUP));
});

test('a page inside More is the active entry of the More block', () => {
  const pages = pagesOf('qc_supervisor');
  const blocks = menuBlocks({
    pages,
    menu: {start: 'manager', main: ['review']},
    counts: {},
  });
  const inMore = blocks
    .find(b => b.group === MORE_GROUP)
    ?.subgroups?.flatMap(s => s.items)[0];
  assert.ok(inMore);
  const found = activeEntry(blocks, inMore.to);
  assert.equal(found?.block.group, MORE_GROUP);
  assert.equal(found?.entry.group, inMore.group);
  assert.equal(activeEntry(blocks, '/review')?.block.group, null);
  assert.equal(activeEntry(blocks, '/')?.entry.key, '');
  assert.equal(activeEntry(blocks, '/no-such-page'), undefined);
});

test('a case page keeps Cases active', () => {
  const pages = pagesOf('qc_reviewer');
  const blocks = menuBlocks({
    pages,
    menu: {start: 'reviewer', main: ['cases']},
    counts: {},
  });
  assert.equal(activeEntry(blocks, '/case/abc')?.entry.key, 'cases');
});

test('chat is listed only when the manual is not, in both menu shapes', () => {
  const chatOnly: MenuPage[] = [
    {key: '', label: 'Home', group: 'My queue'},
    {key: 'chat', label: 'Policy chat', group: 'Policy and guidance'},
  ];
  for (const menu of [null, {start: 'policy', main: ['manual', 'chat']}]) {
    const blocks = menuBlocks({pages: chatOnly, menu, counts: {}});
    assert.ok(allKeys(blocks).includes('chat'));
  }
  const both: MenuPage[] = [
    ...chatOnly,
    {key: 'manual', label: 'Policy manual', group: 'Policy and guidance'},
  ];
  const blocks = menuBlocks({
    pages: both,
    menu: {start: 'policy', main: ['manual', 'chat']},
    counts: {},
  });
  assert.deepEqual(
    blocks[0].items.map(e => [e.key, e.label]),
    [
      ['', 'Home'],
      ['manual', 'Living policy manual'],
    ],
  );
});
