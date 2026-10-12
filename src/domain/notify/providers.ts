import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../errors.js';

export interface OutboundMessage { to: string; body: string; language: string; channel: 'sms' | 'email' | 'voice' | 'mail'; }
export interface SendResult { providerRef: string; }
export interface InboundMessage { from: string; text: string; }
export interface Provider {
  name: string;
  send(m: OutboundMessage): Promise<SendResult>;
  /** Verify the provider's signature on an inbound webhook and return the message. Must throw when the signature is not valid. */
  parseInbound?(headers: Record<string, string | string[] | undefined>, body: unknown, url: string): InboundMessage;
}

/** Records messages in memory. For tests and local runs only. */
export class ConsoleProvider implements Provider {
  name = 'console';
  sent: OutboundMessage[] = [];
  async send(m: OutboundMessage): Promise<SendResult> { this.sent.push(m); return { providerRef: `console-${this.sent.length}` }; }
  constructor(private inboundSecret = process.env.NOTIFY_INBOUND_SECRET) {}
  parseInbound(headers: Record<string, string | string[] | undefined>, body: unknown): InboundMessage {
    const sig = String(headers['x-signature'] ?? '');
    if (!this.inboundSecret) throw new DomainError('INBOUND_NOT_CONFIGURED', 'Inbound messages are not configured.', 503);
    const want = createHmac('sha256', this.inboundSecret).update(JSON.stringify(body)).digest('hex');
    const a = Buffer.from(sig), b = Buffer.from(want);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new DomainError('bad_signature', 'Signature check failed.', 401);
    const m = body as { from?: string; text?: string };
    return { from: String(m.from ?? ''), text: String(m.text ?? '') };
  }
}

const registry = new Map<string, Provider>();
export function registerProvider(p: Provider): void { registry.set(p.name, p); }

/** DE-5.6: the state-approved provider is chosen by configuration. Unconfigured or unknown fails closed. */
export function resolveProvider(name: string | undefined): Provider {
  if (!name) throw new DomainError('PROVIDER_NOT_CONFIGURED', 'No notification provider is configured for this state.', 503);
  const p = registry.get(name);
  if (!p) throw new DomainError('PROVIDER_UNKNOWN', `Notification provider "${name}" is not registered.`, 503);
  return p;
}
