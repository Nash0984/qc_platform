// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The policy manual: any loaded policy document read as a book, with the rules built from each section shown under its text, a question box on each section, and a button to flag a section that is unclear or wrong. Also the director's list of flags and edition changes, and the setup for split profiles and new editions.
 * @module pages/manual
 * @see X-19.1; X-19.4
 * @remarks
 * Data handled: public policy text, staff notes and, when a person comes from a case, that case's id. Questions go to policy chat, which removes Social Security numbers before storing. Nothing is kept in the browser.
 * Access: case:read:assigned, config:read or param:propose to read, ask and flag; param:propose to set up profiles and load editions; the HG-7 director step to decide a flag. Enforced by App and the server.
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {api, has, fmtD, roleName} from '@/lib/api';
import {useApi, useUrlTab} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {
  Actions,
  AreaField,
  Form,
  PickField,
  TextField,
} from '@/components/app/form';
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from '@/components/app/bits';
import {Tabs, TabsContent, TabsList, TabsTrigger} from '@/components/ui/tabs';
import ManualSetup from '@/components/app/manual_setup';

const err = (e: unknown) => toast.error((e as Error).message);

/** The case the person came from, when they opened the manual from a case page; it travels with questions and flags. */
export default function Manual({
  caseId,
}: {
  go?: (to: string) => void;
  caseId?: string;
}) {
  const [tab, setTab] = useUrlTab('read', [
    'read',
    'flags',
    ...(has('param:propose') ? ['setup'] : []),
  ]);
  return (
    <>
      <PageHead
        title="Policy manual"
        sub="Read the policy manual and the rules built from each section."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="read">Read</TabsTrigger>
          <TabsTrigger value="flags">Flags and changes</TabsTrigger>
          {has('param:propose') && (
            <TabsTrigger value="setup">Set up</TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="read">
          <Reader caseId={caseId} toSetup={() => setTab('setup')} />
        </TabsContent>
        <TabsContent value="flags">
          <Flags />
        </TabsContent>
        {has('param:propose') && (
          <TabsContent value="setup">
            <ManualSetup />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}

interface ManualRule {
  id: string;
  title: string;
  kind: string;
  tier: string | number;
  value?: unknown;
  unit?: string | null;
  effective: {from: string; to?: string | null};
}
interface ManualLink {
  id: string;
  kind: string;
  ref: string;
  label: string;
}
interface ManualPage {
  id: string;
  section: string;
  title: string;
  text: string;
  openFlags: number;
  rules: ManualRule[];
  links: ManualLink[];
}
interface ManualBook {
  title: string;
  edition: string;
  effectiveOn?: string | null;
  pages: ManualPage[];
  notPlaced: {id: string; title: string}[];
}
interface Answer {
  answer?: string | null;
  passages: {id: string; citation?: string; label?: string; text: string}[];
}
interface ManualFlag {
  id: string;
  book: string;
  edition: string;
  section: string;
  pageTitle: string;
  kind: string;
  raisedBy?: string | null;
  raisedAt: string;
  caseId?: string | null;
  ruleId?: string | null;
  note: string;
  canDecide: boolean;
  blockedBy?: string | null;
}

function Reader({caseId, toSetup}: {caseId?: string; toSetup: () => void}) {
  const books =
    useApi<{id: string; family: string; edition: string; status: string}[]>(
      '/api/manual/books',
    );
  const [id, setId] = useState('');
  if (books.loading) return <Loading />;
  if (books.error) return <ErrorBox e={books.error} />;
  if (!books.data?.length)
    return has('param:propose') ? (
      <Empty>
        No manual is loaded yet.
        <div className="mt-3">
          <Button onClick={toSetup}>Load a manual</Button>
        </div>
      </Empty>
    ) : (
      <Empty>
        No manual is loaded yet. Policy staff or the {roleName('qc_director')}{' '}
        can load one. Ask them, or use Help and contacts at the bottom of the
        menu.
      </Empty>
    );
  const cur =
    id || books.data.find(b => b.status === 'current')?.id || books.data[0].id;
  return (
    <>
      <div className="mb-4 max-w-md">
        <PickField
          label="Manual"
          value={cur}
          onChange={(v: string) => setId(v)}
          options={books.data.map(b => ({
            value: b.id,
            label: `${b.family} · ${b.edition}${b.status === 'superseded' ? ' (older edition)' : ''}`,
          }))}
        />
      </div>
      <Book id={cur} caseId={caseId} />
    </>
  );
}

function Book({id, caseId}: {id: string; caseId?: string}) {
  const {data, error, loading, reload} = useApi<ManualBook>(
    `/api/manual/books/${id}`,
    [id],
  );
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const book = data!;
  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
      <nav
        aria-label="Contents"
        className="max-h-[70vh] overflow-y-auto text-sm lg:sticky lg:top-4"
      >
        <ul>
          {book.pages.map(p => (
            <li key={p.id}>
              <a
                className="block py-0.5 underline-offset-2 hover:underline"
                href={`#s-${p.section}`}
              >
                {p.section} {p.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="space-y-6">
        <p className="text-sm text-muted-foreground">
          {book.title} · {book.edition}
          {book.effectiveOn
            ? ` · in effect from ${fmtD(String(book.effectiveOn).slice(0, 10))}`
            : ''}{' '}
          · {book.pages.length} sections
        </p>
        {book.pages.map(p => (
          <Section key={p.id} p={p} reload={reload} caseId={caseId} />
        ))}
        {book.notPlaced.length > 0 && (
          <Panel
            title="Rules not placed in any manual"
            hint="No loaded manual names a section for these rules yet."
          >
            <ul className="list-disc pl-5 text-sm">
              {book.notPlaced.slice(0, 200).map(r => (
                <li key={r.id}>{r.title}</li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}

function Section({
  p,
  reload,
  caseId,
}: {
  p: ManualPage;
  reload: () => void;
  caseId?: string;
}) {
  const [ask, setAsk] = useState(false);
  const [flag, setFlag] = useState(false);
  return (
    <section id={`s-${p.section}`} className="scroll-mt-4 border-b pb-6">
      <h2 className="text-xl font-bold">
        {p.section} {p.title}{' '}
        {p.openFlags > 0 && <Chip tone="warn">{p.openFlags} flagged</Chip>}
      </h2>
      <div className="mt-2 max-w-prose whitespace-pre-line text-base">
        {p.text}
      </div>
      {p.rules.length > 0 && (
        <div className="mt-3 rounded border bg-muted/40 p-3">
          <h3 className="mb-1 text-sm font-bold">
            Rules built from this section
          </h3>
          {p.rules.map(r => (
            <div key={r.id} className="mb-2 text-sm">
              <b>{r.title}</b>{' '}
              <Chip>{r.kind === 'parameter' ? 'Value' : 'Formula'}</Chip>{' '}
              <span className="text-muted-foreground">
                from {fmtD(String(r.effective.from).slice(0, 10))}
                {r.effective.to
                  ? ` to ${fmtD(String(r.effective.to).slice(0, 10))}`
                  : ''}{' '}
                · evidence level {r.tier}
              </span>
              {r.kind === 'parameter' &&
                (typeof r.value === 'number' ||
                  typeof r.value === 'string') && (
                  <div className="mt-1">
                    Value: {String(r.value)}
                    {r.unit ? ` ${r.unit}` : ''}
                  </div>
                )}
            </div>
          ))}
        </div>
      )}
      <Links p={p} reload={reload} />
      <Actions>
        <Button variant="outline" size="sm" onClick={() => setAsk(!ask)}>
          Ask about this section
        </Button>
        <Button variant="outline" size="sm" onClick={() => setFlag(!flag)}>
          Flag as unclear or wrong
        </Button>
      </Actions>
      {ask && <AskBox p={p} caseId={caseId} />}
      {flag && (
        <FlagBox
          p={p}
          caseId={caseId}
          done={() => {
            setFlag(false);
            reload();
          }}
        />
      )}
    </section>
  );
}

function Links({p, reload}: {p: ManualPage; reload: () => void}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('screen');
  const [ref, setRef] = useState('');
  const [label, setLabel] = useState('');
  const can = has('param:propose');
  const add = async () => {
    try {
      await api('POST', '/api/manual/links', {
        pageId: p.id,
        kind,
        ref,
        label,
      });
      setRef('');
      setLabel('');
      setOpen(false);
      reload();
    } catch (e) {
      err(e);
    }
  };
  const del = async (id: string) => {
    try {
      await api('DELETE', `/api/manual/links/${id}`);
      reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <div className="mt-3 text-sm">
      {p.links.length > 0 && (
        <div className="rounded border p-3">
          <h3 className="mb-1 text-sm font-bold">
            Tests and screens built from this section
          </h3>
          <ul className="list-disc pl-5">
            {p.links.map(l => (
              <li key={l.id}>
                {l.kind === 'screen' ? (
                  <a className="underline" href={l.ref}>
                    {l.label}
                  </a>
                ) : (
                  <>{l.label}</>
                )}{' '}
                <Chip>{l.kind === 'screen' ? 'Screen' : 'Test'}</Chip>
                {can && (
                  <Button variant="link" size="sm" onClick={() => del(l.id)}>
                    Remove<span className="sr-only"> link {l.label}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {can && (
        <>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => setOpen(!open)}
          >
            Link a test or screen
          </Button>
          {open && (
            <Form className="mt-2" onSubmit={add}>
              <PickField
                label="What are you linking?"
                value={kind}
                onChange={setKind}
                options={[
                  {value: 'screen', label: 'A screen'},
                  {value: 'test', label: 'A test'},
                ]}
              />
              <TextField
                label={kind === 'screen' ? 'Screen address' : 'Test file'}
                hint={
                  kind === 'screen'
                    ? 'For example #/payment-error-rate'
                    : 'For example test/costshare.test.ts'
                }
                value={ref}
                onChange={e => setRef(e.target.value)}
              />
              <TextField
                label="Name to show"
                value={label}
                onChange={e => setLabel(e.target.value)}
              />
              <Actions>
                <Button
                  type="submit"
                  disabled={ref.trim().length < 2 || label.trim().length < 2}
                >
                  Save link
                </Button>
              </Actions>
            </Form>
          )}
        </>
      )}
    </div>
  );
}

function AskBox({p, caseId}: {p: ManualPage; caseId?: string}) {
  const [q, setQ] = useState('');
  const [a, setA] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      setA(
        await api<Answer>('POST', '/api/policy-chat/ask', {
          question: `About section ${p.section} ${p.title}: ${q}`,
          caseId,
        }),
      );
    } catch (e) {
      err(e);
    }
    setBusy(false);
  };
  return (
    <div className="mt-3">
      <AreaField
        label="Your question about this section"
        hint="The answer is advice from the manual and the rules. It does not change any case. Do not enter a Social Security number."
        value={q}
        onChange={e => setQ(e.target.value)}
        rows={2}
      />
      <div className="mt-2">
        <Button size="sm" disabled={busy || q.trim().length < 3} onClick={go}>
          {busy ? 'Looking…' : 'Ask'}
        </Button>
      </div>
      {a && (
        <div className="mt-3 text-sm">
          {a.answer ? (
            <p className="max-w-prose">{a.answer}</p>
          ) : (
            <p className="text-muted-foreground">
              No model is connected, so these are the passages found.
            </p>
          )}
          <ul className="mt-2 list-disc pl-5">
            {a.passages.map(x => (
              <li key={x.id}>
                <b>{x.citation ?? x.label}</b>: {x.text.slice(0, 220)}…
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function FlagBox({
  p,
  caseId: c,
  done,
}: {
  p: ManualPage;
  caseId?: string;
  done: () => void;
}) {
  const [note, setNote] = useState('');
  const send = async () => {
    try {
      await api('POST', '/api/manual/flags', {pageId: p.id, note, caseId: c});
      toast.success('Sent to the approval list');
      done();
    } catch (e) {
      err(e);
    }
  };
  return (
    <Form className="mt-3" onSubmit={send}>
      <AreaField
        label="What is unclear or wrong?"
        hint={c ? 'This note will name the case you came from.' : undefined}
        value={note}
        onChange={e => setNote(e.target.value)}
        rows={2}
      />
      <Actions>
        <Button type="submit" disabled={note.trim().length < 5}>
          Send flag
        </Button>
      </Actions>
    </Form>
  );
}

function Flags() {
  const {data, error, loading, reload} = useApi<ManualFlag[]>(
    '/api/manual/flags?status=open',
  );
  const [note, setNote] = useState('');
  const decide = async (id: string, accept: boolean) => {
    try {
      await api('POST', `/api/manual/flags/${id}/decide`, {accept, note});
      toast.success(accept ? 'Accepted' : 'Dismissed');
      setNote('');
      void reload();
    } catch (e) {
      err(e);
    }
  };
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  return !data?.length ? (
    <Empty>No open flags.</Empty>
  ) : (
    <div className="space-y-4">
      <Banner tone="info">
        A director decides each item. The person who raised it cannot decide it.
      </Banner>
      <TextField
        className="max-w-xl"
        label="Reason for the decision"
        value={note}
        onChange={e => setNote(e.target.value)}
      />
      {data.map(f => (
        <Panel
          key={f.id}
          title={`${f.book} ${f.edition} · ${f.section} ${f.pageTitle}`}
          className="text-sm"
        >
          <p>
            {f.kind === 'edition_change' ? (
              <Chip tone="warn">Newer edition changed this</Chip>
            ) : (
              <Chip>Flagged by staff</Chip>
            )}{' '}
            {f.raisedBy ?? ''} · {fmtD(String(f.raisedAt))}
            {f.caseId ? ' · raised from a case' : ''}
            {f.ruleId ? ' · about a rule built from this section' : ''}
          </p>
          <p className="mt-1">{f.note}</p>
          {f.canDecide ? (
            <Actions>
              <Button
                size="sm"
                disabled={note.trim().length < 5}
                onClick={() => decide(f.id, true)}
              >
                Accept
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={note.trim().length < 5}
                onClick={() => decide(f.id, false)}
              >
                Dismiss
              </Button>
            </Actions>
          ) : (
            <p className="mt-1 text-muted-foreground">{f.blockedBy}</p>
          )}
        </Panel>
      ))}
    </div>
  );
}
