// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import type {Me} from '@/lib/api';

type WorkStep = [page: string, action: string];

const workflows: {title: string; steps: WorkStep[]}[] = [
  {
    title: 'Work cases and send decisions',
    steps: [
      ['my-tasks', 'Open your assigned tasks'],
      ['cases', 'Find a case you can access'],
      ['pre-approval', 'Open the checks before approval'],
      ['review', 'Clear or return submitted reviews'],
      ['transmittal', 'Prepare or send the federal file'],
    ],
  },
  {
    title: 'Handle incoming evidence and communications',
    steps: [
      ['mailroom', 'Route incoming documents'],
      ['calls', 'Open the contact center'],
      ['language-access', 'Find language assistance'],
      ['letters', 'Work on case letters'],
    ],
  },
  {
    title: 'Handle hearings and disputes',
    steps: [
      ['hearings', 'Work on fair hearings'],
      ['disputes', 'Respond to or review disputes'],
    ],
  },
  {
    title: 'Find and reduce recurring errors',
    steps: [
      ['second-look', 'Review extra case checks'],
      ['qa-reviews', 'Work on QA reviews'],
      ['qa-follow-up', 'Follow up on QA findings'],
      ['document-checks', 'Review document requirements'],
      ['qa-flagged', 'Review flagged cases'],
      ['qa-audits', 'Open post-QA audits'],
      ['my-findings', 'See findings for your work or team'],
      ['unit-workload', 'Check unit workload'],
      ['timeliness', 'Check review deadlines'],
      ['results', 'Analyze error results'],
      ['payment-error-rate', 'Check the payment error rate'],
      ['corrective-actions', 'Track corrective actions'],
    ],
  },
  {
    title: 'Use policy and learn',
    steps: [
      ['manual', 'Open the living policy manual'],
      ['chat', 'Open the living policy manual'],
      ['rules', 'Look up rules and sources'],
      ['training', 'Go to training and practice'],
    ],
  },
  {
    title: 'Manage access and operations',
    steps: [
      ['staff', 'Find staff and assignments'],
      ['accounts', 'Manage accounts'],
      ['security-notices', 'Review security notices'],
      ['access-reviews', 'Review existing access'],
      ['audit', 'Read the audit log'],
      ['eligibility-system', 'Open the eligibility system connection'],
      ['ops', 'Check system health'],
    ],
  },
];

/** Use the same server-authorized page list as the route guard. */
export function StaffWorkflows({pages = []}: {pages?: Me['pages']}) {
  const allowed = new Set(pages.map(page => page.key));
  const visible = workflows.flatMap(({title, steps}) => {
    const available = steps.filter(
      ([key]) => allowed.has(key) && (key !== 'chat' || !allowed.has('manual')),
    );
    return available.length ? [{title, steps: available}] : [];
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
        {visible.map(({title, steps}) => (
          <section
            key={title}
            aria-label={title}
            className="min-w-0 rounded-md border border-border bg-card px-4 py-3"
          >
            <h3 className="pb-1 text-base font-bold">{title}</h3>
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
