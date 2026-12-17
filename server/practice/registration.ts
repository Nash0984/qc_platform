// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Email ownership confirmation for explicitly enabled visitor registration.
 * @module practice/registration
 * @see https://cheatsheetseries.owasp.org/cheatsheets/Email_Validation_and_Verification_Cheat_Sheet.html
 * @remarks Data handled: email, hashed single-use challenges and hashed passwords; no secrets logged.
 * Access: explicit deployment opt-in, email ownership and normal password/passkey sign-in.
 */
import {createHmac, randomUUID} from 'node:crypto';
import nodemailer from 'nodemailer';
import {z} from 'zod';
import {AuthError} from '../auth/service.js';
import {
  checkPasswordPolicy,
  hashPassword,
  sha256,
  token,
} from '../auth/crypto.js';
import {checkOutbound} from '../outbound.js';
import {
  resendApiEndpoint,
  sendResendEmail,
} from '../domain/notify/resend_email.js';
import type {Hub} from '../routes/hub.js';
import {
  PRACTICE_EMAIL_CHALLENGE_TTL_MINUTES,
  PRACTICE_EMAIL_REQUEST_COOLDOWN_MINUTES,
} from '../../shared/practice.js';

const receipt = {
  ok: true,
  message:
    'If this address can register, a verification email will arrive shortly. Check your inbox and spam folder. Existing account holders should sign in.',
};
const resetReceipt = {
  ok: true,
  message:
    'If this address can recover a private practice account, a reset email will arrive shortly. Check your inbox and spam folder.',
};
const codeSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export function registerPracticeRegistration(h: Hub) {
  const {app, d, audit} = h;
  const configured = () =>
    !!d.practiceEmail ||
    ((Boolean(process.env.RESEND_API_KEY) || Boolean(process.env.SMTP_URL)) &&
      Boolean(d.cfg.brand.emailSender));
  const enabled = () => d.cfg.auth.practiceRegistration;
  const requireEnabled = () => {
    if (!enabled())
      throw new AuthError(
        'registration_closed',
        'Visitor registration is not enabled on this service.',
        404,
      );
  };
  const mail =
    !process.env.RESEND_API_KEY &&
    process.env.SMTP_URL &&
    d.cfg.brand.emailSender
      ? nodemailer.createTransport({
          url: process.env.SMTP_URL,
          requireTLS: true,
          tls: {rejectUnauthorized: true},
          connectionTimeout: 10_000,
          socketTimeout: 15_000,
        })
      : null;
  const sendEmail = async (
    email: string,
    code: string,
    subject: string,
    text: string,
  ) => {
    if (d.practiceEmail)
      return d.practiceEmail.send(email, code, {subject, text});
    if (process.env.RESEND_API_KEY) {
      await sendResendEmail({
        apiKey: process.env.RESEND_API_KEY,
        endpoint: resendApiEndpoint(process.env),
        outboundHosts: d.cfg.outboundHosts,
        from: d.cfg.brand.emailSender!,
        to: email,
        subject,
        text,
      });
      return;
    }
    checkOutbound(process.env.SMTP_URL!, d.cfg.outboundHosts);
    await mail!.sendMail({
      from: d.cfg.brand.emailSender,
      to: email,
      subject,
      text,
    });
  };
  app.addHook('onClose', (_instance, done) => {
    mail?.close();
    done();
  });
  app.get('/api/auth/practice/config', {config: {public: true}}, () => ({
    enabled: enabled(),
    available: enabled() && configured(),
    passwordMinLength: d.cfg.auth.password.minLength,
  }));
  app.post(
    '/api/auth/practice/request',
    {
      config: {public: true, rateLimit: {max: 5, timeWindow: '1 hour'}},
    },
    async req => {
      requireEnabled();
      if (req.sess)
        throw new AuthError(
          'already_signed_in',
          'Sign out before registering another account.',
          409,
        );
      const {email: raw} = z
        .object({email: z.string().trim().max(254).email()})
        .strict()
        .parse(req.body);
      const email = raw.toLowerCase();
      if (!configured())
        throw new AuthError(
          'email_unavailable',
          'Verification email is not configured. Contact the service operator; no account was created.',
          503,
        );
      const code = token(32);
      // One atomic claim per address and cooldown, including across server workers.
      const challenge = await d.db.query(
        `INSERT INTO practice_email_challenges (agency_id,email,token_hash,expires_at)
       VALUES ($1,$2,$3,now()+($4 * interval '1 minute'))
       ON CONFLICT (agency_id,email) DO UPDATE SET token_hash=$3,
         expires_at=now()+($4 * interval '1 minute'),sent_at=now(),consumed_at=NULL
       WHERE practice_email_challenges.sent_at < now()-($5 * interval '1 minute')
       RETURNING token_hash`,
        [
          d.cfg.agencyId,
          email,
          sha256(code),
          PRACTICE_EMAIL_CHALLENGE_TTL_MINUTES,
          PRACTICE_EMAIL_REQUEST_COOLDOWN_MINUTES,
        ],
      );
      // Send the same email even for existing accounts so provider timing cannot
      // reveal membership. Verification refuses any existing account atomically.
      if (!challenge.rows.length) return receipt;
      try {
        const base = new URL(d.baseUrl);
        base.pathname = '/';
        base.search = '';
        base.hash = `/register/verify/${code}`;
        const subject = 'Verify your QC Platform practice account';
        const text = `You requested a private practice account on ${d.cfg.brand.product}.\n\nOpen ${base.href}\n\nOr paste this verification code into the registration screen:\n${code}\n\nThis code expires in ${PRACTICE_EMAIL_CHALLENGE_TTL_MINUTES} minutes and works once. It confirms your email only; it does not sign you in or change an existing account. If you already have an account, sign in instead. If you did not request this, ignore this email.`;
        await sendEmail(email, code, subject, text);
      } catch {
        // Do not log the provider error: SMTP errors can contain the address or message.
        await d.db.query(
          "UPDATE practice_email_challenges SET consumed_at=now(),sent_at=now()-($4 * interval '1 minute') WHERE agency_id=$1 AND email=$2 AND token_hash=$3",
          [
            d.cfg.agencyId,
            email,
            sha256(code),
            PRACTICE_EMAIL_REQUEST_COOLDOWN_MINUTES,
          ],
        );
        await audit.append({
          action: 'practice.email',
          outcome: 'failure',
          detail: {reason: 'delivery_failed'},
        });
        throw new AuthError(
          'email_delivery_failed',
          'The verification email could not be sent. Try again shortly; no account was created.',
          503,
        );
      }
      await audit.append({
        action: 'practice.email',
        outcome: 'success',
        detail: {channel: 'email'},
      });
      return receipt;
    },
  );
  app.post(
    '/api/auth/practice/verify',
    {
      config: {public: true, rateLimit: {max: 10, timeWindow: '15 minutes'}},
    },
    async req => {
      requireEnabled();
      if (req.sess)
        throw new AuthError(
          'already_signed_in',
          'Sign out before registering another account.',
          409,
        );
      const body = z
        .object({token: codeSchema, password: z.string().min(1).max(256)})
        .strict()
        .parse(req.body);
      const existing = await d.db.query<{email: string}>(
        'SELECT email FROM practice_email_challenges WHERE agency_id=$1 AND token_hash=$2 AND consumed_at IS NULL AND expires_at>now()',
        [d.cfg.agencyId, sha256(body.token)],
      );
      const email = existing.rows[0]?.email;
      if (!email) throw invalidCode();
      if (email === d.cfg.breakGlass?.email.trim().toLowerCase())
        throw invalidCode();
      const problems = checkPasswordPolicy(
        body.password,
        email,
        d.cfg.auth.password.minLength,
        d.cfg.auth.password.denyCommon,
      );
      if (problems.length)
        throw new AuthError('weak_password', problems.join('; '), 400);
      const hash = await hashPassword(
        body.password,
        d.cfg.auth.password.pbkdf2Iterations,
      );
      const id = randomUUID();
      const notify = await d.db.transaction(async tx => {
        const claimed = await tx.query(
          'UPDATE practice_email_challenges SET consumed_at=now() WHERE agency_id=$1 AND token_hash=$2 AND consumed_at IS NULL AND expires_at>now() RETURNING email',
          [d.cfg.agencyId, sha256(body.token)],
        );
        if (!claimed.rows.length) throw invalidCode();
        const created = await tx.query(
          `INSERT INTO users (id,agency_id,email,display_name,password_hash,provisioned_by)
         VALUES ($1,$2,$3,'Practice visitor',$4,'admin') ON CONFLICT (agency_id,email) DO NOTHING RETURNING id`,
          [id, d.cfg.agencyId, email, hash],
        );
        if (!created.rows.length) throw invalidCode();
        await tx.query(
          'INSERT INTO practice_accounts (user_id,agency_id) VALUES ($1,$2)',
          [id, d.cfg.agencyId],
        );
        await tx.query(
          "INSERT INTO user_roles (user_id,role_id) VALUES ($1,'practice_visitor')",
          [id],
        );
        return audit.appendIn(tx, {
          actorId: id,
          action: 'practice.register',
          outcome: 'success',
          resourceType: 'user',
          resourceId: id,
          detail: {verified: true},
        });
      });
      notify();
      return {ok: true};
    },
  );
  const requirePasswordRecoveryEnabled = () => {
    if (
      d.cfg.auth.practiceRegistration ||
      d.cfg.auth.localSignIn === 'demo' ||
      d.cfg.softwareOwnership.localSignIn
    )
      return;
    throw new AuthError(
      'password_reset_disabled',
      'Local password recovery is not enabled on this deployment. Sign in through your agency identity provider.',
      404,
    );
  };
  const requestReset = async (req: {body: unknown}) => {
    requirePasswordRecoveryEnabled();
    const {email: raw} = z
      .object({email: z.string().trim().max(254).email()})
      .strict()
      .parse(req.body);
    const email = raw.toLowerCase();
    if (!configured())
      throw new AuthError(
        'email_unavailable',
        'Password recovery email is not configured. Contact the platform administrator.',
        503,
      );
    const emailKey = createHmac('sha256', d.key)
      .update('practice-password-reset\0')
      .update(email)
      .digest('hex');
    const code = token(32);
    // Eligible local accounts: active human accounts with a local password
    // provisioned locally (never agency OIDC/SAML/SCIM federated accounts or break-glass accounts).
    const user = await d.db.query<{id: string}>(
      `SELECT u.id FROM users u
       WHERE u.agency_id=$1
         AND lower(u.email)=$2
         AND u.kind='human'
         AND u.status='active'
         AND u.password_hash IS NOT NULL
         AND u.provisioned_by='admin'
         AND NOT EXISTS (
           SELECT 1 FROM user_roles ur
            WHERE ur.user_id=u.id AND ur.role_id='break_glass'
         )`,
      [d.cfg.agencyId, email],
    );
    const claimed = await d.db.query(
      `INSERT INTO practice_password_reset_challenges
         (agency_id,email_key,user_id,token_hash,expires_at,sent_at)
       VALUES ($1,$2,$3,$4,now()+($5 * interval '1 minute'),now())
       ON CONFLICT (agency_id,email_key) DO UPDATE SET
         user_id=EXCLUDED.user_id, token_hash=EXCLUDED.token_hash,
         expires_at=EXCLUDED.expires_at, sent_at=now(), consumed_at=NULL
       WHERE practice_password_reset_challenges.sent_at < now()-($6 * interval '1 minute')
       RETURNING email_key`,
      [
        d.cfg.agencyId,
        emailKey,
        user.rows[0]?.id ?? null,
        sha256(code),
        PRACTICE_EMAIL_CHALLENGE_TTL_MINUTES,
        PRACTICE_EMAIL_REQUEST_COOLDOWN_MINUTES,
      ],
    );
    if (!claimed.rows.length) return resetReceipt;
    const base = new URL(d.baseUrl);
    base.pathname = '/';
    base.search = '';
    base.hash = `/password-reset/${code}`;
    const subject = 'Reset your QC Platform password';
    const text = `Someone requested a password reset for a local QC Platform account associated with this address.\n\nIf you requested this and your address belongs to a local account, open this one-time link:\n${base.href}\n\nThe link expires in ${PRACTICE_EMAIL_CHALLENGE_TTL_MINUTES} minutes and works once. Agency-managed single sign-on accounts are not changed by this link. If you did not request this, ignore this email. QC Platform staff will never ask for your password.`;
    try {
      await sendEmail(email, code, subject, text);
    } catch {
      await d.db.query(
        `UPDATE practice_password_reset_challenges
         SET consumed_at=now(),sent_at=now()-($4 * interval '1 minute')
         WHERE agency_id=$1 AND email_key=$2 AND token_hash=$3`,
        [
          d.cfg.agencyId,
          emailKey,
          sha256(code),
          PRACTICE_EMAIL_REQUEST_COOLDOWN_MINUTES,
        ],
      );
      await audit.append({
        action: 'practice.password_reset.email',
        outcome: 'failure',
        detail: {reason: 'delivery_failed'},
      });
      throw new AuthError(
        'email_delivery_failed',
        'The recovery email could not be sent. Try again shortly.',
        503,
      );
    }
    await audit.append({
      action: 'practice.password_reset.email',
      outcome: 'success',
      detail: {channel: 'email'},
    });
    return resetReceipt;
  };
  const completeReset = async (req: {body: unknown}) => {
    requirePasswordRecoveryEnabled();
    const body = z
      .object({
        token: codeSchema,
        password: z.string().min(1).max(256),
      })
      .strict()
      .parse(req.body);
    const match = await d.db.query<{id: string; email: string}>(
      `SELECT u.id,u.email
       FROM practice_password_reset_challenges r
       JOIN users u ON u.id=r.user_id AND u.agency_id=r.agency_id
       WHERE r.agency_id=$1 AND r.token_hash=$2 AND r.consumed_at IS NULL
         AND r.expires_at>now() AND u.status='active' AND u.kind='human'
         AND u.password_hash IS NOT NULL AND u.provisioned_by='admin'
         AND NOT EXISTS (
           SELECT 1 FROM user_roles ur
            WHERE ur.user_id=u.id AND ur.role_id='break_glass'
         )`,
      [d.cfg.agencyId, sha256(body.token)],
    );
    const account = match.rows[0];
    if (!account) throw invalidResetCode();
    const problems = checkPasswordPolicy(
      body.password,
      account.email,
      d.cfg.auth.password.minLength,
      d.cfg.auth.password.denyCommon,
    );
    if (problems.length)
      throw new AuthError('weak_password', problems.join('; '), 400);
    const passwordHash = await hashPassword(
      body.password,
      d.cfg.auth.password.pbkdf2Iterations,
    );
    const result = await d.db.transaction(async tx => {
      const claimed = await tx.query(
        `UPDATE practice_password_reset_challenges
         SET consumed_at=now()
         WHERE agency_id=$1 AND token_hash=$2 AND user_id=$3
           AND consumed_at IS NULL AND expires_at>now()
         RETURNING user_id`,
        [d.cfg.agencyId, sha256(body.token), account.id],
      );
      if (!claimed.rows.length) throw invalidResetCode();
      const changed = await tx.query<{email: string}>(
        `UPDATE users SET password_hash=$2, must_change_password=false,
           failed_attempts=0, locked_until=NULL, last_failed_at=NULL,
           updated_at=now()
         WHERE id=$1 AND agency_id=$3 AND kind='human' AND status='active'
           AND password_hash IS NOT NULL AND provisioned_by='admin'
         RETURNING email`,
        [account.id, passwordHash, d.cfg.agencyId],
      );
      if (!changed.rows.length) throw invalidResetCode();
      await tx.query(
        `UPDATE practice_password_reset_challenges SET consumed_at=now()
         WHERE agency_id=$1 AND user_id=$2 AND consumed_at IS NULL`,
        [d.cfg.agencyId, account.id],
      );
      await tx.query(
        'UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',
        [account.id],
      );
      return {
        email: changed.rows[0].email,
        notify: await audit.appendIn(tx, {
          actorId: account.id,
          action: 'practice.password_reset',
          outcome: 'success',
          resourceType: 'user',
          resourceId: account.id,
          detail: {scheme: 'pbkdf2-sha512', sessionsRevoked: true},
        }),
      };
    });
    result.notify();
    let notificationSent = true;
    try {
      await sendEmail(
        result.email,
        '',
        'Your QC Platform password was changed',
        'The password for your local QC Platform account was changed. If you did not make this change, contact the platform administrator. Your existing sign-in sessions have ended.',
      );
    } catch {
      notificationSent = false;
      await audit.append({
        actorId: account.id,
        action: 'practice.password_reset.notice',
        outcome: 'failure',
        detail: {reason: 'delivery_failed'},
      });
    }
    return {ok: true, notificationSent};
  };
  const resetRequestOptions = (operationId: string, summary: string) => ({
    config: {
      public: true,
      rateLimit: {max: 5, timeWindow: '1 hour'},
      openapiBody: z
        .object({email: z.string().trim().email().max(254)})
        .strict(),
    },
    schema: {
      tags: ['auth'],
      operationId,
      summary,
      response: {
        200: z.object({ok: z.literal(true), message: z.string()}),
      },
    },
  });
  const resetCompleteOptions = (operationId: string, summary: string) => ({
    config: {
      public: true,
      rateLimit: {max: 10, timeWindow: '15 minutes'},
      openapiBody: z
        .object({
          token: codeSchema,
          password: z.string().min(1).max(256),
        })
        .strict(),
    },
    schema: {
      tags: ['auth'],
      operationId,
      summary,
      response: {
        200: z.object({
          ok: z.literal(true),
          notificationSent: z.boolean(),
        }),
      },
    },
  });
  app.post(
    '/api/auth/password-reset/request',
    resetRequestOptions(
      'auth.requestPasswordReset',
      'Request a password-reset link for a local account',
    ),
    requestReset,
  );
  app.post(
    '/api/auth/password-reset/complete',
    resetCompleteOptions(
      'auth.completePasswordReset',
      'Set a new password for a local account using a one-time email link',
    ),
    completeReset,
  );
  app.post(
    '/api/auth/practice/password-reset/request',
    resetRequestOptions(
      'auth.requestPracticePasswordReset',
      'Request a password-reset link for a local practice account',
    ),
    requestReset,
  );
  app.post(
    '/api/auth/practice/password-reset/complete',
    resetCompleteOptions(
      'auth.completePracticePasswordReset',
      'Set a new password using a one-time email link',
    ),
    completeReset,
  );
}

function invalidCode() {
  return new AuthError(
    'invalid_verification',
    'This verification code is invalid, expired, already used, or no longer eligible. Request a new email or sign in to your existing account.',
    400,
  );
}

function invalidResetCode() {
  return new AuthError(
    'invalid_password_reset',
    'This password-reset link is invalid, expired, already used, or no longer eligible.',
    400,
  );
}
