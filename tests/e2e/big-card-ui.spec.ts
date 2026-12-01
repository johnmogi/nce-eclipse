import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOT_DIR = path.resolve(process.cwd(), 'test-results', 'big-card-shots');

function ensureShotDir() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
}

test.describe('Phase 1 Big-Card Tabletop UI, Ornate Backs, Zoom Modal & 92-Card Master Gallery', () => {
  test.beforeAll(() => {
    ensureShotDir();
  });

  test('renders large Tarot cards & ornate backs on tabletop, supports target selection, skin toggle, and high-res zoom', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto('/');

    // Default mode on feature branch is Selectable Target Reading with illustrated big cards
    await expect(page.getByTestId('card-skin-toggle-btn')).toContainText('Sun & Moon Art');

    // Verify Board cards & Hand cards render at true big Tarot proportions
    const firstBoardBack = page.locator('[data-testid="board-slot-event"] .card-back-frame').first();
    await expect(firstBoardBack).toBeVisible();
    const boardBox = await firstBoardBack.boundingBox();
    expect(boardBox).not.toBeNull();
    expect(boardBox!.width).toBeGreaterThanOrEqual(130);
    expect(boardBox!.height).toBeGreaterThanOrEqual(210);

    const firstHandCard = page.locator('.hand-cards-tarot .tarot-card').first();
    await expect(firstHandCard).toBeVisible();
    const handBox = await firstHandCard.boundingBox();
    expect(handBox).not.toBeNull();
    expect(handBox!.width).toBeGreaterThanOrEqual(135);
    expect(handBox!.height).toBeGreaterThanOrEqual(220);

    // Screenshot 1: Tabletop with Big Tarot Cards + Ornate Card Backs + Selectable Left/Center
    await page.screenshot({
      path: path.join(SHOT_DIR, '01-tabletop-big-cards-target-pick.png'),
      fullPage: true
    });

    // Click Left slot directly on the Board to pick reading target -> Bot advises immediately!
    await page.getByTestId('board-slot-event').click();
    await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });

    // Open high-res Card Zoom Lightbox via 🔍 on a Hand card
    const zoomBtn = page.locator('.hand-cards-tarot .tarot-zoom-btn').first();
    await zoomBtn.click();
    const zoomModal = page.getByTestId('card-zoom-modal');
    await expect(zoomModal).toBeVisible();
    await page.screenshot({
      path: path.join(SHOT_DIR, '02-card-zoom-lightbox.png'),
      fullPage: true
    });
    await page.keyboard.press('Escape');
    await expect(zoomModal).toHaveCount(0);

    // Toggle Card Skin between Illustrated and Classic Minimal without losing match state
    await page.getByTestId('card-skin-toggle-btn').click();
    await expect(page.getByTestId('card-skin-toggle-btn')).toContainText('Classic Minimal');
    await expect(page.locator('.hand-cards-tarot .tarot-art-img')).toHaveCount(0);
    await page.getByTestId('card-skin-toggle-btn').click();
    await expect(page.getByTestId('card-skin-toggle-btn')).toContainText('Sun & Moon Art');
  });

  test('displays all 4 Card Backs and full 92-Card Master Gallery with working filters & zoom', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto('/');

    // Open 92-Card Master Gallery directly from top bar
    await page.getByTestId('open-deck-gallery-btn').click();

    await expect(page.getByTestId('card-backs-showcase')).toBeVisible();
    await expect(page.locator('[data-testid="card-backs-showcase"] .card-back-frame')).toHaveCount(4);
    await expect(page.locator('[data-testid="nexus92-gallery-grid"] .tarot-card')).toHaveCount(92);

    // Filter to the 20 illustrated Sun & Moon Majors
    await page.getByRole('button', { name: '20 Sun & Moon Majors' }).click();
    await expect(page.locator('[data-testid="nexus92-gallery-grid"] .tarot-card')).toHaveCount(20);
    await expect(page.locator('[data-testid="nexus92-gallery-grid"] .tarot-art-img')).toHaveCount(20);

    // Screenshot 3: 92-Card Master Gallery (Card Backs + 20 Illustrated Majors)
    await page.screenshot({
      path: path.join(SHOT_DIR, '03-master-gallery-backs-and-majors.png'),
      fullPage: true
    });

    // Click first Major (The Spark / Sun Major 00) to open high-res Zoom Modal
    await page.locator('[data-testid="nexus92-gallery-grid"] .tarot-card').first().click();
    const zoomModal = page.getByTestId('card-zoom-modal');
    await expect(zoomModal).toBeVisible();
    await expect(zoomModal).toContainText('Major Arcana');
    await expect(zoomModal.locator('img.card-zoom-img')).toBeVisible();
    await page.screenshot({
      path: path.join(SHOT_DIR, '04-major-zoom-highres.png'),
      fullPage: true
    });
    await page.keyboard.press('Escape');
    await expect(zoomModal).toHaveCount(0);

    // Switch to Live Match Tracker tab
    await page.getByTestId('deck-tab-tracker').click();
    await expect(page.locator('.deck-matrix')).toBeVisible();
  });
});
