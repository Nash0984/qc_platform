// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Generates human-readable and machine-readable screen maps from application RBAC.
 * @module scripts/site_map
 * @remarks Data handled: configuration, role names and page route addresses only; no user records or personal address data.
 * Access: developer command; does not connect to any database or identity provider.
 */
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {format, resolveConfig} from 'prettier';
import {loadStateConfig, roleName} from '../server/config.js';
import {MENU_GROUPS, PAGES, pagesFor} from '../server/domain/page_registry.js';
import {Policy} from '../server/policy/permissions.js';
import {NESTED_DESTINATIONS} from '../portal/lib/nested_destinations.js';
import {PUBLIC_POLICY_GLOSSARY_PATH} from '../shared/public_policy_glossary.js';
import {MOVED_ROUTES} from '../portal/lib/route_aliases.js';

const route = (key: string) =>
  key === 'case'
    ? '/#/case/:caseId'
    : key === 'manual'
      ? '/#/manual (or /#/manual/:caseId)'
      : `/#/${key}`;
const app = readFileSync('portal/app.tsx', 'utf8');
const table = /const P: Record[\s\S]*?= \{([\s\S]*?)\n {2}\};/.exec(app);
if (!table) throw new Error('Cannot identify the application screen table');
const keys = [...table[1].matchAll(/^\s+(?:'([^']*)'|([\w-]+)):/gm)].map(
  m => m[1] ?? m[2],
);
const actual = new Set([...keys, 'case']);
if (
  PAGES.some(p => !actual.has(p.key)) ||
  [...actual].some(k => !PAGES.some(p => p.key === k))
)
  throw new Error('Application screens and page registry disagree');

const configurations = readdirSync('settings/agencies', {withFileTypes: true})
  .filter(d => d.isDirectory())
  .map(d => d.name)
  .sort()
  .map(name => {
    const cfg = loadStateConfig(name);
    const policy = new Policy(cfg);
    return {
      configuration: name,
      agencyId: cfg.agencyId,
      environment: cfg.environment,
      roles: Object.entries(cfg.roles).map(([id, role]) => {
        const permissions = [
          ...policy.permissionsOf({
            id: 'site-map',
            kind: role.kind,
            roles: [id],
            aal: 0,
          }),
        ].sort();
        return {
          id,
          name: roleName(cfg, id),
          kind: role.kind,
          permissions,
          // Service principals are not interactive human sign-ins.
          pageKeys:
            role.kind === 'human'
              ? pagesFor(permissions, {callCenter: true}).map(p => p.key)
              : [],
          nestedKeys:
            role.kind === 'human'
              ? NESTED_DESTINATIONS.filter(
                  destination =>
                    pagesFor(permissions, {callCenter: true}).some(
                      page => page.key === destination.page,
                    ) &&
                    (!destination.any ||
                      destination.any.some(permission =>
                        permissions.includes(permission),
                      )),
                ).map(destination => destination.key)
              : [],
          excludedFromInteractiveSignIn: role.kind !== 'human',
        };
      }),
    };
  });
const model = {
  product: 'QC Platform',
  scope:
    'Frontend screen access by configured role, not a certification of every workflow or API action',
  sources: [
    'portal/app.tsx',
    'portal/components/app/shell.tsx',
    'portal/lib/nested_destinations.ts',
    'server/domain/page_registry.ts',
    'server/policy/permissions.ts',
    'settings/agencies',
    'settings/policy/base.json',
  ],
  publicEntry: {
    paths: ['/', '/sign-in', PUBLIC_POLICY_GLOSSARY_PATH],
    behavior:
      'The public benefits glossary is a separate pathname and reads only its public glossary API. Staff sign-in requires authentication and application MFA; staff screen addresses use URL hashes.',
  },
  conditions: [
    'Role permissions combine for users holding multiple roles.',
    'All flagged pages are listed assuming their flag is enabled; Calls additionally requires callCenter at runtime.',
    'Screen access does not grant every action or every record. Server checks still enforce agency, assignment, office/unit, workflow state, MFA and human gates.',
    'Software owner receives the union of configured human-role permissions; it is not an unrestricted authentication or cross-agency bypass.',
    'Solo-owner approval is configuration-dependent and does not remove MFA, evidence or workflow-state requirements.',
    'Chat and manual render the same living policy manual. Chat is hidden from the menu when manual is available, but its direct route remains.',
    'Configuration is open as a screen to authenticated users; configuration changes require their own server permissions.',
    'The shell moves owner administration links into Owner workspace; all other groups follow the registry.',
    'Global search lists nested workspace tabs and sections only when their parent page and existing permission checks allow them; the screen and its APIs remain authoritative.',
    'Manual-section search uses the current loaded edition and preserves that edition in the direct link. Other editions remain browsable in the manual reader.',
    'QA error-rate and corrections-due sections are searchable only when QA errors exist or the availability check fails; the page itself explains a failed request.',
  ],
  pages: PAGES.map(p => ({...p, address: route(p.key)})),
  nestedDestinations: NESTED_DESTINATIONS.map(destination => {
    const params = new URLSearchParams();
    if (destination.tab) params.set('tab', destination.tab);
    if (destination.section) params.set('section', destination.section);
    const address = destination.caseTab
      ? `${route('case')}?tab=${destination.caseTab}`
      : `${route(destination.page)}${params.size ? `?${params.toString()}` : ''}`;
    return {...destination, address};
  }),
  legacyRoutes: Object.entries(MOVED_ROUTES).map(([old, current]) => ({
    oldAddress: `/#/${old}`,
    currentAddress: `/#/${current}`,
  })),
  configurations,
};
const lines = [
  '# QC Platform — current site map and role breakdowns',
  '',
  'Generated from executable screen registration, the shared page registry and effective RBAC configuration. This describes **this QC Platform repository**, not sibling products or historical sandbox mockups.',
  '',
  'Regenerate: `node --import tsx scripts/site_map.ts`. Validate without rewriting: `node --import tsx scripts/site_map.ts --check`.',
  '',
  'Machine-readable companion: [SITE_MAP.json](SITE_MAP.json). Configuration files can extend shared roles, so each configuration is mapped separately. No individual account information is included.',
  '',
  '## Public entry and authentication',
  '',
  `Paths: ${model.publicEntry.paths.map(p => `\`${p}\``).join(', ')}. ${model.publicEntry.behavior}`,
  '',
  'These are frontend entry addresses, not a list of authentication callbacks or backend API endpoints. Unrecognized frontend routes show the application’s route notice; missing API routes return 404.',
  '',
  '## Access conditions',
  '',
  ...model.conditions.map(c => `- ${c}`),
  '',
  '## Complete screen map',
  '',
  '| Group | Screen | Address | Screen admission |',
  '| --- | --- | --- | --- |',
  ...model.pages.map(
    p =>
      `| ${p.group ?? 'Linked detail/account'} | ${p.label} | \`${p.address}\` | ${'open' in p.rule ? 'Every authenticated user' : p.rule.any.map(a => `\`${a}\``).join(' OR ')}${p.flag ? `; flag: ${p.flag}` : ''} |`,
  ),
  '',
  '## Nested workspace destinations',
  '',
  'These links open the named section within its parent workspace. Case sections first ask the user to choose an authorized case. Manual section results are loaded at runtime from the current manual edition.',
  '',
  '| Parent | Section | Address | Additional permission | Availability |',
  '| --- | --- | --- | --- | --- |',
  ...model.nestedDestinations.map(
    destination =>
      `| ${PAGES.find(p => p.key === destination.page)?.label ?? destination.page} | ${destination.label} | \`${destination.address}\` | ${destination.any?.map(permission => `\`${permission}\``).join(' OR ') ?? 'Parent page access'} | ${destination.availability ?? 'Parent page and permission allow access'} |`,
  ),
  '',
  '## Retained older addresses',
  '',
  'Previously shared addresses are resolved to their current screen before page selection, then replaced in the address bar. These are link-retention routes, not separate screens.',
  '',
  '| Older address | Current address |',
  '| --- | --- |',
  ...model.legacyRoutes.map(
    route => `| \`${route.oldAddress}\` | \`${route.currentAddress}\` |`,
  ),
];
for (const config of configurations) {
  lines.push(
    '',
    `## Configuration: ${config.configuration}`,
    '',
    `Agency: \`${config.agencyId}\`. Environment: \`${config.environment}\`. ${config.roles.length} configured roles.`,
    '',
  );
  for (const role of config.roles) {
    lines.push(
      `### ${role.name} (\`${role.id}\`)`,
      '',
      `Principal kind: **${role.kind}**. ${role.pageKeys.length} screen entries and ${role.nestedKeys.length} searchable nested destinations.`,
      '',
    );
    if (role.excludedFromInteractiveSignIn) {
      lines.push(
        'Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.',
        '',
      );
      continue;
    }
    for (const group of [...MENU_GROUPS, 'Linked detail/account']) {
      const pages = model.pages.filter(
        p =>
          role.pageKeys.includes(p.key) &&
          (p.group ?? 'Linked detail/account') === group,
      );
      if (!pages.length) continue;
      lines.push(
        `**${group}**`,
        '',
        ...pages.map(
          p =>
            `- ${p.label}: \`${p.address}\`${p.flag ? ` — requires ${p.flag}` : ''}${p.key === 'chat' && role.pageKeys.includes('manual') ? ' — legacy alias; hidden in menu' : ''}`,
        ),
        '',
      );
    }
    const nested = model.nestedDestinations.filter(destination =>
      role.nestedKeys.includes(destination.key),
    );
    if (nested.length) {
      lines.push(
        '**Searchable workspace sections**',
        '',
        ...nested.map(
          destination => `- ${destination.label}: \`${destination.address}\``,
        ),
        '',
      );
    }
  }
}
const outputs = {
  'docs/SITE_MAP.json': await format(JSON.stringify(model), {
    ...(await resolveConfig('docs/SITE_MAP.json')),
    filepath: 'docs/SITE_MAP.json',
  }),
  'docs/SITE_MAP.md': await format(lines.join('\n'), {parser: 'markdown'}),
};
for (const [path, content] of Object.entries(outputs)) {
  if (process.argv.includes('--check')) {
    if (readFileSync(path, 'utf8') !== content)
      throw new Error(`${path} is stale; regenerate the site map`);
  } else writeFileSync(path, content);
}
console.log(
  `Site map: ${PAGES.length} screens; ${configurations.length} configurations; ${configurations.reduce((n, c) => n + c.roles.length, 0)} role entries.`,
);
