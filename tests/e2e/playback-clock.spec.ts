import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/playback-clock.html');
  await expect(page.locator('#state')).not.toHaveText('loading');
});

test('play and pause use the decoded PCM buffer', async ({ page }) => {
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.locator('#state')).toContainText('"playing":true');
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.locator('#state')).toContainText('"playing":false');
});

test('forward and backward seeks create PCM sources at exact offsets', async ({ page }) => {
  await page.getByRole('button', { name: 'Play' }).click();
  await page.getByRole('button', { name: 'Seek forward' }).click();
  await expect(page.locator('#state')).toContainText('"time":35');
  await page.getByRole('button', { name: 'Seek backward' }).click();
  await expect(page.locator('#state')).toContainText('"time":7');
  const starts = await page.evaluate(() => (window as any).__starts);
  expect(starts).toEqual([0, 35, 7]);
});

test('rapid seeks leave the newest requested PCM offset active', async ({ page }) => {
  await page.getByRole('button', { name: 'Play' }).click();
  await page.getByRole('button', { name: 'Rapid seek' }).click();
  await expect(page.locator('#state')).toContainText('"time":48');
  const starts = await page.evaluate(() => (window as any).__starts);
  expect(starts).toEqual([0, 48]);
});

test('scrubbing resumes from the final PCM offset', async ({ page }) => {
  await page.getByRole('button', { name: 'Scrub and resume' }).click();
  await expect(page.locator('#state')).toContainText('"time":29');
  await expect(page.locator('#state')).toContainText('"playing":true');
  const starts = await page.evaluate(() => (window as any).__starts);
  expect(starts.at(-1)).toBe(29);
});

test('application shell loads in Chromium', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('body')).not.toBeEmpty();
});
