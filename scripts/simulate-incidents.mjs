#!/usr/bin/env node
/**
 * Assessment 15 — Complete 5-Incident Live Verification Harness
 * Executes live checks against a running InsureCore stack:
 *  1. Duplicate settlement attempt -> 409 DUPLICATE_SETTLEMENT_BLOCKED
 *  2. Incorrect premium / Decimal rule version determinism check (v1.0.0 vs v2.1.0)
 *  3. Missing evidence claim approval attempt -> 422 MISSING_REQUIRED_EVIDENCE
 *  4. Unauthorized cross-policyholder document access (IDOR) -> 403 FORBIDDEN_DOCUMENT_ACCESS
 *  5. Failed workflow DLQ simulation + Admin Replay + Forged HMAC webhook -> 401
 */
const API = process.env.API_URL ?? 'http://localhost:4012/api/v1';

async function login(email) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'InsureCore2026!' }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Login failed for ${email}: ${JSON.stringify(json)}`);
  return json.data.accessToken;
}

async function run() {
  console.log(`\n=== InsureCore Assessment 15 Incident Drill (${API}) ===`);

  // Incident 1: Duplicate Settlement Attempt
  const financeToken = await login('hannah.lin@synthetic.insurecore.test');
  const dupRes = await fetch(`${API}/settlements/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${financeToken}`,
      'Idempotency-Key': `inc1-dup-${Date.now()}`,
    },
    body: JSON.stringify({ claimId: '55555555-5555-4555-8555-555555555503', paymentMethod: 'ACH_SANDBOX' }),
  });
  console.log(`[Incident 1 - Duplicate Settlement]      HTTP ${dupRes.status} (expected 409)`);
  if (dupRes.status !== 409) throw new Error('Incident 1 guard failed!');

  // Incident 2: Versioned Decimal Premium Verification (v1.0.0 vs v2.1.0)
  const agentToken = await login('marcus.vance@synthetic.insurecore.test');
  const quotePayload = {
    productId: '11111111-1111-4111-8111-111111111101',
    coverageLimit: 100000,
    deductible: 500,
    riskTier: 'STANDARD',
    territoryCode: 'US-NE',
    effectiveDate: '2026-12-01',
    expirationDate: '2027-12-01',
  };
  const q1 = await (await fetch(`${API}/quotes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentToken}` },
    body: JSON.stringify({ ...quotePayload, ruleVersion: 'v1.0.0' }),
  })).json();
  const q2 = await (await fetch(`${API}/quotes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentToken}` },
    body: JSON.stringify({ ...quotePayload, ruleVersion: 'v2.1.0' }),
  })).json();
  console.log(`[Incident 2 - Decimal Rule Versioning]  v1.0.0=$${q1.data?.calculated_annual_premium} vs v2.1.0=$${q2.data?.calculated_annual_premium}`);
  if (!q1.data?.calculated_annual_premium || q1.data.calculated_annual_premium === q2.data.calculated_annual_premium) {
    throw new Error('Incident 2 rule version isolation check failed!');
  }

  // Incident 3: Missing Evidence Approval Block (CLM-2026-00892 missing PHOTO_EVIDENCE & REPAIR_ESTIMATE)
  const officerToken = await login('david.okonkwo@synthetic.insurecore.test');
  const inc3Res = await fetch(`${API}/claims/55555555-5555-4555-8555-555555555502/assess`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${officerToken}` },
    body: JSON.stringify({ decision: 'APPROVE', rationale: 'Drill: attempting approval without required photos' }),
  });
  console.log(`[Incident 3 - Missing Evidence Block]   HTTP ${inc3Res.status} (expected 422)`);
  if (inc3Res.status !== 422) throw new Error('Incident 3 missing evidence guard failed!');

  // Incident 4: Unauthorized Document Access (Devon tries to read Claire's document)
  const devonToken = await login('devon.patel@synthetic.insurecore.test');
  const idorRes = await fetch(
    `${API}/claims/55555555-5555-4555-8555-555555555501/documents/66666666-6666-4666-8666-666666666601/download`,
    { headers: { Authorization: `Bearer ${devonToken}` } }
  );
  console.log(`[Incident 4 - Cross-Tenant Doc IDOR]    HTTP ${idorRes.status} (expected 403)`);
  if (idorRes.status !== 403) throw new Error('Incident 4 guard failed!');

  // Incident 5a: Failed Workflow DLQ Simulation + Controlled Replay
  const adminToken = await login('admin@synthetic.insurecore.test');
  const simRes = await fetch(`${API}/admin/simulate-failed-job`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ reason: 'Incident 5 automated drill: SMTP timeout' }),
  });
  const simJson = await simRes.json();
  if (simRes.status !== 201) throw new Error('Failed to simulate DLQ job');
  const replayRes = await fetch(`${API}/admin/failed-jobs/${simJson.data.id}/replay`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  console.log(`[Incident 5a - DLQ Simulate & Replay]   HTTP ${simRes.status} -> Replay HTTP ${replayRes.status} (expected 201 -> 200)`);
  if (replayRes.status !== 200) throw new Error('Incident 5 DLQ replay failed!');

  // Incident 5b: Forged Payment Webhook Signature Rejected
  const whRes = await fetch(`${API}/settlements/webhooks/payment`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-InsureCore-Signature': 'sha256=deadbeef',
      'X-InsureCore-Timestamp': String(Math.floor(Date.now() / 1000)),
    },
    body: JSON.stringify({ eventId: 'evt_forged', eventType: 'payout.settled', providerReference: 'pay_sbx_fake' }),
  });
  console.log(`[Incident 5b - Forged HMAC Webhook]     HTTP ${whRes.status} (expected 401)`);
  if (whRes.status !== 401) throw new Error('Webhook signature verification failed!');

  console.log('\nALL 5 INCIDENT SIMULATIONS PASSED.\n');
}

run().catch((err) => {
  console.error('\nINCIDENT SIMULATION FAILED:', err);
  process.exit(1);
});
