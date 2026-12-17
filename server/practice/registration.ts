// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Email ownership confirmation for explicitly enabled visitor registration.
 * @module practice/registration
 * @see https://cheatsheetseries.owasp.org/cheatsheets/Email_Validation_and_Verification_Cheat_Sheet.html
 * @remarks Data handled: email, hashed single-use challenges and hashed passwords; no secrets logged.
 * Access: explicit deployment opt-in, email ownership and normal password/passkey sign-in.
 */
import {randomUUID} from 'node:crypto';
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

const receipt = {
  ok: true,
  message:
    'If this address can register, a verification email will arrive shortly. Check your inbox and spam folder. Existing account holders should sign in.',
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
       VALUES ($1,$2,$3,now()+interval '30 minutes')
       ON CONFLICT (agency_id,email) DO UPDATE SET token_hash=$3,
         expires_at=now()+interval '30 minutes',sent_at=now(),consumed_at=NULL
       WHERE practice_email_challenges.sent_at < now()-interval '5 minutes'
       RETURNING token_hash`,
        [d.cfg.agencyId, email, sha256(code)],
      );
      // Send the same email even for existing accounts so provider timing cannot
      // reveal membership. Verification refuses any existing account atomically.
      if (!challenge.rows.length) return receipt;
      try {
        if (d.practiceEmail) await d.practiceEmail.send(email, code);
        else {
          const base = new URL(d.baseUrl);
          base.pathname = '/';
          base.search = '';
          base.hash = `/register/verify/${code}`;
          const subject = 'Verify your QC Platform practice account';
          const text = `You requested a private practice account on ${d.cfg.brand.product}.\n\nOpen ${base.href}\n\nOr paste this verification code into the registration screen:\n${code}\n\nThis code expires in 30 minutes and works once. It confirms your email only; it does not sign you in or change an existing account. If you already have an account, sign in instead. If you did not request this, ignore this email.`;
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
          } else {
            checkOutbound(process.env.SMTP_URL!, d.cfg.outboundHosts);
            await mail!.sendMail({
              from: d.cfg.brand.emailSender,
              to: email,
              subject,
              text,
            });
          }
        }
      } catch {
        // Do not log the provider error: SMTP errors can contain the address or message.
        await d.db.query(
          "UPDATE practice_email_challenges SET consumed_at=now(),sent_at=now()-interval '5 minutes' WHERE agency_id=$1 AND email=$2 AND token_hash=$3",
          [d.cfg.agencyId, email, sha256(code)],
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
}

function invalidCode() {
  return new AuthError(
    'invalid_verification',
    'This verification code is invalid, expired, already used, or no longer eligible. Request a new email or sign in to your existing account.',
    400,
  );
}
