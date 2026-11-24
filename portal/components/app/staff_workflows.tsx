// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows staff a list of work steps, grouped by task, that link to the pages their access allows.
 * @module components/app/staff_workflows
 * @remarks
 * Data handled: none
 * Access: case:read:all. This file hides the federal re-review step unless the signed-in person holds that permission. The server also checks each page.
 */
import type {Me} from '@/lib/api';

type WorkStep = [page: string, action: string, permission?: string];

const workflows: {title: string; purpose: string; steps: WorkStep[]}[] = [
  {
    title: 'Complete sampled case reviews',
    purpose: 'Find casework, check its progress, and hand it off for review.',
    steps: [
      ['my-tasks', 'Open your assigned tasks'],
      ['cases', 'Find a case you can access'],
      ['board', 'See cases by stage'],
      ['review', 'Clear or return submitted reviews'],
      ['timeliness', 'Check review deadlines'],
      ['qc', 'Open the QC summary'],
    ],
  },
  {
    title: 'Prepare state submissions and review results',
    purpose:
      'Keep the state’s submission and the federal review of its work distinct.',
    steps: [
      ['transmittal', 'Prepare or send the federal file'],
      ['cases', 'Find cases for federal re-review', 'case:read:all'],
      ['results', 'Analyze error results'],
      ['payment-error-rate', 'Check the payment error rate'],
    ],
  },
  {
    title: 'Handle incoming evidence and communications',
    purpose: 'Route records to the right people and help households respond.',
    steps: [
      ['mailroom', 'Route incoming documents'],
      ['document-checks', 'Review document requirements'],
      ['calls', 'Open the contact center'],
      ['language-access', 'Find language assistance'],
      ['letters', 'Work on case letters'],
    ],
  },
  {
    title: 'Handle hearings and disputes',
    purpose:
      'Track hearings and arbitration separately from the original case review.',
    steps: [
      ['hearings', 'Work on fair hearings'],
      ['disputes', 'Respond to or review disputes'],
    ],
  },
  {
    title: 'Find errors before approval and follow up',
    purpose:
      'Review checks, findings and corrective actions without mixing these cases into the federal sample.',
    steps: [
      ['pre-approval', 'Open the checks before approval'],
      ['second-look', 'Review extra case checks'],
      ['qa-reviews', 'Work on QA reviews'],
      ['qa-follow-up', 'Follow up on QA findings'],
      ['qa-flagged', 'Review flagged cases'],
      ['my-findings', 'See findings for your work or team'],
      ['corrective-actions', 'Track corrective actions'],
    ],
  },
  {
    title: 'Review evidence independently',
    purpose:
      'Review assigned audits or inspect recorded assurance evidence within your access.',
    steps: [
      ['qa-audits', 'Open post-QA audits'],
      ['assurance', 'Open independent assurance'],
    ],
  },
  {
    title: 'Use policy and develop staff',
    purpose: 'Check the rules, resolve policy questions, and support training.',
    steps: [
      ['manual', 'Open the living policy manual'],
      ['chat', 'Open the living policy manual'],
      ['rules', 'Look up rules and sources'],
      ['training', 'Go to training and practice'],
      ['reports', 'Open reviewer reports'],
      ['unit-workload', 'Check unit workload'],
    ],
  },
  {
    title: 'Manage access and operations',
    purpose:
      'Manage staff access and system settings separately from case decisions.',
    steps: [
      ['staff', 'Find staff and assignments'],
      ['accounts', 'Manage accounts'],
      ['security-notices', 'Review security notices'],
      ['access-reviews', 'Review existing access'],
      ['access', 'Open access settings'],
      ['emergency', 'Open emergency access'],
      ['audit', 'Read the audit log'],
      ['eligibility-system', 'Open the eligibility system connection'],
      ['ops', 'Check system health'],
    ],
  },
];

/** Use the same server-authorized page list as the route guard. */
export function StaffWorkflows({
  pages = [],
  permissions = [],
}: {
  pages?: Me['pages'];
  permissions?: Me['permissions'];
}) {
  const allowed = new Set(pages.map(page => page.key));
  const held = new Set(permissions);
  const visible = workflows.flatMap(({title, purpose, steps}) => {
    const available = steps.filter(
      ([key, , permission]) =>
        allowed.has(key) &&
        (!permission || held.has(permission)) &&
        (key !== 'chat' || !allowed.has('manual')),
    );
    return available.length ? [{title, purpose, steps: available}] : [];
  });
  if (!visible.length) return null;
  return (
    <section aria-labelledby="staff-workflows" className="mb-6">
      <h2 id="staff-workflows" className="mb-1 text-xl font-bold">
        Workflows
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Start with the work you need to do. Your access determines which steps
        appear here.
      </p>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {visible.map(({title, purpose, steps}) => (
          <section
            key={title}
            aria-label={title}
            className="min-w-0 rounded-md border border-border bg-card px-4 py-3"
          >
            <h3 className="pb-1 text-base font-bold">{title}</h3>
            <p className="mb-2 text-sm text-muted-foreground">{purpose}</p>
            <ul className="divide-y divide-border">
              {steps.map(([key, action]) => (
                <li key={key}>
                  <a
                    className="usa-link inline-flex min-h-11 items-center py-2"
                    href={`#/${key}`}
                  >
                    {action}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}
