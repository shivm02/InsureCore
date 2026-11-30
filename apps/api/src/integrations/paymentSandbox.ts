import crypto from 'node:crypto';
import { env } from '../config/env';

export function computeWebhookSignature(timestamp: string, rawBody: string | Buffer): string {
  const payload = `${timestamp}.${typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8')}`;
  return crypto.createHmac('sha256', env.paymentWebhookSecret).update(payload).digest('hex');
}

export function verifyWebhookSignature(
  signatureHeader: string | undefined,
  timestampHeader: string | undefined,
  rawBody: Buffer | string
): { valid: boolean; reason?: string } {
  if (!signatureHeader || !timestampHeader) {
    return { valid: false, reason: 'Missing X-InsureCore-Signature or X-InsureCore-Timestamp header' };
  }

  const tsSeconds = Number(timestampHeader);
  if (!Number.isFinite(tsSeconds)) {
    return { valid: false, reason: 'Invalid timestamp header' };
  }

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - tsSeconds);
  if (ageSeconds > env.webhookMaxAgeSeconds) {
    return { valid: false, reason: `Webhook timestamp outside ${env.webhookMaxAgeSeconds}s replay window` };
  }

  const expected = computeWebhookSignature(timestampHeader, rawBody);
  const actual = signatureHeader.replace(/^sha256=/, '').trim();
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(actual, 'utf8');

  if (expectedBuf.length !== actualBuf.length) {
    return { valid: false, reason: 'Signature length mismatch' };
  }

  const match = crypto.timingSafeEqual(expectedBuf, actualBuf);
  return match ? { valid: true } : { valid: false, reason: 'Invalid HMAC signature' };
}

export async function dispatchSandboxPayout(params: {
  settlementNumber: string;
  amount: string;
  currency: string;
  idempotencyKey: string;
  recipientName: string;
}): Promise<{ status: 'SETTLED' | 'FAILED'; providerReference: string; failureReason?: string }> {
  const digest = crypto.createHash('sha256').update(params.idempotencyKey).digest('hex').slice(0, 12);
  if (params.idempotencyKey.toLowerCase().includes('force-fail')) {
    return {
      status: 'FAILED',
      providerReference: `pay_sbx_fail_${digest}`,
      failureReason: 'Simulated ACH routing rejection (sandbox test)',
    };
  }
  return {
    status: 'SETTLED',
    providerReference: `pay_sbx_${digest}`,
  };
}
