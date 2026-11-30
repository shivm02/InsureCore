export interface KycResult {
  status: 'VERIFIED' | 'MANUAL_REVIEW' | 'FAILED';
  provider: 'INSURECORE_KYC_SANDBOX';
  referenceId: string;
  isSandboxMock: true;
  checkedAt: string;
  reason: string;
}

export async function runSandboxKycCheck(input: {
  fullName: string;
  documentLast4: string;
}): Promise<KycResult> {
  const last4 = input.documentLast4.trim();
  const ref = `kyc_sbx_${Date.now()}`;
  if (last4 === '0000') {
    return {
      status: 'FAILED',
      provider: 'INSURECORE_KYC_SANDBOX',
      referenceId: ref,
      isSandboxMock: true,
      checkedAt: new Date().toISOString(),
      reason: 'Synthetic document mismatch trigger (0000)',
    };
  }
  if (last4 === '9999') {
    return {
      status: 'MANUAL_REVIEW',
      provider: 'INSURECORE_KYC_SANDBOX',
      referenceId: ref,
      isSandboxMock: true,
      checkedAt: new Date().toISOString(),
      reason: 'Requires manual compliance review (9999)',
    };
  }
  return {
    status: 'VERIFIED',
    provider: 'INSURECORE_KYC_SANDBOX',
    referenceId: ref,
    isSandboxMock: true,
    checkedAt: new Date().toISOString(),
    reason: 'Synthetic identity document matched cohort registry',
  };
}
