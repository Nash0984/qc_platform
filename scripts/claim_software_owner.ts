// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Assigns the persistent software-owner role to an existing verified-by-operator account in the explicitly configured application database.
 * @module scripts/claim_software_owner
 * @remarks
 * Data handled: account email as an argument; never prints it or reads passwords/tokens.
 * Access: trusted workspace or production operator; requires explicit confirmation. Does not copy identities, databases or sessions between environments.
 */
import {parseArgs} from 'node:util';
import {loadStateConfig} from '../server/config.js';
import {openDbFromEnv} from '../server/db/client.js';
import {bindAgency} from '../server/db/agency.js';
import {Audit} from '../server/audit/chain.js';
import {claimSoftwareOwner} from '../server/auth/software_owner.js';
import {createFirstAccount} from './create_admin.js';
import {AuthService} from '../server/auth/service.js';
import {loadDataKey} from '../server/auth/crypto.js';
import {one} from '../server/db/client.js';

const {values} = parseArgs({
  options: {
    email: {type: 'string'},
    name: {type: 'string'},
    'transfer-from': {type: 'string'},
    help: {type: 'boolean'},
    'confirm-software-ownership': {type: 'boolean'},
    agency: {type: 'string'},
    environment: {type: 'string'},
  },
});
if (values.help) {
  console.log(
    'Existing account: npm run owner:claim -- --email account@example.org --confirm-software-ownership\n' +
      'First account: npm run owner:claim -- --email account@example.org --name "Software Owner" --confirm-software-ownership\n' +
      'First-account creation reads QCP_OWNER_INITIAL_PASSWORD securely and requires password change and MFA.\n' +
      'Recovery: add --transfer-from former-owner@example.org to explicitly move ownership to the existing destination account. This revokes both accounts’ sessions but preserves credentials and records.\n' +
      'Run separately against each intended client database. In production, supply --agency matching-agency --environment production to confirm the target. Set QCP_SOFTWARE_OWNER_LOCAL=1 for owner password sign-in and QCP_SOFTWARE_OWNER_SOLO=1 only when solo self-approval is authorized.\n' +
      'Agency sign-in: sign in to the configured OIDC/SAML provider first, then explicitly claim that existing account with this command. For local owner recovery, bootstrap the native owner and enable QCP_SOFTWARE_OWNER_LOCAL. No provider group or email match can claim ownership.',
  );
} else if (!values.email || !values['confirm-software-ownership']) {
  console.error(
    'Usage: npm run owner:claim -- --email account@example.org --confirm-software-ownership',
  );
  process.exitCode = 2;
} else {
  const cfg = loadStateConfig();
  if (
    (values.agency && values.agency !== cfg.agencyId) ||
    (values.environment && values.environment !== cfg.environment) ||
    ((cfg.environment === 'production' ||
      process.env.NODE_ENV === 'production') &&
      (values.agency !== cfg.agencyId ||
        values.environment !== cfg.environment))
  )
    throw new Error(
      'Confirm the exact target with --agency and --environment before claiming a production/client owner.',
    );
  const db = await openDbFromEnv(process.env, {
    production:
      cfg.environment === 'production' || process.env.NODE_ENV === 'production',
  });
  try {
    await bindAgency(db, cfg.agencyId, {allowMigrationLogin: true});
    if (cfg.roles.software_owner?.kind !== 'human')
      throw new Error(
        'This client configuration must define the reserved human software-owner role.',
      );
    const audit = new Audit(
      db,
      cfg.agencyId,
      cfg.softwareOwnership.soloApproval,
    );
    const exists = await one(
      db,
      'SELECT id FROM users WHERE agency_id=$1 AND email=$2',
      [cfg.agencyId, values.email.trim().toLowerCase()],
    );
    if (!exists && values.name) {
      if (!process.env.QCP_OWNER_INITIAL_PASSWORD)
        throw new Error(
          'Set the initial password securely in QCP_OWNER_INITIAL_PASSWORD before creating the first owner.',
        );
      const result = await createFirstAccount(
        cfg,
        new AuthService(db, cfg, audit, loadDataKey(cfg.environment)),
        {email: values.email, name: values.name, securityManager: false},
        process.env.QCP_OWNER_INITIAL_PASSWORD,
      );
      if ('refused' in result) throw new Error(result.refused);
    }
    const result = await claimSoftwareOwner(
      db,
      audit,
      cfg.agencyId,
      values.email,
      {transferFrom: values['transfer-from']},
    );
    console.log(
      result.changed
        ? 'Software ownership assigned. Existing credentials were preserved; sign in again and complete MFA.'
        : 'This account already owns this QC Platform instance. No credentials or sessions were changed.',
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
