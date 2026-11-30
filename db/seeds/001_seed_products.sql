INSERT INTO products (
  id, code, name, line_of_business, description,
  base_annual_rate, min_coverage_limit, max_coverage_limit,
  min_deductible, waiting_period_days, exclusions, required_claim_docs, active_rule_version
) VALUES
(
  '11111111-1111-4111-8111-111111111101',
  'AUTO-COMP-2026',
  'Apex Auto Comprehensive',
  'AUTO',
  'Full collision, comprehensive, glass, and third-party liability protection for personal vehicles.',
  1120.00, 25000.00, 500000.00, 250.00, 0,
  '["INTENTIONAL_DAMAGE", "RACING", "UNLICENSED_DRIVER", "WEAR_AND_TEAR"]'::jsonb,
  '["INCIDENT_REPORT", "PHOTO_EVIDENCE", "REPAIR_ESTIMATE"]'::jsonb,
  'v2.1.0'
),
(
  '11111111-1111-4111-8111-111111111102',
  'HOME-ELITE-2026',
  'Harbor Homeowners Elite',
  'PROPERTY',
  'Dwelling, personal property, windstorm, fire, and temporary living expense coverage.',
  1480.00, 100000.00, 2500000.00, 500.00, 15,
  '["EARTHQUAKE", "FLOOD_ZONE_A", "INTENTIONAL_DAMAGE", "NEGLECT"]'::jsonb,
  '["INCIDENT_REPORT", "PHOTO_EVIDENCE", "REPAIR_ESTIMATE"]'::jsonb,
  'v2.1.0'
),
(
  '11111111-1111-4111-8111-111111111103',
  'CYBER-SMB-2026',
  'Bastion Commercial Cyber',
  'CYBER',
  'Breach forensics, business interruption, regulatory defense, and ransomware containment for SMBs.',
  2650.00, 100000.00, 5000000.00, 2500.00, 30,
  '["UNPATCHED_KNOWN_CVE", "INSIDER_FRAUD", "NATION_STATE_WAR"]'::jsonb,
  '["INCIDENT_REPORT", "FORENSIC_LOG"]'::jsonb,
  'v2.1.0'
),
(
  '11111111-1111-4111-8111-111111111104',
  'HEALTH-SHIELD-2026',
  'Meridian Term Health Shield',
  'HEALTH',
  'Major inpatient hospitalization, surgical procedures, and emergency diagnostics coverage.',
  1890.00, 50000.00, 1000000.00, 500.00, 30,
  '["COSMETIC_ELECTIVE", "PRE_EXISTING_WAITING", "EXPERIMENTAL_DRUG"]'::jsonb,
  '["INCIDENT_REPORT", "MEDICAL_BILL"]'::jsonb,
  'v2.1.0'
)
ON CONFLICT (code) DO NOTHING;
