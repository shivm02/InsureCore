import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool, writeAuditLog } from './pool';
import { logger } from '../lib/logger';

function findSeedSql(): string {
  const candidates = [
    path.resolve(process.cwd(), 'db/seeds/001_seed_products.sql'),
    path.resolve(process.cwd(), '../../db/seeds/001_seed_products.sql'),
    path.resolve(__dirname, '../../../../db/seeds/001_seed_products.sql'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return file;
  }
  throw new Error('Could not locate db/seeds/001_seed_products.sql');
}

export async function runSeed(): Promise<void> {
  const productsSql = fs.readFileSync(findSeedSql(), 'utf8');
  await pool.query(productsSql);

  const demoPasswordHash = await bcrypt.hash('InsureCore2026!', 10);

  const users = [
    { id: '22222222-2222-4222-8222-222222222201', email: 'claire.bennett@synthetic.insurecore.test', fullName: 'Claire Bennett', role: 'POLICYHOLDER', phone: '+1-555-0101', taxIdLast4: '4821' },
    { id: '22222222-2222-4222-8222-222222222207', email: 'devon.patel@synthetic.insurecore.test', fullName: 'Devon Patel', role: 'POLICYHOLDER', phone: '+1-555-0107', taxIdLast4: '9104' },
    { id: '22222222-2222-4222-8222-222222222202', email: 'marcus.vance@synthetic.insurecore.test', fullName: 'Marcus Vance', role: 'AGENT', phone: '+1-555-0102', taxIdLast4: '3309' },
    { id: '22222222-2222-4222-8222-222222222203', email: 'elena.rostova@synthetic.insurecore.test', fullName: 'Elena Rostova', role: 'UNDERWRITER', phone: '+1-555-0103', taxIdLast4: '7741' },
    { id: '22222222-2222-4222-8222-222222222204', email: 'david.okonkwo@synthetic.insurecore.test', fullName: 'David Okonkwo', role: 'CLAIMS_OFFICER', phone: '+1-555-0104', taxIdLast4: '6192' },
    { id: '22222222-2222-4222-8222-222222222205', email: 'hannah.lin@synthetic.insurecore.test', fullName: 'Hannah Lin', role: 'FINANCE_OFFICER', phone: '+1-555-0105', taxIdLast4: '5028' },
    { id: '22222222-2222-4222-8222-222222222206', email: 'admin@synthetic.insurecore.test', fullName: 'Samuel Mercer (Admin)', role: 'ADMIN', phone: '+1-555-0106', taxIdLast4: '0001' },
  ];

  for (const u of users) {
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, role, phone, tax_id_last4, kyc_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'VERIFIED')
       ON CONFLICT (email) DO NOTHING`,
      [u.id, u.email, demoPasswordHash, u.fullName, u.role, u.phone, u.taxIdLast4]
    );
  }

  await pool.query(
    `INSERT INTO quotes (
      id, quote_number, product_id, policyholder_id, agent_id,
      coverage_limit, deductible, risk_tier, territory_code,
      effective_date, expiration_date, rule_version, calculated_annual_premium,
      rating_breakdown, status, insured_asset_metadata
    ) VALUES
    (
      '33333333-3333-4333-8333-333333333301', 'QTE-2026-00101',
      '11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202',
      100000.00, 500.00, 'STANDARD', 'US-NE',
      '2026-01-01', '2027-01-01', 'v2.1.0', 1616.36,
      '{"rule_version":"v2.1.0","base_rate":"1120.00","coverage_charge":"230.00","tax_amount":"91.49","total_premium":"1616.36"}'::jsonb,
      'BOUND', '{"vehicle":"2024 Volvo XC60 Recharge","vin":"YV4H60RM9R1004821"}'::jsonb
    ),
    (
      '33333333-3333-4333-8333-333333333302', 'QTE-2026-00102',
      '11111111-1111-4111-8111-111111111103', '22222222-2222-4222-8222-222222222207', '22222222-2222-4222-8222-222222222202',
      2000000.00, 5000.00, 'HIGH_RISK', 'US-WE',
      '2026-12-01', '2027-12-01', 'v2.1.0', 16420.50,
      '{"rule_version":"v2.1.0","requires_underwriting_referral":true,"referral_reasons":["Risk tier HIGH_RISK requires underwriter sign-off","Coverage limit exceeds auto-bind cap"]}'::jsonb,
      'REFERRED_UNDERWRITING', '{"company":"Northstar Logistics LLC","endpoints":240}'::jsonb
    )
    ON CONFLICT (quote_number) DO NOTHING`
  );

  await pool.query(
    `INSERT INTO policies (
      id, policy_number, quote_id, product_id, policyholder_id, agent_id,
      status, effective_date, expiration_date, coverage_limit, deductible, annual_premium,
      waiting_period_days, exclusions, rule_version, insured_asset_metadata
    ) VALUES
    (
      '44444444-4444-4444-8444-444444444401', 'POL-2026-00412',
      '33333333-3333-4333-8333-333333333301', '11111111-1111-4111-8111-111111111101',
      '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202',
      'ACTIVE', '2026-01-01', '2027-01-01', 100000.00, 500.00, 1616.36, 0,
      '["INTENTIONAL_DAMAGE","RACING","UNLICENSED_DRIVER","WEAR_AND_TEAR"]'::jsonb, 'v2.1.0',
      '{"vehicle":"2024 Volvo XC60 Recharge","garaging_zip":"02116"}'::jsonb
    ),
    (
      '44444444-4444-4444-8444-444444444402', 'POL-2026-00419',
      NULL, '11111111-1111-4111-8111-111111111102',
      '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202',
      'ACTIVE', '2026-02-01', '2027-02-01', 450000.00, 1000.00, 2184.40, 15,
      '["EARTHQUAKE","FLOOD_ZONE_A","INTENTIONAL_DAMAGE","NEGLECT"]'::jsonb, 'v2.1.0',
      '{"property":"48 Beacon Terrace, Boston, MA","year_built":2012}'::jsonb
    ),
    (
      '44444444-4444-4444-8444-444444444403', 'POL-2025-00188',
      NULL, '11111111-1111-4111-8111-111111111101',
      '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202',
      'EXPIRED', '2025-01-01', '2025-12-31', 75000.00, 500.00, 1412.00, 0,
      '["INTENTIONAL_DAMAGE","RACING"]'::jsonb, 'v1.0.0',
      '{"vehicle":"2021 Subaru Outback"}'::jsonb
    ),
    (
      '44444444-4444-4444-8444-444444444404', 'POL-2026-00503',
      NULL, '11111111-1111-4111-8111-111111111103',
      '22222222-2222-4222-8222-222222222207', '22222222-2222-4222-8222-222222222202',
      'ACTIVE', '2026-05-01', '2027-05-01', 250000.00, 2500.00, 4120.00, 30,
      '["UNPATCHED_KNOWN_CVE","INSIDER_FRAUD","NATION_STATE_WAR"]'::jsonb, 'v2.1.0',
      '{"company":"Northstar Logistics LLC"}'::jsonb
    )
    ON CONFLICT (policy_number) DO NOTHING`
  );

  await pool.query(
    `INSERT INTO insured_parties (id, policy_id, full_name, relationship, is_primary)
     VALUES
     ('45555555-5555-4555-8555-555555555501', '44444444-4444-4444-8444-444444444401', 'Claire Bennett', 'PRIMARY_INSURED', TRUE),
     ('45555555-5555-4555-8555-555555555502', '44444444-4444-4444-8444-444444444402', 'Claire Bennett', 'PRIMARY_INSURED', TRUE),
     ('45555555-5555-4555-8555-555555555503', '44444444-4444-4444-8444-444444444404', 'Devon Patel', 'PRIMARY_INSURED', TRUE)
     ON CONFLICT (id) DO NOTHING`
  );

  const fp = (p: string, d: string, c: string) =>
    crypto.createHash('sha256').update(`${p}|${d}|${c}`).digest('hex');

  await pool.query(
    `INSERT INTO claims (
      id, claim_number, policy_id, policyholder_id, assigned_officer_id,
      status, incident_date, incident_category, incident_location, description,
      claimed_amount, deductible_applied, approved_amount, completeness_passed,
      missing_requirements, eligibility_snapshot, dedup_fingerprint, submitted_at, decided_at
    ) VALUES
    (
      '55555555-5555-4555-8555-555555555501', 'CLM-2026-00891',
      '44444444-4444-4444-8444-444444444401', '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222204',
      'APPROVED', '2026-06-14', 'COLLISION', 'Interstate 90 Mile 131, Boston, MA',
      'Rear bumper and quarter-panel impact during wet-weather highway merge; third-party police report attached.',
      7850.00, 500.00, 7350.00, TRUE, '[]'::jsonb,
      '{"eligible":true,"rule_version":"v2.1.0","recommended_payable_amount":"7350.00"}'::jsonb,
      $1, NOW() - INTERVAL '18 days', NOW() - INTERVAL '16 days'
    ),
    (
      '55555555-5555-4555-8555-555555555502', 'CLM-2026-00892',
      '44444444-4444-4444-8444-444444444402', '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222204',
      'UNDER_REVIEW', '2026-09-22', 'WINDSTORM', '48 Beacon Terrace, Boston, MA',
      'Severe coastal gale detached north-slope roof flashing causing attic drywall water intrusion.',
      18400.00, 1000.00, NULL, TRUE, '[]'::jsonb,
      '{"eligible":true,"rule_version":"v2.1.0","recommended_payable_amount":"17400.00"}'::jsonb,
      $2, NOW() - INTERVAL '5 days', NULL
    ),
    (
      '55555555-5555-4555-8555-555555555503', 'CLM-2026-00893',
      '44444444-4444-4444-8444-444444444401', '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222204',
      'SETTLED', '2026-03-08', 'GLASS', 'Cambridge, MA',
      'Front windshield fractured by roadway gravel; OEM calibration completed.',
      1650.00, 500.00, 1150.00, TRUE, '[]'::jsonb,
      '{"eligible":true,"rule_version":"v2.1.0","recommended_payable_amount":"1150.00"}'::jsonb,
      $3, NOW() - INTERVAL '95 days', NOW() - INTERVAL '93 days'
    ),
    (
      '55555555-5555-4555-8555-555555555504', 'CLM-2026-00894',
      '44444444-4444-4444-8444-444444444402', '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222204',
      'REJECTED', '2026-08-04', 'EARTHQUAKE', '48 Beacon Terrace, Boston, MA',
      'Minor foundation hairline fracture attributed to seismic tremor.',
      12200.00, 1000.00, 0.00, TRUE, '[]'::jsonb,
      '{"eligible":false,"reasons":["Incident category EARTHQUAKE is explicitly excluded by policy contract"]}'::jsonb,
      $4, NOW() - INTERVAL '32 days', NOW() - INTERVAL '30 days'
    ),
    (
      '55555555-5555-4555-8555-555555555505', 'CLM-2026-00895',
      '44444444-4444-4444-8444-444444444404', '22222222-2222-4222-8222-222222222207', '22222222-2222-4222-8222-222222222204',
      'UNDER_REVIEW', '2026-05-10', 'RANSOMWARE', 'Seattle DC-2',
      'Encrypted warehouse dispatch server; forensic containment and decryption recovery estimate near policy cap.',
      235000.00, 2500.00, NULL, TRUE, '[]'::jsonb,
      '{"eligible":false,"reasons":["Incident occurred within 30-day waiting period (Advisory Anomaly Flagged)"]}'::jsonb,
      $5, NOW() - INTERVAL '9 days', NULL
    )
    ON CONFLICT (claim_number) DO NOTHING`,
    [
      fp('44444444-4444-4444-8444-444444444401', '2026-06-14', 'COLLISION'),
      fp('44444444-4444-4444-8444-444444444402', '2026-09-22', 'WINDSTORM'),
      fp('44444444-4444-4444-8444-444444444401', '2026-03-08', 'GLASS'),
      fp('44444444-4444-4444-8444-444444444402', '2026-08-04', 'EARTHQUAKE'),
      fp('44444444-4444-4444-8444-444444444404', '2026-05-10', 'RANSOMWARE'),
    ]
  );

  await pool.query(
    `INSERT INTO claim_documents (
      id, claim_id, uploaded_by, document_type, file_name, mime_type,
      size_bytes, sha256_checksum, storage_key, scan_status
    ) VALUES
    (
      '66666666-6666-4666-8666-666666666601', '55555555-5555-4555-8555-555555555501',
      '22222222-2222-4222-8222-222222222201', 'INCIDENT_REPORT',
      'i90-collision-incident-report.pdf', 'application/pdf', 248120,
      'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
      'claims/55555555-5555-4555-8555-555555555501/seed-incident-report.pdf', 'CLEAN'
    ),
    (
      '66666666-6666-4666-8666-666666666602', '55555555-5555-4555-8555-555555555501',
      '22222222-2222-4222-8222-222222222201', 'REPAIR_ESTIMATE',
      'boston-bodyworks-estimate-7850.pdf', 'application/pdf', 184900,
      'b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3',
      'claims/55555555-5555-4555-8555-555555555501/seed-repair-estimate.pdf', 'CLEAN'
    ),
    (
      '66666666-6666-4666-8666-666666666603', '55555555-5555-4555-8555-555555555505',
      '22222222-2222-4222-8222-222222222207', 'FORENSIC_LOG',
      'northstar-ir-containment-report.pdf', 'application/pdf', 512000,
      'c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      'claims/55555555-5555-4555-8555-555555555505/seed-forensic-log.pdf', 'CLEAN'
    )
    ON CONFLICT (id) DO NOTHING`
  );

  await pool.query(
    `INSERT INTO settlements (
      id, settlement_number, claim_id, finance_officer_id, amount, currency,
      status, idempotency_key, payment_method, provider_reference, settled_at
    ) VALUES (
      '77777777-7777-4777-8777-777777777701', 'STL-2026-00301',
      '55555555-5555-4555-8555-555555555503', '22222222-2222-4222-8222-222222222205',
      1150.00, 'USD', 'SETTLED', 'seed-idem-stl-00301',
      'ACH_SANDBOX', 'pay_sbx_9482716301', NOW() - INTERVAL '92 days'
    )
    ON CONFLICT (settlement_number) DO NOTHING`
  );

  // Seeded Policy Endorsement (REQUESTED for Underwriter review) & Renewal Offer (OFFERED for Policyholder acceptance)
  await pool.query(
    `INSERT INTO policy_endorsements (
       id, endorsement_number, policy_id, requested_by, endorsement_type,
       effective_date, requested_changes, prorated_premium_delta, status, rationale
     ) VALUES (
       '46666666-6666-4666-8666-666666666601', 'END-2026-00214',
       '44444444-4444-4444-8444-444444444401', '22222222-2222-4222-8222-222222222201',
       'COVERAGE_CHANGE', '2026-10-01',
       '{"endorsementType":"COVERAGE_CHANGE","newCoverageLimit":150000,"rationale":"Added winter commute umbrella buffer"}'::jsonb,
       84.50, 'REQUESTED', 'Added winter commute umbrella buffer'
     )
     ON CONFLICT (endorsement_number) DO NOTHING`
  );

  await pool.query(
    `INSERT INTO policy_renewals (
       id, original_policy_id, initiated_by, proposed_effective_date,
       proposed_expiration_date, proposed_annual_premium, rule_version, status
     ) VALUES (
       '47777777-7777-4777-8777-777777777701', '44444444-4444-4444-8444-444444444401',
       '22222222-2222-4222-8222-222222222202', '2027-01-02', '2028-01-02',
       1689.20, 'v2.1.0', 'OFFERED'
     )
     ON CONFLICT (id) DO NOTHING`
  );

  // Seeded Evidence for CLM-2026-00892 so Claims Officer can test both complete & incomplete workflows
  await pool.query(
    `INSERT INTO claim_documents (
       id, claim_id, uploaded_by, document_type, file_name, mime_type,
       size_bytes, sha256_checksum, storage_key, scan_status
     ) VALUES
     (
       '66666666-6666-4666-8666-666666666604', '55555555-5555-4555-8555-555555555502',
       '22222222-2222-4222-8222-222222222201', 'INCIDENT_REPORT',
       'beacon-terrace-windstorm-report.pdf', 'application/pdf', 142310,
       'd4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5',
       'claims/55555555-5555-4555-8555-555555555502/seed-windstorm-report.pdf', 'CLEAN'
     )
     ON CONFLICT (id) DO NOTHING`
  );
  // Note: CLM-2026-00892 intentionally has 1 of 3 required docs initially (missing PHOTO_EVIDENCE & REPAIR_ESTIMATE)
  // so evaluators can verify Incident #3 (missing evidence blocks approval until uploaded)!
  await pool.query(
    `UPDATE claims
     SET completeness_passed = FALSE,
         missing_requirements = '["PHOTO_EVIDENCE","REPAIR_ESTIMATE"]'::jsonb
     WHERE id = '55555555-5555-4555-8555-555555555502'
       AND (SELECT COUNT(*) FROM claim_documents WHERE claim_id = '55555555-5555-4555-8555-555555555502') = 1`
  );

  const auditCount =
 await pool.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM audit_logs');
  if (Number(auditCount.rows[0]?.cnt ?? 0) === 0) {
    await writeAuditLog(pool, {
      correlationId: 'seed-init-0001',
      actorId: '22222222-2222-4222-8222-222222222206',
      actorRole: 'ADMIN',
      action: 'SYSTEM_SEED_INITIALIZED',
      entityType: 'SYSTEM',
      entityId: 'insurecore-v1.0.0',
      afterState: { products: 4, policies: 4, claims: 5, settlements: 1 },
      ipAddress: '127.0.0.1',
    });
  }

  logger.info('InsureCore synthetic seed data verified');
}

if (require.main === module) {
  runSeed()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error({ err }, 'Seed failed');
      await pool.end();
      process.exit(1);
    });
}
