// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Loads and validates a jurisdiction's configuration (deployment.json and policy.json, merged over the shared base policy) and checks invariants such as human-only decision gates and that every host the deployment file names for an outbound call is on its outboundHosts list (X-21.1).
 * @module config
 * @see X-1.1 (named in this file); X-21.1; settings/policy/base.json; settings/agencies
 * @remarks
 * Data handled: none - roles, workflow and policy settings only; provider secrets are read from the environment by other files.
 * Access: none - read at start-up. software:own is reserved to the unscoped human software-owner role. An agency's brand color must be a USWDS system color. It checks that the finding permissions (finding:read:own, finding:read:team) belong only to staff-scoped roles, that case:read:grade belongs only to reviewer roles, and that every page key in a role's `menu.main` is a real page, that `gradeReads` names only the agency's grades and never lets a grade read itself. QA-lead roles must hold sample:manage. It checks that gate HG-14 (privileged role grant) exists and asks for a fresh second factor, that every role holding user:admin and the roles that decide gates HG-13 and HG-14 are in accountManagement.privilegedRoles, and that HG-14's role does not hold user:admin.
 */
import { deliveredJurisdictions } from "./rules/jurisdictions.js";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { stageProblems } from "./domain/stages.js";
import { PAGES } from "./domain/page_registry.js";
import { OutboundHost, hostAllowed } from "./outbound.js";
import { hostedProviderUrl } from "./domain/llm/provider.js";
import type { OidcProvider, SamlProvider } from "./auth/federation.js";
import {
  DEFAULT_DESIGN_SYSTEM,
  isDesignSystemId,
} from "../shared/design_systems.js";
import {
  OPTIONAL_PRODUCT_MODULE_IDS,
  TENANT_BRAND_FIELDS,
} from "../shared/white_label.js";
import { comparePaths } from "./reference_data_storage/reference_manifest.js";

/** The USWDS system color palette, copied from @uswds/uswds 3.14.0, used to check an agency's brand color. */
const USWDS_COLORS = new Set<string>(
  (
    JSON.parse(
      readFileSync(
        resolve(
          dirname(fileURLToPath(import.meta.url)),
          "../settings/design/uswds-system-colors.json",
        ),
        "utf8",
      ),
    ) as { colors: string[] }
  ).colors,
);
export const USWDS_SYSTEM_COLORS = [...USWDS_COLORS].sort(comparePaths);
function contrastAgainstWhite(value: string) {
  const [r, g, b] = value
    .slice(1)
    .match(/.{2}/g)!
    .map((hex) => Number.parseInt(hex, 16) / 255)
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (luminance + 0.05);
}
export const USWDS_ACCESSIBLE_ACCENTS = USWDS_SYSTEM_COLORS.filter(
  (color) => contrastAgainstWhite(color) >= 4.5,
);
export const isAccessibleUswdsSystemColor = (value: string) =>
  USWDS_ACCESSIBLE_ACCENTS.includes(value.toLowerCase());
/** A 24-hour clock time "HH:MM". Matches "08:00" and "23:59"; rejects "24:00", "8:00" and "08:60".
 * https://regex101.com/?flavor=javascript&regex=%5E%28%5B01%5D%5Cd%7C2%5B0-3%5D%29%3A%5B0-5%5D%5Cd%24&flags=gm&testString=08%3A00%0A23%3A59%0A24%3A00%0A8%3A00%0A08%3A60 */
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Seconds the reference data download may take before it is stopped. */
const REFERENCE_DATA_DOWNLOAD_SECONDS = 600;
/** A six-digit hex color, any letter case. Matches "#1a4480" and "#1A4480"; rejects "#fff" and "1a4480".
 * https://regex101.com/?flavor=javascript&regex=%5E%23%5B0-9a-f%5D%7B6%7D%24&flags=gim&testString=%231a4480%0A%231A4480%0A%23fff%0A1a4480 */
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
/** A path on this site: one leading slash, then no spaces. Matches "/logo.svg"; rejects "//cdn.example/logo.svg" and "logo.svg".
 * https://regex101.com/?flavor=javascript&regex=%5E%5C%2F%5B%5E%5Cs%2F%5D%5B%5E%5Cs%5D%2A%24&flags=gm&testString=%2Flogo.svg%0A%2F%2Fcdn.example%2Flogo.svg%0Alogo.svg */
const SITE_PATH = /^\/[^\s/][^\s]*$/;
/** A plain https address with no user name. Matches "https://dhss.delaware.gov"; rejects "http://dhss.delaware.gov" and "https://user@host".
 * https://regex101.com/?flavor=javascript&regex=%5Ehttps%3A%5C%2F%5C%2F%5B%5E%5Cs%40%5D%2B%24&flags=gm&testString=https%3A%2F%2Fdhss.delaware.gov%0Ahttp%3A%2F%2Fdhss.delaware.gov%0Ahttps%3A%2F%2Fuser%40host */
const HTTPS_ADDRESS = /^https:\/\/[^\s@]+$/;
/** The embedding server gets the agency's key, so it must use https; plain http only for a server on the same machine. No user or password in the address. */
const EMBED_ADDRESS =
  /^(https:\/\/[^\s@]+|http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/[^\s@]*)?)$/;
/** An environment variable name: capital letter first, then capitals, digits or underscores. Matches "SCIM_TOKEN"; rejects "scim_token" and "1TOKEN".
 * https://regex101.com/?flavor=javascript&regex=%5E%5BA-Z%5D%5BA-Z0-9_%5D%2A%24&flags=gm&testString=SCIM_TOKEN%0Ascim_token%0A1TOKEN */
const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;

/** Bounds and default of `sampling.undersampleLimitPct`, in percent (7 CFR 275.11(c)(2); the agency sets what "excessive" is). */
const UNDERSAMPLE_LIMIT = { min: 0, max: 50, default: 5 } as const;
const Duty = z.object({ text: z.string(), source: z.string() });
const Role = z.object({
  kind: z.enum(["human", "service"]),
  casework: z.boolean(),
  readOnly: z.boolean().optional(),
  postTransmissionOnly: z.boolean().optional(),
  officeScoped: z.boolean().optional(),
  /** IEE staff see only results about their own cases ('self') or their team's ('team'), and only after transmission. */
  staffScoped: z.enum(["self", "team"]).optional(),
  permissions: z.array(z.string()),
  /**
   * The start page and short menu for people in this role. `start` is the kind of start page; `main` lists page keys, main tasks first, and every other page the person may open goes under "More". It never grants access: the server drops any key the person cannot open. A role without `menu` keeps the full menu and Home.
   */
  menu: z
    .object({
      start: z.enum(["director", "manager", "reviewer", "policy"]),
      main: z
        .array(z.string().trim().min(1))
        .refine((keys) => new Set(keys).size === keys.length, {
          message: "main lists a page key twice",
        }),
    })
    .optional(),
  duties: z.array(Duty),
});
const Gate = z.object({
  id: z.string(),
  name: z.string(),
  decides: z.string(),
  requiredRole: z.string(),
  stepUp: z.boolean(),
  reasonRequired: z.boolean(),
  systemMayDecide: z.boolean(),
  scope: z.string().optional(),
});
const RoleId = z
  .string()
  .regex(
    /^[a-z0-9_]+$/,
    "a role id uses lowercase letters, digits and underscores",
  );

/** The roles a agency has named for a job, as a list of ids. */
export function rolesFor(
  cfg: Pick<AgencyConfig, "roleFunctions"> &
    Partial<Pick<AgencyConfig, "roles">>,
  fn: keyof AgencyConfig["roleFunctions"],
): string[] {
  return cfg.roles?.software_owner?.kind === "human"
    ? [...new Set([...cfg.roleFunctions[fn], "software_owner"])]
    : cfg.roleFunctions[fn];
}

/** A role's display name: the agency's own word for it in `vocabulary` when it has one, otherwise the role id made readable ("system_admin" becomes "System admin"). The portal's roleName in portal/lib/api.ts gives the same result. */
export function roleName(
  cfg: Pick<AgencyConfig, "vocabulary">,
  role: string,
): string {
  const own = cfg.vocabulary[role];
  if (own) return own;
  const t = role
    .split("_")
    .map((w) => (["qc", "qa", "fna", "iee"].includes(w) ? w.toUpperCase() : w))
    .join(" ");
  return t ? t[0].toUpperCase() + t.slice(1) : role;
}

/** The same list as quoted SQL values. Ids are checked against a strict pattern when the configuration loads. */
export function roleSql(
  cfg: Pick<AgencyConfig, "roleFunctions">,
  fn: keyof AgencyConfig["roleFunctions"],
): string {
  return rolesFor(cfg, fn)
    .map((r) => `'${r}'`)
    .join(",");
}

/** A language code: a primary tag of two or three letters, then an optional subtag, such as "en", "es" or "pt-BR". */
const LANGUAGE_CODE = /^[a-z]{2,3}(-[A-Za-z]{2,8})?$/;
/** The words a household message uses in one language. `caseLabel` opens the message ("Case C-1: ..."), `callLabel` comes before the contact number, and `stopLine` ends an SMS. */
const MessageWords = z
  .object({
    caseLabel: z.string().trim().min(1).max(20),
    callLabel: z.string().trim().min(1).max(20),
    stopLine: z.string().trim().min(1).max(80),
  })
  .strict();
/** The English text. Its words equal the text the platform sent before the setting existed. */
const ENGLISH_MESSAGE_TEXT = {
  en: {
    caseLabel: "Case",
    callLabel: "Call",
    stopLine: "Reply STOP to opt out.",
  },
};

export const AgencyConfigSchema = z.object({
  agencyId: z.string(),
  /** Operator-owned deployment declaration and allowlist. It contains identifiers only, never provider URLs or credentials. */
  deploymentProfile: z
    .object({
      id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/i),
      dataBoundary: z.enum(["shared_database", "agency_dedicated"]),
      allowedDesignSystems: z
        .array(z.string().min(1).max(64))
        .min(1)
        .default([DEFAULT_DESIGN_SYSTEM]),
      editableBrandFields: z.array(z.enum(TENANT_BRAND_FIELDS)).default([]),
      availableModules: z
        .array(z.enum(OPTIONAL_PRODUCT_MODULE_IDS))
        .default([]),
      defaultModules: z.array(z.enum(OPTIONAL_PRODUCT_MODULE_IDS)).default([]),
      editableModules: z.array(z.enum(OPTIONAL_PRODUCT_MODULE_IDS)).default([]),
    })
    .superRefine((profile, ctx) => {
      const unique = (values: readonly string[], path: string) => {
        if (new Set(values).size !== values.length)
          ctx.addIssue({
            code: "custom",
            path: [path],
            message: "List each value once",
          });
      };
      unique(profile.allowedDesignSystems, "allowedDesignSystems");
      unique(profile.editableBrandFields, "editableBrandFields");
      unique(profile.availableModules, "availableModules");
      unique(profile.defaultModules, "defaultModules");
      unique(profile.editableModules, "editableModules");
      if (!profile.allowedDesignSystems.includes(DEFAULT_DESIGN_SYSTEM))
        ctx.addIssue({
          code: "custom",
          path: ["allowedDesignSystems"],
          message: `${DEFAULT_DESIGN_SYSTEM} must remain available as the fallback`,
        });
      for (const id of profile.allowedDesignSystems)
        if (!isDesignSystemId(id))
          ctx.addIssue({
            code: "custom",
            path: ["allowedDesignSystems"],
            message: `Design system "${id}" is not installed in this application`,
          });
      for (const id of profile.defaultModules)
        if (!profile.availableModules.includes(id))
          ctx.addIssue({
            code: "custom",
            path: ["defaultModules"],
            message: `Default module "${id}" is not available in this deployment`,
          });
      for (const id of profile.editableModules)
        if (!profile.availableModules.includes(id))
          ctx.addIssue({
            code: "custom",
            path: ["editableModules"],
            message: `Editable module "${id}" is not available in this deployment`,
          });
    })
    .optional(),
  brand: z.object({
    product: z.string(),
    agency: z.string(),
    jurisdictionFips: z.string(),
    jurisdictionName: z.string(),
    jurisdictionId: z.string().length(2).optional(),
    /** Set true to run on Federal rules alone, on purpose. Without it, a production deployment must name its jurisdiction. */ federalOnly:
      z.boolean().optional(),
    /** Menu brand color. It must be a USWDS system color (settings/design/uswds-system-colors.json), so every agency stays inside the federal design system. */
    accent: z
      .string()
      .regex(HEX_COLOR, "Use a six-digit hex color")
      .refine(
        isAccessibleUswdsSystemColor,
        "Use a U.S. Web Design System color with at least 4.5:1 contrast on white",
      ),
    /** Where the agency's logo is served from: a path on this site that starts with one slash, because the page security policy blocks images from other hosts. Screens show the agency name as text when it is empty. */
    logoUrl: z
      .string()
      .trim()
      .max(300)
      .regex(SITE_PATH, "Use a path on this site that starts with /")
      .optional(),
    /** The agency's public web address, shown in the footer. */
    webAddress: z
      .string()
      .trim()
      .max(300)
      .regex(HTTPS_ADDRESS, "Use a plain https address")
      .optional(),
    /** The address every email from the platform comes from: household notifications, staff alerts and security notices. Email is refused until it is set. */
    emailSender: z.string().trim().max(200).email().optional(),
    /** The agency's own legal footer text, shown on every screen in production. */
    legalFooter: z.string().trim().max(600).optional(),
    /** Where staff get help: a phone number and an email, shown in the footer. */
    helpPhone: z.string().trim().max(40).optional(),
    helpEmail: z.string().trim().max(200).email().optional(),
    /** The agency's accessibility statement and privacy notice, linked from the footer. */
    accessibilityUrl: z
      .string()
      .trim()
      .max(300)
      .regex(HTTPS_ADDRESS, "Use a plain https address")
      .optional(),
    privacyUrl: z
      .string()
      .trim()
      .max(300)
      .regex(HTTPS_ADDRESS, "Use a plain https address")
      .optional(),
    /** One line on how to get help in another language, shown in the footer. */
    languageAccessNotice: z.string().trim().max(300).optional(),
    /** The vendor appears on screens, letters and exports only when the agency keeps it: set both. */
    vendorName: z.string().trim().min(2).max(120).optional(),
    showVendor: z.boolean().optional(),
  }),
  vocabulary: z.record(z.string(), z.string()),
  roles: z.record(z.string(), Role),
  /** Reserved software ownership. Solo approval is an explicit exception, not an agency administrator privilege. */
  softwareOwnership: z
    .object({
      soloApproval: z.boolean().default(false),
      localSignIn: z.boolean().default(false),
    })
    .prefault({}),
  roleExclusions: z.array(z.tuple([z.string(), z.string()])),
  /** Which of this agency's roles do each job the product needs done (for example, who counts as a reviewer or QA lead). An agency renames or adds roles here, not in code. */
  roleFunctions: z.object({
    reviewer: z.array(RoleId).min(1),
    supervisor: z.array(RoleId).min(1),
    qaLead: z.array(RoleId).min(1),
  }),
  separationOfDuties: z.array(
    z.object({
      id: z.string(),
      action: z.string(),
      rule: z.string(),
      text: z.string(),
    }),
  ),
  humanGates: z.array(Gate),
  network: z
    .object({
      /** Reverse proxies between the internet and the server (a host such as Render counts as 1). 0 means none: the server trusts no forwarded address, so a client cannot fake its address. With 1 or more, the server reads the client address that many steps from the right of X-Forwarded-For, so the 20 tries a minute per address on sign-in count each person instead of the proxy. Set it to the real number: a value above the truth lets a client fake its address. TRUSTED_PROXIES, when set, takes the place of this value. */
      proxyHops: z.number().int().min(0).max(5).default(0),
    })
    .default({ proxyHops: 0 }),
  /** Audit log keying. With `requireKey` on, the server refuses to start unless QCP_AUDIT_KEY (64 hex characters) is set, so every audit row is HMAC-SHA-256 keyed (NIST SP 800-53 AU-9, AU-10). Off by default so an existing deployment starts until it has a key; turn it on once the key is in the secret store. */
  audit: z
    .object({ requireKey: z.boolean().default(false) })
    .default({ requireKey: false }),
  /** How often each background job checks for work, and how long one server holds a job. These are operating settings, not federal rules: the defaults match the values the service used before they were settings. The break-glass expiry and access change sweeps stay at 5 minutes or less so an expired emergency account is closed promptly (NIST SP 800-53 AC-2(2)). */
  background: z
    .object({
      intervalSeconds: z
        .object({
          auditCheckpoint: z.number().int().min(60).max(86400).default(3600),
          breakGlassExpiry: z.number().int().min(10).max(300).default(60),
          accessChanges: z.number().int().min(10).max(300).default(60),
          accountWatch: z.number().int().min(10).max(3600).default(300),
          documentScanRecovery: z.number().int().min(10).max(3600).default(30),
          alerts: z.number().int().min(10).max(86400).default(900),
          flaggedCases: z.number().int().min(60).max(86400).default(3600),
          aiGovernanceReviews: z
            .number()
            .int()
            .min(60)
            .max(86400)
            .default(3600),
          modelMonitoring: z.number().int().min(3600).max(86400).default(86400),
          extraChecks: z.number().int().min(60).max(86400).default(3600),
          trainingRefreshers: z.number().int().min(60).max(86400).default(3600),
          householdNotifications: z
            .number()
            .int()
            .min(10)
            .max(3600)
            .default(60),
          householdReminders: z.number().int().min(60).max(86400).default(3600),
        })
        .default({
          auditCheckpoint: 3600,
          breakGlassExpiry: 60,
          accessChanges: 60,
          accountWatch: 300,
          documentScanRecovery: 30,
          alerts: 900,
          flaggedCases: 3600,
          aiGovernanceReviews: 3600,
          modelMonitoring: 86400,
          extraChecks: 3600,
          trainingRefreshers: 3600,
          householdNotifications: 60,
          householdReminders: 3600,
        }),
      /** When a server stops mid-run, no other server takes the job until this many seconds pass. A job that runs longer than this can start a second time on another server, so keep it above the longest run. */
      leaseSeconds: z.number().int().min(60).max(7200).default(900),
    })
    .default({
      intervalSeconds: {
        auditCheckpoint: 3600,
        breakGlassExpiry: 60,
        accessChanges: 60,
        accountWatch: 300,
        documentScanRecovery: 30,
        alerts: 900,
        flaggedCases: 3600,
        aiGovernanceReviews: 3600,
        modelMonitoring: 86400,
        extraChecks: 3600,
        trainingRefreshers: 3600,
        householdNotifications: 60,
        householdReminders: 3600,
      },
      leaseSeconds: 900,
    }),
  auth: z.object({
    /** Explicit opt-in for this service only. Agency deployments stay closed by default. */
    practiceRegistration: z.boolean().default(false),
    /** Who may sign in with an email and password held by the platform. off: nobody; everyone uses the agency's identity provider. break_glass_only: only the break-glass administrator (NIST 800-53 AC-2(2), DE-7.7). demo: any local account; test and training deployments only. */
    localSignIn: z
      .enum(["off", "break_glass_only", "demo"])
      .default("break_glass_only"),
    password: z.object({
      /** Minimum password length used until the platform owner saves one. Whole number, 6 to 64: the server floor is 6. Graham O'Neill set 8 on 2026-12-19; NIST SP 800-63B-4 sec. 3.1.1.2 asks for 15 for password-only sign-in and 8 with a second factor. */
      minLength: z.number().int().min(6).max(64),
      denyCommon: z.boolean(),
      /** PBKDF2-HMAC-SHA-512 iterations for platform-held passwords. 210,000 is the OWASP figure; tests lower it for speed. */
      pbkdf2Iterations: z.number().int().min(1000).default(210_000),
    }),
    lockout: z.object({
      /** Wrong attempts before the lock. Whole number, 1 to 100: NIST SP 800-63B-4 sec. 3.2.2 caps consecutive failures at 100. */
      maxFailures: z.number().int().min(1).max(100),
      /** Minutes the account stays locked. At least 1, so the lock cannot be set to zero by mistake. IRS Publication 1075 AC-7 (federal tax information) says the lock lasts 15 minutes or until an administrator releases it. */
      lockMinutes: z.number().int().min(1),
      /** Minutes a wrong attempt counts toward the lock. A wrong attempt older than this no longer counts, so one person cannot be locked out by guesses spread over days. IRS Publication 1075 AC-7 counts 3 consecutive failures in 120 minutes. */
      windowMinutes: z.number().int().min(1).default(120),
    }),
    session: z.object({
      /** Minutes without use before a session ends. Whole minutes, 1 to 60: NIST SP 800-63B-4 sec. 2.2.3 says the AAL2 inactivity timeout SHOULD be no more than 1 hour. */
      idleMinutes: z.number().int().min(1).max(60),
      /** Hours a session may last however busy it is. Whole hours, 1 to 24: NIST SP 800-63B-4 sec. 2.2.3 says the AAL2 overall reauthentication timeout SHOULD be no more than 24 hours. */
      absoluteHours: z.number().int().min(1).max(24),
      cookie: z.string(),
      /** Minutes a session that came from a jurisdiction identity provider may run before it goes back to that provider to confirm the person is still allowed in. At most 60: this is the platform's own limit for NIST 800-53 AC-2(13) (FedRAMP notice 0013 removes the assigned value), and providers that send no switch-off signal are covered only by this check. */
      idpRecheckMinutes: z.number().int().min(1).max(60).default(60),
    }),
    mfa: z.object({
      requiredForAll: z.boolean(),
      methods: z.array(z.string()),
      stepUpMinutes: z.number(),
      /**
       * Roles that may use an authenticator app (TOTP) code as their second factor. Empty by default, so every staff role uses a passkey or security key (WebAuthn; a synced passkey is fine at AAL2),
       * or an agency sign-in whose ID token carries acr "phr" or "phrh". NIST SP 800-63B-4 sec. 2.2.2 says federal staff SHALL use phishing-resistant authentication; OMB M-22-09.
       * A person needs a key unless every role they hold is listed. The break-glass administrator never may use an app code.
       */
      appCodeRoles: z.array(z.string()).default([]),
      /** Why the agency lets the roles in appCodeRoles use app codes. Required when appCodeRoles lists a role; kept in the audit entry of each app-code sign-in. */
      appCodeReason: z.string().trim().default(""),
    }),
    oidc: z.object({ providers: z.array(z.custom<OidcProvider>()) }),
    saml: z.object({ providers: z.array(z.custom<SamlProvider>()) }),
    idpRoleMapping: z.object({
      claim: z.string(),
      map: z.record(z.string(), z.array(z.string())),
    }),
    /** The sign-in claim or attribute that carries the person's id in the eligibility system. IEE staff roles need it. */
    idpStaffRefClaim: z.string().optional(),
    /**
     * SCIM 2.0 pre-provisioning (RFC 7644; NIST SP 800-63C-4 sec. 4.6.3 and 4.6.5). Part of the agency's trust agreement with its identity provider.
     * provider: the OIDC or SAML provider whose people this feed creates. For that provider, accounts come only from SCIM and roles only from SCIM groups.
     * tokenEnv: the environment variable holding the bearer token (at least 32 characters). One token per agency deployment; the token decides the agency (RFC 7644 sec. 6.1).
     */
    scim: z
      .object({
        provider: z.string().min(1),
        tokenEnv: z.string().regex(ENV_NAME).default("SCIM_TOKEN"),
      })
      .optional(),
  }),
  workflow: z.object({
    stages: z.array(z.string()),
    stageKinds: z.object({
      assignment: z.string(),
      field_work: z.string(),
      determination: z.string(),
      file_assembly: z.string(),
      supervisory_review: z.string(),
      cleared: z.string(),
      released: z.string(),
    }),
    /** Where a case reopens when the Regional Office returns it. The state chooses; there is no default. */
    returnedReopensAt: z
      .enum(["assignment", "field_work", "determination", "file_assembly"])
      .optional(),
    stateHolidays: z
      .array(
        z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-07-04"),
      )
      .default([]),
    /** How many days before a case's due date screens start calling it due soon. */
    dueSoonDays: z.number().int().min(1).max(60).default(14),
    supervisoryReview: z.object({
      enabled: z.boolean(),
      scope: z.string(),
      amendmentsRequireRecord: z.boolean(),
      returnRequiresComment: z.boolean(),
    }),
    /**
     * An optional second-party review before supervisory review. FNS Handbook 310 section 154.6 makes it the agency's choice, so it is off unless `enabled` is true.
     * The agency covers every case (`coverage` "all") or a fixed share of them (`coverage` "percent"). The draw uses only the case id and `seed`, and is made when the case enters Determination, so the finding, the disposition and the error amount never decide which cases are reviewed (section 154.6 names reviews of error cases only as an unacceptable practice).
     * percent: the share of cases, 1 to 100, used when `coverage` is "percent".
     * seed: a secret text of at least 16 characters the agency chooses, needed when `coverage` is "percent". Changing it changes which cases the draw picks, never a case already decided.
     */
    secondPartyReview: z
      .object({
        enabled: z.boolean().default(false),
        coverage: z.enum(["all", "percent"]).default("all"),
        percent: z.number().int().min(1).max(100).optional(),
        seed: z.string().min(16).max(200).optional(),
      })
      .prefault({}),
  }),

  /** The one registered sender every message uses: household notifications, staff alerts and security notices to staff. Each kind keeps its own rules and wording. */
  messageProvider: z.string().min(1).optional(),
  /** Staff alerts. dailySummaryTime: when the "One summary a day" email goes out, 24-hour "HH:MM" in accountManagement.workHours.timeZone. */
  alerts: z
    .object({
      dailySummaryTime: z.string().regex(CLOCK_TIME).default("08:00"),
    })
    .prefault({}),
  /** Household notifications (texts and emails about a case): consent, quiet hours, retries and reminders. */
  notifications: z
    .object({
      contactNumber: z.string().min(7),
      quietHours: z.object({
        start: z.string().regex(CLOCK_TIME),
        end: z.string().regex(CLOCK_TIME),
      }),
      maxAttempts: z.number().int().min(1),
      retryMinutes: z.array(z.number().int().min(1)).min(1),
      breakerFailures: z.number().int().min(1),
      breakerPauseMinutes: z.number().int().min(1),
      /** DE-5.1, X-13.4: reminders counted back from a letter's response due date. One message per point, per letter, per channel. Empty means none. */
      reminders: z
        .array(
          z.object({
            letterKinds: z.array(z.string().min(1)).min(1),
            daysBefore: z.array(z.number().int().min(0).max(60)).min(1),
            action: z.string().trim().min(3).max(100),
            template: z.string().min(1).max(60).default("reminder"),
          }),
        )
        .default([]),
      /** The words of a household message for SMS, email and voice, keyed by language code (the household's `contact_preferences.language`). A language with no entry gets the "en" words and an audit row names it. "en" is required. */
      messageText: z
        .record(z.string().regex(LANGUAGE_CODE), MessageWords)
        .default(ENGLISH_MESSAGE_TEXT)
        .refine(
          (m) => "en" in m,
          'Add an "en" entry: English is the text sent when a language has none.',
        ),
    })
    .optional(),
  letters: z
    .object({
      responseDays: z.object({
        interview_request: z.number().int().min(1),
        verification_request: z.number().int().min(1),
        reminder: z.number().int().min(1),
      }),
      returnAddress: z.string().min(5),
      /** Whether the agency makes letter PDFs. A PDF needs a headless Chromium, which holds about 300 MB of memory while it runs. On (the default) keeps the letter batches and letter PDFs as they are. Off makes the letters route and the batch step answer with a plain message instead; saved PDFs stay readable. No federal rule sets this; the training agency turns it off to fit a small server. */
      pdfEnabled: z.boolean().default(true),
      /** X-13.3: the agency's approved address-check service. With none named, letters are mailed unchecked. An outage of the service never blocks a mailing. */
      addressCheck: z
        .object({
          provider: z.string().min(1),
          timeoutSeconds: z.number().int().min(1).max(60).default(5),
        })
        .optional(),
    })
    .optional(),
  /** X-13.5: the agency's approved interpreter booking service. With none named, requests are only recorded and a person books the interpreter. An outage never loses a request. */
  interpreters: z
    .object({
      provider: z.string().min(1),
      timeoutSeconds: z.number().int().min(1).max(60).default(10),
    })
    .optional(),
  callCenter: z
    .object({
      enabled: z.boolean(),
      languages: z
        .array(z.object({ code: z.string().min(2), label: z.string().min(2) }))
        .min(1),
      ttyNotice: z.string().min(10),
      recordingRequiresAllPartyConsent: z.boolean(),
      callbackWithinHours: z.number().int().min(1),
    })
    .optional(),
  /** The policy chat (X-10, X-19). `provider` names the model layer; "placeholder" means no model has been chosen and answers come from the rules engine and sources alone. */
  policyChat: z
    .object({
      enabled: z.boolean().default(true),
      provider: z.string().min(1).default("placeholder"),
      /** Model name for providers that take one (for example "anthropic"). */
      model: z.string().min(1).optional(),
      /** Service address for "openai-compatible" (Azure OpenAI, OpenRouter, an agency's own server). */
      baseUrl: z.string().url().optional(),
      maxPassages: z.number().int().min(1).max(12).default(6),
      /** X-19.14: days a filed chat exchange is kept, counted from the day it was asked. The agency's own records schedule sets it (dashboard open item O-10).
       *  No default: with none set, an exchange gets no retention date and the sweep never removes it. 7 CFR 272.1(f) (settings/sources/ecfr-7cfr-272.txt) keeps Program records
       *  "for no less than 3 years from the month of origin", so a period below 1,096 days is refused. A period never overrides a hold or an open case, appeal or audit (S-11). */
      keepDays: z.number().int().min(1096).max(36_525).optional(),
      /** Meaning-based search beside the keyword search (policy_chunks, npm run chunks:ingest). Off by default; when off, answers come from keyword search alone, as before.
       *  No FNA rule sets these; each answer still cites only stored policy text. */
      search: z
        .object({
          enabled: z.boolean().default(false),
          /** The embedding server, any server that speaks the OpenAI embeddings API, such as https://embed.agency.example/v1. Its host must be on outboundHosts. */
          baseUrl: z
            .string()
            .regex(
              EMBED_ADDRESS,
              "Use a plain https address. Plain http is allowed only for localhost.",
            )
            .optional(),
          /** The embedding model's name on that server. Changing it means running npm run chunks:ingest again. It must make embeddings of the size the policy_chunks.embedding column holds; npm run chunks:ingest reads that size from the database and refuses a model that differs. */
          model: z.string().min(1).optional(),
          /** Meaning matches blended with the keyword matches for each question. */
          candidates: z.number().int().min(1).max(100).default(20),
          /** The constant in reciprocal rank fusion, 1 / (rrfK + rank). 50 is the value in Supabase's hybrid search guide (supabase.com/docs/guides/ai/hybrid-search, read 2026-11-06). */
          rrfK: z.number().int().min(1).max(1000).default(50),
          /** Cosine similarity, 0 to 1, below which a meaning match is dropped. Tuned per model on the agency's own questions, so there is no default. */
          minSimilarity: z.number().min(0).max(1).optional(),
        })
        .optional(),
    })
    .optional(),
  /** Case documents. `keepDays` is the state's own record-retention period; with none set, no document is ever scheduled for disposal.
   *  7 CFR 272.1(f) (settings/sources/ecfr-7cfr-272.txt) keeps Program records "for no less than 3 years from the month of origin", so a period below 1,096 days is refused, as for policyChat.keepDays. */
  documents: z
    .object({
      keepDays: z.number().int().min(1096).max(36_525).optional(),
      /** Document requirements every agency starts with, each an unapproved candidate until a second person approves it (`DocumentRequirementService.seedDefaults`).
       *  `maxAgeDays` is the longest a document may be old before it goes stale; it is set only where a federal text sets one, and `quote` must appear word for word
       *  in the stored source named by `sourceId`. An agency adds its own requirements, or its own window for a code, in its policy file. */
      requirementDefaults: z
        .array(
          z
            .object({
              code: z.string().regex(/^[A-Z][A-Z0-9_.]{2,40}$/),
              kind: z.enum([
                "exemption",
                "income",
                "identity",
                "residence",
                "expense",
                "resource",
                "other",
              ]),
              title: z.string().trim().min(3).max(160),
              plainLanguage: z.string().trim().min(10).max(600),
              acceptedTypes: z.array(z.string().min(1)).min(1),
              maxAgeDays: z.number().int().min(1).max(3660).nullable(),
              basis: z.string().trim().min(3).max(200),
              sourceId: z.string().min(1).max(120),
              quote: z.string().trim().min(25).max(2000),
            })
            .strict(),
        )
        .refine((l) => new Set(l.map((r) => r.code)).size === l.length, {
          message: "documents.requirementDefaults codes must be unique",
        })
        .default([]),
      maxUploadBytes: z
        .number()
        .int()
        .min(1024)
        .max(25_000_000)
        .default(10_000_000),
      /** The most pixels (width times height) an upload may contain. The header parser reads dimensions before pixels,
       *  so a small file that claims a huge size (a decompression bomb) is refused before it fills memory. An upload over it is refused with words that ask for a
       *  lower-resolution scan. No FNA rule sets it. 100,000,000 pixels holds a letter-size page scanned at 1,000 dots per inch (8,500 by 11,000 is 93,500,000);
       *  the same page at 300 dots per inch is 2,550 by 3,300, or 8,415,000.
       *  Automatic pixel screening stops at 100,000,000 pixels; larger uploads within the configured limit are sent for manual review without decoding.
       *  The floor is 600 by 600 pixels, the smallest picture the checks call readable; the setting ceiling is 16,383 by 16,383. */
      maxImagePixels: z
        .number()
        .int()
        .min(360_000)
        .max(268_402_689)
        .default(100_000_000),
      /** Optional deployment-owned ClamAV adapter. Its destination must be on outboundHosts; production connections must use TLS. If unset, uploads fail closed while the rest of the application can start. */
      virusScan: z
        .object({
          url: z
            .string()
            .url()
            .refine(
              // Matches "tls://clamav.agency.gov:3310" and "tcp://10.0.0.5:3310"; rejects "tls://clamav.agency.gov" (no port), "tls://h:0" and "tls://user@h:3310".
              (u) => {
                const port = /^(?:tls|tcp):\/\/[^/:@]+:([1-9]\d{0,4})\/?$/.exec(
                  u,
                )?.[1];
                return port !== undefined && Number(port) <= 65_535;
              },
              "documents.virusScan.url must be tls://host:port or tcp://host:port, with a port from 1 to 65535",
            ),
          timeoutMs: z.number().int().min(1000).max(120_000).default(30_000),
        })
        .optional(),
    })
    .prefault({}),
  /**
   * Sampling. With `requireSampleList` on, a case cannot be received for a month and type that has no sample list loaded.
   * `undersampleLimitPct`: how far, in percent of the plan's share for the months so far, the sample list may fall short
   * before the plan read says the shortfall must be made up in the fiscal year (7 CFR 275.11(c)(2): "Excessive undersampling
   * must be corrected during the annual review period"). Neither 7 CFR 275 nor Handbook 310 says what "excessive" is, so
   * each agency sets it; the default of 5 was confirmed by the subject expert on 2026-11-08. 0 flags any shortfall.
   */
  sampling: z
    .object({
      requireSampleList: z.boolean().default(false),
      undersampleLimitPct: z
        .number()
        .min(UNDERSAMPLE_LIMIT.min)
        .max(UNDERSAMPLE_LIMIT.max)
        .default(UNDERSAMPLE_LIMIT.default),
    })
    .prefault({}),
  /** Flags shown to the worker on a case. `dormantEbtDays` is how many days without EBT use make an account dormant; with no value the dormant flag is off. */
  caseFlags: z
    .object({ dormantEbtDays: z.number().int().min(1).max(3650).optional() })
    .optional(),
  /** Extra checks before approval. Off unless the agency names the extract that lists cases still waiting for approval. The flags are advice and never hold up approval or touch the 30-day clock. */
  preApproval: z
    .object({
      enabled: z.boolean().default(false),
      sourceLabel: z.string().trim().min(1).max(120),
    })
    .optional(),
  /**
   * QC safeguards each agency may tune. Every default is the FNA-safe one, and every run that uses a value records it.
   * `ruleZ`: how strict the lower bound is that a learned flag rule must clear (2.326 = 99 percent, the Better Government Lab
   * rule lists; never below 1.96). `sampleWallMonths`: with no value, every case ever in the QC sample is left out of flag lists and
   * pre-approval checks; a value leaves out cases sampled in that many recent months (at least 12, so open reviews, federal
   * re-review and arbitration are always covered). `errorLabel`: "fns" counts an error the way the payment error rate does
   * (7 CFR 275.12(f): ineligible, or a variance above the month's tolerance); "any_variance" also counts variances at or under
   * the tolerance, for an agency's own stricter internal lists.
   */
  qcSafeguards: z
    .object({
      ruleZ: z.number().min(1.96).max(5).default(2.326),
      sampleWallMonths: z.number().int().min(12).max(600).optional(),
      errorLabel: z.enum(["fns", "any_variance"]).default("fns"),
    })
    .default({ ruleZ: 2.326, errorLabel: "fns" }),
  /**
   * 7 CFR 275.12(d)(2)(vii)(A): when a regulation lets a State start a change before the required date, the 120-day variance exclusion may start on the State's own date,
   * but only if the State told its FNA Regional Office in writing before it started. Each entry names the rule or law change (`provision`, as the reviewer names it on the
   * exclusion), the State's start date (`date`, the date of its written statewide notice to workers, (vii)(E)) and the date of its written notice to the Regional Office
   * (`noticeDate`). The default is none: every window starts on the required date, as the regulation says absent such notice.
   */
  qcVarianceExclusion: z
    .object({
      earlyImplementation: z
        .array(
          z
            .object({
              provision: z.string().trim().min(1).max(200),
              date: z.iso.date(),
              noticeDate: z.iso.date(),
            })
            .strict()
            .refine((e) => e.noticeDate < e.date, {
              message:
                "The written notice to the FNA Regional Office must come before the early start date (7 CFR 275.12(d)(2)(vii)(A))",
            }),
        )
        .max(100)
        .default([]),
    })
    .strict()
    .default({ earlyImplementation: [] }),
  /**
   * The published API contract. `public`: anyone may read the OpenAPI file at /api/openapi.json and the reference page at
   * /api/docs, as the GSA API Standards ask ("Provide Public Documentation", "Provide An OpenAPI Specification File"). The
   * contract lists routes only; every route still needs sign-in. An agency may set it to false to serve neither; both addresses then ask for sign-in like any unknown address.
   */
  apiDocs: z
    .object({ public: z.boolean().default(true) })
    .default({ public: true }),
  /** Longest one Z3 solver query may run while deciding a case, in milliseconds. A query that runs longer stops the case with a clear error and decides nothing. One case takes about 30 ms today. */
  solverTimeoutMs: z.number().int().positive().max(60_000).default(2_000),
  /** Which kind of deployment this is. A test or training deployment holds synthetic or masked data only. */
  environment: z.enum(["production", "test", "training"]).default("production"),
  /** X-21.1: the only hosts this deployment may call (its identity provider, AI provider, mail server, text gateway, log collector, extract sources). Each entry is a host name or host:port. The default is an empty list, so nothing leaves the deployment until the agency lists it (S-8, X-20.3). */
  outboundHosts: z
    .array(OutboundHost)
    .max(100)
    .refine((a) => new Set(a).size === a.length, "List each host once")
    .default([]),
  /**
   * Where the large reference files (`analysis/`, `research/`, `settings/screening/`, `settings/sources/`) are read from.
   * `repo` (the default) reads the copy in the repository, so nothing changes. `bucket` downloads one archive from an S3 compatible bucket at
   * start-up (give up after `timeoutSeconds`), checks every file against `settings/reference_data_manifest.json`, and keeps the verified copy in `cacheDir`. The bucket host
   * must be on `outboundHosts`; the bucket credentials come from AWS_ENDPOINT_URL_S3, AWS_REGION, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.
   * No federal program rule applies: this is a storage choice, and the default keeps the files where they are.
   */
  referenceDataStorage: z
    .object({
      source: z.enum(["repo", "bucket"]).default("repo"),
      bucket: z
        .string()
        .regex(
          /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/,
          "Use 3 to 63 lower case letters, digits, dots or hyphens, starting and ending with a letter or digit, such as qc-reference-data",
        )
        .optional(),
      cacheDir: z.string().min(1).optional(),
      timeoutSeconds: z
        .number()
        .int()
        .min(1)
        .max(3600)
        .default(REFERENCE_DATA_DOWNLOAD_SECONDS),
    })
    .refine(
      (v) => v.source !== "bucket" || (v.bucket && v.cacheDir),
      "Set bucket and cacheDir when source is bucket",
    )
    .default({
      source: "repo",
      timeoutSeconds: REFERENCE_DATA_DOWNLOAD_SECONDS,
    }),
  /** The local break-glass administrator. Both values are the state's choice; there is no default. */
  breakGlass: z
    .object({
      email: z.string().email(),
      maxHours: z.number().positive().max(72),
    })
    .optional(),
  /** Reviewer grades each agency uses (Delaware: PCS I and PCS II). Set on each user by an administrator or the reviewer's supervisor. */
  grades: z.array(z.string().min(1)).default([]),
  /**
   * DQ-1: which grades read the cases of which other grades, read only. `{ "PCS II": ["PCS I"] }` lets a Level II reviewer open every case
   * of a Level I reviewer who reports to the same supervisor; the role must also hold `case:read:grade`. The default reads nothing extra.
   * A grade never reads its own grade, so peers do not see each other's work.
   */
  gradeReads: z.record(z.string(), z.array(z.string().min(1))).default({}),
  /**
   * Account management under NIST 800-53 AC-2 with the FedRAMP Moderate values (fedramp.gov baseline workbook):
   * inactive accounts switched off after at most 90 days (AC-2(3)(d)); account changes reported to the security role within 8 hours (AC-2(h));
   * access reviewed quarterly for privileged accounts and yearly for others (AC-2(j)); unusual use of privileged accounts reported to the ISSO (AC-2(12)).
   */
  accountManagement: z
    .object({
      inactivity: z
        .object({
          disableAfterDays: z.number().int().min(1).max(90).default(90),
          warnDaysBefore: z
            .array(z.number().int().min(1).max(60))
            .default([14, 3]),
        })
        .prefault({}),
      /** Roles whose holders are privileged. The break-glass account and service accounts are always privileged too. A role here that an administrator gives by hand waits in role_grant_requests until the role of gate HG-14 approves it (NIST 800-53 AC-5, AC-2(7)). */
      privilegedRoles: z
        .array(z.string())
        .min(1)
        .default([
          "system_admin",
          "security_manager",
          "security_auditor",
          "qc_director",
        ]),
      /** Who is told about account changes and unusual use (the ISSO role). Nobody is told about themselves; with nobody left, fallbackRoles are told. */
      notifyRoles: z.array(z.string()).min(1).default(["security_manager"]),
      fallbackRoles: z.array(z.string()).default(["security_auditor"]),
      reviews: z
        .object({
          privilegedMonths: z.number().int().min(1).max(3).default(3),
          otherMonths: z.number().int().min(1).max(12).default(12),
          daysToComplete: z.number().int().min(1).max(60).default(30),
        })
        .prefault({}),
      /** The agency's working week, in its own time zone, for the "outside work hours" signal. Days are 1 (Monday) to 7 (Sunday). */
      workHours: z
        .object({
          timeZone: z.string().default("America/New_York"),
          days: z
            .array(z.number().int().min(1).max(7))
            .default([1, 2, 3, 4, 5]),
          start: z.string().regex(CLOCK_TIME).default("06:00"),
          end: z.string().regex(CLOCK_TIME).default("20:00"),
        })
        .prefault({}),
      /** A day of reads or exports is "bulk" at factor times the person's median day over baselineDays, and never below minimum. */
      bulk: z
        .object({
          factor: z.number().min(1).default(3),
          minimum: z.number().int().min(1).max(100_000).default(50),
          baselineDays: z.number().int().min(7).max(90).default(30),
        })
        .prefault({}),
      /** Refusals (permission denied, failed sign-in or step-up) in a short window. */
      refusals: z
        .object({
          count: z.number().int().min(2).max(1000).default(10),
          windowMinutes: z.number().int().min(1).max(1440).default(15),
        })
        .prefault({}),
      /** A sign-in network or browser not seen for the person in this many days is new. */
      newNetworkDays: z.number().int().min(1).max(365).default(90),
    })
    .prefault({}),
});
export type AgencyConfig = z.infer<typeof AgencyConfigSchema>;

/** Invariants that make "a human decides" a property of the configuration, not a convention. */
export function validateInvariants(c: AgencyConfig): string[] {
  const errs: string[] = stageProblems(c);

  {
    const am = c.accountManagement;
    for (const r of [
      ...am.privilegedRoles,
      ...am.notifyRoles,
      ...am.fallbackRoles,
    ])
      if (!c.roles[r])
        errs.push(`accountManagement names a role that does not exist: ${r}`);
    // An IANA zone name (Area/City, or UTC). Offsets such as "+05:00" are refused: JavaScript reads them as
    // east of UTC and Postgres AT TIME ZONE reads them as west (POSIX), so the two would give different dates.
    const tz = am.workHours.timeZone;
    let zoneOk = tz === "UTC" || /^[A-Za-z]+(?:\/[A-Za-z0-9_+-]+)+$/.test(tz);
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
    } catch {
      zoneOk = false;
    }
    if (!zoneOk)
      errs.push(
        `accountManagement.workHours.timeZone must be a time zone name such as America/New_York: ${tz}`,
      );
    if (am.workHours.start >= am.workHours.end)
      errs.push("accountManagement.workHours.start must be before end");
    if (
      am.inactivity.warnDaysBefore.some(
        (d) => d >= am.inactivity.disableAfterDays,
      )
    )
      errs.push(
        "accountManagement.inactivity.warnDaysBefore must be fewer days than disableAfterDays",
      );
  }
  for (const r of c.auth.mfa.appCodeRoles)
    if (!Object.hasOwn(c.roles, r))
      errs.push(`auth.mfa.appCodeRoles names a role that does not exist: ${r}`);
  const providerIds = [
    ...c.auth.oidc.providers.map((p) => p.id),
    ...c.auth.saml.providers.map((p) => p.id),
  ];
  if (new Set(providerIds).size !== providerIds.length)
    errs.push("auth provider ids must be unique across OIDC and SAML");
  for (const [group, mappedRoles] of Object.entries(c.auth.idpRoleMapping.map))
    if (mappedRoles.includes("software_owner"))
      errs.push(
        `auth.idpRoleMapping group "${group}" cannot grant the reserved software_owner role; use the trusted ownership claim`,
      );
  if (c.auth.mfa.appCodeRoles.length && !c.auth.mfa.appCodeReason)
    errs.push(
      "auth.mfa.appCodeRoles lets roles use authenticator app codes; give the reason in auth.mfa.appCodeReason",
    );
  if (c.auth.localSignIn === "demo" && c.environment === "production")
    errs.push(
      'auth.localSignIn "demo" lets every local account sign in with a password; a production deployment must use "break_glass_only" or "off"',
    );
  if (c.auth.practiceRegistration && c.auth.localSignIn !== "demo")
    errs.push(
      "auth.practiceRegistration requires the explicitly enabled local training sign-in; it does not open agency-managed registration",
    );
  for (const p of [...c.auth.oidc.providers, ...c.auth.saml.providers])
    if (
      p.accountResolution !== undefined &&
      !["subject", "verified_email"].includes(p.accountResolution)
    )
      errs.push(
        `auth provider ${p.id}: accountResolution must be "subject" or "verified_email"`,
      );
  if (c.auth.scim) {
    const all = [
      ...(c.auth.oidc.providers as { id?: string; jitProvision?: boolean }[]),
      ...(c.auth.saml.providers as { id?: string; jitProvision?: boolean }[]),
    ];
    const p = all.find((x) => x.id === c.auth.scim!.provider);
    if (!p)
      errs.push(
        `auth.scim.provider "${c.auth.scim.provider}" is not one of the agency's sign-in providers`,
      );
    else if (p.jitProvision)
      errs.push(
        `auth provider ${p.id}: accounts come from SCIM, so jitProvision must be off (one provisioning model per provider, NIST SP 800-63C-4 sec. 4.6.3)`,
      );
  }
  // X-21.1: every host the deployment file itself names for an outbound call must be on its outboundHosts list.
  for (const p of c.auth.oidc.providers as { id?: string; issuer?: string }[])
    if (p.issuer && !hostAllowed(p.issuer, c.outboundHosts))
      errs.push(
        `auth provider ${p.id}: add the host of ${p.issuer} to outboundHosts, or the sign-in provider cannot be reached`,
      );
  if (c.policyChat?.enabled) {
    const u = hostedProviderUrl(c.policyChat.provider, c.policyChat.baseUrl);
    if (u && !hostAllowed(u, c.outboundHosts))
      errs.push(
        `policyChat.provider "${c.policyChat.provider}" calls ${new URL(u).host}: add it to outboundHosts, or pick a provider on the list`,
      );
  }
  const search = c.policyChat?.search;
  if (search?.enabled) {
    if (!search.baseUrl || !search.model || search.minSimilarity === undefined)
      errs.push(
        "policyChat.search: to turn meaning-based search on, set baseUrl, model and minSimilarity, or set enabled to false",
      );
    else if (!hostAllowed(search.baseUrl, c.outboundHosts))
      errs.push(
        `policyChat.search: add the host of ${search.baseUrl} to outboundHosts, or the embedding server cannot be reached`,
      );
  }
  const scan = c.documents.virusScan;
  if (scan && !hostAllowed(scan.url, c.outboundHosts))
    errs.push(
      `documents.virusScan: add the host of ${scan.url} to outboundHosts, or uploads cannot be scanned`,
    );
  if (c.environment === "production" && scan && !scan.url.startsWith("tls://"))
    errs.push(
      "documents.virusScan: a production deployment must reach its ClamAV server over TLS (tls://host:port)",
    );
  if (c.environment === "production") {
    if (
      c.policyChat?.enabled &&
      c.policyChat.baseUrl &&
      !c.policyChat.baseUrl.startsWith("https://")
    )
      errs.push(
        "policyChat.baseUrl: a production deployment must reach its language model over https",
      );
    if (
      c.policyChat?.search?.enabled &&
      c.policyChat.search.baseUrl &&
      !c.policyChat.search.baseUrl.startsWith("https://")
    )
      errs.push(
        "policyChat.search.baseUrl: a production deployment must reach its embedding server over https",
      );
    for (const p of c.auth.oidc.providers as {
      id?: string;
      issuer?: string;
      allowInsecureHttp?: boolean;
    }[])
      if (p.allowInsecureHttp || !String(p.issuer ?? "").startsWith("https://"))
        errs.push(
          `auth.oidc provider ${p.id}: a production deployment must reach its identity provider over https`,
        );
  }
  for (const g of c.humanGates) {
    if (g.systemMayDecide) errs.push(`${g.id}: systemMayDecide must be false`);
    const r = c.roles[g.requiredRole];
    if (!r)
      errs.push(`${g.id}: required role ${g.requiredRole} does not exist`);
    else if (r.kind !== "human")
      errs.push(
        `${g.id}: required role ${g.requiredRole} must be a human role`,
      );
  }
  for (const [g, reads] of Object.entries(c.gradeReads)) {
    if (!c.grades.includes(g))
      errs.push(`gradeReads: ${g} is not one of this agency's grades`);
    for (const x of reads) {
      if (!c.grades.includes(x))
        errs.push(
          `gradeReads: ${g} reads ${x}, which is not one of this agency's grades`,
        );
      if (x === g)
        errs.push(
          `gradeReads: ${g} cannot read its own grade; reviewers of one grade do not see each other's cases`,
        );
    }
  }
  const pageKeys = new Set(PAGES.map((p) => p.key));
  for (const [id, r] of Object.entries(c.roles))
    for (const key of r.menu?.main ?? [])
      if (!pageKeys.has(key))
        errs.push(
          `role ${id} has menu.main with the page "${key}", which is not a page. Use a page key from the page list (server/domain/page_registry.ts), then start again.`,
        );
  for (const id of c.roleFunctions.qaLead) {
    const role = c.roles[id];
    if (!role)
      errs.push(`roleFunctions.qaLead names a role that does not exist: ${id}`);
    else if (!role.permissions.includes("sample:manage"))
      errs.push(
        `roleFunctions.qaLead role ${id} must hold sample:manage to manage QA work`,
      );
  }
  for (const [id, r] of Object.entries(c.roles))
    if (
      r.permissions.includes("case:read:grade") &&
      !rolesFor(c, "reviewer").includes(id)
    )
      errs.push(
        `role ${id} holds case:read:grade, which only a reviewer role may hold`,
      );
  for (const [id, r] of Object.entries(c.roles)) {
    if (r.kind === "service") {
      const bad = r.permissions.filter((p) => !p.startsWith("intake:"));
      if (bad.length)
        errs.push(
          `service role ${id} holds non-intake permissions: ${bad.join(", ")}`,
        );
    }
    if (r.readOnly) {
      const w = r.permissions.filter((p) => !p.split(":").includes("read"));
      if (w.length)
        errs.push(
          `read-only role ${id} holds non-read permissions: ${w.join(", ")}`,
        );
      if (r.casework)
        errs.push(`read-only role ${id} cannot be a casework role`);
    }
    if (r.staffScoped) {
      if (r.kind !== "human")
        errs.push(`role ${id} is staff-scoped but not a human role`);
      if (!r.postTransmissionOnly)
        errs.push(
          `role ${id} is staff-scoped, so it must be post-transmission-only (Memo 16-02)`,
        );
      const want =
        r.staffScoped === "team" ? "finding:read:team" : "finding:read:own";
      if (!r.permissions.includes(want))
        errs.push(
          `role ${id} is staff-scoped (${r.staffScoped}) but lacks ${want}`,
        );
    }
    if (
      !r.staffScoped &&
      r.permissions.some((p) => p.startsWith("finding:read:"))
    )
      errs.push(
        `role ${id} holds a finding:read permission but is not staff-scoped`,
      );
    if (
      r.postTransmissionOnly &&
      r.permissions.some(
        (p) => p.startsWith("case:") && p !== "case:read:transmitted",
      )
    )
      errs.push(
        `role ${id} is post-transmission-only but holds case permissions`,
      );
  }
  for (const [a, b] of c.roleExclusions)
    if (!c.roles[a] || !c.roles[b])
      errs.push(`roleExclusions references unknown role ${a}/${b}`);
  if (c.brand.showVendor && !c.brand.vendorName)
    errs.push("brand.showVendor is on but brand.vendorName is empty");
  if (c.brand.federalOnly && c.brand.jurisdictionId)
    errs.push(
      "brand.federalOnly and brand.jurisdictionId are both set; a deployment is either for one jurisdiction or Federal-only",
    );
  if (
    c.brand.jurisdictionId &&
    !deliveredJurisdictions().has(c.brand.jurisdictionId)
  )
    errs.push(
      `brand.jurisdictionId ${c.brand.jurisdictionId} is not in the jurisdiction list (reference_data/jurisdictions.json); rules cannot be read for it`,
    );
  if (
    c.workflow.supervisoryReview.enabled &&
    !c.humanGates.some((g) => g.id === "HG-3")
  )
    errs.push("workflow.supervisoryReview is enabled but gate HG-3 is missing");
  const sp = c.workflow.secondPartyReview;
  if (sp.enabled && !c.workflow.supervisoryReview.enabled)
    errs.push(
      "workflow.secondPartyReview is enabled but workflow.supervisoryReview is not; the second-party review comes before supervisory review",
    );
  if (sp.enabled && sp.coverage === "percent" && sp.percent === undefined)
    errs.push(
      'workflow.secondPartyReview.coverage is "percent" but workflow.secondPartyReview.percent is missing',
    );
  if (sp.enabled && sp.coverage === "percent" && !sp.seed)
    errs.push(
      'workflow.secondPartyReview.coverage is "percent" but workflow.secondPartyReview.seed is missing',
    );
  errs.push(...grantProblems(c));
  return errs;
}

/** A privileged role is given only when a second person approves it at gate HG-14 (NIST 800-53 AC-5, AC-2(7)). The people who give accounts and roles, and the people who decide sign-in resets and role grants, hold privileged roles themselves. */
function grantProblems(c: AgencyConfig): string[] {
  const errs: string[] = [];
  if (
    c.roles.software_owner?.kind !== "human" ||
    !c.roles.software_owner.permissions.includes("software:own")
  )
    errs.push(
      "software_owner is a reserved human role and must retain software:own",
    );
  const owner = c.roles.software_owner;
  if (
    owner &&
    (!owner.casework ||
      owner.readOnly ||
      owner.postTransmissionOnly ||
      owner.officeScoped ||
      owner.staffScoped)
  )
    errs.push(
      "software_owner must retain full human workflow access without staff, office or post-transmission role restrictions",
    );
  const grant = c.humanGates.find((g) => g.id === "HG-14");
  if (!grant)
    errs.push(
      "gate HG-14 is missing: privileged roles need a second person to approve them",
    );
  else if (!grant.stepUp)
    errs.push("HG-14: stepUp must be true for a privileged role grant");
  const priv = c.accountManagement.privilegedRoles;
  for (const [id, r] of Object.entries(c.roles))
    if (r.permissions.includes("user:admin") && !priv.includes(id))
      errs.push(
        `accountManagement.privilegedRoles must list ${id}, which holds user:admin`,
      );
  for (const g of c.humanGates.filter((x) => ["HG-13", "HG-14"].includes(x.id)))
    if (!priv.includes(g.requiredRole))
      errs.push(
        `accountManagement.privilegedRoles must list ${g.requiredRole}, which decides ${g.id}`,
      );
  // The person who approves a role grant must not also be able to send one.
  if (grant && c.roles[grant.requiredRole]?.permissions.includes("user:admin"))
    errs.push(
      `HG-14: required role ${grant.requiredRole} must not hold user:admin, or one person could send and approve a role grant`,
    );
  return errs;
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);
/** Objects merge key by key, so an agency can change one value; arrays and scalars replace, so an agency's list is exactly its list. */
export function mergeConfig(base: Json, over: Json): Json {
  const out: Json = { ...base };
  for (const [k, v] of Object.entries(over))
    out[k] = isObj(v) && isObj(base[k]) ? mergeConfig(base[k], v) : v;
  return out;
}
const withoutNotes = (o: Json): Json =>
  Object.fromEntries(Object.entries(o).filter(([k]) => k !== "$comment"));
function readPolicy(path: string, seen: string[] = []): Json {
  if (seen.includes(path))
    throw new Error(
      `Policy files extend each other in a loop: ${[...seen, path].join(" -> ")}`,
    );
  const raw = JSON.parse(readFileSync(path, "utf8")) as Json;
  const { extends: parent, ...rest } = raw;
  if (parent === undefined) return withoutNotes(rest);
  if (typeof parent !== "string")
    throw new Error(`${path}: "extends" must be a path`);
  return mergeConfig(
    readPolicy(resolve(dirname(path), parent), [...seen, path]),
    withoutNotes(rest),
  );
}
const AGENCIES_DIR = fileURLToPath(
  new URL("../settings/agencies/", import.meta.url),
);

/** X-1.1: a jurisdiction is two small files. deployment.json says who and where (identity, environment, identity provider); policy.json says how work is done, and extends the shared starting policy.
 *  The deployment wins where both set a value. `state` is a folder name under settings/agencies, or a path to such a folder. */
export function loadStateConfig(
  state: string = process.env.QCP_STATE ?? "demo",
): AgencyConfig {
  if (!/^[a-z0-9_-]+$/i.test(state) && !state.includes("/"))
    throw new Error(`"${state}" is not a jurisdiction folder name`);
  const dir = state.includes("/")
    ? resolve(state)
    : resolve(AGENCIES_DIR, state);
  let dep: Json, pol: Json;
  try {
    dep = withoutNotes(
      JSON.parse(readFileSync(resolve(dir, "deployment.json"), "utf8")),
    );
    pol = readPolicy(resolve(dir, "policy.json"));
  } catch (e) {
    throw new Error(
      `Cannot load the configuration for "${state}" from ${dir}: ${e instanceof Error ? e.message : String(e)}`,
      { cause: e },
    );
  }
  const c = AgencyConfigSchema.parse(mergeConfig(pol, dep));
  for (const [env, key] of [
    ["QCP_SOFTWARE_OWNER_SOLO", "soloApproval"],
    ["QCP_SOFTWARE_OWNER_LOCAL", "localSignIn"],
  ] as const) {
    const value = process.env[env];
    if (value !== undefined) {
      if (value !== "0" && value !== "1")
        throw new Error(`${env} must be 0 or 1`);
      c.softwareOwnership[key] = value === "1";
    }
  }
  const practiceReg = process.env.QCP_PRACTICE_REGISTRATION;
  if (practiceReg !== undefined) {
    if (practiceReg !== "0" && practiceReg !== "1")
      throw new Error("QCP_PRACTICE_REGISTRATION must be 0 or 1");
    c.auth.practiceRegistration = practiceReg === "1";
  }
  c.accountManagement.privilegedRoles = [
    ...new Set([...c.accountManagement.privilegedRoles, "software_owner"]),
  ];
  if (c.softwareOwnership.soloApproval)
    c.accountManagement.notifyRoles = [
      ...new Set([...c.accountManagement.notifyRoles, "software_owner"]),
    ];
  const errs = validateInvariants(c);
  if (errs.length)
    throw new Error("Invalid agency configuration:\n - " + errs.join("\n - "));
  return c;
}
