// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Resolves deployment-owned white-label permissions and the agency's audited presentation and optional-module settings.
 * @module domain/white_label
 * @remarks
 * Data handled: public agency labels and contact details only: agency and product names, the letter return address (a business mailing address), help phone, help email and notices. No case or personal data. Inputs are checked for length and format, saved per agency, and each change is audited. Provider endpoints, credentials, jurisdiction policy, roles and required review workflows stay deployment- or policy-owned.
 * Access: none checked here. The caller (routes/white_label) requires `config:admin` before it calls the update methods.
 */
import { z } from "zod";
import type { AgencyConfig } from "../config.js";
import {
  isAccessibleUswdsSystemColor,
  USWDS_ACCESSIBLE_ACCENTS,
} from "../config.js";
import type { Db, Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { Audit } from "../audit/chain.js";
import type { Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import {
  OPTIONAL_PRODUCT_MODULES,
  type OptionalProductModule,
  TENANT_BRAND_FIELDS,
  type TenantBrandField,
} from "../../shared/white_label.js";

const BRAND_COLUMNS = {
  agency: "agency_name",
  product: "product_name",
  returnAddress: "return_address",
  accent: "accent",
  legalFooter: "legal_footer",
  helpPhone: "help_phone",
  helpEmail: "help_email",
  languageAccessNotice: "language_access_notice",
} as const satisfies Record<TenantBrandField, keyof BrandingRow>;

const BrandingInput = z
  .strictObject({
    agency: z.string().trim().min(2).max(120).nullable(),
    product: z.string().trim().min(2).max(80).nullable(),
    returnAddress: z.string().trim().min(10).max(300).nullable(),
    accent: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .refine(
        isAccessibleUswdsSystemColor,
        "Choose an accessible U.S. Web Design System color",
      )
      .nullable(),
    legalFooter: z.string().trim().max(600).nullable(),
    helpPhone: z.string().trim().max(40).nullable(),
    helpEmail: z.string().trim().max(200).email().nullable(),
    languageAccessNotice: z.string().trim().max(300).nullable(),
  })
  .strict();

const ModulesInput = z
  .strictObject({
    modules: z
      .array(
        z.strictObject({
          id: z.enum(["policy-chat", "call-center"]),
          enabled: z.boolean().nullable(),
        }),
      )
      .min(1)
      .max(2),
  })
  .refine(
    (body) =>
      new Set(body.modules.map((module) => module.id)).size ===
      body.modules.length,
    "List each module once",
  );

interface BrandingRow {
  agency_name: string | null;
  product_name: string | null;
  return_address: string | null;
  accent: string | null;
  legal_footer: string | null;
  help_phone: string | null;
  help_email: string | null;
  language_access_notice: string | null;
  updated_by: string;
  updated_at: Date;
}

interface ModuleRow {
  module_id: OptionalProductModule;
  enabled: boolean;
}

const baseBrands = new WeakMap<
  AgencyConfig,
  { brand: AgencyConfig["brand"]; returnAddress: string | null }
>();

function baseBrand(cfg: AgencyConfig) {
  let base = baseBrands.get(cfg);
  if (!base) {
    base = {
      brand: structuredClone(cfg.brand),
      returnAddress: cfg.letters?.returnAddress ?? null,
    };
    baseBrands.set(cfg, base);
  }
  return base;
}

function editableBrandFields(cfg: AgencyConfig) {
  return (cfg.deploymentProfile?.editableBrandFields ?? []).filter(
    (field) => field !== "returnAddress" || !!cfg.letters,
  );
}

function savedBrand(
  row?: BrandingRow,
): Record<TenantBrandField, string | null> {
  return Object.fromEntries(
    TENANT_BRAND_FIELDS.map((field) => [
      field,
      row?.[BRAND_COLUMNS[field]] ?? null,
    ]),
  ) as Record<TenantBrandField, string | null>;
}

function validatedSavedBrand(
  row?: BrandingRow,
): Record<TenantBrandField, string | null> {
  return BrandingInput.parse(savedBrand(row));
}

function effectiveBrand(
  cfg: AgencyConfig,
  overrides: Record<TenantBrandField, string | null>,
) {
  const base = baseBrand(cfg);
  const editable = new Set(editableBrandFields(cfg));
  const effective: Record<TenantBrandField, string | null> = {
    agency: base.brand.agency,
    product: base.brand.product,
    returnAddress: base.returnAddress,
    accent: base.brand.accent,
    legalFooter: base.brand.legalFooter ?? null,
    helpPhone: base.brand.helpPhone ?? null,
    helpEmail: base.brand.helpEmail ?? null,
    languageAccessNotice: base.brand.languageAccessNotice ?? null,
  };
  const sources = {} as Record<TenantBrandField, "agency" | "deployment">;
  for (const field of TENANT_BRAND_FIELDS) {
    const value = overrides[field];
    const useAgencyValue = editable.has(field) && value !== null;
    sources[field] = useAgencyValue ? "agency" : "deployment";
    if (useAgencyValue) effective[field] = value;
  }
  return { effective, sources };
}

async function brandingRow(db: Queryable, agencyId: string) {
  return one<BrandingRow>(
    db,
    `SELECT agency_name,product_name,return_address,accent,legal_footer,help_phone,help_email,
            language_access_notice,updated_by,updated_at
       FROM agency_branding_overrides WHERE agency_id=$1`,
    [agencyId],
  );
}

async function moduleRows(db: Queryable, agencyId: string) {
  return q<ModuleRow>(
    db,
    "SELECT module_id,enabled FROM agency_module_settings WHERE agency_id=$1",
    [agencyId],
  );
}

function moduleAvailability(
  cfg: AgencyConfig,
  id: OptionalProductModule,
): { available: boolean; defaultEnabled: boolean; editable: boolean } {
  const profile = cfg.deploymentProfile;
  if (!profile) {
    if (id === "policy-chat") {
      return {
        available: !!cfg.policyChat,
        defaultEnabled: !!cfg.policyChat && cfg.policyChat.enabled !== false,
        editable: false,
      };
    }
    return {
      available: !!cfg.callCenter && !!process.env.CALL_HASH_KEY,
      defaultEnabled: !!cfg.callCenter?.enabled && !!process.env.CALL_HASH_KEY,
      editable: false,
    };
  }
  const listed = profile.availableModules.includes(id);
  const available =
    listed &&
    (id === "policy-chat"
      ? !!cfg.policyChat
      : !!cfg.callCenter && !!process.env.CALL_HASH_KEY);
  return {
    available,
    defaultEnabled: available && profile.defaultModules.includes(id),
    editable: profile.editableModules.includes(id),
  };
}

function applyModuleFlags(cfg: AgencyConfig, state: WhiteLabelModuleState[]) {
  for (const module of state) {
    if (module.id === "policy-chat" && cfg.policyChat)
      cfg.policyChat.enabled = module.enabled;
    if (module.id === "call-center" && cfg.callCenter)
      cfg.callCenter.enabled = module.enabled;
  }
}

export interface WhiteLabelModuleState {
  id: OptionalProductModule;
  label: string;
  description: string;
  available: boolean;
  enabled: boolean;
  editable: boolean;
  source: "agency" | "deployment";
  compatibility: "compatible" | "unavailable" | "deployment_disallows";
  savedOverride: boolean | null;
}

export class WhiteLabelService {
  constructor(
    private readonly db: Db,
    private readonly cfg: AgencyConfig,
    private readonly audit: Audit,
  ) {}

  async branding() {
    const row = await brandingRow(this.db, this.cfg.agencyId);
    const overrides = validatedSavedBrand(row ?? undefined);
    const { effective, sources } = effectiveBrand(this.cfg, overrides);
    return {
      profile: this.cfg.deploymentProfile
        ? {
            id: this.cfg.deploymentProfile.id,
            dataBoundary: this.cfg.deploymentProfile.dataBoundary,
            status: "declared_not_independently_verified" as const,
          }
        : null,
      allowedFields: editableBrandFields(this.cfg),
      allowedAccents: USWDS_ACCESSIBLE_ACCENTS,
      effective: Object.fromEntries(
        TENANT_BRAND_FIELDS.map((field) => [field, effective[field] ?? null]),
      ),
      sources,
      savedOverrides: overrides,
      installedDesignSystems: this.cfg.deploymentProfile
        ?.allowedDesignSystems ?? ["qc-standard"],
      updatedAt: row?.updated_at ?? null,
    };
  }

  async applySavedSettings() {
    const row = await brandingRow(this.db, this.cfg.agencyId);
    const { effective } = effectiveBrand(
      this.cfg,
      validatedSavedBrand(row ?? undefined),
    );
    const base = baseBrand(this.cfg);
    Object.assign(this.cfg.brand, {
      agency: effective.agency ?? base.brand.agency,
      product: effective.product ?? base.brand.product,
      accent: effective.accent ?? base.brand.accent,
      legalFooter: effective.legalFooter ?? undefined,
      helpPhone: effective.helpPhone ?? undefined,
      helpEmail: effective.helpEmail ?? undefined,
      languageAccessNotice: effective.languageAccessNotice ?? undefined,
    });
    if (this.cfg.letters)
      this.cfg.letters.returnAddress =
        effective.returnAddress ?? base.returnAddress ?? "";
    const modules = await this.modules();
    applyModuleFlags(this.cfg, modules);
  }

  async updateBranding(actor: Principal, input: unknown) {
    const body = BrandingInput.parse(input);
    const allowed = new Set(editableBrandFields(this.cfg));
    for (const field of TENANT_BRAND_FIELDS) {
      if (!allowed.has(field) && body[field] !== null)
        throw new DomainError(
          "tenant_option_not_allowed",
          `The deployment profile does not allow the agency to change ${field}.`,
          403,
        );
    }

    const prior = await brandingRow(this.db, this.cfg.agencyId);
    const next = body as Record<TenantBrandField, string | null>;
    const previous = validatedSavedBrand(prior ?? undefined);
    const changed = TENANT_BRAND_FIELDS.filter(
      (field) => previous[field] !== next[field],
    );
    if (changed.length) {
      const notify = await this.db.transaction(async (tx) => {
        if (TENANT_BRAND_FIELDS.every((field) => next[field] === null)) {
          await tx.query(
            "DELETE FROM agency_branding_overrides WHERE agency_id=$1",
            [this.cfg.agencyId],
          );
        } else {
          await tx.query(
            `INSERT INTO agency_branding_overrides
                (agency_id,agency_name,product_name,accent,legal_footer,help_phone,
                 help_email,language_access_notice,return_address,updated_by,updated_at)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())
             ON CONFLICT (agency_id) DO UPDATE SET
               agency_name=EXCLUDED.agency_name,
               product_name=EXCLUDED.product_name,
                return_address=EXCLUDED.return_address,
               accent=EXCLUDED.accent,
               legal_footer=EXCLUDED.legal_footer,
               help_phone=EXCLUDED.help_phone,
               help_email=EXCLUDED.help_email,
               language_access_notice=EXCLUDED.language_access_notice,
               updated_by=EXCLUDED.updated_by,
               updated_at=now()`,
            [
              this.cfg.agencyId,
              next.agency,
              next.product,
              next.accent,
              next.legalFooter,
              next.helpPhone,
              next.helpEmail,
              next.languageAccessNotice,
              next.returnAddress,
              actor.id,
            ],
          );
        }
        return this.audit.appendIn(tx, {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: "config.agency_branding",
          resourceType: "agency",
          resourceId: this.cfg.agencyId,
          outcome: "success",
          detail: { changedFields: changed },
        });
      });
      notify?.();
    }
    await this.applySavedSettings();
    return this.branding();
  }

  async modules(): Promise<WhiteLabelModuleState[]> {
    const saved = new Map(
      (await moduleRows(this.db, this.cfg.agencyId)).map((row) => [
        row.module_id,
        row.enabled,
      ]),
    );
    const profile = this.cfg.deploymentProfile;
    return OPTIONAL_PRODUCT_MODULES.map(({ id, label, description }) => {
      const capability = moduleAvailability(this.cfg, id);
      const hasProfile = !!profile;
      const savedOverride = saved.get(id) ?? null;
      const deploymentDisallows =
        (hasProfile && !profile.availableModules.includes(id)) ||
        (savedOverride !== null && !capability.editable);
      const enabled =
        capability.available &&
        (capability.editable
          ? (savedOverride ?? capability.defaultEnabled)
          : capability.defaultEnabled);
      return {
        id,
        label,
        description,
        available: capability.available,
        enabled,
        editable: capability.editable && capability.available,
        source:
          savedOverride !== null && capability.editable
            ? "agency"
            : "deployment",
        compatibility: deploymentDisallows
          ? "deployment_disallows"
          : !capability.available
            ? "unavailable"
            : "compatible",
        savedOverride,
      };
    });
  }

  async updateModules(actor: Principal, input: unknown) {
    const body = ModulesInput.parse(input);
    const before = await this.modules();
    const byId = new Map(before.map((module) => [module.id, module]));
    for (const requested of body.modules) {
      const current = byId.get(requested.id)!;
      if (!current.editable && requested.enabled !== null)
        throw new DomainError(
          "tenant_option_not_allowed",
          `The deployment profile does not allow the agency to change ${current.label}.`,
          403,
        );
      if (requested.enabled === true && !current.available)
        throw new DomainError(
          "module_unavailable",
          `${current.label} is not configured and available in this deployment.`,
          409,
        );
    }

    const notify = await this.db.transaction(async (tx) => {
      const changed: { id: OptionalProductModule; enabled: boolean | null }[] =
        [];
      for (const requested of body.modules) {
        const current = byId.get(requested.id)!;
        const next = requested.enabled;
        if (current.savedOverride === next) continue;
        if (next === null) {
          await tx.query(
            "DELETE FROM agency_module_settings WHERE agency_id=$1 AND module_id=$2",
            [this.cfg.agencyId, requested.id],
          );
        } else {
          await tx.query(
            `INSERT INTO agency_module_settings
               (agency_id,module_id,enabled,updated_by,updated_at)
             VALUES ($1,$2,$3,$4,now())
             ON CONFLICT (agency_id,module_id) DO UPDATE SET
               enabled=EXCLUDED.enabled,updated_by=EXCLUDED.updated_by,updated_at=now()`,
            [this.cfg.agencyId, requested.id, next, actor.id],
          );
        }
        changed.push({ id: requested.id, enabled: next });
      }
      if (!changed.length) return undefined;
      return this.audit.appendIn(tx, {
        actorId: actor.id,
        actorRoles: actor.roles,
        action: "config.agency_modules",
        resourceType: "agency",
        resourceId: this.cfg.agencyId,
        outcome: "success",
        detail: { changes: changed },
      });
    });
    notify?.();
    await this.applySavedSettings();
    return this.modules();
  }
}
