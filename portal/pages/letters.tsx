// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Letters to sampled households: choose cases and prepare letters or a print batch (a warning names who writes and approves a missing template; the result message gives the same counts as the panel and why cases were skipped; another language than the household's needs a reason), list mailed letters (record certified mail proof, mark a letter returned), view each letter and each batch as a PDF in a dialog, manage approved templates (non-English ones need a translation review), and record a household's consent to be contacted.
 * @module pages/letters
 * @see X-13.3
 * @remarks
 * Data handled: Household head names and case numbers; mailing addresses shown when the mail check flags a move or a bad address; the PDF viewer fetches a letter's PDF (name, address, text) and holds it in memory only while open; the Mailed letters tab shows each mailed letter's review number and certified mail tracking number; the Contact permission tab collects a phone number, email or mailing address and quiet hours. All go to the server; nothing is kept in the browser.
 * Access: letter:send, letter:edit or letter:approve to open the page; the PDF buttons, the Mailed letters tab and its two actions need letter:send; writing templates needs letter:edit; approving them and reviewing translations needs letter:approve; the Contact permission tab shows only with notify:manage. Languages, legal wording and the reading limit are on the Language access page. Enforced by App and the server.
 */
import { safely } from "@/lib/safely";
import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";
import {
  api,
  dollarsToCents,
  fmtD,
  has,
  type Case,
  type Languages,
  todayYmd,
} from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import { permissionLabel } from "@/lib/permission_labels";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Actions,
  AreaField,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const PdfViewer = lazy(() => import("@/components/pdf_viewer"));
/** A PDF open in the viewer dialog. */
interface ViewedPdf {
  url: string;
  title: string;
  filename: string;
}
interface Held {
  letterId: string;
  caseId: string;
  check: "moved" | "undeliverable";
  address: string;
  suggestedAddress: string | null;
}
interface Prepared {
  letterIds: string[];
  skipped: { caseId: string; reason: string }[];
  held: Held[];
  batch?: string;
  files?: { printHtml: string; mailHouseCsv: string };
}
interface Preview {
  text: string;
  warnings?: string[];
}
interface MailedRow {
  id: string;
  kind: string;
  sentOn: string;
  status: "generated" | "batched" | "returned";
  returnedOn: string | null;
  returnReason: string | null;
  certifiedTrackingNumber: string | null;
  returnReceiptOn: string | null;
  reviewNo: string;
}
interface Template {
  id: string;
  kind: string;
  language: string;
  title: string;
  status: string;
  readingGrade?: number | null;
  translationReviewedBy?: string | null;
}

const KIND: Record<string, string> = {
  interview_request: "Interview request",
  verification_request: "Request for documents",
  reminder: "Reminder",
  adverse_action: "Notice of change to benefits",
};
/** The case details a letter can fill in: the name typed in double braces, and its plain meaning shown beside it. */
const FIELDS: [string, string][] = [
  ["review_no", "review number"],
  ["case_number", "case number"],
  ["household_head", "head of household"],
  ["sample_month", "sample month"],
  ["sent_on", "date sent"],
  ["response_due", "date the answer is due"],
  ["effective_date", "date the change takes effect"],
  ["appeal_deadline", "last day to ask for a fair hearing"],
  ["contact_number", "phone number to call"],
  ["return_address", "return address"],
];
const err = (e: unknown) => toast.error((e as Error).message);
/** Today on the agency's calendar as YYYY-MM-DD, the value a date field takes. */
const today = () => todayYmd();

export default function Letters({ go }: { go?: (to: string) => void }) {
  const sendLetters = has("letter:send");
  // Only a role that records contact permission sees that tab; the server refuses everyone else.
  const consent = has("notify:manage");
  const [tab, setTab] = useUrlTab("send", [
    "send",
    ...(sendLetters ? ["mailed"] : []),
    "templates",
    ...(consent ? ["consent"] : []),
  ]);
  return (
    <>
      <PageHead
        title="Letters"
        sub="Letters to the households in your sample. A supervisor approves each template before it can be used."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="send">Prepare letters</TabsTrigger>
          {sendLetters && (
            <TabsTrigger value="mailed">Mailed letters</TabsTrigger>
          )}
          <TabsTrigger value="templates">Templates</TabsTrigger>
          {consent && (
            <TabsTrigger value="consent">Contact permission</TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="send">
          <Send go={go} />
        </TabsContent>
        {sendLetters && (
          <TabsContent value="mailed">
            <Mailed />
          </TabsContent>
        )}
        <TabsContent value="templates">
          <Templates />
        </TabsContent>
        {consent && (
          <TabsContent value="consent">
            <Consent />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}

function Send({ go }: { go?: (to: string) => void }) {
  const cases = useApi<Case[]>("/api/cases");
  const [find, setFind] = useState("");
  // Home links here with the letter and the cases already chosen (?letter=…&cases=id,id).
  const [asked] = useState(
    () => new URLSearchParams(location.hash.split("?")[1] ?? ""),
  );
  const [sel, setSel] = useState<string[]>(
    () => asked.get("cases")?.split(",").filter(Boolean) ?? [],
  );
  const [kind, setKind] = useState(() => {
    const letter = asked.get("letter") ?? "";
    return letter in KIND ? letter : "interview_request";
  });
  const [lang, setLang] = useState("");
  const [why, setWhy] = useState("");
  const templates = useApi<Template[]>("/api/letter-templates");
  const [eff, setEff] = useState("");
  const [prior, setPrior] = useState("");
  const langs = useApi<Languages>("/api/language-access/languages");
  const [out, setOut] = useState<Prepared | null>(null);
  const [prev, setPrev] = useState<Preview | null>(null);
  const [pdf, setPdf] = useState<ViewedPdf | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  const one = useCheck([
    ["one", sel.length === 1, "Choose exactly one case to preview"],
  ]);
  const many = useCheck([
    ["cases", sel.length > 0, "Choose at least one case"],
    [
      "eff",
      kind !== "adverse_action" || !!eff,
      "Enter the date the change takes effect",
    ],
    [
      "prior",
      kind !== "adverse_action" || dollarsToCents(prior) !== null,
      "Enter the monthly benefit in dollars, such as 298 or 298.50",
    ],
    [
      "why",
      !lang || why.trim().length >= 5,
      "Say why these letters are not in the household's language",
    ],
  ]);
  if (cases.loading) return <Loading />;
  if (cases.error) return <ErrorBox e={cases.error} />;
  const all = cases.data ?? [];
  const q = find.trim().toLowerCase();
  const list = q
    ? all.filter((c) => `${c.reviewNo} ${c.head}`.toLowerCase().includes(q))
    : all;
  const allShown = list.length > 0 && list.every((c) => sel.includes(c.id));
  const toggleShown = (on: boolean) =>
    setSel(
      on
        ? [...new Set([...sel, ...list.map((c) => c.id)])]
        : sel.filter((x) => !list.some((c) => c.id === x)),
    );
  const enabled = (langs.data?.languages ?? []).filter((l) => l.enabled);
  const notReady = enabled.filter((l) => !l.ready).map((l) => l.label);
  const names = (xs: string[]) =>
    xs.length < 2
      ? xs.join("")
      : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
  const pending = (out?.held ?? []).filter((h) => !done[h.letterId]);
  const adverse = kind === "adverse_action";
  const items = sel.map((caseId) => ({
    caseId,
    kind,
    ...(lang ? { language: lang, languageReason: why.trim() } : {}),
    ...(adverse
      ? {
          effectiveDate: eff,
          priorBenefitCents: dollarsToCents(prior) ?? 0,
        }
      : {}),
  }));
  const langOptions = (langs.data?.languages ?? [])
    .filter((l) => l.enabled)
    .map((l) => ({
      value: l.code,
      label: l.ready ? l.label : `${l.label} (legal text missing)`,
    }));
  const preview = async () => {
    try {
      setPrev(
        await api<Preview>("POST", "/api/letters/preview", {
          caseId: sel[0],
          kind,
          ...(lang ? { language: lang } : {}),
          ...(adverse ? { effectiveDate: eff } : {}),
        }),
      );
    } catch (e) {
      err(e);
    }
  };
  const make = async () => {
    try {
      const r = await api<Prepared>("POST", "/api/letters/generate", { items });
      setOut(r);
      // The message gives the same counts as the panel, and why any case was skipped.
      const made = r.letterIds.length,
        skipped = r.skipped.length;
      const reasons = [...new Set(r.skipped.map((s) => s.reason))].join(" ");
      const madeText = `${made} letter${made === 1 ? "" : "s"} prepared.`;
      if (!skipped) toast.success(madeText);
      else if (!made)
        toast.error(`No letters prepared. ${skipped} skipped: ${reasons}`);
      else toast.warning(`${madeText} ${skipped} skipped: ${reasons}`);
    } catch (e) {
      err(e);
    }
  };
  const batch = async () => {
    try {
      if (!out) return;
      const b = await api<{ batchId: string }>("POST", "/api/letter-batches", {
        letterIds: out.letterIds,
      });
      const bid = b.batchId;
      const files = await api<NonNullable<Prepared["files"]>>(
        "GET",
        `/api/letter-batches/${bid}/files`,
      );
      setOut({ ...out, batch: bid, files });
    } catch (e) {
      err(e);
    }
  };
  const target = lang || "en";
  const noTemplate =
    !!templates.data &&
    !templates.data.some(
      (t) =>
        t.kind === kind && t.language === target && t.status === "approved",
    );
  return (
    <>
      {noTemplate && (
        <Banner tone="warn" heading="No approved template for this letter">
          {KIND[kind] ?? kind} letters can't be prepared until a template is
          approved. A person whose role can “{permissionLabel("letter:edit")}”
          writes it on the Templates tab. Then a different person whose role can
          “{permissionLabel("letter:approve")}” approves it.
        </Banner>
      )}
      {langs.data && notReady.length > 0 && (
        <Banner
          tone="warn"
          heading={
            notReady.length === enabled.length
              ? "You can't prepare letters yet"
              : `Letters in ${names(notReady)} can't be prepared yet`
          }
        >
          Add the required wording for {names(notReady)} on Language access.
          {go && (
            <>
              {" "}
              <Button
                variant="link"
                className="h-auto p-0"
                onClick={() => go("/language-access")}
              >
                Go to Language access
              </Button>
            </>
          )}
        </Banner>
      )}
      <Panel title="Choose cases and a letter">
        <Form check={{ errors: [...one.errors, ...many.errors] }}>
          <PickField
            className="max-w-sm"
            label="Letter"
            value={kind}
            onChange={(v) => setKind(v || "interview_request")}
            placeholder="Choose a letter"
            options={Object.entries(KIND).map(([value, label]) => ({
              value,
              label,
            }))}
          />
          <PickField
            className="max-w-sm"
            label="Language"
            hint="Keep “Household's choice” to use the language each household asked for. English is used when none is recorded."
            value={lang}
            onChange={(v) => setLang(v || "")}
            placeholder="Household's choice"
            options={langOptions}
          />
          {lang && (
            <TextField
              id={many.id("why")}
              error={many.err("why")}
              className="max-w-sm"
              label="Why not the household's language"
              hint="For example: the household asked by phone for this language."
              value={why}
              onChange={(e) => setWhy(e.target.value)}
            />
          )}
          {adverse && (
            <>
              <TextField
                id={many.id("eff")}
                error={many.err("eff")}
                className="max-w-48"
                label="Change takes effect on"
                type="date"
                value={eff}
                onChange={(e) => setEff(e.target.value)}
              />
              <TextField
                id={many.id("prior")}
                error={many.err("prior")}
                className="max-w-48"
                label="Monthly benefit before the change"
                type="number"
                min={0}
                step="0.01"
                value={prior}
                onChange={(e) => setPrior(e.target.value)}
                hint="Used to hold the benefit if the household asks for a hearing in time."
              />
            </>
          )}
          <fieldset
            id={many.id("cases")}
            tabIndex={-1}
            className={`usa-fieldset${many.err("cases") || one.err("one") ? " border-l-4 border-bad pl-3" : ""}`}
          >
            <legend className="usa-legend margin-top-0">
              Cases ({sel.length} chosen)
            </legend>
            {many.err("cases") && (
              <span className="usa-error-message">
                Error: {many.err("cases")}
              </span>
            )}
            {one.err("one") && (
              <span
                id={one.id("one")}
                tabIndex={-1}
                className="usa-error-message"
              >
                Error: {one.err("one")}
              </span>
            )}
            <TextField
              className="max-w-sm"
              label="Find a case"
              hint="Type a review number or a name."
              type="search"
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
            {!list.length ? (
              <Empty>No case matches “{find}”.</Empty>
            ) : (
              <Table aria-label="Cases to send a letter to">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">
                      <Checkbox
                        aria-label="Select all cases shown"
                        checked={allShown}
                        onCheckedChange={(v) => toggleShown(v === true)}
                      />
                    </TableHead>
                    <TableHead>Review</TableHead>
                    <TableHead>Household</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <Checkbox
                          aria-label={`Choose ${c.reviewNo} ${c.head}`}
                          checked={sel.includes(c.id)}
                          onCheckedChange={(v) =>
                            setSel(
                              v
                                ? [...sel, c.id]
                                : sel.filter((x) => x !== c.id),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>{c.reviewNo}</TableCell>
                      <TableCell>{c.head}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </fieldset>
          <Actions>
            <Button
              type="button"
              variant="outline"
              onClick={one.submit(preview)}
            >
              Preview one letter
            </Button>
            <Button type="button" onClick={many.submit(make)}>
              {sel.length
                ? `Prepare ${sel.length} letter${sel.length === 1 ? "" : "s"}`
                : "Prepare the letters"}
            </Button>
          </Actions>
          {prev && (
            <div className="rounded border bg-secondary/40 p-4">
              {prev.warnings?.map((w: string) => (
                <p key={w} role="status" className="mb-2">
                  <Chip tone="warn">Check</Chip> {w}
                </p>
              ))}
              <div className="whitespace-pre-line">{prev.text}</div>
            </div>
          )}
          {out && (
            <div role="status" className="rounded border p-4">
              <p>
                {out.letterIds?.length ?? 0} prepared.{" "}
                {out.skipped?.length ? `${out.skipped.length} skipped.` : ""}
              </p>
              {out.skipped?.map((s) => (
                <p key={s.caseId} className="text-muted-foreground">
                  Skipped {all.find((c) => c.id === s.caseId)?.reviewNo ?? ""}:{" "}
                  {s.reason}
                </p>
              ))}
              {!out.batch && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {out.letterIds?.map((id: string, i: number) => (
                    <Button
                      key={id}
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={`View letter ${i + 1} of ${out.letterIds.length} (PDF)`}
                      onClick={() =>
                        setPdf({
                          url: `/api/letters/${id}/letter.pdf`,
                          title: `Letter ${i + 1} of ${out.letterIds.length}`,
                          filename: `letter-${i + 1}.pdf`,
                        })
                      }
                    >
                      View letter (PDF)
                    </Button>
                  ))}
                </div>
              )}
              {out.held?.length > 0 && !out.batch && (
                <div className="mt-3 grid gap-3">
                  <p className="font-medium">
                    {pending.length
                      ? `${pending.length} letter${pending.length === 1 ? " needs" : "s need"} an address decision before printing.`
                      : "Every address decision is made."}
                  </p>
                  {out.held.map((h) => (
                    <AddressDecision
                      key={h.letterId}
                      h={h}
                      done={done[h.letterId]}
                      onDone={(d) => setDone({ ...done, [h.letterId]: d })}
                    />
                  ))}
                </div>
              )}
              {out.letterIds?.length > 0 && !out.batch && (
                <Button
                  className="mt-3"
                  variant="outline"
                  size="sm"
                  disabled={pending.length > 0}
                  onClick={safely(batch)}
                >
                  Put in a print batch
                </Button>
              )}
              {pending.length > 0 && !out.batch && (
                <p className="mt-1 text-sm">
                  The print batch unlocks when each address above has a
                  decision.
                </p>
              )}
              {out.batch && (
                <>
                  <p className="mt-2">
                    <Chip tone="ok">Batch ready</Chip> The print file and the
                    address list were created.
                  </p>
                  <Button
                    type="button"
                    className="mt-2"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPdf({
                        url: `/api/letter-batches/${out.batch}/letters.pdf`,
                        title: "All letters in this batch",
                        filename: "letters.pdf",
                      })
                    }
                  >
                    View all letters in this batch (PDF)
                  </Button>
                </>
              )}
            </div>
          )}
        </Form>
      </Panel>
      {pdf && (
        <Suspense fallback={null}>
          <PdfViewer
            key={pdf.url}
            url={pdf.url}
            title={pdf.title}
            filename={pdf.filename}
            onClose={() => setPdf(null)}
          />
        </Suspense>
      )}
    </>
  );
}

/** One letter whose address the mail check flagged: the person picks the corrected address, keeps the old one with a reason, or types a new one. */
function AddressDecision({
  h,
  done,
  onDone,
}: {
  h: Held;
  done?: string;
  onDone: (d: string) => void;
}) {
  const moved = h.check === "moved";
  const [mode, setMode] = useState<"" | "keep" | "replace">("");
  const [text, setText] = useState("");
  const chk = useCheck([
    [
      "text",
      mode === "keep"
        ? text.trim().length >= 5
        : mode === "replace"
          ? text.trim().length >= 10
          : true,
      mode === "keep"
        ? "Write a short reason, at least 5 characters"
        : "Type the full new address",
    ],
  ]);
  const send = async (decision: string) => {
    try {
      await api("POST", `/api/letters/${h.letterId}/address-review`, {
        decision,
        ...(decision === "keep" ? { note: text.trim() } : {}),
        ...(decision === "replace" ? { address: text.trim() } : {}),
      });
      onDone(decision);
      toast.success("Address decision saved");
    } catch (e) {
      err(e);
    }
  };
  const label = {
    use_corrected: "Used the corrected address",
    keep: "Kept the old address",
    replace: "Used the new address",
  } as Record<string, string>;
  return (
    <div
      className="rounded border p-3"
      role="group"
      aria-label={`Address for ${h.address}`}
    >
      <p>
        <Chip tone="warn">{moved ? "Moved" : "Cannot be delivered"}</Chip>{" "}
        {moved
          ? "The mail check says this household moved."
          : "The mail check says mail cannot be delivered to this address."}
      </p>
      <p className="text-sm">On the case: {h.address}</p>
      {moved && h.suggestedAddress && (
        <p className="text-sm">Mail check suggests: {h.suggestedAddress}</p>
      )}
      {done ? (
        <p className="mt-2" role="status">
          <Chip tone="ok">Decided</Chip> {label[done]}.
        </p>
      ) : (
        <Form
          check={chk}
          className="mt-2"
          onSubmit={chk.submit(() => send(mode))}
        >
          <Actions>
            {moved && h.suggestedAddress && (
              <Button
                type="button"
                size="sm"
                onClick={safely(() => send("use_corrected"))}
              >
                Use the corrected address
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setMode("keep");
                setText("");
              }}
            >
              Keep this address
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setMode("replace");
                setText("");
              }}
            >
              Type a new address
            </Button>
          </Actions>
          {mode && (
            <>
              <TextField
                label={
                  mode === "keep" ? "Why keep this address?" : "New address"
                }
                id={chk.id("text")}
                error={chk.err("text")}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <Actions>
                <Button type="submit" size="sm">
                  Save the decision
                </Button>
              </Actions>
            </>
          )}
        </Form>
      )}
    </div>
  );
}

/** Letters that have gone out. Each row can record the certified mail proof or mark the letter as returned. */
function Mailed() {
  const { data, error, loading, reload } = useApi<MailedRow[]>(
    "/api/letters/mailed",
  );
  const [pdf, setPdf] = useState<ViewedPdf | null>(null);
  const [act, setAct] = useState<{
    kind: "certified" | "returned";
    row: MailedRow;
  } | null>(null);
  const [tracking, setTracking] = useState("");
  const [receipt, setReceipt] = useState("");
  const [cameBack, setCameBack] = useState("");
  const [reason, setReason] = useState("");
  const row = act?.row;
  const certified = useCheck([
    [
      "any",
      tracking.trim() || receipt,
      "Enter the tracking number, the receipt date, or both",
    ],
    [
      "tracking",
      !tracking.trim() || /^[A-Za-z0-9 -]{8,40}$/.test(tracking.trim()),
      "Enter the tracking number from the mail receipt, 8 to 40 letters, numbers, spaces or dashes",
    ],
    [
      "receipt",
      !receipt || tracking.trim(),
      "Enter the tracking number first. A receipt date needs it",
    ],
    [
      "before",
      !receipt || !row || receipt >= row.sentOn,
      "The receipt date cannot be before the day the letter was mailed",
    ],
  ]);
  const returned = useCheck([
    ["on", cameBack, "Enter the date the letter came back"],
    [
      "reason",
      reason.trim().length >= 3,
      "Write why it came back, at least 3 characters",
    ],
  ]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const rows = data ?? [];
  const open = (kind: "certified" | "returned", r: MailedRow) => {
    setTracking(r.certifiedTrackingNumber ?? "");
    setReceipt(r.returnReceiptOn ?? "");
    setCameBack(today());
    setReason("");
    setAct({ kind, row: r });
  };
  const save = async (path: string, body: object, done: string) => {
    try {
      await api("POST", `/api/letters/${row!.id}/${path}`, body);
      toast.success(done);
      setAct(null);
      await reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <Panel title="Mailed letters">
      <p className="mb-3 max-w-3xl">
        Letters that went out in a print batch. A household can be found to have
        refused to cooperate only if the notice went by certified mail with a
        return receipt (7 CFR 275.12). Record the tracking number when you mail
        the letter and the receipt date when it comes back.
      </p>
      {rows.length === 0 ? (
        <Empty>
          No letters have been mailed yet. After you make a print batch on
          Prepare letters, the letters appear here.
        </Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Case and letter</TableHead>
              <TableHead>Mailed on</TableHead>
              <TableHead>Certified mail</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <span className="whitespace-nowrap font-bold">
                    {r.reviewNo}
                  </span>
                  <br />
                  {KIND[r.kind] ?? r.kind}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {fmtD(r.sentOn)}
                </TableCell>
                <TableCell>
                  {r.certifiedTrackingNumber ? (
                    <>
                      {r.certifiedTrackingNumber}
                      <br />
                      {r.returnReceiptOn
                        ? `Receipt ${fmtD(r.returnReceiptOn)}`
                        : "No receipt yet"}
                    </>
                  ) : (
                    "Not recorded"
                  )}
                </TableCell>
                <TableCell>
                  {r.status === "returned" ? (
                    <>
                      <Chip tone="warn">Came back</Chip>
                      <br />
                      {fmtD(r.returnedOn!)}: {r.returnReason}
                    </>
                  ) : (
                    <Chip tone="ok">Mailed</Chip>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setPdf({
                          url: `/api/letters/${r.id}/letter.pdf`,
                          title: `${KIND[r.kind] ?? r.kind} for case ${r.reviewNo}`,
                          filename: `letter-${r.reviewNo}.pdf`,
                        })
                      }
                      aria-label={`View the ${KIND[r.kind] ?? r.kind} for case ${r.reviewNo} (PDF)`}
                    >
                      View letter (PDF)
                    </Button>
                    {r.status === "batched" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => open("certified", r)}
                          aria-label={`Record certified mail for case ${r.reviewNo}`}
                        >
                          Record certified mail
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => open("returned", r)}
                          aria-label={`Mark the ${KIND[r.kind] ?? r.kind} for case ${r.reviewNo} as returned`}
                        >
                          Mark as returned
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {pdf && (
        <Suspense fallback={null}>
          <PdfViewer
            key={pdf.url}
            url={pdf.url}
            title={pdf.title}
            filename={pdf.filename}
            onClose={() => setPdf(null)}
          />
        </Suspense>
      )}
      <Dialog open={!!act} onOpenChange={(o) => !o && setAct(null)}>
        <DialogContent>
          {act?.kind === "certified" ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  Record certified mail for case {row?.reviewNo}
                </DialogTitle>
                <DialogDescription>
                  Enter the tracking number now. Come back to add the receipt
                  date when the return receipt arrives.
                </DialogDescription>
              </DialogHeader>
              <Form
                check={certified}
                onSubmit={certified.submit(() =>
                  save(
                    "certified-mail",
                    {
                      ...(tracking.trim()
                        ? { trackingNumber: tracking.trim() }
                        : {}),
                      ...(receipt ? { returnReceiptOn: receipt } : {}),
                    },
                    "Certified mail saved",
                  ),
                )}
              >
                <TextField
                  label="Tracking number"
                  optional
                  id={certified.id("tracking")}
                  error={certified.err("tracking")}
                  value={tracking}
                  onChange={(e) => setTracking(e.target.value)}
                />
                <TextField
                  label="Date the return receipt came back"
                  optional
                  type="date"
                  id={certified.id("receipt")}
                  error={certified.err("receipt") ?? certified.err("before")}
                  value={receipt}
                  onChange={(e) => setReceipt(e.target.value)}
                />
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAct(null)}
                  >
                    Close without saving
                  </Button>
                  <Button type="submit">Save certified mail</Button>
                </DialogFooter>
              </Form>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>
                  Mark the letter for case {row?.reviewNo} as returned
                </DialogTitle>
                <DialogDescription>
                  This tells the reviewer the household did not get the letter.
                  It cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <Form
                check={returned}
                onSubmit={returned.submit(() =>
                  save(
                    "returned",
                    { returnedOn: cameBack, reason: reason.trim() },
                    "Letter marked as returned",
                  ),
                )}
              >
                <TextField
                  label="Date it came back"
                  type="date"
                  id={returned.id("on")}
                  error={returned.err("on")}
                  value={cameBack}
                  onChange={(e) => setCameBack(e.target.value)}
                />
                <TextField
                  label="Reason it came back"
                  id={returned.id("reason")}
                  error={returned.err("reason")}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAct(null)}
                  >
                    Keep the letter as mailed
                  </Button>
                  <Button type="submit">Mark as returned</Button>
                </DialogFooter>
              </Form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function Templates() {
  const { data, error, loading, reload } = useApi<Template[]>(
    "/api/letter-templates",
  );
  const [f, setF] = useState({
    kind: "interview_request",
    language: "en",
    title: "",
    summary: "",
    body: "",
  });
  const langs = useApi<Languages>("/api/language-access/languages");
  const chk = useCheck([
    [
      "title",
      f.title.trim().length >= 3,
      "Enter a title of at least 3 characters",
    ],
    [
      "summary",
      f.summary.trim().length >= 10,
      "Write a summary of at least 10 characters",
    ],
    [
      "body",
      f.body.trim().length >= 20,
      "Write the letter text, at least 20 characters",
    ],
  ]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const add = async () => {
    try {
      const r = await api<{
        readingGrade?: number | null;
        warnings?: string[];
      }>("POST", "/api/letter-templates", f);
      toast.success(
        r.readingGrade
          ? `Saved as a draft. Reads at grade ${r.readingGrade}.`
          : "Saved as a draft.",
      );
      (r.warnings ?? []).forEach((w: string) => toast.warning(w));
      setF({ ...f, title: "", summary: "", body: "" });
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const approve = async (id: string) => {
    try {
      await api("POST", `/api/letter-templates/${id}/approve`, {});
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const review = async (id: string) => {
    try {
      await api("POST", `/api/letter-templates/${id}/review`, {});
      toast.success("Translation reviewed");
      void reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <>
      <Panel title="Templates" className="mb-4">
        {!data?.length ? (
          <Empty>
            {has("letter:edit")
              ? "No letter templates yet. Write one below. A supervisor approves it before it can be used."
              : has("letter:approve")
                ? "No letter templates yet. Policy staff write them here, and you approve them."
                : "No letter templates yet. Ask policy staff to write one and a supervisor to approve it."}
          </Empty>
        ) : (
          <ul className="divide-y text-sm">
            {data.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>
                  <b>{t.title}</b> · {KIND[t.kind] ?? t.kind} ·{" "}
                  {(langs.data?.languages ?? []).find(
                    (l) => l.code === t.language,
                  )?.label ?? t.language}
                  {t.readingGrade ? ` · grade ${t.readingGrade}` : ""}
                </span>
                <span>
                  {t.status === "approved" ? (
                    <Chip tone="ok">Approved</Chip>
                  ) : (
                    <>
                      <Chip tone="warn">Draft</Chip>{" "}
                      {has("letter:approve") &&
                        t.language.split("-")[0] !== "en" &&
                        !t.translationReviewedBy && (
                          <Button
                            className="ml-2"
                            variant="outline"
                            size="sm"
                            onClick={safely(() => review(t.id))}
                          >
                            Mark translation reviewed
                          </Button>
                        )}{" "}
                      {has("letter:approve") && (
                        <Button
                          className="ml-2"
                          variant="outline"
                          size="sm"
                          onClick={safely(() => approve(t.id))}
                        >
                          Approve
                        </Button>
                      )}
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {has("letter:edit") && (
        <Panel title="Write a template">
          <Form check={chk} onSubmit={chk.submit(add)}>
            <PickField
              className="max-w-sm"
              label="Letter"
              value={f.kind}
              onChange={(v) => setF({ ...f, kind: v || "interview_request" })}
              placeholder="Choose a letter"
              options={Object.entries(KIND).map(([value, label]) => ({
                value,
                label,
              }))}
            />
            <PickField
              className="max-w-sm"
              label="Language"
              value={f.language}
              onChange={(v) => setF({ ...f, language: v || "en" })}
              placeholder="Choose a language"
              options={(langs.data?.languages ?? [])
                .filter((l) => l.enabled)
                .map((l) => ({ value: l.code, label: l.label }))}
            />
            <TextField
              id={chk.id("title")}
              error={chk.err("title")}
              label="Title"
              value={f.title}
              onChange={(e) => setF({ ...f, title: e.target.value })}
            />
            <AreaField
              id={chk.id("summary")}
              error={chk.err("summary")}
              label="Summary"
              rows={3}
              hint="Two or three plain sentences at the top: what this letter is and what the household must do."
              value={f.summary}
              onChange={(e) => setF({ ...f, summary: e.target.value })}
            />
            <AreaField
              id={chk.id("body")}
              error={chk.err("body")}
              label="Text of the letter"
              rows={8}
              hint={
                <>
                  To put in case details, write a name in double braces, for
                  example {"{{household_head}}"} for the head of household. You
                  can use:{" "}
                  {FIELDS.map(([k, v]) => `{{${k}}} (${v})`).join(", ")}.
                </>
              }
              value={f.body}
              onChange={(e) => setF({ ...f, body: e.target.value })}
            />
            <Actions>
              <Button type="submit">Save as draft</Button>
            </Actions>
          </Form>
        </Panel>
      )}
    </>
  );
}

function Consent() {
  const langs = useApi<Languages>("/api/language-access/languages");
  const [f, setF] = useState({
    caseRef: "",
    channel: "sms",
    address: "",
    source: "",
    language: "en",
    timezone: "America/New_York",
    quietStart: "",
    quietEnd: "",
  });
  const chk = useCheck([
    ["case", !!f.caseRef, "Enter the case number"],
    ["addr", f.address.trim().length >= 3, "Enter how to reach them"],
    ["src", f.source.trim().length >= 2, "Say where they agreed"],
  ]);
  const save = async () => {
    try {
      const { quietStart, quietEnd, ...rest } = f;
      await api("POST", "/api/notifications/consent", {
        ...rest,
        ...(quietStart && quietEnd ? { quietStart, quietEnd } : {}),
      });
      toast.success("Permission recorded");
      setF({ ...f, caseRef: "", address: "", source: "" });
    } catch (e) {
      err(e);
    }
  };
  return (
    <Panel
      title="Record that a household agreed to be contacted"
      hint="Only contact a household by text, email or phone after they have said yes. Write down where and when they said it."
    >
      <Form check={chk} onSubmit={chk.submit(save)}>
        <TextField
          className="max-w-sm"
          label="Case number"
          id={chk.id("case")}
          error={chk.err("case")}
          value={f.caseRef}
          onChange={(e) => setF({ ...f, caseRef: e.target.value })}
        />
        <PickField
          className="max-w-sm"
          label="How to reach them"
          value={f.channel}
          onChange={(v) => setF({ ...f, channel: v || "sms" })}
          options={[
            { value: "sms", label: "Text message" },
            { value: "email", label: "Email" },
            { value: "voice", label: "Phone call" },
            { value: "mail", label: "Mail" },
          ]}
        />
        <TextField
          className="max-w-sm"
          label="Phone number, email or address"
          id={chk.id("addr")}
          error={chk.err("addr")}
          value={f.address}
          onChange={(e) => setF({ ...f, address: e.target.value })}
        />
        <TextField
          className="max-w-sm"
          label="Where did they agree?"
          id={chk.id("src")}
          error={chk.err("src")}
          hint="For example: interview on the phone."
          value={f.source}
          onChange={(e) => setF({ ...f, source: e.target.value })}
        />
        <PickField
          className="max-w-sm"
          label="Language"
          value={f.language}
          onChange={(v) => setF({ ...f, language: v || "en" })}
          placeholder="Choose a language"
          options={(langs.data?.languages ?? [])
            .filter((l) => l.enabled)
            .map((l) => ({ value: l.code, label: l.label }))}
        />
        <div className="flex flex-wrap gap-4">
          <TextField
            optional
            label="Do not contact before"
            type="time"
            value={f.quietStart}
            onChange={(e) => setF({ ...f, quietStart: e.target.value })}
          />
          <TextField
            optional
            label="Do not contact after"
            type="time"
            value={f.quietEnd}
            onChange={(e) => setF({ ...f, quietEnd: e.target.value })}
          />
        </div>
        <Actions>
          <Button type="submit">Record permission</Button>
        </Actions>
      </Form>
    </Panel>
  );
}
