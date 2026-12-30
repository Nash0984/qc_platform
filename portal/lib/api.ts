// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Client for the JSON API: shared session state, CSRF header, the 401 events (sign-in check due, signed out) every request raises, the hourly agency sign-in check, permission checks, role names (also for the middle of a sentence) (has, hasAny), case-stage helpers, money and date formatting, saving a file the server builds or text the page holds, and WebAuthn passkey helpers, which turn a browser passkey error into plain words that say what to do.
 * @module lib/api
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Carries every API payload, including case data. The session is a same-origin cookie; the CSRF token and signed-in profile are held in memory only. Passkey credentials go straight to the server and are not stored.
 * Access: none - helper code; has()/hasAny() only read the permission list the server sent, and the server enforces access.
 */
import { passkeyProblem } from "./passkey_problem.js";
import { clearCaseSearchMemory } from "./case_search_memory.js";
import type { PracticeSandboxRole } from "../../shared/practice.js";

/** What /api/auth/me sends about the signed-in person. */
export type JobFunction = "reviewer" | "supervisor" | "qaLead";
export interface Me {
  authenticated: boolean;
  practice?: boolean;
  practiceRole?: PracticeSandboxRole;
  practiceRoles?: PracticeSandboxRole[];
  practiceSandboxSeeded?: boolean;
  stage?: string;
  csrf?: string;
  user?: {
    id: string;
    email: string;
    name: string;
    office: string | null;
    roles: string[];
    kind: string;
  };
  recheck?: Recheck | null;
  keyOnly?: boolean;
  notices?: { id: string; kind: string; message: string; createdAt: string }[];
  permissions?: string[];
  /** Agency-assigned work functions, separate from permission grants. */
  jobFunctions?: JobFunction[];
  softwareOwner?: { enabled: boolean; soloApproval: boolean };
  pages?: PageView[];
  /** The role's start page kind and main menu page keys, or null when the role has no short menu. */
  menu?: {
    start: "director" | "manager" | "reviewer" | "policy";
    main: string[];
  } | null;
  stepUpValid?: boolean;
  /** Trusted OIDC provider that can perform a fresh step-up for this session. */
  stepUpProvider?: { label: string; start: string } | null;
  /** The person signed in with a password an administrator set and must choose their own first. */
  mustChangePassword?: boolean;
  /** The agency's password rules (auth.password), sent while the person must choose a password. */
  passwordRules?: PasswordRules;
}
export interface PasswordRules {
  minLength: number;
  denyCommon: boolean;
}
/** What /api/config/public sends before sign-in. */
interface PublicConfig {
  brand: {
    product: string;
    agency: string;
    jurisdictionId?: string;
    webAddress?: string;
    vendorName?: string;
    showVendor?: boolean;
    privacyUrl?: string;
    logoUrl?: string;
    legalFooter?: string;
    helpPhone?: string;
    helpEmail?: string;
    accessibilityUrl?: string;
    accent: string;
    languageAccessNotice?: string;
  };
  vocabulary: Record<string, string>;
  stageMarks: { supervisory_review: number; cleared: number; released: number };
  environment: string;
  callCenterEnabled: boolean;
  providers: { id: string; label: string; type: "oidc" | "saml" }[];
  mfaMethods: string[];
  localSignIn: "off" | "break_glass_only" | "demo";
  ownerLocalSignIn?: boolean;
  practiceRegistration?: boolean;
  /** IANA time zone of the agency (accountManagement.workHours.timeZone). */
  agencyTimeZone: string;
}
/** What /api/reference sends: the code lists and counts every screen shares. */
export interface Reference {
  ELEMS: [string, [number, string][]][];
  ELNAME: Record<string, string>;
  ELNAT: Record<string, number[]>;
  NAT: Record<string, string>;
  CAUSE: Record<string, string>;
  DISC: Record<string, string>;
  OCC: Record<string, string>;
  FIND: Record<string, string>;
  /** FNS-380-1 item 7 disposition codes. */
  DISP: Record<string, string>;
  /** FNS-245 item N disposition codes, for a negative case. */
  NEGATIVE_DISP: Record<string, string>;
  /** FNS-245 code tables for a negative review: disposition, actionType (item H), notice (J), reason (K), reasonValidity (L), expandedReview (M). */
  FNS245: Record<string, Record<string, string>> & {
    /** FNS-245 items O and P: each element's name and the natures item P takes under it; `anyElement` natures apply to every element. */
    variance: {
      element: Record<
        string,
        { name: string; natures: Record<string, string> }
      >;
      anyElement: Record<string, string>;
    };
  };
  stages: string[];
  dispositionDays: number;
  dueSoonDays: number;
  processingDays: number;
  figures: { inForce: number; unchecked: number };
  cites: Record<string, string>;
  /** The 7 CFR 275.12(d)(2) variance exclusions a finding may record: the rule record that holds each test, its plain name, its title and citation, and the questions to answer. */
  EXCLUSIONS: {
    rule: string;
    label: string;
    title: string;
    citation: string;
    questions: {
      fact: string;
      label: string;
      kind: "yes_no" | "date" | "text";
      /** The answers the agency setting allows, for a text question that names a rule change. */
      options?: string[];
    }[];
  }[];
  /** The 7 CFR 275.13(c)(2) SAVE questions for a negative case, by fact. */
  SAVE_EXCLUSION: Record<string, string>;
  /** The two reasons 7 CFR 275.13(e)(1) allows for a negative review that is not complete. */
  NOT_COMPLETE_REASONS: Record<string, string>;
  /** The FNS-380-1 household schedule: code lists (items 11 and 21 to 60) by list name, the most members and income sources the form takes, and the form values the entries use. */
  SCHEDULE: {
    lists: Record<string, Record<string, string>>;
    limits: { members: number; incomeMembers: number; incomeSources: number };
    values: {
      uncertifiedMonths: number;
      ageCap: number;
      resourceOver: number;
      resourceUnknown: number;
    };
  };
}
export const S: {
  csrf: string | null;
  me: Me | null;
  pub: PublicConfig | null;
  ref: Reference | null;
} = {
  csrf: null,
  me: null,
  pub: null,
  ref: null,
};
/** A role's display name: the agency's own word for it when it has one, otherwise the role code made readable ("system_admin" becomes "System admin", "qa_vendor" becomes "QA vendor"). Use this everywhere a role is shown. */
/** The browser tab's name: the page's name, then the product's. The product's name stands alone when there is no separate page name. */
export const pageTitle = (page?: string): string => {
  const brand = S.pub?.brand?.product ?? "QC Platform";
  return page && page !== brand ? `${page} · ${brand}` : brand;
};
export const roleName = (r: string): string => {
  const own = S.pub?.vocabulary?.[r];
  if (typeof own === "string" && own) return own;
  const t = r
    .split("_")
    .map((w) => (["qc", "qa", "fna", "iee"].includes(w) ? w.toUpperCase() : w))
    .join(" ");
  return t ? t[0].toUpperCase() + t.slice(1) : r;
};
/** A role's display name for the middle of a sentence: "Security manager" becomes "security manager"; a name such as "QC director" stays. */
export const roleWords = (r: string): string => {
  const n = roleName(r);
  return /^[A-Z][a-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  detail?: unknown;
  constructor(m: string, status: number, code?: string, detail?: unknown) {
    super(m);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

/** The HTTP methods the API answers. A fixed list lets the compiler catch a call that passes the address where the method goes. */
export type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

const inflight = new Map<string, Promise<unknown>>();
/** Revoke the application session before returning to the sign-in screen. */
export async function signOut(): Promise<void> {
  await api("POST", "/api/auth/logout", {});
  clearCaseSearchMemory();
  S.me = null;
  S.csrf = null;
  S.ref = null;
  inflight.clear();
  location.assign("/");
}
/** Concurrent identical GETs share one request (Shell, notifications and a page all ask for /api/cases at once). Any write clears the map. */
export function api<T = unknown>(
  method: ApiMethod,
  url: string,
  body?: unknown,
): Promise<T> {
  if (method !== "GET") {
    inflight.clear();
    return request<T>(method, url, body);
  }
  const hit = inflight.get(url);
  if (hit) return hit as Promise<T>;
  const p = request<T>(method, url).finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}
/** Tells the app when a 401 means the sign-in check is due (qc:reauth) or the session ended (qc:signed-out). Every request that does not go through api() calls this too, so a 401 is handled the same way everywhere. */
export function announceSignIn(
  status: number,
  error: string | undefined,
  url: string,
): void {
  // DE-7.4: the hourly check with the agency's sign-in is due. The page stays as it is so the person can copy unsaved work first.
  if (status === 401 && error === "reauth_required")
    window.dispatchEvent(new Event("qc:reauth"));
  else if (
    status === 401 &&
    error !== "step_up_required" &&
    !url.startsWith("/api/auth/")
  ) {
    clearCaseSearchMemory();
    window.dispatchEvent(new Event("qc:signed-out"));
  }
}
async function request<T>(
  method: ApiMethod,
  url: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(S.csrf && method !== "GET" ? { "x-csrf-token": S.csrf } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let raw: unknown = null;
  try {
    raw = await res.json();
  } catch {
    /* empty */
  }
  const j =
    typeof raw === "object" && raw !== null
      ? (raw as { message?: unknown; error?: unknown; detail?: unknown })
      : null;
  const msg =
    typeof j?.message === "string" && j.message.length ? j.message : undefined;
  const errCode = typeof j?.error === "string" ? j.error : undefined;
  announceSignIn(res.status, errCode, url);
  if (!res.ok)
    throw new ApiError(
      msg ?? noMessage(res.status),
      res.status,
      errCode,
      j?.detail,
    );
  return raw as T;
}
/** Words for a failed request that came back without a message: never the raw HTTP status text. */
const noMessage = (status: number): string =>
  status >= 500 || status === 0
    ? "The server did not answer."
    : status === 404
      ? "That item was not found."
      : status === 403
        ? "You do not have access to this."
        : "The server did not accept the request.";

/** Words for a failed action. Server messages pass through; a browser network failure (a TypeError such as "Failed to fetch") and anything without a message become plain words. */
export const errText = (e: unknown): string =>
  e instanceof Error && e.message && !(e instanceof TypeError)
    ? e.message
    : "That did not save. Check your connection and try again. If it keeps happening, tell your supervisor.";

/** Fetches a file the server builds (a PDF, say) and saves it. A refusal is thrown as an ApiError with the server's message, not shown as a broken page. */
export async function saveFile(
  url: string,
  fallbackName: string,
): Promise<void> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) {
    let j: { message?: string; error?: string } | null = null;
    try {
      const raw: unknown = await res.json();
      if (typeof raw === "object" && raw !== null) {
        const obj = raw as { message?: unknown; error?: unknown };
        j = {
          message: typeof obj.message === "string" ? obj.message : undefined,
          error: typeof obj.error === "string" ? obj.error : undefined,
        };
      }
    } catch {
      /* empty */
    }
    throw new ApiError(
      j?.message?.length ? j.message : noMessage(res.status),
      res.status,
      j?.error,
    );
  }
  const name =
    /filename="([^"]+)"/.exec(
      res.headers.get("content-disposition") ?? "",
    )?.[1] ?? fallbackName;
  saveBlob(await res.blob(), name);
}

/** Hands the browser a file to save under the given name. */
function saveBlob(b: Blob, name: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Saves text the page already holds (a CSV report, the Federal upload file) as a file. */
export const saveText = (text: string, name: string, type = "text/plain") =>
  saveBlob(new Blob([text], { type }), name);

/** The hourly check with the agency's sign-in (DE-7.4), as /api/auth/me reports it. Null for sessions that did not come from the agency's sign-in. */
export interface Recheck {
  provider: string;
  label: string;
  start: string;
  dueAt: string;
  earlyAt: string;
  due: boolean;
}
export const recheck = (): Recheck | null => S.me?.recheck ?? null;
/** True from 10 minutes before the check is due: the next page change takes the trip, so few people are stopped in the middle of a form. */
export const recheckSoon = () => {
  const r = recheck();
  return !!r && Date.now() >= Date.parse(r.earlyAt);
};
/** Goes to the agency's sign-in and back to `path` (the current page by default). Returns false when this session has no agency sign-in. */
export function recheckTrip(path?: string): boolean {
  const r = recheck();
  if (!r) return false;
  // One tab takes the trip. The others share its new cookie, so they wait a few seconds and reload instead of starting a second trip.
  try {
    const t = Number(localStorage.getItem("qc:recheck-trip") ?? 0);
    if (Date.now() - t < 20_000) {
      setTimeout(() => location.reload(), 5_000);
      return true;
    }
    localStorage.setItem("qc:recheck-trip", String(Date.now()));
  } catch {
    /* no storage: take the trip */
  }
  location.assign(
    `${r.start}?return=${encodeURIComponent(path ?? (location.hash.replace(/^#/, "") || "/"))}`,
  );
  return true;
}

export const has = (p: string) => !!S.me?.permissions?.includes(p);
/** A citation from the server's one citation list, by id. */
export const cite = (id: string): string => S.ref!.cites[id];
/** One entry of the server's page registry. */
export interface PageView {
  key: string;
  label: string;
  group?: string;
}
/** True when the server's page registry lists this page for the signed-in user. */
export const canOpen = (key: string) =>
  !!S.me?.pages?.some((p: PageView) => p.key === key);
export const hasAny = (...p: string[]) => p.some(has);
/** Money is whole cents everywhere in the API. This is where it becomes dollars for display: $1,183 with no cents, $1,183.50 with cents, so the lines of a sheet add up on screen. Keep it the same as `usd` in server/domain/lines.ts (the server cannot import this file: it needs the browser's types, so no test compares them). */
export const money = (cents: number) =>
  (cents < 0 ? "-" : "") +
  "$" +
  (Math.abs(cents || 0) / 100).toLocaleString("en-US", {
    minimumFractionDigits: (cents || 0) % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
/** Parse typed dollars as whole cents, with at most two decimal places. Returns null for anything else, so a typo is refused and never rounded. */
export function dollarsToCents(input: string): number | null {
  const parts = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!parts) return null;
  const cents = Number(parts[1] + (parts[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}
/** The agency's time zone once the public settings have loaded; before then, this computer's own zone. */
export const agencyZone = (): string | undefined => S.pub?.agencyTimeZone;
/** A moment's date as YYYY-MM-DD in the agency's time zone, the same date the server uses, wherever the viewer sits. */
export const todayYmd = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: agencyZone(),
  }).format(now);
/** A date for display, such as "Oct 23, 2026". A plain YYYY-MM-DD date is shown as written; a moment in time is shown on the agency's calendar. */
export const fmtD = (d: string) =>
  new Date(d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: /^\d{4}-\d{2}-\d{2}$/.test(d) ? "UTC" : agencyZone(),
  });
/** "2026-05" becomes "May 2026". */
export const fmtM = (m: string) =>
  /^\d{4}-\d{2}$/.test(m)
    ? new Date(m + "-01T00:00:00Z").toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : m;
/** Days from today on the agency's calendar to `iso`. */
export const daysLeft = (iso: string) =>
  Math.round(
    (+new Date(iso + "T00:00:00Z") - +new Date(todayYmd() + "T00:00:00Z")) /
      864e5,
  );

/** Days-left window that counts as "due soon" across dashboards. */
/** Days before the due date that screens call a case due soon, set by the agency's configuration. */
export const dueSoonDays = (): number => S.ref!.dueSoonDays;
export interface Case {
  id: string;
  reviewNo: string;
  head: string;
  type: "Active" | "Negative";
  office: string;
  stage: number;
  stageName: string;
  due: string;
  reviewerId?: string;
  sampleMonth?: string;
  /** The supervisor's comment when the case was returned to the reviewer; null once it is sent back. */
  returnComment?: string | null;
  /** When a supervisor cleared the case, and how many days after its due date (0 when on time). */
  clearedAt?: string | null;
  clearedDaysLate?: number | null;
}
/** The language list from /api/language-access/languages. */
export interface Languages {
  languages: {
    code: string;
    label: string;
    tagline: string;
    sourceNote: string | null;
    enabled: boolean;
    rtl: boolean;
    updatedAt: string;
    sections: number;
    ready: boolean;
  }[];
  maxGrade?: number;
}
/** One choice in an interpreter list (/api/language-access/interpreter-options). */
export interface InterpreterOption {
  code: string;
  label: string;
  enabled: boolean;
  sortOrder: number;
  locked: boolean;
}
export interface InterpreterOptions {
  serviceTypes: InterpreterOption[];
  contexts: InterpreterOption[];
  statuses: InterpreterOption[];
}
/** What /api/analytics sends. */
export interface Analytics {
  cases: number;
  errors: number;
  errorDollars: number;
  dollarErrorRate?: number | null;
  overissuedDollars: number;
  underissuedDollars: number;
  postTransmissionOnly?: boolean;
  scope: string;
  unratedReviewsByMonth?: Record<string, number>;
  byOffice: Record<string, { n: number; err: number; dollars: number }>;
  byElem: Record<string, { n: number; dollars: number }>;
  byMonth: Record<
    string,
    { n: number; err: number; issued: number; dollars: number }
  >;
  byCause: Record<string, { party: string; n: number; dollars: number }>;
}
/** A document on a case (/api/cases/:id/documents). */
export interface CaseDocument {
  id: string;
  docType: string;
  title: string;
  state: string;
  periodStart: string | null;
  periodEnd: string | null;
  keepUntil: string | null;
  retentionCategory: string | null;
  hold: boolean;
  holdReason: string | null;
  scheduledForDisposal: boolean;
  versions: {
    version: number;
    fileName: string;
    mediaType?: string;
    contentHash: string;
    disposed: boolean;
    scanStatus:
      | "quarantined"
      | "pending"
      | "clean"
      | "infected"
      | "unavailable"
      | "failed";
    scanCompletedAt: string | null;
  }[];
}
/** One line of a case's document checklist (/api/cases/:id/document-checklist). */
export interface ChecklistItem {
  code: string;
  title: string;
  plainLanguage: string;
  status: string;
  documentId?: string | null;
  detail: {
    ageDays?: number;
    maxAgeDays?: number;
    verifiedVersion?: number;
    latestVersion?: number;
  };
}
export interface Checklist {
  items: ChecklistItem[];
  notInForce: { title: string }[];
}
/** One open decision waiting in a queue (/api/hitl). */
export interface HitlTask {
  id: string;
  gate: string;
  kind: string;
  caseId: string | null;
  reviewNo: string;
  caseNumber: string;
  office: string;
  payload: { item8: number; amount: number; reopened?: string };
  createdAt: string;
  reviewerName?: string | null;
  due?: string;
  caseType?: "Active" | "Negative";
  independentReviewRequired?: boolean;
}
/** Stage positions come from the server's named milestones, never from fixed numbers. */
export const marks = (): {
  supervisory_review: number;
  cleared: number;
  released: number;
} => S.pub?.stageMarks ?? { supervisory_review: 4, cleared: 5, released: 6 };
export const isOpen = (c: { stage: number }) => c.stage < marks().cleared;
export const isLate = (c: { due: string }) => daysLeft(c.due) < 0;
export const isDueSoon = (c: { due: string }) => {
  const d = daysLeft(c.due);
  return d >= 0 && d <= dueSoonDays();
};

/** Supervisory review tasks this person can decide: open gate HG-3 tasks, less cases they reviewed themselves (no one clears their own case). The Supervisory review page, its menu badge and Home all count this one list. */
export const supervisoryReviewQueue = <
  T extends {
    gate: string;
    caseId?: string | null;
    independentReviewRequired?: boolean;
  },
>(
  tasks: T[],
  cases: Case[],
): T[] => {
  const own = new Set(
    cases.filter((c) => c.reviewerId === S.me?.user?.id).map((c) => c.id),
  );
  return tasks.filter(
    (t) =>
      t.gate === "HG-3" &&
      !(t.independentReviewRequired ?? (t.caseId && own.has(t.caseId))),
  );
};

const b2b = (s: string) => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
};
const buf2b = (b: ArrayBuffer) => {
  let s = btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  while (s.endsWith("=")) s = s.slice(0, -1);
  return s;
};

export async function passkeyRegister(label: string) {
  const o = await api<{
    challenge: string | ArrayBuffer;
    user: { id: string | ArrayBuffer };
    excludeCredentials?: { id: string | ArrayBuffer }[];
  }>("POST", "/api/auth/webauthn/register/options", {});
  o.challenge = b2b(o.challenge as string);
  o.user.id = b2b(o.user.id as string);
  (o.excludeCredentials ?? []).forEach((c) => (c.id = b2b(c.id as string)));
  const c = (await navigator.credentials
    .create({ publicKey: o as unknown as PublicKeyCredentialCreationOptions })
    .catch((e: unknown) => {
      throw passkeyProblem(
        e,
        typeof window !== "undefined" && window.self !== window.top,
      );
    })) as PublicKeyCredential & { response: AuthenticatorAttestationResponse };
  const r = {
    id: c.id,
    rawId: buf2b(c.rawId),
    type: c.type,
    clientExtensionResults: c.getClientExtensionResults(),
    response: {
      clientDataJSON: buf2b(c.response.clientDataJSON),
      attestationObject: buf2b(c.response.attestationObject),
      transports: c.response.getTransports?.() ?? [],
    },
  };
  await api("POST", "/api/auth/webauthn/register/verify", {
    response: r,
    label,
  });
}
export async function passkeyAuth(purpose: "login" | "stepup") {
  const o = await api<{
    challenge: string | ArrayBuffer;
    allowCredentials?: { id: string | ArrayBuffer }[];
  }>("POST", "/api/auth/webauthn/auth/options", {});
  o.challenge = b2b(o.challenge as string);
  (o.allowCredentials ?? []).forEach((c) => (c.id = b2b(c.id as string)));
  const c = (await navigator.credentials
    .get({ publicKey: o as unknown as PublicKeyCredentialRequestOptions })
    .catch((e: unknown) => {
      throw passkeyProblem(
        e,
        typeof window !== "undefined" && window.self !== window.top,
      );
    })) as PublicKeyCredential & { response: AuthenticatorAssertionResponse };
  const r = {
    id: c.id,
    rawId: buf2b(c.rawId),
    type: c.type,
    clientExtensionResults: c.getClientExtensionResults(),
    response: {
      clientDataJSON: buf2b(c.response.clientDataJSON),
      authenticatorData: buf2b(c.response.authenticatorData),
      signature: buf2b(c.response.signature),
      userHandle: c.response.userHandle
        ? buf2b(c.response.userHandle)
        : undefined,
    },
  };
  await api("POST", "/api/auth/webauthn/auth/verify", { response: r, purpose });
}

export async function loadMe() {
  const me = await api<Me>("GET", "/api/auth/me");
  if (me.csrf) S.csrf = me.csrf;
  S.me = me.authenticated ? me : null;
  return me;
}
export async function loadContext() {
  S.pub = await api<PublicConfig>("GET", "/api/config/public");
  if (S.me?.stage === "full")
    S.ref = await api<Reference>("GET", "/api/reference");
}
