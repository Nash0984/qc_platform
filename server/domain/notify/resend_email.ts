// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Transactional email delivery over the Resend HTTPS API (port 443) for hosting environments that disable outbound SMTP.
 * @module domain/notify/resend_email
 * @see X-21.1
 * @remarks
 * Data handled: sender address, recipient address, subject and plain-text body passed directly to the configured Resend API endpoint; API credentials and provider error bodies are never logged.
 * Access: enforced by callers; endpoint host must appear in the deployment's outboundHosts allowlist.
 */
import { checkOutbound } from "../../outbound.js";
import { DeliveryRejected } from "./providers.js";

export const DEFAULT_RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 15_000;
const REFUSED_STATUSES = new Set([400, 401, 403, 404, 405, 413, 415, 422, 429]);

export interface ResendEmailParams {
  apiKey: string;
  endpoint?: string;
  outboundHosts: readonly string[];
  from: string;
  fromName?: string;
  to: string;
  subject: string;
  text: string;
  fetcher?: typeof fetch;
}

export function resolveResendEndpoint(raw?: string): string {
  const trimmed = raw?.trim();
  if (trimmed) return trimmed;
  return DEFAULT_RESEND_API_URL;
}

export function resendApiEndpoint(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return resolveResendEndpoint(env.RESEND_API_URL);
}

function formatFrom(from: string, fromName?: string): string {
  if (!fromName) return from;
  const safeName = fromName.replace(/[\r\n"<>]/g, "").trim();
  return safeName ? `${safeName} <${from}>` : from;
}

/** Sends a single plain-text email through Resend's HTTPS API after checking outboundHosts. */
export async function sendResendEmail(
  params: ResendEmailParams,
): Promise<{ providerRef: string }> {
  const endpoint = resolveResendEndpoint(params.endpoint);
  checkOutbound(endpoint, params.outboundHosts);
  const fetcher = params.fetcher ?? fetch;
  const res = await fetcher(endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    headers: {
      authorization: `Bearer ${params.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: formatFrom(params.from, params.fromName),
      to: [params.to],
      subject: params.subject,
      text: params.text,
    }),
  });
  if (!res.ok) {
    if (REFUSED_STATUSES.has(res.status))
      throw new DeliveryRejected(
        "SEND_FAILED",
        "The email provider refused the message.",
        502,
      );
    throw new Error("The email provider did not confirm delivery.");
  }
  const body = (await res.json().catch(() => ({}))) as { id?: string };
  return { providerRef: String(body.id ?? `resend-${Date.now()}`) };
}
