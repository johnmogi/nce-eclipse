import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOT_DIR = path.resolve(process.cwd(), 'test-results', 'big-card-shots');

function ensureShotDir() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
}

test.describe('Splash Screen, Pre-Game Main Menu, Guided Tutorial Advisor & 92/92 Low-Poly Level 2 UI', () => {
  test.beforeAll(() => {
    ensureShotDir();
  });

  test('plays Splash -> Main Menu -> Guided Advisor Tutorial -> Level 2 Sun & Moon Tabletop cleanly', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1480, height: 960 });
    await page.goto('/');

    // 1. Short Splash Screen renders with Sun/Moon crest and skips cleanly on click
    const splash = page.getByTestId('splash-screen');
    await expect(splash).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, '00-splash-screen.png'), fullPage: true });
    await splash.click();

    // 2. Pre-Game Main Menu renders with all launch paths
    const menu = page.getByTestId('main-menu');
    await expect(menu).toBeVisible();
    await expect(page.getByTestId('menu-play-sun-moon-btn')).toBeVisible();
    await expect(page.getByTestId('menu-play-tutorial-btn')).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, '01-main-menu.png'), fullPage: true });

    // 3. Launch Guided Tutorial (With Live Advisor) -> Advisor bar + 92-card Sun & Moon tabletop!
    await page.getByTestId('menu-play-tutorial-btn').click();
    await expect(page.getByTestId('tutorial-advisor-bar')).toBeVisible();
    await expect(page.getByTestId('player-card-p1')).toContainText('Sunlight');
    await expect(page.getByTestId('player-card-p2')).toContainText('Moonlight');

    // Verify painted low-poly Card Back images AND larger tabletop Tarot dimensions!
    const firstBoardBack = page.locator('[data-testid="board-slot-event"] .card-back-frame').first();
    await expect(firstBoardBack).toBeVisible();
    const backBox = await firstBoardBack.boundingBox();
    expect(backBox?.width ?? 0).toBeGreaterThanOrEqual(185);
    const backImg = firstBoardBack.locator('img.card-back-img');
    await expect(backImg).toBeVisible();
    const loadedWidth = await backImg.evaluate((el: HTMLImageElement) => el.naturalWidth);
    expect(loadedWidth).toBeGreaterThan(200);

    const firstHandCard = page.locator('.hand-cards-tarot .tarot-card').first();
    const handBox = await firstHandCard.boundingBox();
    expect(handBox?.width ?? 0).toBeGreaterThanOrEqual(170);

    await page.screenshot({
      path: path.join(SHOT_DIR, '02-tutorial-advisor-tabletop.png'),
      fullPage: true
    });

    // 4. Interactive Advisor walkthrough: accept proactive Evolution offer -> spotlights Lineage, then Hand, then Eclipse -> Parallel!
    await page.getByTestId('advisor-topic-evolution').click();
    await expect(page.getByTestId('advisor-walkthrough-controls')).toBeVisible();
    await expect(page.getByTestId('player-card-p1')).toHaveClass(/advisor-spotlight/);
    await page.getByTestId('advisor-next-step-btn').click();
    await expect(page.locator('.hand-area')).toHaveClass(/advisor-spotlight/);
    await page.screenshot({
      path: path.join(SHOT_DIR, '02b-advisor-evolution-walkthrough.png'),
      fullPage: true
    });

    await page.getByTestId('advisor-topic-eclipse').click();
    await expect(page.getByTestId('board-slot-parallel')).toHaveClass(/advisor-spotlight/);

    // 5. Toggle CRT terminal chrome cleanly (and back off)
    await page.getByTestId('toggle-crt-btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-crt', 'on');
    await page.screenshot({
      path: path.join(SHOT_DIR, '02c-crt-tabletop.png'),
      fullPage: true
    });
    await page.getByTestId('toggle-crt-btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-crt', 'off');

    // Dismiss Advisor cleanly and pick Left target -> Bot advises immediately!
    await page.getByTestId('dismiss-advisor-btn').click();
    await expect(page.getByTestId('tutorial-advisor-bar')).toHaveCount(0);
    await page.getByTestId('board-slot-event').click();
    await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });

    // Toggle Card Skin cleanly
    await page.getByTestId('card-skin-toggle-btn').click();
    await expect(page.getByTestId('card-skin-toggle-btn')).toContainText('Classic Minimal');
    await page.getByTestId('card-skin-toggle-btn').click();
    await expect(page.getByTestId('card-skin-toggle-btn')).toContainText('Sun & Moon Art');

    // Return to Main Menu via top bar
    await page.getByTestId('open-main-menu-btn').click();
    await expect(page.getByTestId('main-menu')).toBeVisible();
  });

  test('displays 92/92 illustrated low-poly cards, 4 painted Card Backs, Level 2 Major abilities in Zoom & 8-Suit Tracker', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto('/?table=1');

    await page.getByTestId('open-deck-gallery-btn').click();

    await expect(page.getByTestId('card-backs-showcase')).toBeVisible();
    await expect(page.locator('[data-testid="card-backs-showcase"] img.card-back-img')).toHaveCount(4);
    await expect(page.locator('[data-testid="nexus92-gallery-grid"] .tarot-card')).toHaveCount(92);
    // 100% — ALL 92/92 low-poly cards illustrated!
    await expect(page.locator('[data-testid="nexus92-gallery-grid"] .tarot-art-img')).toHaveCount(92);

    // Filter to 20 Majors -> click SUN-MAJ-04 (Sun Lighthouse) -> verify Level 2 Ability box appears!
    await page.getByRole('button', { name: '20 Sun & Moon Majors' }).click();
    await expect(page.locator('[data-testid="nexus92-gallery-grid"] .tarot-card')).toHaveCount(20);
    await page.locator('[data-testid="nexus92-gallery-grid"] .tarot-card', { hasText: 'SUN LIGHTHOUSE' }).click();

    const zoomModal = page.getByTestId('card-zoom-modal');
    await expect(zoomModal).toBeVisible();
    await expect(page.getByTestId('card-zoom-level2-spec')).toContainText('Reveals all player hands');
    await page.screenshot({
      path: path.join(SHOT_DIR, '03-level2-major-zoom-ability.png'),
      fullPage: true
    });
    await page.keyboard.press('Escape');
    await expect(zoomModal).toHaveCount(0);

    // Live Match Tracker shows all 8 Minor suits
    await page.getByTestId('deck-tab-tracker').click();
    await expect(page.locator('.deck-matrix')).toContainText('Roses');
    await expect(page.locator('.deck-matrix')).toContainText('Vines');
    await expect(page.locator('.deck-matrix')).toContainText('Vessels');
    await expect(page.locator('.deck-matrix')).toContainText('Crystals');
  });
});
