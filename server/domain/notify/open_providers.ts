// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Sends email through any SMTP server (Nodemailer, open source, one pooled connection set for the whole server) and text messages through any self-hosted HTTP text gateway, as one provider named "open-source". Household notifications and staff email (alerts, security notices) both send through it; each sets its own subject line. A State runs its own mail server and gateway, so no vendor sees the messages. Both must be on the deployment's outboundHosts list (X-21.1).
 * @module domain/notify/open_providers
 * @see DE-5.6; X-21.1
 * @remarks
 * Data handled: recipient address or number and message body pass through to the State's own mail server or text gateway; nothing is stored here. Server credentials are read from the environment (SMTP_URL, SMS_GATEWAY_URL, SMS_GATEWAY_TOKEN) and never logged; the sender address is the agency's brand.emailSender setting.
 * Access: enforced by caller; the provider is registered at start-up only when its settings are present.
 */
import nodemailer, { type Transporter } from "nodemailer";
import { checkOutbound } from "../../outbound.js";
import { DeliveryRejected } from "./providers.js";
import type { OutboundMessage, Provider, SendResult } from "./providers.js";
import {
  resendApiEndpoint,
  resolveResendEndpoint,
  sendResendEmail,
} from "./resend_email.js";

export interface OpenProviderSettings {
  smtpUrl?: string;
  resendApiKey?: string;
  resendApiUrl?: string;
  from?: string;
  smsUrl?: string;
  smsToken?: string;
  /** X-21.1: the deployment's outboundHosts. The mail server and the text gateway must both be on it. */
  outboundHosts: readonly string[];
  /** Production: require TLS for SMTP and HTTPS for the text gateway (SEC-105, SEC-114). */
  production?: boolean;
}

export class OpenSourceProvider implements Provider {
  name = "open-source";
  private mail?: Transporter;
  private resendEndpoint?: string;
  constructor(
    private s: OpenProviderSettings,
    private fetcher: typeof fetch = fetch,
  ) {
    // X-21.1: refuse at start-up a mail server, email API, or text gateway that is not on the deployment's list.
    if (s.resendApiKey) {
      this.resendEndpoint = resolveResendEndpoint(s.resendApiUrl);
      checkOutbound(this.resendEndpoint, s.outboundHosts);
    } else if (s.smtpUrl) {
      checkOutbound(s.smtpUrl, s.outboundHosts);
      if (s.production) {
        const protocol = new URL(s.smtpUrl).protocol;
        if (protocol !== "smtps:" && protocol !== "smtp:")
          throw new Error(
            "SMTP_URL in production must use smtps:// or smtp:// with TLS required.",
          );
      }
      // One pooled transporter for every email this server sends, as the Nodemailer docs advise (nodemailer.com/smtp/pooled).
      this.mail = nodemailer.createTransport({
        url: s.smtpUrl,
        pool: true,
        maxRequeues: 0, // A dropped SMTP connection may have accepted the message.
        ...(s.production ? { requireTLS: true } : {}),
      });
    }
    if (s.smsUrl) {
      if (s.production && !s.smsUrl.startsWith("https://"))
        throw new Error("SMS_GATEWAY_URL in production must use https://.");
      checkOutbound(s.smsUrl, s.outboundHosts);
    }
  }

  async send(m: OutboundMessage): Promise<SendResult> {
    if (m.channel === "email") {
      if ((!this.s.resendApiKey && !this.mail) || !this.s.from)
        throw new DeliveryRejected(
          "PROVIDER_NOT_CONFIGURED",
          "Email is not set up for this agency. Set RESEND_API_KEY or SMTP_URL on the server and brand.emailSender in the agency settings.",
          503,
        );
      if (this.s.resendApiKey) {
        return sendResendEmail({
          apiKey: this.s.resendApiKey,
          endpoint: this.resendEndpoint,
          outboundHosts: this.s.outboundHosts,
          from: this.s.from,
          fromName: m.fromName,
          to: m.to,
          subject: m.subject ?? "Message from your agency",
          text: m.body,
          fetcher: this.fetcher,
        });
      }
      checkOutbound(this.s.smtpUrl!, this.s.outboundHosts);
      try {
        const r = await this.mail!.sendMail({
          from: m.fromName
            ? { name: m.fromName, address: this.s.from }
            : this.s.from,
          to: m.to,
          subject: m.subject ?? "Message from your agency",
          text: m.body,
        });
        return { providerRef: String(r.messageId) };
      } catch (error) {
        const code = (error as { responseCode?: unknown } | null)?.responseCode;
        if (typeof code === "number" && code >= 400 && code < 600)
          throw new DeliveryRejected(
            "SEND_FAILED",
            "The mail server refused the message.",
            502,
          );
        throw error;
      }
    }
    if (m.channel === "sms") {
      if (!this.s.smsUrl)
        throw new DeliveryRejected(
          "PROVIDER_NOT_CONFIGURED",
          "Text messages are not set up for this agency. Set SMS_GATEWAY_URL on the server.",
          503,
        );
      checkOutbound(this.s.smsUrl, this.s.outboundHosts);
      const res = await this.fetcher(this.s.smsUrl, {
        method: "POST",
        redirect: "error",
        headers: {
          "content-type": "application/json",
          ...(this.s.smsToken
            ? { authorization: `Bearer ${this.s.smsToken}` }
            : {}),
        },
        body: JSON.stringify({ to: m.to, message: m.body }),
      });
      if (!res.ok) {
        if ([400, 401, 403, 404, 405, 413, 415, 422, 429].includes(res.status))
          throw new DeliveryRejected(
            "SEND_FAILED",
            "The text gateway refused the message.",
            502,
          );
        throw new Error("The text gateway did not confirm delivery.");
      }
      const j = (await res.json().catch(() => ({}))) as { id?: string };
      return { providerRef: String(j.id ?? `sms-${Date.now()}`) };
    }
    throw new DeliveryRejected(
      "CHANNEL_UNSUPPORTED",
      `This provider does not send ${m.channel}.`,
      400,
    );
  }
}

/** Builds the provider from the environment and the agency's sender address (brand.emailSender), or returns null when neither email nor text is set up. */
export function openProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  outboundHosts: readonly string[] = [],
  from?: string,
  production = env.NODE_ENV === "production",
): OpenSourceProvider | null {
  const s: OpenProviderSettings = {
    outboundHosts,
    resendApiKey: env.RESEND_API_KEY,
    resendApiUrl: env.RESEND_API_KEY ? resendApiEndpoint(env) : undefined,
    smtpUrl: env.SMTP_URL,
    from,
    smsUrl: env.SMS_GATEWAY_URL,
    smsToken: env.SMS_GATEWAY_TOKEN,
    production,
  };
  return s.resendApiKey || s.smtpUrl || s.smsUrl
    ? new OpenSourceProvider(s)
    : null;
}
