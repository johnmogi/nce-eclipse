import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOT_DIR = path.resolve(process.cwd(), 'test-results', 'big-card-shots');

function ensureShotDir() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
}

test.describe('Sun & Moon Low-Poly 92-Card Tabletop UI, Painted Backs, Rescaffold & Master Gallery', () => {
  test.beforeAll(() => {
    ensureShotDir();
  });

  test('loads 92-Card Sun & Moon Nexus by default with painted low-poly backs, above-the-fold layout, target pick & zoom', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto('/');

    // Default mode is 92-Card Sun & Moon Nexus with Sunlight (P1) vs Moonlight (P2)
    await expect(page.getByTestId('card-skin-toggle-btn')).toContainText('Sun & Moon Art');
    await expect(page.getByTestId('player-card-p1')).toContainText('Sunlight');
    await expect(page.getByTestId('player-card-p2')).toContainText('Moonlight');

    // Verify painted low-poly Card Back images render cleanly on the Board
    const firstBoardBack = page.locator('[data-testid="board-slot-event"] .card-back-frame').first();
    await expect(firstBoardBack).toBeVisible();
    const backImg = firstBoardBack.locator('img.card-back-img');
    await expect(backImg).toBeVisible();
    const loadedWidth = await backImg.evaluate((el: HTMLImageElement) => el.naturalWidth);
    expect(loadedWidth).toBeGreaterThan(200);

    // Verify large Tarot card dimensions preserved
    const boardBox = await firstBoardBack.boundingBox();
    expect(boardBox).not.toBeNull();
    expect(boardBox!.width).toBeGreaterThanOrEqual(130);
    expect(boardBox!.height).toBeGreaterThanOrEqual(210);

    const firstHandCard = page.locator('.hand-cards-tarot .tarot-card').first();
    await expect(firstHandCard).toBeVisible();
    const handBox = await firstHandCard.boundingBox();
    expect(handBox).not.toBeNull();
    expect(handBox!.width).toBeGreaterThanOrEqual(130);
    expect(handBox!.height).toBeGreaterThanOrEqual(210);

    // Screenshot 1: Compact above-the-fold 92-Card Sun & Moon Tabletop (1440x920)
    await page.screenshot({
      path: path.join(SHOT_DIR, '01-tabletop-sun-moon-92-lowpoly.png'),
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
      path: path.join(SHOT_DIR, '02-card-zoom-lightbox-lowpoly.png'),
      fullPage: true
    });
    await page.keyboard.press('Escape');
    await expect(zoomModal).toHaveCount(0);

    // Toggle Card Skin between Illustrated and Classic Minimal cleanly
    await page.getByTestId('card-skin-toggle-btn').click();
    await expect(page.getByTestId('card-skin-toggle-btn')).toContainText('Classic Minimal');
    await expect(page.locator('.hand-cards-tarot .tarot-art-img')).toHaveCount(0);
    await page.getByTestId('card-skin-toggle-btn').click();
    await expect(page.getByTestId('card-skin-toggle-btn')).toContainText('Sun & Moon Art');
  });

  test('displays all 4 painted low-poly Card Backs, 92-Card Master Gallery & 8-Suit Live Match Tracker', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto('/');

    await page.getByTestId('open-deck-gallery-btn').click();

    await expect(page.getByTestId('card-backs-showcase')).toBeVisible();
    await expect(page.locator('[data-testid="card-backs-showcase"] img.card-back-img')).toHaveCount(4);
    await expect(page.locator('[data-testid="nexus92-gallery-grid"] .tarot-card')).toHaveCount(92);

    // Verify 36 Sunlight Minors + 10 Sun Majors = 46 Sunlight cards ALL illustrated (46/46!)
    await page.getByRole('button', { name: '☀ Sunlight (46)' }).click();
    await expect(page.locator('[data-testid="nexus92-gallery-grid"] .tarot-art-img')).toHaveCount(46);

    // Filter to the 20 illustrated Sun & Moon Majors
    await page.getByRole('button', { name: '20 Sun & Moon Majors' }).click();
    await expect(page.locator('[data-testid="nexus92-gallery-grid"] .tarot-art-img')).toHaveCount(20);

    await page.screenshot({
      path: path.join(SHOT_DIR, '03-master-gallery-lowpoly-backs-and-majors.png'),
      fullPage: true
    });

    // Click first Major (THE SUN) -> high-res Zoom Modal
    await page.locator('[data-testid="nexus92-gallery-grid"] .tarot-card').first().click();
    const zoomModal = page.getByTestId('card-zoom-modal');
    await expect(zoomModal).toBeVisible();
    await expect(zoomModal).toContainText('THE SUN');
    await page.screenshot({
      path: path.join(SHOT_DIR, '04-major-zoom-lowpoly-sun.png'),
      fullPage: true
    });
    await page.keyboard.press('Escape');
    await expect(zoomModal).toHaveCount(0);

    // Switch to Live Match Tracker (92) and verify Roses, Vines, Vessels, Crystals appear!
    await page.getByTestId('deck-tab-tracker').click();
    await expect(page.locator('.deck-matrix')).toContainText('Roses');
    await expect(page.locator('.deck-matrix')).toContainText('Vines');
    await expect(page.locator('.deck-matrix')).toContainText('Vessels');
    await expect(page.locator('.deck-matrix')).toContainText('Crystals');
  });
});
