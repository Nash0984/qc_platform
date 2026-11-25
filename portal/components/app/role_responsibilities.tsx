// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows the duties configured for the signed-in person's roles, with the policy's recorded basis.
 * @module components/app/role_responsibilities
 * @remarks
 * Data handled: effective role labels, duty text and source descriptions returned by /api/how-it-works.
 * Access: rendered for authenticated human roles; the server supplies the agency's current role configuration.
 */
interface RoleDefinition {
  kind: string;
  label: string;
  duties: {text: string; source: string}[];
}

export function RoleResponsibilities({
  roleIds = [],
  definitions,
}: {
  roleIds?: string[];
  definitions?: Record<string, RoleDefinition>;
}) {
  const roles = roleIds
    .map(id => ({id, role: definitions?.[id]}))
    .filter(
      (entry): entry is {id: string; role: RoleDefinition} =>
        entry.role?.kind === 'human',
    );
  if (!roles.length) return null;

  return (
    <section aria-labelledby="role-responsibilities-heading" className="mb-6">
      <h2 id="role-responsibilities-heading" className="mb-1 text-xl font-bold">
        Responsibilities configured for your roles
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">
        This comes from your agency’s active role policy. It describes duties;
        permissions still control which pages and actions you can use.
      </p>
      <div className="space-y-4">
        {roles.map(({id, role}) => (
          <section
            key={id}
            aria-labelledby={`role-duties-${id}`}
            className="border-b border-border pb-3"
          >
            <h3
              id={`role-duties-${id}`}
              className="m-0 text-base font-semibold"
            >
              {role.label}
            </h3>
            {role.duties.length ? (
              <ul className="mt-2 space-y-2">
                {role.duties.map(duty => (
                  <li key={`${duty.text}:${duty.source}`}>
                    <p className="m-0">{duty.text}</p>
                    <p className="m-0 text-sm text-muted-foreground">
                      Recorded basis: {duty.source}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                No duties are configured for this role.
              </p>
            )}
          </section>
        ))}
      </div>
      <a
        className="usa-link mt-3 inline-flex min-h-11 items-center"
        href="#/how-it-works"
      >
        View all role duties, decision gates, and sources
      </a>
    </section>
  );
}
