'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  FileText,
  Calculator,
  ClipboardCheck,
  Landmark,
  BarChart3,
  ScrollText,
  LogOut,
  Upload,
  Download,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Scale,
  Search,
  UserCheck,
  Bug,
  Menu,
  X,
} from 'lucide-react';
import {
  apiFetch,
  clearSession,
  formatCurrency,
  formatDate,
  AuthUser,
} from '@/lib/api';
import { StatusBadge } from './StatusBadge';

type TabKey = 'overview' | 'quotes' | 'policies' | 'claims' | 'settlements' | 'analytics' | 'audit';

interface Product {
  id: string;
  code: string;
  name: string;
  line_of_business: string;
  base_annual_rate: string;
  min_coverage_limit: string;
  max_coverage_limit: string;
  min_deductible: string;
  waiting_period_days: number;
  exclusions: string[];
  required_claim_docs: string[];
  active_rule_version: string;
}

interface Quote {
  id: string;
  quote_number: string;
  product_name: string;
  line_of_business: string;
  policyholder_name: string;
  coverage_limit: string;
  deductible: string;
  risk_tier: string;
  territory_code: string;
  effective_date: string;
  expiration_date: string;
  rule_version: string;
  calculated_annual_premium: string;
  status: string;
  rating_breakdown: Record<string, unknown>;
  underwriting_notes?: string | null;
}

interface Policy {
  id: string;
  policy_number: string;
  product_name: string;
  line_of_business: string;
  policyholder_name: string;
  status: string;
  effective_date: string;
  expiration_date: string;
  coverage_limit: string;
  deductible: string;
  annual_premium: string;
  waiting_period_days: number;
  exclusions: string[];
  required_claim_docs: string[];
  rule_version: string;
}

interface PolicyDetail extends Policy {
  insuredParties: Array<{ id: string; full_name: string; relationship: string; is_primary: boolean }>;
  endorsements: Array<{
    id: string;
    endorsement_number: string;
    endorsement_type: string;
    effective_date: string;
    prorated_premium_delta: string;
    status: string;
    rationale: string;
    requested_changes: Record<string, unknown>;
  }>;
  renewals: Array<{
    id: string;
    proposed_effective_date: string;
    proposed_expiration_date: string;
    proposed_annual_premium: string;
    rule_version: string;
    status: string;
  }>;
}

interface Claim {
  id: string;
  claim_number: string;
  policy_id: string;
  policy_number: string;
  product_name: string;
  line_of_business: string;
  policyholder_name: string;
  assigned_officer_name?: string | null;
  status: string;
  incident_date: string;
  incident_category: string;
  incident_location: string;
  description: string;
  claimed_amount: string;
  deductible_applied: string;
  approved_amount?: string | null;
  completeness_passed: boolean;
  missing_requirements: string[];
  eligibility_snapshot: Record<string, unknown>;
  document_count?: number;
  version: number;
}

interface ClaimDetail extends Claim {
  documents: Array<{
    id: string;
    document_type: string;
    file_name: string;
    mime_type: string;
    size_bytes: number;
    sha256_checksum: string;
    scan_status: string;
    created_at: string;
  }>;
  assessments: Array<{
    id: string;
    assessor_name: string;
    decision: string;
    recommended_amount: string;
    rationale: string;
    created_at: string;
  }>;
  appeals: Array<{
    id: string;
    submitted_by_name: string;
    reason: string;
    status: string;
    decision_rationale?: string | null;
    created_at: string;
  }>;
  settlements: Array<{
    id: string;
    settlement_number: string;
    amount: string;
    status: string;
    provider_reference?: string | null;
    settled_at?: string | null;
  }>;
}

interface Settlement {
  id: string;
  settlement_number: string;
  claim_id: string;
  claim_number: string;
  policy_number: string;
  policyholder_name: string;
  finance_officer_name: string;
  amount: string;
  status: string;
  idempotency_key: string;
  provider_reference?: string | null;
  settled_at?: string | null;
  created_at: string;
}

interface AnalyticsReport {
  governance: { automated_decision_prohibited: boolean; human_review_required: boolean; notice: string };
  summary: {
    total_claims: number;
    total_claimed_amount: string;
    total_approved_amount: string;
    total_policy_premium_base: string;
    observed_loss_ratio_pct: string;
    anomaly_flagged_count: number;
  };
  volume_by_lob: Array<{ line_of_business: string; claim_count: number; total_claimed: string; total_approved: string }>;
  processing_time: {
    decided_count: number;
    mean_hours: number;
    median_hours: number;
    p95_hours: number;
    sla_target_hours: number;
    sla_compliance_pct: number;
  };
  anomaly_indicators: Array<{
    claim_id: string;
    claim_number: string;
    line_of_business: string;
    claimed_amount: string;
    severity: string;
    indicators: string[];
    recommended_action: string;
  }>;
}

interface AuditLog {
  id: number;
  correlation_id: string;
  actor_name?: string | null;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  after_state?: Record<string, unknown> | null;
  created_at: string;
}

interface FailedJob {
  id: string;
  queue_name: string;
  job_name: string;
  error_message: string;
  attempts_made: number;
  status: string;
  created_at: string;
}

const CLAIM_STEPS = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'SETTLED'];

function ClaimProgressStrip({ status }: { status: string }) {
  const stepIndex =
    status === 'SETTLED' || status === 'CLOSED'
      ? 3
      : status === 'APPROVED' || status === 'APPEAL_APPROVED'
      ? 2
      : status === 'UNDER_REVIEW' || status === 'REJECTED' || status === 'APPEALED' || status === 'APPEAL_REJECTED'
      ? 1
      : 0;

  return (
    <div className="grid grid-cols-4 gap-1.5" aria-label="Claim lifecycle progress">
      {CLAIM_STEPS.map((label, idx) => {
        const done = idx <= stepIndex;
        return (
          <div key={label} className="space-y-1">
            <div className={`h-1.5 rounded-[2px] ${done ? 'bg-[#0F4C3A]' : 'bg-[#E5E3DC]'}`} />
            <div className={`font-mono text-[10px] ${done ? 'text-[#0F4C3A] font-medium' : 'text-[#8B938F]'}`}>
              {label.replace(/_/g, ' ')}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function InsureCoreWorkbench({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabKey>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [selectedPolicyId, setSelectedPolicyId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // KYC Sandbox Modal State
  const [kycOpen, setKycOpen] = useState(false);
  const [kycLast4, setKycLast4] = useState('4821');
  const [liveKycStatus, setLiveKycStatus] = useState(user.kycStatus ?? 'VERIFIED');

  // Quote Form State
  const [qProductId, setQProductId] = useState('11111111-1111-4111-8111-111111111101');
  const [qCoverage, setQCoverage] = useState('150000');
  const [qDeductible, setQDeductible] = useState('1000');
  const [qRiskTier, setQRiskTier] = useState<'PREFERRED' | 'STANDARD' | 'SUBSTANDARD' | 'HIGH_RISK'>('STANDARD');
  const [qTerritory, setQTerritory] = useState('US-NE');
  const [qEffDate, setQEffDate] = useState('2026-12-01');
  const [qExpDate, setQExpDate] = useState('2027-12-01');

  // Claim Submission State
  const [cPolicyId, setCPolicyId] = useState('');
  const [cDate, setCDate] = useState('2026-10-15');
  const [cCategory, setCCategory] = useState('COLLISION');
  const [cLocation, setCLocation] = useState('Boston, MA');
  const [cAmount, setCAmount] = useState('4200');
  const [cDesc, setCDesc] = useState('');

  // Claim Detail Actions State
  const [docType, setDocType] = useState('PHOTO_EVIDENCE');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [assessDecision, setAssessDecision] = useState<'APPROVE' | 'REJECT' | 'REQUEST_EVIDENCE'>('APPROVE');
  const [assessRationale, setAssessRationale] = useState('');
  const [appealReason, setAppealReason] = useState('');
  const [appealDecisionNote, setAppealDecisionNote] = useState('Reviewed additional evidence and policy schedule.');
  const [uwNotes, setUwNotes] = useState('Risk profile verified against actuarial v2.1.0 schedule.');

  // Endorsement Form State
  const [endorsePolicyId, setEndorsePolicyId] = useState<string | null>(null);
  const [endorseLimit, setEndorseLimit] = useState('200000');
  const [endorseRationale, setEndorseRationale] = useState('Increased insured asset value mid-term');

  const isStaff = user.role !== 'POLICYHOLDER';
  const canViewAnalytics = ['UNDERWRITER', 'CLAIMS_OFFICER', 'FINANCE_OFFICER', 'ADMIN'].includes(user.role);
  const canSettle = ['FINANCE_OFFICER', 'ADMIN'].includes(user.role);
  const canUnderwrite = ['UNDERWRITER', 'ADMIN'].includes(user.role);
  const canDecideEndorsement = ['UNDERWRITER', 'AGENT', 'ADMIN'].includes(user.role);
  const canAssessClaims = ['CLAIMS_OFFICER', 'ADMIN'].includes(user.role);
  const canDecideAppeals = ['CLAIMS_OFFICER', 'UNDERWRITER', 'ADMIN'].includes(user.role);

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: () => apiFetch<Product[]>('/products') });
  const quotesQuery = useQuery({ queryKey: ['quotes'], queryFn: () => apiFetch<Quote[]>('/quotes') });
  const policiesQuery = useQuery({ queryKey: ['policies'], queryFn: () => apiFetch<Policy[]>('/policies') });
  const policyDetailQuery = useQuery({
    queryKey: ['policy-detail', selectedPolicyId],
    queryFn: () => apiFetch<PolicyDetail>(`/policies/${selectedPolicyId}`),
    enabled: Boolean(selectedPolicyId),
  });
  const claimsQuery = useQuery({ queryKey: ['claims'], queryFn: () => apiFetch<Claim[]>('/claims') });
  const claimDetailQuery = useQuery({
    queryKey: ['claim-detail', selectedClaimId],
    queryFn: () => apiFetch<ClaimDetail>(`/claims/${selectedClaimId}`),
    enabled: Boolean(selectedClaimId),
  });
  const settlementsQuery = useQuery({ queryKey: ['settlements'], queryFn: () => apiFetch<Settlement[]>('/settlements') });
  const analyticsQuery = useQuery({
    queryKey: ['analytics'],
    queryFn: () => apiFetch<AnalyticsReport>('/analytics/summary'),
    enabled: canViewAnalytics && (tab === 'analytics' || tab === 'overview'),
  });
  const auditQuery = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch<AuditLog[]>('/audit-logs?limit=60'),
    enabled: canViewAnalytics && tab === 'audit',
  });
  const failedJobsQuery = useQuery({
    queryKey: ['failed-jobs'],
    queryFn: () => apiFetch<FailedJob[]>('/admin/failed-jobs'),
    enabled: user.role === 'ADMIN' && tab === 'audit',
  });

  function notify(type: 'ok' | 'err', text: string) {
    setBanner({ type, text });
  }

  const kycMut = useMutation({
    mutationFn: () =>
      apiFetch<{ status: string; referenceId: string; reason: string }>('/auth/kyc/verify', {
        method: 'POST',
        body: JSON.stringify({ documentLast4: kycLast4 }),
      }),
    onSuccess: (r) => {
      setLiveKycStatus(r.status);
      setKycOpen(false);
      notify('ok', `KYC Sandbox Result: ${r.status} (${r.referenceId}) — ${r.reason}`);
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const createQuoteMut = useMutation({
    mutationFn: () =>
      apiFetch<Quote>('/quotes', {
        method: 'POST',
        idempotencyKey: `qte-${Date.now()}`,
        body: JSON.stringify({
          productId: qProductId,
          coverageLimit: Number(qCoverage),
          deductible: Number(qDeductible),
          riskTier: qRiskTier,
          territoryCode: qTerritory,
          effectiveDate: qEffDate,
          expirationDate: qExpDate,
        }),
      }),
    onSuccess: (q) => {
      qc.invalidateQueries({ queryKey: ['quotes'] });
      notify('ok', `Quote ${q.quote_number} priced at ${formatCurrency(q.calculated_annual_premium)} via Python Decimal engine (${q.rule_version}) — Status: ${q.status}`);
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const underwriteMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVE' | 'DECLINE' }) =>
      apiFetch<Quote>(`/quotes/${id}/underwrite`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes: uwNotes }),
      }),
    onSuccess: (q) => {
      qc.invalidateQueries({ queryKey: ['quotes'] });
      notify('ok', `Quote ${q.quote_number} marked ${q.status} with immutable audit entry.`);
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const bindQuoteMut = useMutation({
    mutationFn: (quoteId: string) =>
      apiFetch<Policy>(`/quotes/${quoteId}/bind`, { method: 'POST', idempotencyKey: `bind-${quoteId}` }),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ['quotes'] });
      qc.invalidateQueries({ queryKey: ['policies'] });
      notify('ok', `Policy ${p.policy_number} bound and issued (ACTIVE).`);
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const endorseMut = useMutation({
    mutationFn: (policyId: string) =>
      apiFetch(`/policies/${policyId}/endorsements`, {
        method: 'POST',
        body: JSON.stringify({
          endorsementType: 'COVERAGE_CHANGE',
          effectiveDate: new Date().toISOString().slice(0, 10),
          newCoverageLimit: Number(endorseLimit),
          rationale: endorseRationale,
        }),
      }),
    onSuccess: () => {
      const pid = endorsePolicyId;
      setEndorsePolicyId(null);
      qc.invalidateQueries({ queryKey: ['policies'] });
      if (pid) qc.invalidateQueries({ queryKey: ['policy-detail', pid] });
      notify('ok', 'Mid-term endorsement requested with Python Decimal prorated delta.');
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const decideEndorsementMut = useMutation({
    mutationFn: ({ policyId, endorsementId, decision }: { policyId: string; endorsementId: string; decision: 'APPROVE' | 'REJECT' }) =>
      apiFetch(`/policies/${policyId}/endorsements/${endorsementId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['policies'] });
      qc.invalidateQueries({ queryKey: ['policy-detail', vars.policyId] });
      notify('ok', `Endorsement ${vars.decision === 'APPROVE' ? 'approved & applied to policy schedule' : 'rejected'}.`);
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const renewMut = useMutation({
    mutationFn: (policyId: string) => apiFetch(`/policies/${policyId}/renewals`, { method: 'POST' }),
    onSuccess: (_data, policyId) => {
      qc.invalidateQueries({ queryKey: ['policies'] });
      qc.invalidateQueries({ queryKey: ['policy-detail', policyId] });
      setSelectedPolicyId(policyId);
      notify('ok', 'Renewal offer generated using current active rating rules.');
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const acceptRenewalMut = useMutation({
    mutationFn: ({ policyId, renewalId }: { policyId: string; renewalId: string }) =>
      apiFetch<Policy>(`/policies/${policyId}/renewals/${renewalId}/accept`, { method: 'POST' }),
    onSuccess: (newPol, vars) => {
      qc.invalidateQueries({ queryKey: ['policies'] });
      qc.invalidateQueries({ queryKey: ['policy-detail', vars.policyId] });
      notify('ok', `Renewal accepted! Successor policy ${newPol.policy_number} is now ACTIVE.`);
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const createClaimMut = useMutation({
    mutationFn: () =>
      apiFetch<Claim>('/claims', {
        method: 'POST',
        idempotencyKey: `clm-${Date.now()}`,
        body: JSON.stringify({
          policyId: cPolicyId || policiesQuery.data?.[0]?.id,
          incidentDate: cDate,
          incidentCategory: cCategory,
          incidentLocation: cLocation,
          claimedAmount: Number(cAmount),
          description: cDesc,
        }),
      }),
    onSuccess: (c) => {
      setCDesc('');
      qc.invalidateQueries({ queryKey: ['claims'] });
      setSelectedClaimId(c.id);
      notify('ok', `Claim ${c.claim_number} filed (${c.status}). Upload required evidence below.`);
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const uploadDocMut = useMutation({
    mutationFn: async () => {
      if (!selectedClaimId || !uploadFile) throw new Error('Select a file to upload');
      const form = new FormData();
      form.append('documentType', docType);
      form.append('file', uploadFile);
      return apiFetch(`/claims/${selectedClaimId}/documents`, { method: 'POST', body: form });
    },
    onSuccess: () => {
      setUploadFile(null);
      qc.invalidateQueries({ queryKey: ['claim-detail', selectedClaimId] });
      qc.invalidateQueries({ queryKey: ['claims'] });
      notify('ok', 'Evidence document stored privately with SHA-256 integrity digest.');
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const assignClaimMut = useMutation({
    mutationFn: (claimId: string) => apiFetch(`/claims/${claimId}/assign`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['claim-detail', selectedClaimId] });
      qc.invalidateQueries({ queryKey: ['claims'] });
      notify('ok', 'Claim assigned and moved to UNDER REVIEW.');
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const assessClaimMut = useMutation({
    mutationFn: (claim: ClaimDetail) =>
      apiFetch(`/claims/${claim.id}/assess`, {
        method: 'POST',
        idempotencyKey: `assess-${claim.id}-v${claim.version}-${assessDecision}`,
        body: JSON.stringify({
          decision: assessDecision,
          rationale: assessRationale,
          expectedVersion: claim.version,
        }),
      }),
    onSuccess: () => {
      setAssessRationale('');
      qc.invalidateQueries({ queryKey: ['claim-detail', selectedClaimId] });
      qc.invalidateQueries({ queryKey: ['claims'] });
      notify('ok', `Claim assessment (${assessDecision}) committed with row lock & version increment.`);
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const appealMut = useMutation({
    mutationFn: (claimId: string) =>
      apiFetch(`/claims/${claimId}/appeals`, { method: 'POST', body: JSON.stringify({ reason: appealReason }) }),
    onSuccess: () => {
      setAppealReason('');
      qc.invalidateQueries({ queryKey: ['claim-detail', selectedClaimId] });
      qc.invalidateQueries({ queryKey: ['claims'] });
      notify('ok', 'Formal appeal submitted and queued for senior adjudication.');
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const decideAppealMut = useMutation({
    mutationFn: ({ claimId, appealId, decision, amount }: { claimId: string; appealId: string; decision: 'APPROVE' | 'REJECT'; amount?: number }) =>
      apiFetch(`/claims/${claimId}/appeals/${appealId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, approvedAmount: amount, rationale: appealDecisionNote }),
      }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ['claim-detail', vars.claimId] });
      qc.invalidateQueries({ queryKey: ['claims'] });
      notify('ok', `Appeal ${vars.decision === 'APPROVE' ? 'approved — claim ready for settlement' : 'rejected'}.`);
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const settleMut = useMutation({
    mutationFn: ({ claimId, idemKey }: { claimId: string; idemKey: string }) =>
      apiFetch<Settlement>('/settlements/execute', {
        method: 'POST',
        idempotencyKey: idemKey,
        body: JSON.stringify({ claimId, paymentMethod: 'ACH_SANDBOX' }),
      }),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ['settlements'] });
      qc.invalidateQueries({ queryKey: ['claims'] });
      notify('ok', `Settlement ${s.settlement_number} disbursed (${formatCurrency(s.amount)}) — Ref: ${s.provider_reference}`);
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const simulateFailedJobMut = useMutation({
    mutationFn: () =>
      apiFetch('/admin/simulate-failed-job', {
        method: 'POST',
        body: JSON.stringify({ reason: 'Incident #5 UI Drill: simulated SMTP relay outage after 3 retries' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['failed-jobs'] });
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      notify('ok', 'Controlled dead-letter job created (Incident #5). Click Replay below to verify recovery.');
    },
    onError: (e: Error) => notify('err', e.message),
  });

  const replayJobMut = useMutation({
    mutationFn: (jobId: string) => apiFetch(`/admin/failed-jobs/${jobId}/replay`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['failed-jobs'] });
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      notify('ok', 'Dead-letter job replayed safely and logged to immutable audit trail.');
    },
    onError: (e: Error) => notify('err', e.message),
  });

  async function handleSignedDownload(claimId: string, docId: string) {
    try {
      const res = await apiFetch<{ downloadUrl: string; fileName: string; expiresInSeconds: number }>(
        `/claims/${claimId}/documents/${docId}/download`
      );
      notify('ok', `Short-lived signed URL issued (${res.expiresInSeconds}s TTL) for ${res.fileName}.`);
      window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Download denied');
    }
  }

  async function handleLogout() {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
    qc.clear();
    clearSession();
    onLogout();
  }

  const policies = policiesQuery.data ?? [];
  const quotes = quotesQuery.data ?? [];
  const claims = claimsQuery.data ?? [];
  const settlements = settlementsQuery.data ?? [];

  const filteredClaims = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return claims.filter((c) => {
      const matchStatus = statusFilter === 'ALL' || c.status === statusFilter;
      const matchText =
        !q ||
        c.claim_number.toLowerCase().includes(q) ||
        c.policy_number.toLowerCase().includes(q) ||
        c.incident_category.toLowerCase().includes(q) ||
        c.policyholder_name.toLowerCase().includes(q);
      return matchStatus && matchText;
    });
  }, [claims, searchText, statusFilter]);

  const activePolicies = policies.filter((p) => p.status === 'ACTIVE');
  const totalExposure = activePolicies.reduce((acc, p) => acc + Number(p.coverage_limit), 0);
  const openClaimsReserve = claims
    .filter((c) => !['SETTLED', 'REJECTED', 'CLOSED', 'APPEAL_REJECTED'].includes(c.status))
    .reduce((acc, c) => acc + Number(c.claimed_amount), 0);
  const approvedAwaitingPayout = claims.filter((c) => ['APPROVED', 'APPEAL_APPROVED'].includes(c.status));
  const settledTotal = settlements
    .filter((s) => s.status === 'SETTLED')
    .reduce((acc, s) => acc + Number(s.amount), 0);

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode; show: boolean }> = [
    { key: 'overview', label: 'Workbench', icon: <ShieldCheck className="w-4 h-4" />, show: true },
    { key: 'quotes', label: 'Quotes & Underwriting', icon: <Calculator className="w-4 h-4" />, show: true },
    { key: 'policies', label: 'Policies & Endorsements', icon: <FileText className="w-4 h-4" />, show: true },
    { key: 'claims', label: 'Claims & Evidence', icon: <ClipboardCheck className="w-4 h-4" />, show: true },
    { key: 'settlements', label: 'Settlement Ledger', icon: <Landmark className="w-4 h-4" />, show: true },
    { key: 'analytics', label: 'Claims Analytics', icon: <BarChart3 className="w-4 h-4" />, show: canViewAnalytics },
    { key: 'audit', label: 'Audit Trail & Ops', icon: <ScrollText className="w-4 h-4" />, show: canViewAnalytics },
  ];

  const railContent = (
    <>
      <div className="px-5 py-4 border-b border-[#1D2B26] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-[3px] bg-[#0F4C3A] flex items-center justify-center text-white">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="font-semibold text-[14px] tracking-tight text-white">InsureCore</div>
            <div className="font-mono text-[9.5px] text-[#849990] tracking-wider">CORE v1.0.1 · v2.1.0</div>
          </div>
        </div>
        <button
          type="button"
          className="lg:hidden text-[#A6B8B0]"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 py-4 px-2.5 space-y-0.5" aria-label="Primary navigation">
        {navItems
          .filter((n) => n.show)
          .map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setTab(item.key);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[3px] text-[13px] transition-colors ${
                  active
                    ? 'bg-[#192A24] text-white font-medium border-l-2 border-[#34D399]'
                    : 'text-[#A2B4AC] hover:bg-[#15231E] hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
      </nav>

      <div className="p-4 border-t border-[#1D2B26] bg-[#0B1210]">
        <div className="text-xs font-medium text-white truncate">{user.fullName}</div>
        <div className="font-mono text-[10px] text-[#6EE7B7] mt-0.5">{user.role.replace(/_/g, ' ')}</div>
        <div className="text-[11px] text-[#849990] truncate mt-0.5">{user.email}</div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="mt-3 w-full flex items-center justify-center gap-1.5 text-xs py-1.5 rounded-[3px] border border-[#293C35] text-[#C8D6D0] hover:bg-[#16251F]"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Switch Account / Sign Out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F5F0] text-[#161C1A]">
      {/* Desktop Rail */}
      <aside className="hidden lg:flex w-60 bg-[#101916] text-[#E6ECE9] flex-col shrink-0 border-r border-[#1D2B26]">
        {railContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <aside className="w-64 bg-[#101916] text-[#E6ECE9] flex flex-col h-full shadow-xl">{railContent}</aside>
          <div className="flex-1 bg-black/40" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-[#DFDDD5] px-5 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 border border-[#DFDDD5] rounded-[3px]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[16px] font-semibold text-[#161C1A] tracking-tight truncate">
                {navItems.find((n) => n.key === tab)?.label}
              </h1>
              <p className="text-xs text-[#5A6460] truncate">
                {isStaff
                  ? 'Carrier underwriting, adjudication, and treasury control plane.'
                  : 'Policyholder portal — schedules, endorsements, claims, and settlements.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setKycOpen((v) => !v)}
              className="font-mono text-[11px] px-2.5 py-1 rounded-[3px] bg-[#FAF9F5] border border-[#DFDDD5] hover:border-[#0F4C3A] text-[#161C1A] inline-flex items-center gap-1.5"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#0F4C3A]" />
              <span>KYC: {liveKycStatus}</span>
              {user.maskedTaxId && <span className="hidden sm:inline text-[#5A6460]">· {user.maskedTaxId}</span>}
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-[1340px] w-full mx-auto space-y-6">
          {/* KYC Sandbox Drawer */}
          {kycOpen && (
            <div className="ic-sheet p-4 border-[#0F4C3A] flex flex-wrap items-center justify-between gap-3 bg-[#FAF9F5]">
              <div>
                <div className="text-xs font-semibold text-[#161C1A]">Identity Verification Sandbox (Assessment 08)</div>
                <div className="text-[11px] text-[#5A6460]">
                  Deterministic mock: enter <code className="font-mono">4821</code> (VERIFIED), <code className="font-mono">9999</code> (MANUAL_REVIEW), or <code className="font-mono">0000</code> (FAILED).
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={4}
                  value={kycLast4}
                  onChange={(e) => setKycLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="ic-input w-24 font-mono text-center"
                  placeholder="4821"
                />
                <button type="button" disabled={kycLast4.length !== 4 || kycMut.isPending} onClick={() => kycMut.mutate()} className="ic-btn-primary">
                  Run KYC Check
                </button>
                <button type="button" onClick={() => setKycOpen(false)} className="ic-btn-secondary">
                  Close
                </button>
              </div>
            </div>
          )}

          {banner && (
            <div
              role="status"
              className={`px-4 py-3 rounded-[3px] border text-xs flex items-center justify-between gap-4 ${
                banner.type === 'ok'
                  ? 'bg-[#ECF5F1] border-[#C1E0D3] text-[#0B3B2D]'
                  : 'bg-[#FCEFEF] border-[#EAB8B8] text-[#9E2A2B]'
              }`}
            >
              <div className="flex items-center gap-2">
                {banner.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                <span>{banner.text}</span>
              </div>
              <button type="button" onClick={() => setBanner(null)} className="text-xs underline shrink-0">
                Dismiss
              </button>
            </div>
          )}

          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="ic-sheet p-5">
                  <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#5A6460]">Active Coverage Exposure</div>
                  <div className="text-2xl font-semibold text-[#161C1A] tabular-nums mt-2">{formatCurrency(totalExposure)}</div>
                  <div className="text-xs text-[#5A6460] mt-1">{activePolicies.length} active contracts in force</div>
                </div>
                <div className="ic-sheet p-5">
                  <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#5A6460]">Open Claims Reserve</div>
                  <div className="text-2xl font-semibold text-[#161C1A] tabular-nums mt-2">{formatCurrency(openClaimsReserve)}</div>
                  <div className="text-xs text-[#5A6460] mt-1">{claims.length} claims in scope</div>
                </div>
                <div className="ic-sheet p-5">
                  <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#5A6460]">Approved Awaiting Payout</div>
                  <div className="text-2xl font-semibold text-[#0F4C3A] tabular-nums mt-2">{approvedAwaitingPayout.length}</div>
                  <div className="text-xs text-[#5A6460] mt-1">Single-payout DB index active</div>
                </div>
                <div className="ic-sheet p-5">
                  <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#5A6460]">Settled Disbursements</div>
                  <div className="text-2xl font-semibold text-[#161C1A] tabular-nums mt-2">{formatCurrency(settledTotal)}</div>
                  <div className="text-xs text-[#5A6460] mt-1">{settlements.length} ledger entries</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 ic-sheet overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#DFDDD5] flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#161C1A]">Active Claims Register</h2>
                    <button type="button" onClick={() => setTab('claims')} className="text-xs font-medium text-[#0F4C3A] hover:underline">
                      Open Claims Desk →
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr>
                          <th className="ic-th">Claim</th>
                          <th className="ic-th">Policy</th>
                          <th className="ic-th">Peril</th>
                          <th className="ic-th text-right">Claimed</th>
                          <th className="ic-th">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {claims.slice(0, 6).map((c) => (
                          <tr key={c.id} onClick={() => { setSelectedClaimId(c.id); setTab('claims'); }} className="hover:bg-[#FAF9F5] cursor-pointer">
                            <td className="ic-td font-mono text-xs font-medium text-[#0F4C3A]">{c.claim_number}</td>
                            <td className="ic-td font-mono text-xs text-[#5A6460]">{c.policy_number}</td>
                            <td className="ic-td text-xs">{c.incident_category}</td>
                            <td className="ic-td text-right tabular-nums font-medium">{formatCurrency(c.claimed_amount)}</td>
                            <td className="ic-td"><StatusBadge status={c.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="lg:col-span-5 ic-sheet overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#DFDDD5] flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#161C1A]">Underwritten Product Lines</h2>
                    <span className="font-mono text-[10.5px] text-[#5A6460]">DECIMAL ENGINE</span>
                  </div>
                  <div className="divide-y divide-[#EEECE5]">
                    {(productsQuery.data ?? []).map((pr) => (
                      <div key={pr.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[13px] font-medium text-[#161C1A]">{pr.name}</div>
                          <div className="font-mono text-[10.5px] text-[#5A6460]">{pr.code} · Wait {pr.waiting_period_days}d · Rule {pr.active_rule_version}</div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="text-[13px] font-semibold text-[#161C1A]">{formatCurrency(pr.base_annual_rate)}</div>
                          <div className="text-[10.5px] text-[#5A6460]">base / yr</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* QUOTES & UNDERWRITING */}
          {tab === 'quotes' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 ic-sheet p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#161C1A]">Rate &amp; Issue Quote</h2>
                  <p className="text-xs text-[#5A6460] mt-0.5">Calculated server-side in Python Decimal (ROUND_HALF_UP, Rule v2.1.0).</p>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Insurance Product</label>
                  <select className="ic-input" value={qProductId} onChange={(e) => setQProductId(e.target.value)}>
                    {(productsQuery.data ?? []).map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.line_of_business})</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Coverage Limit ($)</label>
                    <input type="number" className="ic-input tabular-nums" value={qCoverage} onChange={(e) => setQCoverage(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Deductible ($)</label>
                    <input type="number" className="ic-input tabular-nums" value={qDeductible} onChange={(e) => setQDeductible(e.target.value)} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Risk Tier</label>
                    <select className="ic-input" value={qRiskTier} onChange={(e) => setQRiskTier(e.target.value as typeof qRiskTier)}>
                      <option value="PREFERRED">Preferred</option>
                      <option value="STANDARD">Standard</option>
                      <option value="SUBSTANDARD">Substandard (Referral)</option>
                      <option value="HIGH_RISK">High Risk (Referral)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Territory</label>
                    <select className="ic-input" value={qTerritory} onChange={(e) => setQTerritory(e.target.value)}>
                      <option value="US-NE">US-NE</option>
                      <option value="US-MW">US-MW</option>
                      <option value="US-SO">US-SO</option>
                      <option value="US-WE">US-WE</option>
                      <option value="IN-KA">IN-KA</option>
                      <option value="UK-LDN">UK-LDN</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Effective Date</label>
                    <input type="date" className="ic-input" value={qEffDate} onChange={(e) => setQEffDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Expiration Date</label>
                    <input type="date" className="ic-input" value={qExpDate} onChange={(e) => setQExpDate(e.target.value)} />
                  </div>
                </div>
                <button type="button" disabled={createQuoteMut.isPending} onClick={() => createQuoteMut.mutate()} className="ic-btn-primary w-full">
                  {createQuoteMut.isPending ? 'Calculating via Python Engine...' : 'Calculate & Issue Quote'}
                </button>
              </div>

              <div className="lg:col-span-8 ic-sheet overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#DFDDD5] flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#161C1A]">Quotes &amp; Underwriting Queue</h2>
                  {canUnderwrite && (
                    <input type="text" value={uwNotes} onChange={(e) => setUwNotes(e.target.value)} className="ic-input max-w-xs text-xs py-1" placeholder="Underwriting rationale..." />
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className="ic-th">Quote</th>
                        <th className="ic-th">Product &amp; Applicant</th>
                        <th className="ic-th text-right">Limit / Ded.</th>
                        <th className="ic-th text-right">Annual Premium</th>
                        <th className="ic-th">Status</th>
                        <th className="ic-th text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {quotes.map((q) => (
                        <tr key={q.id}>
                          <td className="ic-td">
                            <div className="font-mono text-xs font-medium text-[#161C1A]">{q.quote_number}</div>
                            <div className="font-mono text-[10px] text-[#5A6460]">{q.rule_version} · {q.risk_tier}</div>
                          </td>
                          <td className="ic-td">
                            <div className="text-xs font-medium text-[#161C1A]">{q.product_name}</div>
                            <div className="text-[11px] text-[#5A6460]">{q.policyholder_name}</div>
                          </td>
                          <td className="ic-td text-right tabular-nums text-xs">
                            <div>{formatCurrency(q.coverage_limit)}</div>
                            <div className="text-[#5A6460]">Ded {formatCurrency(q.deductible)}</div>
                          </td>
                          <td className="ic-td text-right tabular-nums font-semibold">{formatCurrency(q.calculated_annual_premium)}</td>
                          <td className="ic-td"><StatusBadge status={q.status} /></td>
                          <td className="ic-td text-right space-x-1.5 whitespace-nowrap">
                            {canUnderwrite && q.status === 'REFERRED_UNDERWRITING' && (
                              <>
                                <button type="button" onClick={() => underwriteMut.mutate({ id: q.id, decision: 'APPROVE' })} className="ic-btn-primary text-xs px-2.5 py-1">Approve</button>
                                <button type="button" onClick={() => underwriteMut.mutate({ id: q.id, decision: 'DECLINE' })} className="ic-btn-secondary text-xs px-2.5 py-1 text-[#9E2A2B]">Decline</button>
                              </>
                            )}
                            {['QUOTED', 'APPROVED'].includes(q.status) && (
                              <button type="button" onClick={() => bindQuoteMut.mutate(q.id)} className="ic-btn-secondary text-xs px-2.5 py-1 border-[#0F4C3A] text-[#0F4C3A]">Bind Policy</button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* POLICIES, ENDORSEMENTS & RENEWALS (with Interactive Schedule Inspector!) */}
          {tab === 'policies' && (
            <div className="space-y-5">
              <div className="ic-sheet overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#DFDDD5] flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-[#161C1A]">Policy Portfolio</h2>
                    <p className="text-xs text-[#5A6460]">Click any policy row to inspect insured parties, approve/reject endorsements, or accept renewals.</p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className="ic-th">Policy #</th>
                        <th className="ic-th">Product &amp; Insured</th>
                        <th className="ic-th">Term Dates</th>
                        <th className="ic-th text-right">Coverage / Ded.</th>
                        <th className="ic-th text-right">Premium</th>
                        <th className="ic-th">Status</th>
                        <th className="ic-th text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {policies.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => setSelectedPolicyId(p.id)}
                          className={`cursor-pointer ${selectedPolicyId === p.id ? 'bg-[#EDF5F1]' : 'hover:bg-[#FAF9F5]'}`}
                        >
                          <td className="ic-td">
                            <div className="font-mono text-xs font-semibold text-[#0F4C3A]">{p.policy_number}</div>
                            <div className="font-mono text-[10px] text-[#5A6460]">{p.rule_version}</div>
                          </td>
                          <td className="ic-td">
                            <div className="text-xs font-medium text-[#161C1A]">{p.product_name}</div>
                            <div className="text-[11px] text-[#5A6460]">{p.policyholder_name}</div>
                            <div className="text-[10px] text-[#5A6460] mt-0.5">Exclusions: {(p.exclusions ?? []).join(', ')}</div>
                          </td>
                          <td className="ic-td font-mono text-xs text-[#5A6460]">{formatDate(p.effective_date)} → {formatDate(p.expiration_date)}</td>
                          <td className="ic-td text-right tabular-nums text-xs">
                            <div className="font-medium text-[#161C1A]">{formatCurrency(p.coverage_limit)}</div>
                            <div className="text-[#5A6460]">Ded {formatCurrency(p.deductible)}</div>
                          </td>
                          <td className="ic-td text-right tabular-nums font-semibold">{formatCurrency(p.annual_premium)}</td>
                          <td className="ic-td"><StatusBadge status={p.status} /></td>
                          <td className="ic-td text-right space-x-1.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            {p.status === 'ACTIVE' && (
                              <button type="button" onClick={() => { setEndorsePolicyId(p.id); setSelectedPolicyId(p.id); setEndorseLimit(String(Number(p.coverage_limit) + 50000)); }} className="ic-btn-secondary text-xs px-2.5 py-1">Endorse</button>
                            )}
                            {['AGENT', 'UNDERWRITER', 'ADMIN'].includes(user.role) && (
                              <button type="button" onClick={() => renewMut.mutate(p.id)} className="ic-btn-secondary text-xs px-2.5 py-1">Offer Renewal</button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {endorsePolicyId && (
                <div className="ic-sheet p-5 max-w-xl space-y-3 border-[#0F4C3A]">
                  <h3 className="text-sm font-semibold text-[#161C1A]">Request Mid-Term Coverage Endorsement (Prorated via Python Engine)</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">New Coverage Limit ($)</label>
                      <input type="number" className="ic-input tabular-nums" value={endorseLimit} onChange={(e) => setEndorseLimit(e.target.value)} />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Rationale</label>
                      <input type="text" className="ic-input" value={endorseRationale} onChange={(e) => setEndorseRationale(e.target.value)} />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => endorseMut.mutate(endorsePolicyId)} className="ic-btn-primary">Submit Endorsement</button>
                    <button type="button" onClick={() => setEndorsePolicyId(null)} className="ic-btn-secondary">Cancel</button>
                  </div>
                </div>
              )}

              {/* Policy Detail Schedule Inspector (Endorsements & Renewals Live Workflows) */}
              {selectedPolicyId && policyDetailQuery.data && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="ic-sheet overflow-hidden">
                    <div className="px-5 py-3 border-b border-[#DFDDD5] bg-[#FAF9F5] flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#5A6460]">
                        Endorsements · {policyDetailQuery.data.policy_number}
                      </h3>
                      <span className="font-mono text-[11px] text-[#5A6460]">{policyDetailQuery.data.endorsements.length} records</span>
                    </div>
                    <div className="divide-y divide-[#EEECE5]">
                      {policyDetailQuery.data.endorsements.map((en) => (
                        <div key={en.id} className="p-4 flex items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold">{en.endorsement_number}</span>
                              <StatusBadge status={en.status} />
                            </div>
                            <div className="text-xs text-[#161C1A]">{en.endorsement_type.replace(/_/g, ' ')} — {en.rationale}</div>
                            <div className="font-mono text-[11px] text-[#5A6460]">
                              Effective {formatDate(en.effective_date)} · Prorated Delta: {formatCurrency(en.prorated_premium_delta)}
                            </div>
                          </div>
                          {canDecideEndorsement && en.status === 'REQUESTED' && (
                            <div className="flex gap-1.5 shrink-0">
                              <button type="button" onClick={() => decideEndorsementMut.mutate({ policyId: policyDetailQuery.data!.id, endorsementId: en.id, decision: 'APPROVE' })} className="ic-btn-primary text-xs px-2.5 py-1">Approve</button>
                              <button type="button" onClick={() => decideEndorsementMut.mutate({ policyId: policyDetailQuery.data!.id, endorsementId: en.id, decision: 'REJECT' })} className="ic-btn-secondary text-xs px-2.5 py-1 text-[#9E2A2B]">Reject</button>
                            </div>
                          )}
                        </div>
                      ))}
                      {policyDetailQuery.data.endorsements.length === 0 && (
                        <div className="p-5 text-xs text-[#5A6460] text-center">No endorsements filed for this policy.</div>
                      )}
                    </div>
                  </div>

                  <div className="ic-sheet overflow-hidden">
                    <div className="px-5 py-3 border-b border-[#DFDDD5] bg-[#FAF9F5] flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#5A6460]">
                        Renewal Offers &amp; Insured Parties · {policyDetailQuery.data.policy_number}
                      </h3>
                    </div>
                    <div className="divide-y divide-[#EEECE5]">
                      {policyDetailQuery.data.renewals.map((ren) => (
                        <div key={ren.id} className="p-4 flex items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold">
                                {formatDate(ren.proposed_effective_date)} → {formatDate(ren.proposed_expiration_date)}
                              </span>
                              <StatusBadge status={ren.status} />
                            </div>
                            <div className="text-xs text-[#5A6460] tabular-nums">
                              Proposed Premium: <strong className="text-[#161C1A]">{formatCurrency(ren.proposed_annual_premium)}</strong> ({ren.rule_version})
                            </div>
                          </div>
                          {ren.status === 'OFFERED' && ['POLICYHOLDER', 'AGENT', 'ADMIN'].includes(user.role) && (
                            <button type="button" onClick={() => acceptRenewalMut.mutate({ policyId: policyDetailQuery.data!.id, renewalId: ren.id })} className="ic-btn-primary text-xs px-2.5 py-1 shrink-0">
                              Accept Renewal
                            </button>
                          )}
                        </div>
                      ))}
                      {policyDetailQuery.data.renewals.length === 0 && (
                        <div className="p-5 text-xs text-[#5A6460] text-center">No renewal offers generated yet.</div>
                      )}
                      <div className="px-4 py-3 bg-[#FAF9F5] text-xs">
                        <span className="font-semibold text-[#5A6460]">Named Insureds: </span>
                        {policyDetailQuery.data.insuredParties.map((ip) => `${ip.full_name} (${ip.relationship})`).join(', ')}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* CLAIMS, EVIDENCE & APPEALS */}
          {tab === 'claims' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-5">
                <div className="ic-sheet overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#DFDDD5] space-y-2 bg-[#FAF9F5]">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-[#161C1A]">Claims Queue ({filteredClaims.length})</h2>
                      <select
                        className="ic-input w-36 text-xs py-1"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        aria-label="Filter claims by status"
                      >
                        <option value="ALL">All Statuses</option>
                        <option value="SUBMITTED">Submitted</option>
                        <option value="INCOMPLETE">Incomplete</option>
                        <option value="UNDER_REVIEW">Under Review</option>
                        <option value="APPROVED">Approved</option>
                        <option value="REJECTED">Rejected</option>
                        <option value="APPEALED">Appealed</option>
                        <option value="SETTLED">Settled</option>
                      </select>
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#8B938F] absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        className="ic-input pl-8 text-xs py-1.5"
                        placeholder="Search claim #, policy #, peril, or holder..."
                      />
                    </div>
                  </div>
                  <div className="divide-y divide-[#EEECE5] max-h-[380px] overflow-y-auto">
                    {filteredClaims.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedClaimId(c.id)}
                        className={`w-full px-4 py-3 text-left transition-colors flex items-center justify-between gap-3 ${
                          selectedClaimId === c.id ? 'bg-[#EDF5F1]' : 'hover:bg-[#FAF9F5]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#0F4C3A]">{c.claim_number}</span>
                            <StatusBadge status={c.status} />
                          </div>
                          <div className="text-xs text-[#161C1A] truncate mt-1">{c.incident_category} · {c.policy_number} ({c.policyholder_name})</div>
                          <div className="text-[11px] text-[#5A6460] mt-0.5">
                            Loss {formatDate(c.incident_date)} · {c.document_count ?? 0} docs
                            {!c.completeness_passed && <span className="text-[#9A6B2F] ml-1.5">· Missing docs</span>}
                          </div>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <div className="text-sm font-semibold">{formatCurrency(c.claimed_amount)}</div>
                          <div className="font-mono text-[10px] text-[#5A6460]">v{c.version}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {['POLICYHOLDER', 'AGENT', 'ADMIN'].includes(user.role) && (
                  <div className="ic-sheet p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-[#161C1A]">File First Notice of Loss (FNOL)</h3>
                    <div>
                      <label className="block text-xs font-medium mb-1">Policy</label>
                      <select className="ic-input" value={cPolicyId || policies[0]?.id || ''} onChange={(e) => setCPolicyId(e.target.value)}>
                        {policies.map((p) => (
                          <option key={p.id} value={p.id}>{p.policy_number} — {p.product_name} ({p.status})</option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">Incident Date</label>
                        <input type="date" className="ic-input" value={cDate} onChange={(e) => setCDate(e.target.value)} />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Peril / Category</label>
                        <input type="text" className="ic-input" value={cCategory} onChange={(e) => setCCategory(e.target.value)} />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">Claimed Amount ($)</label>
                        <input type="number" className="ic-input tabular-nums" value={cAmount} onChange={(e) => setCAmount(e.target.value)} />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Location</label>
                        <input type="text" className="ic-input" value={cLocation} onChange={(e) => setCLocation(e.target.value)} />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Loss Description (min 15 chars)</label>
                      <textarea rows={2} className="ic-input" value={cDesc} onChange={(e) => setCDesc(e.target.value)} placeholder="Describe loss event, damages, and supporting evidence..." />
                    </div>
                    <button type="button" disabled={createClaimMut.isPending || cDesc.length < 15} onClick={() => createClaimMut.mutate()} className="ic-btn-primary w-full">
                      {createClaimMut.isPending ? 'Evaluating Eligibility Rules...' : 'Submit Claim'}
                    </button>
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 ic-sheet p-6">
                {!selectedClaimId && (
                  <div className="py-16 text-center text-sm text-[#5A6460]">
                    Select a claim from the queue to inspect policy eligibility, upload evidence, record assessments, or decide appeals.
                  </div>
                )}

                {selectedClaimId && claimDetailQuery.isLoading && (
                  <div className="py-16 text-center text-sm text-[#5A6460]">Loading claim dossier...</div>
                )}

                {claimDetailQuery.data && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DFDDD5] pb-4">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <h2 className="font-mono text-base font-semibold text-[#161C1A]">{claimDetailQuery.data.claim_number}</h2>
                          <StatusBadge status={claimDetailQuery.data.status} />
                          <span className="font-mono text-[11px] text-[#5A6460]">ver {claimDetailQuery.data.version}</span>
                        </div>
                        <p className="text-xs text-[#5A6460] mt-1">
                          Policy {claimDetailQuery.data.policy_number} · {claimDetailQuery.data.product_name} · {claimDetailQuery.data.policyholder_name}
                        </p>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="text-lg font-semibold text-[#161C1A]">{formatCurrency(claimDetailQuery.data.claimed_amount)}</div>
                        <div className="text-xs text-[#5A6460]">
                          Deductible {formatCurrency(claimDetailQuery.data.deductible_applied)}
                          {claimDetailQuery.data.approved_amount ? ` · Approved ${formatCurrency(claimDetailQuery.data.approved_amount)}` : ''}
                        </div>
                      </div>
                    </div>

                    <ClaimProgressStrip status={claimDetailQuery.data.status} />

                    <div className="text-xs text-[#161C1A] bg-[#FAF9F5] border border-[#DFDDD5] rounded-[3px] p-3.5 space-y-1.5">
                      <div><strong>Loss Event:</strong> {claimDetailQuery.data.incident_category} on {formatDate(claimDetailQuery.data.incident_date)} at {claimDetailQuery.data.incident_location}</div>
                      <div className="text-[#5A6460]">{claimDetailQuery.data.description}</div>
                      <div className="pt-1 flex flex-wrap gap-3 font-mono text-[11px]">
                        <span>Completeness: <strong className={claimDetailQuery.data.completeness_passed ? 'text-[#0F4C3A]' : 'text-[#9A6B2F]'}>{claimDetailQuery.data.completeness_passed ? 'PASSED' : 'INCOMPLETE'}</strong></span>
                        {claimDetailQuery.data.missing_requirements.length > 0 && (
                          <span className="text-[#9E2A2B]">Missing: {claimDetailQuery.data.missing_requirements.join(', ')}</span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6460]">
                        Evidence Dossier (Private Object Storage · 60s Signed URLs)
                      </h3>
                      <div className="divide-y divide-[#EEECE5] border border-[#DFDDD5] rounded-[3px]">
                        {claimDetailQuery.data.documents.map((doc) => (
                          <div key={doc.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <div className="font-medium text-[#161C1A] truncate">{doc.file_name}</div>
                              <div className="font-mono text-[10px] text-[#5A6460]">{doc.document_type} · SHA256 {doc.sha256_checksum.slice(0, 12)}… · <StatusBadge status={doc.scan_status} /></div>
                            </div>
                            <button type="button" onClick={() => void handleSignedDownload(claimDetailQuery.data!.id, doc.id)} className="ic-btn-secondary text-xs px-2.5 py-1 flex items-center gap-1 shrink-0">
                              <Download className="w-3 h-3" /><span>Signed URL</span>
                            </button>
                          </div>
                        ))}
                        {claimDetailQuery.data.documents.length === 0 && (
                          <div className="px-4 py-4 text-xs text-[#5A6460] text-center">No evidence documents uploaded yet.</div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 bg-[#FAF9F5] p-3 rounded-[3px] border border-[#DFDDD5]">
                        <select className="ic-input w-44 text-xs" value={docType} onChange={(e) => setDocType(e.target.value)}>
                          <option value="INCIDENT_REPORT">Incident Report</option>
                          <option value="PHOTO_EVIDENCE">Photo Evidence</option>
                          <option value="REPAIR_ESTIMATE">Repair Estimate</option>
                          <option value="POLICE_REPORT">Police Report</option>
                          <option value="FORENSIC_LOG">Forensic Log</option>
                          <option value="MEDICAL_BILL">Medical Bill</option>
                        </select>
                        <input type="file" onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)} className="text-xs flex-1 min-w-[160px]" />
                        <button type="button" disabled={!uploadFile || uploadDocMut.isPending} onClick={() => uploadDocMut.mutate()} className="ic-btn-primary text-xs flex items-center gap-1.5">
                          <Upload className="w-3.5 h-3.5" /><span>Upload</span>
                        </button>
                      </div>
                    </div>

                    {canAssessClaims && (
                      <div className="border-t border-[#DFDDD5] pt-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6460]">Claims Officer Adjudication (Row-Locked &amp; Versioned)</h3>
                          {['SUBMITTED', 'INCOMPLETE'].includes(claimDetailQuery.data.status) && (
                            <button type="button" onClick={() => assignClaimMut.mutate(claimDetailQuery.data!.id)} className="ic-btn-secondary text-xs px-2.5 py-1">Assign &amp; Start Review</button>
                          )}
                        </div>
                        {claimDetailQuery.data.status === 'UNDER_REVIEW' && (
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            <select className="ic-input sm:col-span-4 text-xs" value={assessDecision} onChange={(e) => setAssessDecision(e.target.value as typeof assessDecision)}>
                              <option value="APPROVE">Approve Claim</option>
                              <option value="REJECT">Reject Claim</option>
                              <option value="REQUEST_EVIDENCE">Request Evidence</option>
                            </select>
                            <input type="text" className="ic-input sm:col-span-5 text-xs" placeholder="Mandatory audit rationale (min 8 chars)..." value={assessRationale} onChange={(e) => setAssessRationale(e.target.value)} />
                            <button type="button" disabled={assessRationale.length < 8 || assessClaimMut.isPending} onClick={() => assessClaimMut.mutate(claimDetailQuery.data!)} className="ic-btn-primary sm:col-span-3 text-xs">Record Decision</button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Appeals Submission & Senior Adjudication */}
                    {claimDetailQuery.data.status === 'REJECTED' && (
                      <div className="border-t border-[#DFDDD5] pt-4 space-y-2.5">
                        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6460] flex items-center gap-1.5">
                          <Scale className="w-3.5 h-3.5" /><span>Submit Formal Claim Appeal</span>
                        </h3>
                        <textarea rows={2} className="ic-input text-xs" value={appealReason} onChange={(e) => setAppealReason(e.target.value)} placeholder="State contractual or evidentiary grounds for reconsideration (min 15 chars)..." />
                        <button type="button" disabled={appealReason.length < 15 || appealMut.isPending} onClick={() => appealMut.mutate(claimDetailQuery.data!.id)} className="ic-btn-secondary text-xs">File Appeal</button>
                      </div>
                    )}

                    {claimDetailQuery.data.appeals.length > 0 && (
                      <div className="border-t border-[#DFDDD5] pt-4 space-y-2.5">
                        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6460]">Appeal History</h3>
                        {claimDetailQuery.data.appeals.map((ap) => (
                          <div key={ap.id} className="p-3 rounded-[3px] border border-[#DFDDD5] bg-[#FAF9F5] space-y-2 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-medium">{ap.submitted_by_name}</span>
                              <StatusBadge status={ap.status} />
                            </div>
                            <p className="text-[#5A6460]">{ap.reason}</p>
                            {canDecideAppeals && ap.status === 'PENDING' && (
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <input type="text" className="ic-input flex-1 text-xs" value={appealDecisionNote} onChange={(e) => setAppealDecisionNote(e.target.value)} />
                                <button
                                  type="button"
                                  onClick={() => decideAppealMut.mutate({
                                    claimId: claimDetailQuery.data!.id,
                                    appealId: ap.id,
                                    decision: 'APPROVE',
                                    amount: Math.max(100, Number(claimDetailQuery.data!.claimed_amount) - Number(claimDetailQuery.data!.deductible_applied)),
                                  })}
                                  className="ic-btn-primary text-xs px-2.5 py-1"
                                >
                                  Approve Appeal
                                </button>
                                <button
                                  type="button"
                                  onClick={() => decideAppealMut.mutate({ claimId: claimDetailQuery.data!.id, appealId: ap.id, decision: 'REJECT' })}
                                  className="ic-btn-secondary text-xs px-2.5 py-1 text-[#9E2A2B]"
                                >
                                  Reject Appeal
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SETTLEMENT LEDGER */}
          {tab === 'settlements' && (
            <div className="space-y-6">
              {canSettle && (
                <div className="ic-sheet overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#DFDDD5]">
                    <h2 className="text-sm font-semibold text-[#161C1A]">Approved Claims Ready for Disbursement</h2>
                    <p className="text-xs text-[#5A6460]">Enforced by mandatory Idempotency-Key, PostgreSQL row lock, and partial unique single-payout index.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr>
                          <th className="ic-th">Claim</th>
                          <th className="ic-th">Policyholder</th>
                          <th className="ic-th text-right">Approved Amount</th>
                          <th className="ic-th">Status</th>
                          <th className="ic-th text-right">Disbursement</th>
                        </tr>
                      </thead>
                      <tbody>
                        {approvedAwaitingPayout.map((c) => (
                          <tr key={c.id}>
                            <td className="ic-td font-mono text-xs font-medium text-[#0F4C3A]">{c.claim_number}</td>
                            <td className="ic-td text-xs">{c.policyholder_name}</td>
                            <td className="ic-td text-right tabular-nums font-semibold">{formatCurrency(c.approved_amount)}</td>
                            <td className="ic-td"><StatusBadge status={c.status} /></td>
                            <td className="ic-td text-right">
                              <button type="button" disabled={settleMut.isPending} onClick={() => settleMut.mutate({ claimId: c.id, idemKey: `settle-${c.claim_number}-v1` })} className="ic-btn-primary text-xs">
                                Execute Sandbox Payout
                              </button>
                            </td>
                          </tr>
                        ))}
                        {approvedAwaitingPayout.length === 0 && (
                          <tr><td colSpan={5} className="ic-td text-center text-xs text-[#5A6460] py-6">All approved claims have been disbursed.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="ic-sheet overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#DFDDD5]"><h2 className="text-sm font-semibold text-[#161C1A]">Completed Settlement Ledger</h2></div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className="ic-th">Settlement #</th>
                        <th className="ic-th">Claim / Policy</th>
                        <th className="ic-th">Payee</th>
                        <th className="ic-th text-right">Amount</th>
                        <th className="ic-th">Provider Ref</th>
                        <th className="ic-th">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {settlements.map((s) => (
                        <tr key={s.id}>
                          <td className="ic-td font-mono text-xs font-medium">{s.settlement_number}</td>
                          <td className="ic-td font-mono text-xs text-[#5A6460]">{s.claim_number} · {s.policy_number}</td>
                          <td className="ic-td text-xs">{s.policyholder_name}</td>
                          <td className="ic-td text-right tabular-nums font-semibold">{formatCurrency(s.amount)}</td>
                          <td className="ic-td font-mono text-xs text-[#5A6460]">{s.provider_reference ?? '—'}</td>
                          <td className="ic-td"><StatusBadge status={s.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* FASTAPI CLAIMS ANALYTICS */}
          {tab === 'analytics' && canViewAnalytics && (
            <div className="space-y-6">
              <div className="p-4 rounded-[3px] border border-[#EED7B2] bg-[#FDF6EA] text-[#734A17] text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <strong>Human-in-the-Loop Governance Guardrail (Assessment 06):</strong>{' '}
                  {analyticsQuery.data?.governance.notice ?? 'Advisory analytics from synthetic data only. Never used for automated underwriting or claim denials.'}
                </div>
              </div>

              {analyticsQuery.data && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="ic-sheet p-5">
                      <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#5A6460]">Observed Loss Ratio</div>
                      <div className="text-2xl font-semibold tabular-nums mt-1.5">{analyticsQuery.data.summary.observed_loss_ratio_pct}%</div>
                      <div className="text-xs text-[#5A6460] mt-1">Approved vs earned premium base</div>
                    </div>
                    <div className="ic-sheet p-5">
                      <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#5A6460]">Median Processing Time</div>
                      <div className="text-2xl font-semibold tabular-nums mt-1.5">{analyticsQuery.data.processing_time.median_hours}h</div>
                      <div className="text-xs text-[#5A6460] mt-1">P95: {analyticsQuery.data.processing_time.p95_hours}h · SLA {analyticsQuery.data.processing_time.sla_compliance_pct}%</div>
                    </div>
                    <div className="ic-sheet p-5">
                      <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#5A6460]">Total Claimed Volume</div>
                      <div className="text-2xl font-semibold tabular-nums mt-1.5">{formatCurrency(analyticsQuery.data.summary.total_claimed_amount)}</div>
                      <div className="text-xs text-[#5A6460] mt-1">Across {analyticsQuery.data.summary.total_claims} claims</div>
                    </div>
                    <div className="ic-sheet p-5">
                      <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#5A6460]">Advisory Anomaly Flags</div>
                      <div className="text-2xl font-semibold text-[#9E2A2B] tabular-nums mt-1.5">{analyticsQuery.data.summary.anomaly_flagged_count}</div>
                      <div className="text-xs text-[#5A6460] mt-1">Queued for human claims officer</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-5 ic-sheet overflow-hidden">
                      <div className="px-5 py-3.5 border-b border-[#DFDDD5]"><h2 className="text-sm font-semibold">Volume by Line of Business</h2></div>
                      <table className="w-full">
                        <thead>
                          <tr>
                            <th className="ic-th">Line</th>
                            <th className="ic-th text-right">Count</th>
                            <th className="ic-th text-right">Claimed</th>
                            <th className="ic-th text-right">Approved</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analyticsQuery.data.volume_by_lob.map((row) => (
                            <tr key={row.line_of_business}>
                              <td className="ic-td font-mono text-xs font-medium">{row.line_of_business}</td>
                              <td className="ic-td text-right tabular-nums">{row.claim_count}</td>
                              <td className="ic-td text-right tabular-nums">{formatCurrency(row.total_claimed)}</td>
                              <td className="ic-td text-right tabular-nums">{formatCurrency(row.total_approved)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="lg:col-span-7 ic-sheet overflow-hidden">
                      <div className="px-5 py-3.5 border-b border-[#DFDDD5]"><h2 className="text-sm font-semibold">Explainable Anomaly Indicators (Advisory Only)</h2></div>
                      <div className="divide-y divide-[#EEECE5]">
                        {analyticsQuery.data.anomaly_indicators.map((an) => (
                          <div key={an.claim_id} className="p-4 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold">{an.claim_number}</span>
                                <StatusBadge status={an.severity} />
                                <span className="font-mono text-[11px] text-[#5A6460]">{an.line_of_business}</span>
                              </div>
                              <span className="tabular-nums text-xs font-semibold">{formatCurrency(an.claimed_amount)}</span>
                            </div>
                            <ul className="list-disc pl-5 text-xs text-[#5A6460] space-y-0.5">
                              {an.indicators.map((ind, idx) => <li key={idx}>{ind}</li>)}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* IMMUTABLE AUDIT TRAIL & DLQ OPS */}
          {tab === 'audit' && canViewAnalytics && (
            <div className="space-y-6">
              {user.role === 'ADMIN' && (
                <div className="ic-sheet overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#DFDDD5] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold">BullMQ Dead-Letter Queue Recovery (Assessment 15 Incident #5)</h2>
                      <p className="text-xs text-[#5A6460]">Controlled operator replay for failed claim workflow notifications or document scans.</p>
                    </div>
                    <button
                      type="button"
                      disabled={simulateFailedJobMut.isPending}
                      onClick={() => simulateFailedJobMut.mutate()}
                      className="ic-btn-secondary text-xs inline-flex items-center gap-1.5"
                    >
                      <Bug className="w-3.5 h-3.5 text-[#9A6B2F]" />
                      <span>Simulate Failed Workflow Job</span>
                    </button>
                  </div>
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className="ic-th">Job</th>
                        <th className="ic-th">Failure Reason</th>
                        <th className="ic-th">Status</th>
                        <th className="ic-th text-right">Recovery</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(failedJobsQuery.data ?? []).map((j) => (
                        <tr key={j.id}>
                          <td className="ic-td font-mono text-xs">{j.job_name}</td>
                          <td className="ic-td text-xs text-[#9E2A2B]">{j.error_message}</td>
                          <td className="ic-td"><StatusBadge status={j.status} /></td>
                          <td className="ic-td text-right">
                            {j.status === 'DEAD_LETTER' && (
                              <button type="button" onClick={() => replayJobMut.mutate(j.id)} className="ic-btn-secondary text-xs px-2.5 py-1 inline-flex items-center gap-1">
                                <RefreshCw className="w-3 h-3" /><span>Replay</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {(failedJobsQuery.data ?? []).length === 0 && (
                        <tr><td colSpan={4} className="ic-td text-center text-xs text-[#5A6460] py-5">Dead-letter queue is clear (0 failed jobs).</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="ic-sheet overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#DFDDD5]">
                  <h2 className="text-sm font-semibold">Immutable Audit Ledger (PostgreSQL Append-Only Trigger Enforced)</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className="ic-th">Timestamp (UTC)</th>
                        <th className="ic-th">Actor</th>
                        <th className="ic-th">Action</th>
                        <th className="ic-th">Entity</th>
                        <th className="ic-th">Correlation ID</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(auditQuery.data ?? []).map((a) => (
                        <tr key={a.id}>
                          <td className="ic-td font-mono text-[11px] text-[#5A6460]">{new Date(a.created_at).toISOString().replace('T', ' ').slice(0, 19)}Z</td>
                          <td className="ic-td text-xs">
                            <div className="font-medium text-[#161C1A]">{a.actor_name ?? 'System'}</div>
                            <div className="font-mono text-[10px] text-[#5A6460]">{a.actor_role}</div>
                          </td>
                          <td className="ic-td font-mono text-xs text-[#0F4C3A]">{a.action}</td>
                          <td className="ic-td font-mono text-xs text-[#5A6460]">{a.entity_type} · {a.entity_id.slice(0, 8)}</td>
                          <td className="ic-td font-mono text-[11px] text-[#5A6460]">{a.correlation_id.slice(0, 14)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
