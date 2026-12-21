// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file WebAuthn passkey and security-key registration and sign-in checks, with short-lived challenges stored in the database.
 * @module auth/webauthn
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Public keys, credential ids, counters and labels; no private keys. Challenges expire after 5 minutes and are deleted on use.
 * Access: enforced by caller: needs a session that has passed the first step; registration is refused while a second factor is still pending, and from a fully signed-in session needs a second sign-in step within auth.mfa.stepUpMinutes (AuthService.mustMayAddMethod); the person gets an account notice when a key is added that way.
 */
import {
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { Audit } from "../audit/chain.js";
import type { AuthService, SessionInfo } from "./service.js";
import { AuthError } from "./service.js";
import { token } from "./crypto.js";

export class WebAuthn {
  constructor(
    private db: Db,
    private audit: Audit,
    private auth: AuthService,
    private rp: { id: string; name: string; origin: string },
  ) {}

  private async putChallenge(userId: string, kind: string, value: string) {
    const id = token(12);
    await this.db.query(
      "INSERT INTO challenges (id, user_id, kind, value, expires_at) VALUES ($1,$2,$3,$4,$5)",
      [id, userId, kind, value, new Date(Date.now() + 5 * 60_000)],
    );
  }
  private async takeChallenge(userId: string, kind: string) {
    const c = await one<{
      id: string;
      user_id: string | null;
      kind: string;
      value: string;
      expires_at: Date;
    }>(
      this.db,
      "SELECT * FROM challenges WHERE user_id=$1 AND kind=$2 AND expires_at > now() ORDER BY expires_at DESC LIMIT 1",
      [userId, kind],
    );
    if (!c)
      throw new AuthError("no_challenge", "Request expired. Start again.", 400);
    await this.db.query("DELETE FROM challenges WHERE user_id=$1 AND kind=$2", [
      userId,
      kind,
    ]);
    return c.value;
  }

  async registerOptions(s: SessionInfo, email: string) {
    this.auth.mustMayAddMethod(s);
    const creds = await q<{ id: string; transports: string | null }>(
      this.db,
      "SELECT id, transports FROM webauthn_credentials WHERE user_id=$1",
      [s.userId],
    );
    const opts = await generateRegistrationOptions({
      rpName: this.rp.name,
      rpID: this.rp.id,
      userName: email,
      userID: new TextEncoder().encode(s.userId),
      attestationType: "none",
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "required",
      },
      excludeCredentials: creds.map((c) => ({
        id: c.id,
        transports: c.transports ? JSON.parse(c.transports) : undefined,
      })),
    });
    await this.putChallenge(s.userId, "webauthn-reg", opts.challenge);
    return opts;
  }
  async registerVerify(
    s: SessionInfo,
    response: RegistrationResponseJSON,
    label?: string,
  ) {
    // Checked again here, so a stage or step-up that lapsed since the options does not add a key.
    this.auth.mustMayAddMethod(s);
    const expectedChallenge = await this.takeChallenge(
      s.userId,
      "webauthn-reg",
    );
    const v = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: this.rp.origin,
      expectedRPID: this.rp.id,
      requireUserVerification: true,
    });
    if (!v.verified || !v.registrationInfo)
      throw new AuthError(
        "webauthn_failed",
        "Security key could not be verified",
        401,
      );
    const c = v.registrationInfo.credential;
    await this.db.query(
      "INSERT INTO webauthn_credentials (id, user_id, public_key, counter, transports, label) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        c.id,
        s.userId,
        Buffer.from(c.publicKey).toString("base64url"),
        c.counter,
        JSON.stringify(c.transports ?? []),
        label ?? "Passkey",
      ],
    );
    await this.auth.promote(s.idHash, 2);
    await this.audit.append({
      actorId: s.userId,
      action: "auth.mfa.enroll",
      outcome: "success",
      detail: { method: "webauthn" },
    });
    await this.auth.noteMethodAdded(s, "webauthn");
  }
  async authOptions(s: SessionInfo) {
    const creds = await q<{ id: string; transports: string | null }>(
      this.db,
      "SELECT id, transports FROM webauthn_credentials WHERE user_id=$1",
      [s.userId],
    );
    if (!creds.length)
      throw new AuthError("no_credentials", "No security key registered", 400);
    const opts = await generateAuthenticationOptions({
      rpID: this.rp.id,
      userVerification: "required",
      allowCredentials: creds.map((c) => ({
        id: c.id,
        transports: c.transports ? JSON.parse(c.transports) : undefined,
      })),
    });
    await this.putChallenge(s.userId, "webauthn-auth", opts.challenge);
    return opts;
  }
  async authVerify(
    s: SessionInfo,
    response: AuthenticationResponseJSON,
    purpose: "login" | "stepup",
  ) {
    const expectedChallenge = await this.takeChallenge(
      s.userId,
      "webauthn-auth",
    );
    const cred = await one<{
      id: string;
      user_id: string;
      public_key: string;
      counter: number;
      transports: string | null;
      label: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM webauthn_credentials WHERE id=$1 AND user_id=$2",
      [response?.id, s.userId],
    );
    if (!cred)
      throw new AuthError(
        "unknown_credential",
        "Security key is not registered for this account",
        401,
      );
    const v = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: this.rp.origin,
      expectedRPID: this.rp.id,
      requireUserVerification: true,
      credential: {
        id: cred.id,
        publicKey: new Uint8Array(Buffer.from(cred.public_key, "base64url")),
        counter: Number(cred.counter),
        transports: cred.transports ? JSON.parse(cred.transports) : undefined,
      },
    });
    if (!v.verified) {
      await this.audit.append({
        actorId: s.userId,
        action: `auth.mfa.${purpose}`,
        outcome: "failure",
        detail: { method: "webauthn" },
      });
      throw new AuthError(
        "webauthn_failed",
        "Security key could not be verified",
        401,
      );
    }
    await this.db.query(
      "UPDATE webauthn_credentials SET counter=$2 WHERE id=$1",
      [cred.id, v.authenticationInfo.newCounter],
    );
    await this.auth.promote(s.idHash, 2);
    await this.audit.append({
      actorId: s.userId,
      action: `auth.mfa.${purpose}`,
      outcome: "success",
      detail: { method: "webauthn" },
    });
  }
}
