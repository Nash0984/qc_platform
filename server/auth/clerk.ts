// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Clerk cookie verification and explicit, agency-bound account links.
 * @module auth/clerk
 * @remarks
 * Data handled: verified issuer/subject/session identifiers only; no email or metadata authorization.
 * Access: linking requires a full native session with fresh application MFA.
 */
import {createClerkClient} from '@clerk/backend';
import {parsePublishableKey, publishableKeyFromHost} from '@clerk/shared/keys';
import type {FastifyRequest} from 'fastify';
import type {Db} from '../db/client.js';
import {one} from '../db/client.js';
import type {Audit} from '../audit/chain.js';
import {AuthError, type AuthService, type SessionInfo} from './service.js';
import {sha256} from './crypto.js';
import {randomUUID} from 'node:crypto';

export interface ClerkIdentity {
  issuer: string;
  subject: string;
  sessionId: string;
  expiresAt: Date;
}
export type ClerkVerifier = (
  req: FastifyRequest,
) => Promise<ClerkIdentity | null>;

/** Backend SDK verifies signature, issuer, expiration and authorized party. Browser bearer tokens are not accepted. */
export function clerkVerifier(
  baseUrl: string,
  fixture?: {publishableKey: string; jwtKey: string},
): ClerkVerifier {
  const origin = new URL(baseUrl).origin;
  const publishableKey =
    fixture?.publishableKey ??
    publishableKeyFromHost(
      new URL(baseUrl).hostname,
      process.env.CLERK_PUBLISHABLE_KEY,
    );
  const expectedIssuer = `https://${parsePublishableKey(publishableKey)?.frontendApi}`;
  const client = createClerkClient({
    ...(fixture
      ? {
          jwtKey: fixture.jwtKey,
          secretKey: 'sk_test_synthetic_offline_fixture', // test-only; never a provider credential
        }
      : {secretKey: process.env.CLERK_SECRET_KEY}),
    publishableKey,
  });
  return async req => {
    if (
      !/(?:^|;\s*)__session(?:_[a-zA-Z0-9_-]+)?=/.test(req.headers.cookie ?? '')
    )
      return null;
    const headers = new Headers();
    if (req.headers.cookie) headers.set('cookie', req.headers.cookie);
    const result = await client.authenticateRequest(
      new Request(new URL(req.url, origin), {headers}),
      {
        authorizedParties: [origin],
        acceptsToken: 'session_token',
      },
    );
    if (!result.isSignedIn) return null;
    const a = result.toAuth();
    const claims = a.sessionClaims;
    if (
      !a.userId ||
      !a.sessionId ||
      a.actor ||
      claims.iss !== expectedIssuer ||
      typeof claims.exp !== 'number'
    )
      return null;
    return {
      issuer: claims.iss,
      subject: a.userId,
      sessionId: a.sessionId,
      expiresAt: new Date(claims.exp * 1000),
    };
  };
}

/** A link proves possession of BOTH accounts. Roles, passwords and native MFA are never changed. */
export class ClerkAccounts {
  constructor(
    private db: Db,
    private audit: Audit,
    private auth: AuthService,
    private agencyId: string,
  ) {}

  async linkedUser(i: ClerkIdentity) {
    return one<{id: string; must_change_password: boolean}>(
      this.db,
      `SELECT u.id, u.must_change_password FROM clerk_identities c JOIN users u ON u.id=c.user_id
       WHERE c.issuer=$1 AND c.subject=$2 AND c.agency_id=$3 AND u.agency_id=$3
         AND u.status='active' AND u.kind='human'`,
      [i.issuer, i.subject, this.agencyId],
    );
  }

  async link(s: SessionInfo, i: ClerkIdentity, stepUpMinutes: number) {
    if (
      s.stage !== 'full' ||
      s.aal < 2 ||
      !s.mfaAt ||
      Date.now() - s.mfaAt.getTime() > stepUpMinutes * 60_000
    )
      throw new AuthError(
        'step_up_required',
        'Confirm your current passkey or second sign-in step before linking Clerk.',
        401,
      );
    const notify = await this.db.transaction(async tx => {
      const user = await one(
        tx,
        "SELECT id FROM users WHERE id=$1 AND agency_id=$2 AND kind='human' AND status='active' AND NOT must_change_password FOR UPDATE",
        [s.userId, this.agencyId],
      );
      if (!user)
        throw new AuthError('forbidden', 'This account cannot be linked.', 403);
      // Reruns are safe, but never move an identity or replace a different link.
      const prior = await one<{issuer: string; subject: string}>(
        tx,
        'SELECT issuer, subject FROM clerk_identities WHERE agency_id=$1 AND user_id=$2',
        [this.agencyId, s.userId],
      );
      if (prior && (prior.issuer !== i.issuer || prior.subject !== i.subject))
        throw new AuthError(
          'identity_in_use',
          'This account already has a different Clerk identity. Use the trusted recovery procedure.',
          409,
        );
      if (prior) return null;
      await tx.query(
        'INSERT INTO clerk_identities (agency_id, issuer, subject, user_id) VALUES ($1,$2,$3,$4)',
        [this.agencyId, i.issuer, i.subject, s.userId],
      );
      await tx.query(
        "INSERT INTO account_notices (id,agency_id,user_id,kind,message) VALUES ($1,$2,$3,'identity_linked',$4)",
        [
          randomUUID(),
          this.agencyId,
          s.userId,
          'Your Clerk sign-in was explicitly linked. Your platform password and MFA are unchanged. If you did not request this, contact your security manager.',
        ],
      );
      return this.audit.appendIn(tx, {
        actorId: s.userId,
        action: 'auth.clerk.link',
        outcome: 'success',
        resourceType: 'user',
        resourceId: s.userId,
        detail: {credentialsPreserved: true, via: 'dual_account_possession'},
      });
    });
    notify?.();
  }

  async signIn(i: ClerkIdentity, ctx: {ip?: string; ua?: string}) {
    const user = await this.linkedUser(i);
    if (!user) {
      await this.audit.append({
        action: 'auth.clerk.login',
        outcome: 'deny',
        detail: {why: 'no_active_explicit_link'},
      });
      throw new AuthError(
        'identity_not_linked',
        'This Clerk sign-in is not linked to an active QC Platform account. Sign in with your existing platform credentials, then link it in My account.',
        403,
      );
    }
    // Clerk is the first factor only. Existing phishing-resistant requirements and fresh-MFA gates still apply.
    const stage = (await this.auth.hasMfa(user.id)) ? 'pending' : 'enroll';
    const session = await this.auth.newSession(user.id, stage, ctx);
    await this.db.query(
      'UPDATE sessions SET clerk_session_id=$2,clerk_issuer=$3,clerk_subject=$4,clerk_verified_until=$5 WHERE id_hash=$1',
      [sha256(session.token), i.sessionId, i.issuer, i.subject, i.expiresAt],
    );
    await this.audit.append({
      actorId: user.id,
      action: 'auth.clerk.login',
      outcome: 'success',
      detail: {next: stage, applicationMfaRequired: true},
    });
    return {...session, stage};
  }

  /** A copied QC cookie cannot outlive, or be used with a different, Clerk browser session. */
  async validateSession(
    s: Pick<SessionInfo, 'idHash' | 'userId'>,
    i: ClerkIdentity | null,
  ) {
    const row = await one<{
      clerk_session_id: string | null;
      clerk_issuer: string | null;
      clerk_subject: string | null;
    }>(
      this.db,
      'SELECT clerk_session_id,clerk_issuer,clerk_subject FROM sessions WHERE id_hash=$1',
      [s.idHash],
    );
    if (!row?.clerk_session_id) return true;
    if (
      !i ||
      i.expiresAt.getTime() <= Date.now() ||
      i.sessionId !== row.clerk_session_id ||
      i.issuer !== row.clerk_issuer ||
      i.subject !== row.clerk_subject ||
      (await this.linkedUser(i))?.id !== s.userId
    ) {
      await this.auth.endSession(s.idHash);
      return false;
    }
    await this.db.query(
      'UPDATE sessions SET clerk_verified_until=$2 WHERE id_hash=$1',
      [s.idHash, i.expiresAt],
    );
    return true;
  }
}
