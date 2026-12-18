import { test, expect } from '@playwright/test';
import { setupAuthenticatedSession } from './fixtures';

// When the primary same-origin API errors, the app transparently fails over to
// VITE_FALLBACK_API_URL (fallback.test in Playwright).
test('fails over to the backup API when the primary returns 5xx', async ({ page }) => {
  let fallbackHit = false;
  page.on('request', (req) => {
    if (req.url().includes('fallback.test/api/make-server-dd877831')) fallbackHit = true;
  });

  await setupAuthenticatedSession(page, { primaryFails: true });

  await expect(page.getByRole('heading', { name: 'Marketplace' })).toBeVisible();
  await expect(page.locator('.listing-card:has-text("Heirloom Tomatoes")')).toBeVisible();
  expect(fallbackHit).toBe(true);
});

test('fails over to the backup API when the primary API route returns 404', async ({ page }) => {
  let fallbackHit = false;
  page.on('request', (req) => {
    if (req.url().includes('fallback.test/api/make-server-dd877831')) fallbackHit = true;
  });

  await setupAuthenticatedSession(page, { primaryStatus: 404 });

  await expect(page.getByRole('heading', { name: 'Marketplace' })).toBeVisible();
  await expect(page.locator('.listing-card:has-text("Heirloom Tomatoes")')).toBeVisible();
  expect(fallbackHit).toBe(true);
});

test('fails over to the backup API when the primary API returns the SPA shell', async ({ page }) => {
  let fallbackHit = false;
  page.on('request', (req) => {
    if (req.url().includes('fallback.test/api/make-server-dd877831')) fallbackHit = true;
  });

  await setupAuthenticatedSession(page, { primaryReturnsHtml: true });

  await expect(page.getByRole('heading', { name: 'Marketplace' })).toBeVisible();
  await expect(page.locator('.listing-card:has-text("Heirloom Tomatoes")')).toBeVisible();
  expect(fallbackHit).toBe(true);
});

test('falls back to Supabase Edge with the anon key when Vercel API bases fail', async ({ page }) => {
  const supabaseApiKeys: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('.supabase.co/functions/v1/make-server-dd877831')) {
      supabaseApiKeys.push(req.headers().apikey ?? '');
    }
  });

  await setupAuthenticatedSession(page, { primaryFails: true, fallbackFails: true });

  await expect(page.getByRole('heading', { name: 'Marketplace' })).toBeVisible();
  await expect(page.locator('.listing-card:has-text("Heirloom Tomatoes")')).toBeVisible();
  expect(supabaseApiKeys).toContain('test-supabase-anon-key');
});
