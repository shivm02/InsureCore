export type ClaimStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'INCOMPLETE'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'APPEALED'
  | 'APPEAL_APPROVED'
  | 'APPEAL_REJECTED'
  | 'SETTLED'
  | 'CLOSED';

export const ALLOWED_CLAIM_TRANSITIONS: Record<ClaimStatus, readonly ClaimStatus[]> = {
  DRAFT: ['SUBMITTED', 'CLOSED'],
  SUBMITTED: ['INCOMPLETE', 'UNDER_REVIEW'],
  INCOMPLETE: ['SUBMITTED', 'UNDER_REVIEW', 'CLOSED'],
  UNDER_REVIEW: ['INCOMPLETE', 'APPROVED', 'REJECTED'],
  APPROVED: ['SETTLED'],
  REJECTED: ['APPEALED', 'CLOSED'],
  APPEALED: ['APPEAL_APPROVED', 'APPEAL_REJECTED'],
  APPEAL_APPROVED: ['SETTLED'],
  APPEAL_REJECTED: ['CLOSED'],
  SETTLED: ['CLOSED'],
  CLOSED: [],
};

export function canTransitionClaim(from: ClaimStatus, to: ClaimStatus): boolean {
  return ALLOWED_CLAIM_TRANSITIONS[from]?.includes(to) ?? false;
}
