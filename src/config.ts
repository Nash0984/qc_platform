import { readFileSync } from 'node:fs';
import { z } from 'zod';

const Duty = z.object({ text: z.string(), source: z.string() });
const Role = z.object({
  kind: z.enum(['human', 'service']),
  casework: z.boolean(),
  readOnly: z.boolean().optional(),
  postTransmissionOnly: z.boolean().optional(),
  officeScoped: z.boolean().optional(),
  permissions: z.array(z.string()),
  duties: z.array(Duty),
});
const Gate = z.object({
  id: z.string(), name: z.string(), decides: z.string(), requiredRole: z.string(),
  stepUp: z.boolean(), reasonRequired: z.boolean(), systemMayDecide: z.boolean(), scope: z.string().optional(),
});
export const TenantConfigSchema = z.object({
  tenantId: z.string(),
  brand: z.object({ product: z.string(), agency: z.string(), stateFips: z.string(), stateName: z.string(), accent: z.string() }),
  vocabulary: z.record(z.string(), z.string()),
  roles: z.record(z.string(), Role),
  roleExclusions: z.array(z.tuple([z.string(), z.string()])),
  separationOfDuties: z.array(z.object({ id: z.string(), action: z.string(), rule: z.string(), text: z.string() })),
  humanGates: z.array(Gate),
  auth: z.object({
    password: z.object({ minLength: z.number(), denyCommon: z.boolean(), scryptN: z.number() }),
    lockout: z.object({ maxFailures: z.number(), lockMinutes: z.number() }),
    session: z.object({ idleMinutes: z.number(), absoluteHours: z.number(), cookie: z.string() }),
    mfa: z.object({ requiredForAll: z.boolean(), methods: z.array(z.string()), recoveryCodes: z.number(), stepUpMinutes: z.number() }),
    oidc: z.object({ providers: z.array(z.any()) }),
    saml: z.object({ providers: z.array(z.any()) }),
    idpRoleMapping: z.object({ claim: z.string(), map: z.record(z.string(), z.array(z.string())) }),
  }),
  workflow: z.object({
    stages: z.array(z.string()), dispositionDays: z.number(),
    clearance: z.object({ enabled: z.boolean(), scope: z.string(), amendmentsRequireRecord: z.boolean(), returnRequiresComment: z.boolean() }),
  }),
  params: z.record(z.string(), z.object({ value: z.any(), source: z.string(), verified: z.boolean() })),
});
export type TenantConfig = z.infer<typeof TenantConfigSchema>;

/** Invariants that make "a human decides" a property of the configuration, not a convention. */
export function validateInvariants(c: TenantConfig): string[] {
  const errs: string[] = [];
  for (const g of c.humanGates) {
    if (g.systemMayDecide) errs.push(`${g.id}: systemMayDecide must be false`);
    const r = c.roles[g.requiredRole];
    if (!r) errs.push(`${g.id}: required role ${g.requiredRole} does not exist`);
    else if (r.kind !== 'human') errs.push(`${g.id}: required role ${g.requiredRole} must be a human role`);
  }
  for (const [id, r] of Object.entries(c.roles)) {
    if (r.kind === 'service') {
      const bad = r.permissions.filter((p) => !p.startsWith('intake:'));
      if (bad.length) errs.push(`service role ${id} holds non-intake permissions: ${bad.join(', ')}`);
    }
    if (r.postTransmissionOnly && r.permissions.some((p) => p.startsWith('case:'))) errs.push(`role ${id} is post-transmission-only but holds case permissions`);
  }
  for (const [a, b] of c.roleExclusions) if (!c.roles[a] || !c.roles[b]) errs.push(`roleExclusions references unknown role ${a}/${b}`);
  if (c.workflow.clearance.enabled && !c.humanGates.some((g) => g.id === 'HG-3')) errs.push('clearance enabled but gate HG-3 is missing');
  return errs;
}

export function loadTenantConfig(path = new URL('../config/demo-state.json', import.meta.url)): TenantConfig {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  const c = TenantConfigSchema.parse(raw);
  const errs = validateInvariants(c);
  if (errs.length) throw new Error('Invalid tenant configuration:\n - ' + errs.join('\n - '));
  return c;
}
