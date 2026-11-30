#!/usr/bin/env node
/**
 * Assessment 10: Automated Git Change Governance Validator
 * Verifies:
 * 1. Sequential SQL migration numbering (001_, 002_, ...)
 * 2. CODEOWNERS protects rating rules & migrations
 * 3. Rule registry declares explicit semver rule versions (vX.Y.Z) and uses zero float()
 * 4. .env is excluded by .gitignore
 */
import fs from 'node:fs';
import path from 'node:path';

const errors = [];
const root = process.cwd();

const migDir = path.join(root, 'db', 'migrations');
if (fs.existsSync(migDir)) {
  const files = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
  files.forEach((f, idx) => {
    const expectedPrefix = String(idx + 1).padStart(3, '0') + '_';
    if (!f.startsWith(expectedPrefix)) {
      errors.push(`Migration numbering violation: expected prefix ${expectedPrefix}, got ${f}`);
    }
  });
  if (files.length === 0) errors.push('No SQL migrations found in db/migrations');
} else {
  errors.push('Missing db/migrations directory');
}

const codeownersPath = path.join(root, '.github', 'CODEOWNERS');
if (fs.existsSync(codeownersPath)) {
  const content = fs.readFileSync(codeownersPath, 'utf8');
  if (!content.includes('/services/analytics/app/engine/rules/')) {
    errors.push('CODEOWNERS must protect /services/analytics/app/engine/rules/');
  }
  if (!content.includes('/db/migrations/')) {
    errors.push('CODEOWNERS must protect /db/migrations/');
  }
} else {
  errors.push('Missing .github/CODEOWNERS');
}

const rulesPath = path.join(root, 'services', 'analytics', 'app', 'engine', 'rules.py');
if (fs.existsSync(rulesPath)) {
  const rulesText = fs.readFileSync(rulesPath, 'utf8');
  if (!/v\d+\.\d+\.\d+/.test(rulesText)) {
    errors.push('rules.py must declare explicit semver rule versions (e.g., v2.1.0)');
  }
  if (/\bfloat\(/.test(rulesText)) {
    errors.push('rules.py must not use float() for financial rating rules; use Decimal');
  }
} else {
  errors.push('Missing services/analytics/app/engine/rules.py');
}

const gitignore = fs.existsSync(path.join(root, '.gitignore'))
  ? fs.readFileSync(path.join(root, '.gitignore'), 'utf8')
  : '';
if (!gitignore.split(/\r?\n/).includes('.env')) {
  errors.push('.gitignore must exclude .env');
}

if (errors.length > 0) {
  console.error('Governance checks FAILED:');
  errors.forEach((e) => console.error(' -', e));
  process.exit(1);
}
console.log('All InsureCore Git change governance checks PASSED.');
