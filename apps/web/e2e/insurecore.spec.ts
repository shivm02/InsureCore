import { test, expect } from '@playwright/test';

test.describe('InsureCore End-to-End Critical User Journeys', () => {
  test('Policyholder signs in, views active policies, and opens claims queue', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Access your workbench')).toBeVisible();
    await page.getByRole('button', { name: /Claire Bennett/i }).click();
    await expect(page.getByText('Active Coverage Exposure')).toBeVisible();
    await page.getByRole('button', { name: 'Policies & Endorsements' }).click();
    await expect(page.getByText('POL-2026-00412')).toBeVisible();
    await page.getByRole('button', { name: 'Claims & Evidence' }).click();
    await expect(page.getByText('CLM-2026-00891')).toBeVisible();
  });

  test('Finance Officer views settlement ledger', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Hannah Lin/i }).click();
    await page.getByRole('button', { name: 'Settlement Ledger' }).click();
    await expect(page.getByText('STL-2026-00301')).toBeVisible();
  });
});
