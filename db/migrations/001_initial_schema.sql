CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  role VARCHAR(32) NOT NULL CHECK (role IN (
    'POLICYHOLDER', 'AGENT', 'UNDERWRITER', 'CLAIMS_OFFICER', 'FINANCE_OFFICER', 'ADMIN'
  )),
  phone VARCHAR(32),
  tax_id_last4 CHAR(4),
  kyc_status VARCHAR(24) NOT NULL DEFAULT 'VERIFIED' CHECK (kyc_status IN (
    'PENDING', 'VERIFIED', 'MANUAL_REVIEW', 'FAILED'
  )),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_family ON refresh_tokens(user_id, family_id);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  line_of_business VARCHAR(40) NOT NULL CHECK (line_of_business IN ('AUTO', 'PROPERTY', 'CYBER', 'HEALTH')),
  description TEXT NOT NULL,
  base_annual_rate NUMERIC(14,2) NOT NULL CHECK (base_annual_rate > 0),
  min_coverage_limit NUMERIC(14,2) NOT NULL CHECK (min_coverage_limit > 0),
  max_coverage_limit NUMERIC(14,2) NOT NULL CHECK (max_coverage_limit >= min_coverage_limit),
  min_deductible NUMERIC(14,2) NOT NULL CHECK (min_deductible >= 0),
  waiting_period_days INT NOT NULL DEFAULT 0 CHECK (waiting_period_days >= 0),
  exclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_claim_docs JSONB NOT NULL DEFAULT '["INCIDENT_REPORT"]'::jsonb,
  active_rule_version VARCHAR(24) NOT NULL DEFAULT 'v2.1.0',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_number VARCHAR(40) NOT NULL UNIQUE,
  product_id UUID NOT NULL REFERENCES products(id),
  policyholder_id UUID NOT NULL REFERENCES users(id),
  agent_id UUID REFERENCES users(id),
  underwriter_id UUID REFERENCES users(id),
  coverage_limit NUMERIC(14,2) NOT NULL CHECK (coverage_limit > 0),
  deductible NUMERIC(14,2) NOT NULL CHECK (deductible >= 0),
  risk_tier VARCHAR(24) NOT NULL CHECK (risk_tier IN ('PREFERRED', 'STANDARD', 'SUBSTANDARD', 'HIGH_RISK')),
  territory_code VARCHAR(16) NOT NULL,
  effective_date DATE NOT NULL,
  expiration_date DATE NOT NULL,
  rule_version VARCHAR(24) NOT NULL,
  calculated_annual_premium NUMERIC(14,2) NOT NULL CHECK (calculated_annual_premium > 0),
  rating_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(32) NOT NULL DEFAULT 'QUOTED' CHECK (status IN (
    'DRAFT', 'QUOTED', 'REFERRED_UNDERWRITING', 'APPROVED', 'DECLINED', 'BOUND', 'EXPIRED'
  )),
  underwriting_notes TEXT,
  insured_asset_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (expiration_date > effective_date)
);
CREATE INDEX IF NOT EXISTS idx_quotes_policyholder ON quotes(policyholder_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(status);

CREATE TABLE IF NOT EXISTS policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_number VARCHAR(40) NOT NULL UNIQUE,
  quote_id UUID UNIQUE REFERENCES quotes(id),
  product_id UUID NOT NULL REFERENCES products(id),
  policyholder_id UUID NOT NULL REFERENCES users(id),
  agent_id UUID REFERENCES users(id),
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED', 'CANCELLED', 'RENEWED')),
  effective_date DATE NOT NULL,
  expiration_date DATE NOT NULL,
  coverage_limit NUMERIC(14,2) NOT NULL CHECK (coverage_limit > 0),
  deductible NUMERIC(14,2) NOT NULL CHECK (deductible >= 0),
  annual_premium NUMERIC(14,2) NOT NULL CHECK (annual_premium > 0),
  waiting_period_days INT NOT NULL DEFAULT 0,
  exclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  rule_version VARCHAR(24) NOT NULL,
  insured_asset_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (expiration_date > effective_date)
);
CREATE INDEX IF NOT EXISTS idx_policies_policyholder ON policies(policyholder_id, status);
CREATE INDEX IF NOT EXISTS idx_policies_dates ON policies(effective_date, expiration_date);

CREATE TABLE IF NOT EXISTS insured_parties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id UUID NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  full_name VARCHAR(160) NOT NULL,
  relationship VARCHAR(64) NOT NULL,
  date_of_birth DATE,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_insured_parties_policy ON insured_parties(policy_id);

CREATE TABLE IF NOT EXISTS policy_endorsements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  endorsement_number VARCHAR(40) NOT NULL UNIQUE,
  policy_id UUID NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  endorsement_type VARCHAR(32) NOT NULL CHECK (endorsement_type IN (
    'COVERAGE_CHANGE', 'DEDUCTIBLE_CHANGE', 'ADD_INSURED', 'ASSET_UPDATE'
  )),
  effective_date DATE NOT NULL,
  requested_changes JSONB NOT NULL,
  prorated_premium_delta NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  status VARCHAR(24) NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'APPLIED')),
  rationale TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_endorsements_policy ON policy_endorsements(policy_id);

CREATE TABLE IF NOT EXISTS policy_renewals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  original_policy_id UUID NOT NULL REFERENCES policies(id),
  renewed_policy_id UUID REFERENCES policies(id),
  initiated_by UUID NOT NULL REFERENCES users(id),
  proposed_effective_date DATE NOT NULL,
  proposed_expiration_date DATE NOT NULL,
  proposed_annual_premium NUMERIC(14,2) NOT NULL CHECK (proposed_annual_premium > 0),
  rule_version VARCHAR(24) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'OFFERED' CHECK (status IN ('OFFERED', 'ACCEPTED', 'DECLINED', 'EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (proposed_expiration_date > proposed_effective_date)
);

CREATE TABLE IF NOT EXISTS claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_number VARCHAR(40) NOT NULL UNIQUE,
  policy_id UUID NOT NULL REFERENCES policies(id),
  policyholder_id UUID NOT NULL REFERENCES users(id),
  assigned_officer_id UUID REFERENCES users(id),
  status VARCHAR(32) NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN (
    'DRAFT', 'SUBMITTED', 'INCOMPLETE', 'UNDER_REVIEW',
    'APPROVED', 'REJECTED', 'APPEALED', 'APPEAL_APPROVED', 'APPEAL_REJECTED',
    'SETTLED', 'CLOSED'
  )),
  incident_date DATE NOT NULL,
  incident_category VARCHAR(64) NOT NULL,
  incident_location VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  claimed_amount NUMERIC(14,2) NOT NULL CHECK (claimed_amount > 0),
  deductible_applied NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (deductible_applied >= 0),
  approved_amount NUMERIC(14,2) CHECK (approved_amount IS NULL OR approved_amount >= 0),
  completeness_passed BOOLEAN NOT NULL DEFAULT FALSE,
  missing_requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
  eligibility_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  dedup_fingerprint VARCHAR(128) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_claims_policy ON claims(policy_id, status);
CREATE INDEX IF NOT EXISTS idx_claims_policyholder ON claims(policyholder_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_claims_status_assigned ON claims(status, assigned_officer_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_claims_active_dedup
  ON claims(dedup_fingerprint)
  WHERE status NOT IN ('REJECTED', 'APPEAL_REJECTED', 'CLOSED');

CREATE TABLE IF NOT EXISTS claim_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES users(id),
  document_type VARCHAR(48) NOT NULL CHECK (document_type IN (
    'INCIDENT_REPORT', 'POLICE_REPORT', 'REPAIR_ESTIMATE', 'MEDICAL_BILL',
    'PHOTO_EVIDENCE', 'FORENSIC_LOG', 'ID_VERIFICATION', 'OTHER'
  )),
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 15728640),
  sha256_checksum CHAR(64) NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  scan_status VARCHAR(24) NOT NULL DEFAULT 'CLEAN' CHECK (scan_status IN ('PENDING', 'CLEAN', 'QUARANTINED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_claim_documents_claim ON claim_documents(claim_id);

CREATE TABLE IF NOT EXISTS claim_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  assessor_id UUID NOT NULL REFERENCES users(id),
  decision VARCHAR(32) NOT NULL CHECK (decision IN ('REQUEST_EVIDENCE', 'APPROVE', 'REJECT', 'ESCALATE')),
  recommended_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (recommended_amount >= 0),
  rationale TEXT NOT NULL,
  rule_checks JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_claim_assessments_claim ON claim_assessments(claim_id, created_at DESC);

CREATE TABLE IF NOT EXISTS claim_appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewer_id UUID REFERENCES users(id),
  decision_rationale TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_claim_appeals_claim ON claim_appeals(claim_id);

CREATE TABLE IF NOT EXISTS settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_number VARCHAR(40) NOT NULL UNIQUE,
  claim_id UUID NOT NULL REFERENCES claims(id),
  finance_officer_id UUID NOT NULL REFERENCES users(id),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING' CHECK (status IN (
    'PENDING', 'PROCESSING', 'SETTLED', 'FAILED', 'REVERSED'
  )),
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  payment_method VARCHAR(32) NOT NULL DEFAULT 'ACH_SANDBOX',
  provider_reference VARCHAR(128),
  failure_reason TEXT,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_settlement_one_active_per_claim
  ON settlements(claim_id)
  WHERE status IN ('PENDING', 'PROCESSING', 'SETTLED');

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  endpoint VARCHAR(160) NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  status_code INT NOT NULL,
  response_body JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, endpoint, idempotency_key)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider VARCHAR(48) NOT NULL,
  event_id VARCHAR(128) NOT NULL UNIQUE,
  event_type VARCHAR(64) NOT NULL,
  signature_valid BOOLEAN NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel VARCHAR(16) NOT NULL CHECK (channel IN ('EMAIL', 'SMS')),
  recipient VARCHAR(255) NOT NULL,
  template VARCHAR(64) NOT NULL,
  subject VARCHAR(255),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(24) NOT NULL DEFAULT 'SENT',
  correlation_id VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS failed_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_name VARCHAR(64) NOT NULL,
  job_id VARCHAR(128) NOT NULL,
  job_name VARCHAR(64) NOT NULL,
  payload JSONB NOT NULL,
  error_message TEXT NOT NULL,
  attempts_made INT NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'DEAD_LETTER' CHECK (status IN ('DEAD_LETTER', 'REPLAYED', 'RESOLVED')),
  replayed_by UUID REFERENCES users(id),
  replayed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  correlation_id VARCHAR(64) NOT NULL,
  actor_id UUID REFERENCES users(id),
  actor_role VARCHAR(32) NOT NULL,
  action VARCHAR(64) NOT NULL,
  entity_type VARCHAR(48) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  before_state JSONB,
  after_state JSONB,
  ip_address VARCHAR(64),
  user_agent VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action, created_at DESC);
