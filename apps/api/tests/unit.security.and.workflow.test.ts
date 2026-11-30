import { describe, it, expect } from 'vitest';
import { canTransitionClaim } from '../src/modules/claims/stateMachine';
import { computeWebhookSignature, verifyWebhookSignature } from '../src/integrations/paymentSandbox';
import { runSandboxKycCheck } from '../src/integrations/identitySandbox';

describe('Assessment 07 — Claims Finite State Machine', () => {
  it('permits valid lifecycle transitions', () => {
    expect(canTransitionClaim('SUBMITTED', 'UNDER_REVIEW')).toBe(true);
    expect(canTransitionClaim('UNDER_REVIEW', 'APPROVED')).toBe(true);
    expect(canTransitionClaim('APPROVED', 'SETTLED')).toBe(true);
    expect(canTransitionClaim('REJECTED', 'APPEALED')).toBe(true);
    expect(canTransitionClaim('APPEALED', 'APPEAL_APPROVED')).toBe(true);
    expect(canTransitionClaim('APPEAL_APPROVED', 'SETTLED')).toBe(true);
  });

  it('blocks illegal or double-approval transitions', () => {
    expect(canTransitionClaim('SUBMITTED', 'SETTLED')).toBe(false);
    expect(canTransitionClaim('APPROVED', 'APPROVED')).toBe(false);
    expect(canTransitionClaim('SETTLED', 'APPROVED')).toBe(false);
    expect(canTransitionClaim('SETTLED', 'SETTLED')).toBe(false);
    expect(canTransitionClaim('CLOSED', 'UNDER_REVIEW')).toBe(false);
  });
});

describe('Assessment 08 — Payment Webhook HMAC Signature & Replay Guard', () => {
  it('accepts valid fresh HMAC-SHA256 signature', () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ eventId: 'evt_1', eventType: 'payout.settled', providerReference: 'pay_sbx_1' });
    const sig = computeWebhookSignature(ts, body);
    const check = verifyWebhookSignature(`sha256=${sig}`, ts, body);
    expect(check.valid).toBe(true);
  });

  it('rejects tampered payload or stale replay timestamp', () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ eventId: 'evt_1', amount: 100 });
    const sig = computeWebhookSignature(ts, body);

    const tampered = verifyWebhookSignature(sig, ts, JSON.stringify({ eventId: 'evt_1', amount: 999999 }));
    expect(tampered.valid).toBe(false);

    const staleTs = String(Math.floor(Date.now() / 1000) - 999);
    const staleSig = computeWebhookSignature(staleTs, body);
    const staleCheck = verifyWebhookSignature(staleSig, staleTs, body);
    expect(staleCheck.valid).toBe(false);
  });

  it('returns deterministic sandbox KYC statuses', async () => {
    const ok = await runSandboxKycCheck({ fullName: 'Claire Bennett', documentLast4: '4821' });
    const fail = await runSandboxKycCheck({ fullName: 'Test Fail', documentLast4: '0000' });
    const review = await runSandboxKycCheck({ fullName: 'Test Review', documentLast4: '9999' });
    expect(ok.status).toBe('VERIFIED');
    expect(ok.isSandboxMock).toBe(true);
    expect(fail.status).toBe('FAILED');
    expect(review.status).toBe('MANUAL_REVIEW');
  });
});
