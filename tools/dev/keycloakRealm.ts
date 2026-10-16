// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Writes dev/keycloak/qc-demo-realm.json: a Keycloak realm for development with one group per human role and the demonstration staff as users, so sign-in can be tested the way a State runs it (OIDC through an identity provider).
 * @module tools/dev/keycloakRealm
 * @see DE-7.1 to DE-7.3; docs/KEYCLOAK.md
 * @remarks
 * Data handled: the invented demonstration users, the first-name and last-name attributes the realm maps for them, and their shared demonstration password; nothing real. The client secret is a fixed development value, never for a real deployment.
 * Access: none - a developer runs it with `npm run keycloak:realm`.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { DEMO_IEE_STAFF, DEMO_PASSWORD, DEMO_USERS } from "../demo/seed.js";

/** Group name for a role, as the identity provider sends it in the `groups` claim. The development State maps each one back to its role. */
export const groupFor = (role: string) => `qcp-${role}`;
export const DEV_CLIENT_ID = "qc-platform";
export const DEV_CLIENT_SECRET =
  "example-dev-only-qc-platform-client-secret";
export const DEV_REALM = "qc-demo";

/** The human roles from the shared policy. Service roles sign in with keys, so they get no group. */
export function humanRoles(): string[] {
  const base = JSON.parse(
    readFileSync(
      new URL("../../config/policy/base.json", import.meta.url),
      "utf8",
    ),
  );
  return Object.entries(base.roles as Record<string, { kind: string }>)
    .filter(([, r]) => r.kind === "human")
    .map(([k]) => k);
}

export function buildRealm(appBaseUrl = "http://localhost:3000") {
  const users = [
    ...DEMO_USERS.map((u) => ({
      email: u.email,
      name: u.name,
      roles: u.roles,
      staffRef: undefined as string | undefined,
    })),
    ...DEMO_IEE_STAFF.map((u) => ({
      email: u.email,
      name: u.name,
      roles: [u.role],
      staffRef: u.staffRef,
    })),
  ];
  const profile = {
    attributes: [
      {
        name: "username",
        displayName: "${username}",
        validations: { length: { min: 3, max: 255 } },
        permissions: { view: ["admin", "user"], edit: ["admin"] },
      },
      {
        name: "email",
        displayName: "${email}",
        validations: { email: {} },
        required: { roles: ["user"] },
        permissions: { view: ["admin", "user"], edit: ["admin"] },
      },
      {
        name: "firstName",
        displayName: "${firstName}",
        permissions: { view: ["admin", "user"], edit: ["admin"] },
      },
      {
        name: "lastName",
        displayName: "${lastName}",
        permissions: { view: ["admin", "user"], edit: ["admin"] },
      },
      {
        name: "staff_id",
        displayName: "Eligibility system staff id",
        permissions: { view: ["admin"], edit: ["admin"] },
      },
    ],
    groups: [],
  };
  return {
    realm: DEV_REALM,
    displayName: "QC Platform (development)",
    enabled: true,
    sslRequired: "external",
    registrationAllowed: false,
    resetPasswordAllowed: false,
    bruteForceProtected: true,
    failureFactor: 5,
    passwordPolicy: "length(14)",
    components: {
      "org.keycloak.userprofile.UserProfileProvider": [
        {
          providerId: "declarative-user-profile",
          subComponents: {},
          config: { "kc.user.profile.config": [JSON.stringify(profile)] },
        },
      ],
    },
    clients: [
      {
        clientId: DEV_CLIENT_ID,
        name: "QC Platform",
        enabled: true,
        protocol: "openid-connect",
        publicClient: false,
        clientAuthenticatorType: "client-secret",
        secret: DEV_CLIENT_SECRET,
        standardFlowEnabled: true,
        directAccessGrantsEnabled: false,
        implicitFlowEnabled: false,
        serviceAccountsEnabled: false,
        redirectUris: [`${appBaseUrl}/api/auth/oidc/keycloak/callback`],
        webOrigins: [appBaseUrl],
        frontchannelLogout: false,
        attributes: {
          "pkce.code.challenge.method": "S256",
          "backchannel.logout.url": `${appBaseUrl}/api/auth/oidc/keycloak/backchannel-logout`,
          "backchannel.logout.session.required": "true",
          "backchannel.logout.revoke.offline.tokens": "false",
        },
        protocolMappers: [
          {
            name: "groups",
            protocol: "openid-connect",
            protocolMapper: "oidc-group-membership-mapper",
            config: {
              "full.path": "false",
              "id.token.claim": "true",
              "access.token.claim": "false",
              "userinfo.token.claim": "true",
              "claim.name": "groups",
            },
          },
          {
            name: "staff_id",
            protocol: "openid-connect",
            protocolMapper: "oidc-usermodel-attribute-mapper",
            config: {
              "user.attribute": "staff_id",
              "claim.name": "staff_id",
              "jsonType.label": "String",
              "id.token.claim": "true",
              "access.token.claim": "false",
              "userinfo.token.claim": "true",
            },
          },
        ],
      },
    ],
    groups: humanRoles().map((r) => ({ name: groupFor(r) })),
    users: users.map((u) => {
      const [first, ...rest] = u.name.split(" ");
      return {
        username: u.email,
        email: u.email,
        emailVerified: true,
        enabled: true,
        firstName: first,
        lastName: rest.join(" ") || first,
        ...(u.staffRef ? { attributes: { staff_id: [u.staffRef] } } : {}),
        credentials: [
          { type: "password", value: DEMO_PASSWORD, temporary: false },
        ],
        groups: u.roles.map((r) => `/${groupFor(r)}`),
      };
    }),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = new URL("../../dev/keycloak/", import.meta.url);
  mkdirSync(out, { recursive: true });
  writeFileSync(
    new URL("qc-demo-realm.json", out),
    JSON.stringify(buildRealm(process.env.APP_BASE_URL), null, 2) + "\n",
  );
  console.log("Wrote dev/keycloak/qc-demo-realm.json");
}
