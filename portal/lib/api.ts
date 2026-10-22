// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Client for the JSON API: shared session state, CSRF header, the hourly State sign-in check, permission checks (has, hasAny), case-stage helpers, money and date formatting, and WebAuthn passkey helpers.
 * @module lib/api
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Carries every API payload, including case data. The session is a same-origin cookie; the CSRF token and signed-in profile are held in memory only. Passkey credentials go straight to the server and are not stored.
 * Access: none - helper code; has()/hasAny() only read the permission list the server sent, and the server enforces access.
 */
export const S: {csrf: string | null; me: any; pub: any; ref: any} = {
  csrf: null,
  me: null,
  pub: null,
  ref: null,
};
/** A role's display name: the State's own word for it when it has one, otherwise the role code made readable ("system_admin" becomes "System admin", "qa_vendor" becomes "QA vendor"). Use this everywhere a role is shown. */
export const roleName = (r: string): string => {
  const own = S.pub?.vocabulary?.[r];
  if (typeof own === 'string' && own) return own;
  const t = r
    .split('_')
    .map(w => (['qc', 'qa', 'fns', 'iee'].includes(w) ? w.toUpperCase() : w))
    .join(' ');
  return t ? t[0].toUpperCase() + t.slice(1) : r;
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

const inflight = new Map<string, Promise<any>>();
/** Concurrent identical GETs share one request (Shell, notifications and a page all ask for /api/cases at once). Any write clears the map. */
export function api<T = any>(
  method: string,
  url: string,
  body?: unknown,
): Promise<T> {
  if (method !== 'GET') {
    inflight.clear();
    return request<T>(method, url, body);
  }
  const hit = inflight.get(url);
  if (hit) return hit;
  const p = request<T>(method, url).finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}
async function request<T>(
  method: string,
  url: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(body !== undefined ? {'content-type': 'application/json'} : {}),
      ...(S.csrf && method !== 'GET' ? {'x-csrf-token': S.csrf} : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let j: any = null;
  try {
    j = await res.json();
  } catch {
    /* empty */
  }
  // DE-7.4: the hourly check with the State's sign-in is due. The page stays as it is so the person can copy unsaved work first.
  if (res.status === 401 && j?.error === 'reauth_required')
    window.dispatchEvent(new Event('qc:reauth'));
  else if (
    res.status === 401 &&
    j?.error !== 'step_up_required' &&
    !url.startsWith('/api/auth/')
  )
    window.dispatchEvent(new Event('qc:signed-out'));
  if (!res.ok)
    throw new ApiError(
      j?.message || noMessage(res.status),
      res.status,
      j?.error,
      j?.detail,
    );
  return j as T;
}
/** Words for a failed request that came back without a message: never the raw HTTP status text. */
const noMessage = (status: number): string =>
  status >= 500 || status === 0
    ? 'The server did not answer.'
    : status === 404
      ? 'That item was not found.'
      : status === 403
        ? 'You do not have access to this.'
        : 'The server did not accept the request.';

/** Words for a failed action. Server messages pass through; a browser network failure (a TypeError such as "Failed to fetch") and anything without a message become plain words. */
export const errText = (e: unknown): string =>
  e instanceof Error && e.message && !(e instanceof TypeError)
    ? e.message
    : 'That did not save. Check your connection and try again. If it keeps happening, tell your supervisor.';

/** Fetches a file the server builds (a PDF, say) and saves it. A refusal is thrown as an ApiError with the server's message, not shown as a broken page. */
export async function saveFile(
  url: string,
  fallbackName: string,
): Promise<void> {
  const res = await fetch(url, {credentials: 'same-origin'});
  if (!res.ok) {
    let j: any = null;
    try {
      j = await res.json();
    } catch {
      /* empty */
    }
    throw new ApiError(
      j?.message || noMessage(res.status),
      res.status,
      j?.error,
    );
  }
  const name =
    /filename="([^"]+)"/.exec(
      res.headers.get('content-disposition') ?? '',
    )?.[1] ?? fallbackName;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob());
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** The hourly check with the State's sign-in (DE-7.4), as /api/auth/me reports it. Null for sessions that did not come from a State sign-in. */
export type Recheck = {
  provider: string;
  label: string;
  start: string;
  dueAt: string;
  earlyAt: string;
  due: boolean;
};
export const recheck = (): Recheck | null => S.me?.recheck ?? null;
/** True from 10 minutes before the check is due: the next page change takes the trip, so few people are stopped in the middle of a form. */
export const recheckSoon = () => {
  const r = recheck();
  return !!r && Date.now() >= Date.parse(r.earlyAt);
};
/** Goes to the State's sign-in and back to `path` (the current page by default). Returns false when this session has no State sign-in. */
export function recheckTrip(path?: string): boolean {
  const r = recheck();
  if (!r) return false;
  // One tab takes the trip. The others share its new cookie, so they wait a few seconds and reload instead of starting a second trip.
  try {
    const t = Number(localStorage.getItem('qc:recheck-trip') ?? 0);
    if (Date.now() - t < 20_000) {
      setTimeout(() => location.reload(), 5_000);
      return true;
    }
    localStorage.setItem('qc:recheck-trip', String(Date.now()));
  } catch {
    /* no storage: take the trip */
  }
  location.assign(
    `${r.start}?return=${encodeURIComponent(path ?? (location.hash.replace(/^#/, '') || '/'))}`,
  );
  return true;
}

export const has = (p: string) => !!S.me?.permissions?.includes(p);
/** A citation from the server's one citation list, by id. */
export const cite = (id: string): string => S.ref.cites[id];
/** One entry of the server's page registry. */
export type PageView = {key: string; label: string; group?: string};
/** True when the server's page registry lists this page for the signed-in user. */
export const canOpen = (key: string) =>
  !!S.me?.pages?.some((p: PageView) => p.key === key);
export const hasAny = (...p: string[]) => p.some(has);
/** Money is whole cents everywhere in the API. This is where it becomes dollars for display. */
export const money = (cents: number) =>
  (cents < 0 ? '-' : '') +
  '$' +
  Math.round(Math.abs(cents || 0) / 100).toLocaleString('en-US');
export const fmtD = (d: string) =>
  new Date(d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
/** "2026-05" becomes "May 2026". */
export const fmtM = (m: string) =>
  /^\d{4}-\d{2}$/.test(m)
    ? new Date(m + '-01T00:00:00Z').toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : m;
/** Days from the person's own calendar date to `iso`. The UTC date runs a day ahead after 8 pm Eastern, so today is read in the browser's time zone. */
export const daysLeft = (iso: string) =>
  Math.round(
    (+new Date(iso + 'T00:00:00Z') -
      +new Date(new Date().toLocaleDateString('en-CA') + 'T00:00:00Z')) /
      864e5,
  );

/** Days-left window that counts as "due soon" across dashboards. */
/** Days before the due date that screens call a case due soon, set by the State's configuration. */
export const dueSoonDays = (): number => S.ref.dueSoonDays;
export type Case = {
  id: string;
  reviewNo: string;
  head: string;
  office: string;
  stage: number;
  stageName: string;
  due: string;
  reviewerId?: string;
  sampleMonth?: string;
};
/** Stage positions come from the server's named milestones, never from fixed numbers. */
export const marks = (): {
  clearance: number;
  cleared: number;
  released: number;
} => (S.pub as any)?.stageMarks ?? {clearance: 4, cleared: 5, released: 6};
export const isOpen = (c: {stage: number}) => c.stage < marks().cleared;
export const isLate = (c: {due: string}) => daysLeft(c.due) < 0;
export const isDueSoon = (c: {due: string}) => {
  const d = daysLeft(c.due);
  return d >= 0 && d <= dueSoonDays();
};

/** Clearance tasks this person can decide: open gate HG-3 tasks, less cases they reviewed themselves (no one clears their own case). The Clearance page, its menu badge and Home all count this one list. */
export const clearanceQueue = <T extends {gate: string; caseId?: string}>(
  tasks: T[],
  cases: Case[],
): T[] => {
  const own = new Set(
    cases.filter(c => c.reviewerId === S.me?.user?.id).map(c => c.id),
  );
  return tasks.filter(
    t => t.gate === 'HG-3' && !(t.caseId && own.has(t.caseId)),
  );
};

const b2b = (s: string) => {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0)).buffer;
};
const buf2b = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export async function passkeyRegister(label: string) {
  const o = await api('POST', '/api/auth/webauthn/register/options', {});
  o.challenge = b2b(o.challenge);
  o.user.id = b2b(o.user.id);
  (o.excludeCredentials ?? []).forEach((c: any) => (c.id = b2b(c.id)));
  const c: any = await navigator.credentials.create({publicKey: o});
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
  await api('POST', '/api/auth/webauthn/register/verify', {
    response: r,
    label,
  });
}
export async function passkeyAuth(purpose: 'login' | 'stepup') {
  const o = await api('POST', '/api/auth/webauthn/auth/options', {});
  o.challenge = b2b(o.challenge);
  (o.allowCredentials ?? []).forEach((c: any) => (c.id = b2b(c.id)));
  const c: any = await navigator.credentials.get({publicKey: o});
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
  await api('POST', '/api/auth/webauthn/auth/verify', {response: r, purpose});
}

export async function loadMe() {
  const me = await api('GET', '/api/auth/me');
  if (me.csrf) S.csrf = me.csrf;
  S.me = me.authenticated ? me : null;
  return me;
}
export async function loadContext() {
  S.pub = await api('GET', '/api/config/public');
  if (S.me?.stage === 'full') S.ref = await api('GET', '/api/reference');
}
