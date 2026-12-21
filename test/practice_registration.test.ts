// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Exercises real visitor registration, MFA sessions, storage ownership and agency API isolation.
 * @module practice_registration.test
 * @remarks Data handled: invented accounts in a disposable database and in-memory mailbox.
 * Access: real password/passkey sessions; no authentication mocks or shared records.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { apiEnv } from "./support.js";
import { randomPassword, createTestActor } from "./actor_fixture.js";
import { sha256 } from "../server/auth/crypto.js";
import { loadStateConfig } from "../server/config.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import type { PracticeWorkspace, PracticeCase } from "../shared/practice.js";
interface VisitorMe {
  practice: boolean;
  authenticated: boolean;
  permissions: string[];
  user: { id: string };
  softwareOwner: { enabled: boolean };
}

test("only the explicitly opted-in hosted profile enables visitor registration", () => {
  assert.equal(
    loadStateConfig("hosted-demonstration").auth.practiceRegistration,
    true,
  );
  for (const profile of ["demo", "training", "de"])
    assert.equal(
      loadStateConfig(profile).auth.practiceRegistration,
      false,
      profile,
    );
});

test(
  "visitor ownership verification, private work, and deny-by-default agency boundary",
  { timeout: 180_000 },
  async () => {
    const mailbox = new Map<string, string>();
    const e = await apiEnv(
      (c) => {
        c.auth.practiceRegistration = true;
      },
      undefined,
      undefined,
      {
        send: (email, code) => {
          mailbox.set(email, code);
          return Promise.resolve();
        },
      },
    );
    try {
      const agency = await createCaseEligibilityScenario(e, { caseCount: 1 });
      const before = (
        await e.db.query("SELECT id,reviewer_id,data FROM cases ORDER BY id")
      ).rows;
      const enroll = async (email: string) => {
        const password = randomPassword(email);
        const request = await e.call({}, "POST", "/api/auth/practice/request", {
          email,
        });
        assert.equal(request.status, 200);
        assert.equal(
          (await e.db.query("SELECT id FROM users WHERE email=$1", [email]))
            .rows.length,
          0,
        );
        const code = mailbox.get(email)!;
        assert.match(code, /^[A-Za-z0-9_-]{43}$/);
        const stored = (
          await e.db.query<{ token_hash: string }>(
            "SELECT token_hash FROM practice_email_challenges WHERE email=$1",
            [email],
          )
        ).rows[0];
        assert.equal(stored.token_hash, sha256(code));
        assert.notEqual(stored.token_hash, code);
        assert.equal(
          (
            await e.call({}, "POST", "/api/auth/practice/verify", {
              token: code,
              password,
              roles: ["software_owner"],
            })
          ).status,
          400,
        );
        const verify = await e.call({}, "POST", "/api/auth/practice/verify", {
          token: code,
          password,
        });
        assert.equal(verify.status, 200, JSON.stringify(verify.json));
        assert.equal(
          ((await e.call({}, "GET", "/api/auth/me")).json as VisitorMe)
            .authenticated,
          false,
        );
        assert.equal(
          (
            await e.call({}, "POST", "/api/auth/practice/verify", {
              token: code,
              password,
            })
          ).status,
          400,
        );
        const jar = await e.signin(email, password);
        const me = (await e.call(jar, "GET", "/api/auth/me")).json as VisitorMe;
        assert.equal(me.practice, true);
        assert.ok(me.permissions.includes("practice:use"));
        assert.equal(me.softwareOwner.enabled, false);
        return { jar, id: me.user.id };
      };
      const a = await enroll("visitor-one@example.test");
      const b = await enroll("visitor-two@example.test");
      assert.equal(
        (
          (await e.call(a.jar, "GET", "/api/practice"))
            .json as PracticeWorkspace
        ).cases.length,
        0,
      );
      const started = (await e.call(a.jar, "POST", "/api/practice/start", {}))
        .json as PracticeWorkspace;
      assert.equal(started.cases.length, 3);
      assert.equal(
        (
          (await e.call(a.jar, "POST", "/api/practice/start", {}))
            .json as PracticeWorkspace
        ).cases.length,
        3,
      );
      const bStarted = (await e.call(b.jar, "POST", "/api/practice/start", {}))
        .json as PracticeWorkspace;
      assert.ok(
        bStarted.cases.every((x) => !started.cases.some((y) => y.id === x.id)),
      );
      const item = started.cases.find((x) => x.templateId === "initial-month")!;
      assert.equal(
        (
          await e.call(b.jar, "PATCH", `/api/practice/cases/${item.id}`, {
            version: 1,
            note: "Intrusion",
            nextAction: "Intrusion",
            evidenceReviewed: true,
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await e.call(
            b.jar,
            "POST",
            `/api/practice/cases/${item.id}/calculate`,
            { version: 1 },
          )
        ).status,
        404,
      );
      assert.equal(
        (
          await e.call(b.jar, "POST", `/api/practice/cases/${item.id}/ready`, {
            version: 1,
          })
        ).status,
        404,
      );
      const calculated = await e.call(
        a.jar,
        "POST",
        `/api/practice/cases/${item.id}/calculate`,
        { version: 1 },
      );
      assert.equal(calculated.status, 200, JSON.stringify(calculated.json));
      const calculation = (calculated.json as PracticeCase).calculation!;
      assert.ok(calculation.proofCount > 0);
      assert.ok(calculation.rules.length > 0);
      assert.ok(
        calculation.rules.every((r: { citation: string }) => r.citation),
      );
      assert.equal(
        (
          await e.call(a.jar, "PATCH", `/api/practice/cases/${item.id}`, {
            version: 1,
            note: "",
            nextAction: "",
            evidenceReviewed: false,
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await e.call(a.jar, "POST", `/api/practice/cases/${item.id}/ready`, {
            version: 2,
          })
        ).status,
        422,
      );
      const saved = await e.call(
        a.jar,
        "PATCH",
        `/api/practice/cases/${item.id}`,
        {
          version: 2,
          note: "Reviewed budget only; eligibility remains separate.",
          nextAction: "Human review of other eligibility evidence.",
          evidenceReviewed: true,
        },
      );
      assert.equal(saved.status, 200);
      assert.equal(
        (
          await e.call(a.jar, "POST", `/api/practice/cases/${item.id}/ready`, {
            version: 3,
          })
        ).status,
        200,
      );
      const missing = started.cases.find(
        (x) => x.templateId === "missing-residency",
      )!;
      assert.equal(
        (
          await e.call(
            a.jar,
            "POST",
            `/api/practice/cases/${missing.id}/calculate`,
            { version: 1 },
          )
        ).status,
        422,
      );
      for (const status of ["skipped", "active", "complete"]) {
        const tour = await e.call(a.jar, "PUT", "/api/practice/tour", {
          step: 4,
          status,
        });
        assert.equal(tour.status, 200);
        assert.equal((tour.json as PracticeWorkspace).tour.status, status);
      }
      assert.equal(
        (
          await e.call(a.jar, "PUT", "/api/practice/tour", {
            step: 5,
            status: "active",
          })
        ).status,
        400,
      );
      const agencyJar = await e.signin(
        agency.emails.reviewerOne,
        agency.password,
      );
      assert.equal(
        (await e.call(agencyJar, "GET", "/api/practice")).status,
        403,
      );
      assert.equal(
        (
          await e.call(agencyJar, "PATCH", `/api/practice/cases/${item.id}`, {
            version: 4,
          })
        ).status,
        403,
      );
      assert.equal(
        (await e.call(agencyJar, "GET", `/api/cases/${agency.caseIds[0]}`))
          .status,
        200,
      );
      // Even a mistaken grant cannot turn the immutable visitor marker into staff or ownership.
      await e.db.query(
        "INSERT INTO user_roles (user_id,role_id) VALUES ($1,'software_owner')",
        [a.id],
      );
      const escalated = (await e.call(a.jar, "GET", "/api/auth/me"))
        .json as VisitorMe;
      assert.ok(escalated.permissions.includes("practice:use"));
      assert.equal(escalated.softwareOwner.enabled, false);
      // Practice visitors see only their own isolated sandbox cases, never real agency cases.
      const sandboxCases = await e.call(a.jar, "GET", "/api/cases");
      assert.equal(sandboxCases.status, 200);
      const sandboxIds = (sandboxCases.json as { id: string }[]).map(
        (c) => c.id,
      );
      assert.ok(sandboxIds.length >= 3);
      assert.equal(sandboxIds.includes(agency.caseIds[0]), false);
      assert.equal(
        (await e.call(a.jar, "GET", `/api/cases/${agency.caseIds[0]}`)).status,
        404,
      );
      for (const path of ["/api/admin/users", "/api/ops/status"])
        assert.equal((await e.call(a.jar, "GET", path)).status, 403, path);
      for (const path of [
        "/api/admin/users",
        "/api/transmittals/test-transmittal/approve",
        "/api/letter-batches",
        "/api/letters/test/certified-mail",
        "/api/notifications",
        "/api/break-glass/provision",
      ])
        assert.equal((await e.call(a.jar, "POST", path, {})).status, 403, path);
      assert.equal(
        (
          await e.call(
            a.jar,
            "POST",
            `/api/cases/${agency.caseIds[0]}/advance`,
            {
              version: 1,
            },
          )
        ).status,
        404,
      );
      const csrf = await e.app.inject({
        method: "POST",
        url: "/api/practice/start",
        headers: { cookie: a.jar.cookie! },
        payload: {},
      });
      assert.equal(csrf.statusCode, 403);
      assert.deepEqual(
        (
          await e.db.query(
            "SELECT id,reviewer_id,data FROM cases WHERE agency_id=$1 ORDER BY id",
            [e.cfg.agencyId],
          )
        ).rows,
        before,
      );
      const recorded = await e.db.query<{ detail: string }>(
        "SELECT detail FROM audit_log WHERE action LIKE 'practice.%'",
      );
      assert.ok(recorded.rows.length > 0);
      assert.ok(
        recorded.rows.every(
          (r) => !JSON.stringify(r.detail).includes("visitor-one@example.test"),
        ),
      );
    } finally {
      await e.app.close();
      await e.db.close();
    }
  },
);

test(
  "closed registration, delivery failure, expiry, cooldown and existing-account preservation",
  { timeout: 90_000 },
  async () => {
    let failDelivery = false;
    const codes: string[] = [];
    const e = await apiEnv(
      (c) => {
        c.auth.practiceRegistration = true;
      },
      undefined,
      undefined,
      {
        send: (_email, code) => {
          if (failDelivery) throw new Error("mail rejected");
          codes.push(code);
          return Promise.resolve();
        },
      },
    );
    try {
      const actor = await createTestActor(e, {
        email: "agency@example.test",
        name: "Agency account",
        roles: ["trainer"],
      });
      const request = (email: string) =>
        e.call({}, "POST", "/api/auth/practice/request", { email });
      const known = await request(actor.email);
      assert.equal(known.status, 200);
      assert.equal(codes.length, 1);
      assert.equal(
        (
          await e.call({}, "POST", "/api/auth/practice/verify", {
            token: codes[0],
            password: randomPassword(actor.email),
          })
        ).status,
        400,
      );
      assert.equal(
        ((await request("new@example.test")).json as { message: string })
          .message,
        (known.json as { message: string }).message,
      );
      assert.equal(codes.length, 2);
      await request("new@example.test");
      assert.equal(codes.length, 2);
      await e.db.query(
        "UPDATE practice_email_challenges SET expires_at=now()-interval '1 minute' WHERE email=$1",
        ["new@example.test"],
      );
      assert.equal(
        (
          await e.call({}, "POST", "/api/auth/practice/verify", {
            token: codes[1],
            password: randomPassword("new@example.test"),
          })
        ).status,
        400,
      );
      failDelivery = true;
      assert.equal(
        (await request("delivery-failure@example.test")).status,
        503,
      );
      assert.equal(
        (
          await e.db.query("SELECT id FROM users WHERE email=$1", [
            "delivery-failure@example.test",
          ])
        ).rows.length,
        0,
      );
      assert.equal(
        (await e.db.query("SELECT id FROM users WHERE email=$1", [actor.email]))
          .rows[0].id,
        actor.id,
      );
      e.cfg.auth.practiceRegistration = false;
      assert.equal((await request("closed@example.test")).status, 404);
      assert.equal(
        (
          await e.call({}, "POST", "/api/auth/practice/verify", {
            token: codes[0],
            password: "unused",
          })
        ).status,
        404,
      );
    } finally {
      await e.app.close();
      await e.db.close();
    }
  },
);

test(
  "practice registration sends verification mail over the Resend HTTPS API and enforces outboundHosts",
  { timeout: 90_000 },
  async () => {
    const received: {
      auth?: string;
      body: { from: string; to: string[]; subject: string; text: string };
    }[] = [];
    const srv = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        received.push({
          auth: req.headers.authorization,
          body: JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
            from: string;
            to: string[];
            subject: string;
            text: string;
          },
        });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: "re-test-email-1" }));
      });
    });
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
    const port = (srv.address() as AddressInfo).port;
    const prevKey = process.env.RESEND_API_KEY;
    const prevUrl = process.env.RESEND_API_URL;
    process.env.RESEND_API_KEY = "re_test_signup_key";
    process.env.RESEND_API_URL = `http://127.0.0.1:${port}/emails`;
    const e = await apiEnv((c) => {
      c.auth.practiceRegistration = true;
      c.brand.emailSender = "no-reply@mail.appliedpolicysystems.com";
      c.outboundHosts = [`127.0.0.1:${port}`];
    });
    try {
      const cfg = await e.call({}, "GET", "/api/auth/practice/config");
      assert.equal(cfg.status, 200);
      assert.equal((cfg.json as { available: boolean }).available, true);

      const reqRes = await e.call({}, "POST", "/api/auth/practice/request", {
        email: "https-visitor@example.test",
      });
      assert.equal(reqRes.status, 200, JSON.stringify(reqRes.json));
      assert.equal(received.length, 1);
      assert.equal(received[0].auth, "Bearer re_test_signup_key");
      assert.equal(
        received[0].body.from,
        "no-reply@mail.appliedpolicysystems.com",
      );
      assert.deepEqual(received[0].body.to, ["https-visitor@example.test"]);
      assert.equal(
        received[0].body.subject,
        "Verify your QC Platform practice account",
      );
      const match = /\/#\/register\/verify\/([A-Za-z0-9_-]{43})/.exec(
        received[0].body.text,
      );
      assert.ok(match, received[0].body.text);

      // Removing the Resend host from outboundHosts blocks delivery and creates no account.
      e.cfg.outboundHosts = [];
      const blocked = await e.call({}, "POST", "/api/auth/practice/request", {
        email: "blocked-visitor@example.test",
      });
      assert.equal(blocked.status, 503);
      assert.equal(received.length, 1);
    } finally {
      if (prevKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevKey;
      if (prevUrl === undefined) delete process.env.RESEND_API_URL;
      else process.env.RESEND_API_URL = prevUrl;
      await e.app.close();
      await e.db.close();
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  },
);
