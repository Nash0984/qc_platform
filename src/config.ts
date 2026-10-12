import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { stageProblems } from './domain/stages.js';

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
  brand: z.object({ product: z.string(), agency: z.string(), stateFips: z.string(), stateName: z.string(), stateCode: z.string().length(2).optional(), accent: z.string() }),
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
    stages: z.array(z.string()), stageKinds: z.object({ assignment: z.string(), field_work: z.string(), determination: z.string(), file_assembly: z.string(), clearance: z.string(), cleared: z.string(), released: z.string() }),
    /** Where a case reopens when the Regional Office returns it. The state chooses; there is no default. */
    returnedReopensAt: z.enum(['assignment', 'field_work', 'determination', 'file_assembly']).optional(),
    stateHolidays: z.array(z.string()).default([]),
    clearance: z.object({ enabled: z.boolean(), scope: z.string(), amendmentsRequireRecord: z.boolean(), returnRequiresComment: z.boolean() }),
  }),

  notifications: z.object({
    provider: z.string().min(1), contactNumber: z.string().min(7),
    quietHours: z.object({ start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/) }),
    maxAttempts: z.number().int().min(1), retryMinutes: z.array(z.number().int().min(1)).min(1),
    breakerFailures: z.number().int().min(1), breakerPauseMinutes: z.number().int().min(1),
  }).optional(),
  letters: z.object({
    responseDays: z.object({ interview_request: z.number().int().min(1), verification_request: z.number().int().min(1), reminder: z.number().int().min(1) }),
    returnAddress: z.string().min(5),
  }).optional(),
  callCenter: z.object({
    enabled: z.boolean(), languages: z.array(z.object({ code: z.string().min(2), label: z.string().min(2) })).min(1),
    ttyNotice: z.string().min(10), recordingRequiresAllPartyConsent: z.boolean(), callbackWithinHours: z.number().int().min(1),
  }).optional(),
  /** Which kind of deployment this is. A test or training deployment holds synthetic or masked data only. */
  environment: z.enum(['production', 'test', 'training']).default('production'),
  /** The local break-glass administrator. Both values are the state's choice; there is no default. */
  breakGlass: z.object({ email: z.string().email(), maxHours: z.number().positive().max(72) }).optional(),
  grades: z.array(z.string().min(1)).default([]),
});
export type TenantConfig = z.infer<typeof TenantConfigSchema>;

/** Invariants that make "a human decides" a property of the configuration, not a convention. */
export function validateInvariants(c: TenantConfig): string[] {
  const errs: string[] = stageProblems(c);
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
    if (r.readOnly) { const w = r.permissions.filter((p) => !p.split(':').includes('read')); if (w.length) errs.push(`read-only role ${id} holds non-read permissions: ${w.join(', ')}`); if (r.casework) errs.push(`read-only role ${id} cannot be a casework role`); }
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
