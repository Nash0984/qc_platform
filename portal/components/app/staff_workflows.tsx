// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import type {Me} from '@/lib/api';
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  Gavel,
  Inbox,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {ReactNode} from 'react';

type WorkStep = [page: string, action: string, permission?: string];

const workflows: {
  title: string;
  icon: ReactNode;
  steps: WorkStep[];
}[] = [
  {
    title: 'Complete sampled case reviews',
    icon: <ClipboardCheck aria-hidden="true" size={20} />,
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
    icon: <Send aria-hidden="true" size={20} />,
    steps: [
      ['transmittal', 'Prepare or send the federal file'],
      ['cases', 'Find cases for federal re-review', 'case:read:all'],
      ['results', 'Analyze error results'],
      ['payment-error-rate', 'Check the payment error rate'],
    ],
  },
  {
    title: 'Handle incoming evidence and communications',
    icon: <Inbox aria-hidden="true" size={20} />,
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
    icon: <Gavel aria-hidden="true" size={20} />,
    steps: [
      ['hearings', 'Work on fair hearings'],
      ['disputes', 'Respond to or review disputes'],
    ],
  },
  {
    title: 'Find errors before approval and follow up',
    icon: <ShieldAlert aria-hidden="true" size={20} />,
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
    icon: <ShieldCheck aria-hidden="true" size={20} />,
    steps: [
      ['qa-audits', 'Open post-QA audits'],
      ['assurance', 'Open independent assurance'],
    ],
  },
  {
    title: 'Use policy and develop staff',
    icon: <BookOpen aria-hidden="true" size={20} />,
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
    icon: <Settings aria-hidden="true" size={20} />,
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
  const visible = workflows.flatMap(({title, icon, steps}) => {
    const available = steps.filter(
      ([key, , permission]) =>
        allowed.has(key) &&
        (!permission || held.has(permission)) &&
        (key !== 'chat' || !allowed.has('manual')),
    );
    return available.length
      ? [{title, steps: available, icon}]
      : [];
  });
  if (!visible.length) return null;
  return (
    <section aria-labelledby="staff-workflows" className="mb-6">
      <h2 id="staff-workflows" className="mb-1 text-xl font-bold">
        Your work areas
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Start with the task you came to do. Your access determines what appears.
      </p>
      <nav aria-label="Work areas">
        <ul className="divide-y divide-border border-y border-border">
          {visible.map(({title, icon, steps}) => {
            const [[firstKey, firstAction], ...related] = steps;
            return (
                <li
                key={title}
                  className="relative flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 py-3"
              >
                <span
                  aria-hidden="true"
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"
                >
                  {icon}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="m-0 text-base font-semibold">{title}</h3>
                  <a
                    className="usa-link inline-flex min-h-11 items-center gap-2 py-1 font-semibold"
                    href={`#/${firstKey}`}
                  >
                    {firstAction}
                    <ArrowRight aria-hidden="true" size={16} />
                  </a>
                </div>
                {related.length > 0 && (
                  <details className="relative w-full pl-14 sm:w-auto sm:pl-0">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-muted-foreground underline underline-offset-4">
                      See {related.length} related{' '}
                      {related.length === 1 ? 'page' : 'pages'}
                    </summary>
                    <ul className="mt-1 divide-y divide-border rounded-md border border-border bg-card px-3 sm:absolute sm:right-0 sm:top-full sm:z-10 sm:min-w-64 sm:shadow-lg">
                      {related.map(([key, action]) => (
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
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
    </section>
  );
}
