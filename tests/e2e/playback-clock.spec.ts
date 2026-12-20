import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    class BrowserFakeAudio extends EventTarget {
      src = '';
      preload = '';
      duration = 60;
      paused = true;
      seeking = false;
      position = 0;
      get currentTime() { return this.position; }
      set currentTime(value: number) {
        this.position = value;
        this.seeking = true;
      }
      async play() {
        this.paused = false;
        this.dispatchEvent(new Event('playing'));
      }
      pause() {
        this.paused = true;
        this.dispatchEvent(new Event('pause'));
      }
      load() {}
      removeAttribute(name: string) {
        if (name === 'src') this.src = '';
      }
      settle(time = this.position) {
        this.position = time;
        this.seeking = false;
        this.dispatchEvent(new Event('seeked'));
      }
    }
    Object.defineProperty(window, 'Audio', {
      configurable: true,
      value: BrowserFakeAudio,
    });
  });
  await page.goto('/tests/fixtures/playback-clock.html');
  await expect(page.locator('#state')).not.toHaveText('loading');
});

test('play and pause follow browser media events', async ({ page }) => {
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.locator('#state')).toContainText('"playing":true');
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.locator('#state')).toContainText('"playing":false');
});

test('forward and backward seeks update the shared clock', async ({ page }) => {
  await page.getByRole('button', { name: 'Seek forward' }).click();
  await expect(page.locator('#state')).toContainText('"time":35');
  await page.getByRole('button', { name: 'Settle latest seek' }).click();
  await page.getByRole('button', { name: 'Seek backward' }).click();
  await expect(page.locator('#state')).toContainText('"time":7');
  await page.getByRole('button', { name: 'Settle latest seek' }).click();
});

test('rapid seek ignores an older seek completion', async ({ page }) => {
  await page.getByRole('button', { name: 'Rapid seek' }).click();
  await page.evaluate(() => {
    const audio = (window as any).__audio;
    audio.position = 12;
    audio.seeking = false;
    audio.dispatchEvent(new Event('seeked'));
  });
  await expect(page.locator('#state')).toContainText('"time":48');
  await page.getByRole('button', { name: 'Settle latest seek' }).click();
});

test('scrubbing resumes only after the final seek settles', async ({ page }) => {
  await page.getByRole('button', { name: 'Scrub and resume' }).click();
  await expect(page.locator('#state')).toContainText('"time":29');
  await expect(page.locator('#state')).toContainText('"playing":false');
  await page.getByRole('button', { name: 'Settle latest seek' }).click();
  await expect(page.locator('#state')).toContainText('"playing":true');
});

test('application shell loads in Chromium', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('body')).not.toBeEmpty();
});
