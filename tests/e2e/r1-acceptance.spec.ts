import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOT_DIR = path.resolve(process.cwd(), 'test-results', 'r1-walkthrough-shots');

function ensureShotDir() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
}

test.describe('Stage R1 — Real Browser Acceptance Walkthrough (Human vs Bot)', () => {
  test.beforeAll(() => {
    ensureShotDir();
  });

  test('Walkthrough A (v2-e2e-11): 3/3 fresh start, empty Veil, optional pre-reading Elemental Action, autonomous Bot Reading, Treasure claim, Turn 2 Bot completion, and Turn 3 Reader Bonus activation', async ({
    page
  }) => {
    await page.goto('/?table=1');
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e');

    // 1. Verify default fresh Turn 1 starts with 3/3 cards & empty Veil
    await expect(page.getByText('NEXUS ECLIPSE', { exact: true })).toBeVisible();
    await expect(page.getByTestId('veil-zone')).toContainText('0 cards');
    await expect(page.getByText('Your hand (3/5)')).toBeVisible();

    // Load deterministic v2.0.0 seed v3-e2e-9 (Event 9♦ Treasure, P1 holds 4♠ Air, opposite-color Earth vs Air)
    const seedInput = page.locator('input[placeholder="custom seed"]');
    await seedInput.fill('v3-e2e-9');
    await page.getByRole('button', { name: 'New Game' }).click();

    await expect(page.getByText('Round 1 · Turn 1')).toBeVisible();
    await expect(page.getByTestId('veil-zone')).toContainText('0 cards');
    await expect(page.getByText('Your hand (3/5)')).toBeVisible();
    await expect(page.getByText('Hand: 3/5').first()).toBeVisible();
    // RD-21: Turn 1 opens directly with Bot's Reading (zero dead Get Reading click)!
    await expect(page.getByTestId('accept-center-btn')).toBeVisible();
    await expect(page.getByTestId('reject-center-btn')).toBeVisible();
    await expect(page.getByTestId('proceed-to-reading-btn')).toHaveCount(0);

    // Inspect Deck of Days browser ("Immediate Future" border & Next Upcoming (#1))
    await page.getByTestId('deck-of-days-zone').click();
    await expect(page.getByTestId('immediate-future-zone')).toBeVisible();
    await expect(page.getByTestId('immediate-future-zone')).toContainText('Next Upcoming (#1)');
    await page.screenshot({ path: path.join(SHOT_DIR, '01-turn1-fresh-immediate-future.png'), fullPage: true });
    await page.getByRole('button', { name: 'Close Browser' }).click();

    // 2. Elemental Action after Reading (before reveal): activate 4♠ (Air) on Deck of Days -> Reading stays intact!
    await page.locator('.hand-cards-grid .tarot-card', { hasText: '4♠' }).click();
    await page.getByTestId('deck-of-days-zone').click();
    const confirmAirBtn = page.getByTestId('confirm-reading-elemental-btn');
    await expect(confirmAirBtn).toBeEnabled();
    await confirmAirBtn.click();

    // 3. Reading remains active -> Human sees Accept / Reject!
    await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('reject-center-btn')).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, '02-turn1-bot-reading-advice.png'), fullPage: true });

    // 4. Pursue (Accept & Flip Center) -> Treasure (7♦) revealed -> Claim Treasure -> Finish Turn!
    await page.getByTestId('accept-center-btn').click();
    await expect(page.getByTestId('resolve-event-btn')).toContainText('Claim Treasure');
    await page.screenshot({ path: path.join(SHOT_DIR, '03-turn1-treasure-revealed.png'), fullPage: true });
    await page.getByTestId('resolve-event-btn').click();

    await expect(page.getByTestId('end-turn-btn')).toBeVisible();
    await page.getByTestId('end-turn-btn').click();

    // 5. Turn 2: Bot runs its own Elemental Prep autonomously, then prompts Human as Reader!
    const adviseBadBtn = page.getByTestId('advise-bad-btn');
    await expect(adviseBadBtn).toBeVisible({ timeout: 12_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, '04-turn2-human-reader-for-bot.png'), fullPage: true });
    await adviseBadBtn.click();

    // 6. Bot follows BAD advice (rejects Card 1 -> grants Human Reader Bonus!), completes Turn 2 autonomously, and returns control to Human on Turn 3!
    await expect(page.getByText('Round 2 · Turn 3')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Your Turn')).toBeVisible();

    // Verify Reader Bonus is visible and actionable on Turn 3!
    const bonusStrip = page.getByTestId('reader-bonus-strip');
    await expect(bonusStrip).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, '05-turn3-reader-bonus-ready.png'), fullPage: true });

    // Activate Reader Bonus cleanly (handles whichever element Bot discarded: Fire/Air/Earth/Water)
    const activateBonusBtn = bonusStrip.locator('button', { hasText: '★ Activate' }).first();
    const bonusText = (await activateBonusBtn.textContent()) ?? '';
    await activateBonusBtn.click();

    if (bonusText.includes('Earth')) {
      await page.getByTestId('deck-of-days-zone').click();
      await page.getByTestId('start-earth-peek-btn').click();
      await expect(page.getByTestId('earth-peek-cards')).toBeVisible();
      await page.screenshot({ path: path.join(SHOT_DIR, '06-turn3-earth-private-peek.png'), fullPage: true });
      await page.getByTestId('confirm-earth-order-btn').click();
    } else if (bonusText.includes('Water')) {
      await page.getByTestId('veil-browser').locator('.browser-item-card.clickable').first().click();
      await page.getByRole('button', { name: /Resurface .*Free Bonus/i }).click();
    } else {
      await page.getByTestId('deck-of-days-zone').click();
      await page.getByRole('button', { name: /Free Bonus/i }).click();
    }

    // Bonus consumed cleanly; Human still retains control of Turn 3!
    await expect(page.getByText('Round 2 · Turn 3')).toBeVisible();
  });

  test('Walkthrough B (v2-e2e-2): Reject-and-Replace draws fresh card + flips Left Event into Zero-Cost Trial ("Cleared by Your Lineage")', async ({
    page
  }) => {
    await page.goto('/?table=1');
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e');

    const seedInput = page.locator('input[placeholder="custom seed"]');
    await seedInput.fill('v3-e2e-30');
    await page.getByRole('button', { name: 'New Game' }).click();

    await expect(page.getByText('Round 1 · Turn 1')).toBeVisible();
    await expect(page.getByTestId('veil-zone')).toContainText('0 cards');
    await expect(page.getByText('Your hand (3/5)')).toBeVisible();

    // RD-21: Reading is immediately ready on Turn 1!
    await expect(page.getByTestId('reject-center-btn')).toBeVisible({ timeout: 10_000 });

    // Reject read card -> Card 1 moves face-up to Veil, replacement Card 2 flips in Center, Left Event (2♥ Trial) flips!
    await page.getByTestId('reject-center-btn').click();

    await expect(page.getByTestId('veil-zone')).toContainText(/[1-9]\d* card/);
    await expect(page.getByText('Cleared by Your Lineage')).toBeVisible();
    await expect(page.getByTestId('resolve-event-btn')).toContainText('Claim Free (No Cost Needed)');
    await expect(page.getByTestId('abandon-center-btn')).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, '07-reject-replace-zero-cost-trial.png'), fullPage: true });

    await page.getByTestId('resolve-event-btn').click();
    await expect(page.getByTestId('end-turn-btn')).toBeVisible();
  });

  test('Walkthrough C (Persistence): Save, Reload, Resume, New Game preserves existing save, and Replay Seed reproduces exact initial state', async ({
    page
  }) => {
    await page.goto('/?table=1');
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e');

    // Start deterministic eclipse-me-001 (v2.0.0 opposite-color Air vs Water) and verify initial hand (7♦, 9♥, 7♥)
    const seedInput = page.locator('input[placeholder="custom seed"]');
    await expect(seedInput).toHaveValue('eclipse-me-001');
    await expect(page.locator('.hand-cards-grid')).toContainText('7♦');
    await expect(page.locator('.hand-cards-grid')).toContainText('9♥');
    await expect(page.locator('.hand-cards-grid')).toContainText('7♥');
    await expect(page.getByTestId('veil-zone')).toContainText('0 cards');

    // Play 1 step (Keep & Flip -> Encounter revealed) and click explicit Save
    await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('accept-center-btn').click();
    await expect(page.getByTestId('resolve-event-btn')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('save-game-topbar-btn').click();
    await expect(page.getByTestId('saves-drawer-btn')).toContainText(/Saves \([1-9]\d*\)/);

    // Click New Game -> MUST start a fresh different seed at Turn 1 AND MUST NOT overwrite the existing save!
    await page.getByRole('button', { name: 'New Game' }).click();
    const newSeedValue = await seedInput.inputValue();
    expect(newSeedValue).not.toBe('eclipse-me-001');
    await expect(page.getByText('Round 1 · Turn 1')).toBeVisible();
    await expect(page.getByTestId('veil-zone')).toContainText('0 cards');
    await expect(page.getByText('Your hand (3/5)')).toBeVisible();

    // Reload browser page -> verify Resume banner appears while fresh Turn 1 loads cleanly
    await page.reload();
    await expect(page.getByTestId('resume-banner')).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, '08-reload-resume-banner.png'), fullPage: true });

    // Open Saved Games manager, confirm our eclipse-me-001 manual save survived New Game + reload, and explicitly Resume it!
    await page.getByTestId('saves-drawer-btn').click();
    const panel = page.getByTestId('saved-games-panel');
    await expect(panel).toBeVisible();
    const eclipseSaveRow = panel.locator('.saved-game-row', { hasText: 'eclipse-me-001' }).first();
    await expect(eclipseSaveRow).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, '09-saved-games-manager.png'), fullPage: true });
    await eclipseSaveRow.getByRole('button', { name: 'Resume' }).click();

    // Restored straight back into eclipse-me-001 Revealed Encounter!
    await expect(seedInput).toHaveValue('eclipse-me-001');
    await expect(page.getByTestId('resolve-event-btn')).toBeVisible();

    // Open Tools drawer & click ↺ Replay Seed -> reproduces exact identical Turn 1 Reading-first state (7♦, 9♥, 7♥, Veil 0)!
    await page.getByTestId('tools-menu-btn').click();
    await page.getByTestId('replay-seed-btn').click();
    await expect(seedInput).toHaveValue('eclipse-me-001');
    await expect(page.getByTestId('accept-center-btn')).toBeVisible();
    await expect(page.locator('.hand-cards-grid')).toContainText('7♦');
    await expect(page.locator('.hand-cards-grid')).toContainText('9♥');
    await expect(page.locator('.hand-cards-grid')).toContainText('7♥');
    await expect(page.getByTestId('veil-zone')).toContainText('0 cards');
  });

  test('Walkthrough D (Board-Set-First + Earth Board & Deck of Days Reorder + Chaining Setting On Hold): verifies stepper order, unified Earth peek/reorder across Board + Immediate Future, and Rules default', async ({
    page
  }) => {
    await page.goto('/?table=1');
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e');

    // Default seed eclipse-me-001 (v2.0.0) starts with 7♦ (Earth 3 VP) and Minor Board/Days
    const seedInput = page.locator('input[placeholder="custom seed"]');
    await expect(seedInput).toHaveValue('eclipse-me-001');

    // 1. Verify Board Set comes FIRST, then 1. Reading is immediately active (RD-21 Reading-first!)
    const stepper = page.locator('.turn-stepper');
    await expect(stepper).toContainText('Board Set');
    await expect(stepper).toContainText('1. Reading');
    await expect(stepper.locator('.turn-step-pill.step-done', { hasText: 'Board Set' })).toBeVisible();
    await expect(stepper.locator('.turn-step-pill.step-current', { hasText: '1. Reading' })).toBeVisible();

    // 2. Select 7♦ (Earth 3 VP) directly inside Reading Decision and target BOTH Board (Event + Center) AND Deck of Days!
    await page.locator('.hand-cards-grid .tarot-card', { hasText: '7♦' }).click();
    await page.locator('.board-slot-card', { hasText: 'Event' }).click();
    await page.locator('.board-slot-card', { hasText: 'Center' }).click();
    await page.getByTestId('deck-of-days-zone').click();

    const peekBtn = page.getByTestId('start-earth-peek-btn');
    await expect(peekBtn).toBeEnabled();
    await peekBtn.click();

    // 3. Verify private Earth reorder view labels both Board slots and Next Upcoming (#1)
    const peekGrid = page.getByTestId('earth-peek-cards');
    await expect(peekGrid).toBeVisible();
    await expect(peekGrid).toContainText('Board · EVENT');
    await expect(peekGrid).toContainText('Board · CENTER');
    await expect(peekGrid).toContainText('Next Upcoming (#1)');

    // Swap Event & Center -> RD-21 Paid Reading Bypass! Cancels Reading & flips new Center + Event immediately!
    await peekGrid.getByRole('button', { name: 'Later →' }).first().click();
    await page.getByTestId('confirm-earth-order-btn').click();
    await expect(page.getByTestId('resolve-event-btn')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('reject-center-btn')).toHaveCount(0);

    // 4. Verify Rules tab (via Tools drawer) exposes experimental chaining toggle defaulted to 1 (On Hold)
    await page.getByTestId('tools-menu-btn').click();
    await page.getByRole('button', { name: 'Rules' }).click();
    const chainingSelect = page
      .locator('label', { hasText: 'Elemental Actions Per Turn' })
      .locator('..')
      .locator('select');
    await expect(chainingSelect).toHaveValue('1');
  });

  test('Walkthrough E (R1.1 Revealed-Board Elemental Intervention on eclipse-me-001): Sacrifice vs Elemental mode toggle, Fire replaces revealed Trial with real replacement Event, enforces 1 action/turn cap', async ({
    page
  }) => {
    await page.goto('/?table=1');
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e');

    // Seed v3-e2e-11: P1 (Air) holds 9♣ (Fire), Event = 5♠ (Barrier), Days #1 = 7♥ (replacement Event)
    const seedInput = page.locator('input[placeholder="custom seed"]');
    await seedInput.fill('v3-e2e-11');
    await page.getByRole('button', { name: 'New Game' }).click();
    await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });

    // Pursue -> Center + Left Event (5♠ Barrier) flip face-up!
    await page.getByTestId('accept-center-btn').click();
    await expect(page.getByTestId('revealed-hand-mode-bar')).toBeVisible();
    await expect(page.getByTestId('hand-mode-badge')).toContainText('PAY COST');

    // Switch clearly to Play Effect mode -> badge flips to PLAY EFFECT!
    await page.getByTestId('mode-elemental-btn').click();
    await expect(page.getByTestId('hand-mode-badge')).toContainText('PLAY EFFECT');

    // Activate 9♣ (Fire) on revealed Left Event (5♠) -> burns 5♠ and flips a real replacement Event (7♥)!
    await page.locator('.hand-cards-grid .tarot-card', { hasText: '9♣' }).click();
    await page.locator('.board-slot-card', { hasText: 'Event' }).click();
    const confirmFire = page.getByTestId('confirm-revealed-elemental-btn');
    await expect(confirmFire).toBeEnabled();
    await confirmFire.click();

    // Replacement Event flipped, Veil holds 9♣ + 5♠ (2 cards), and 1-ordinary-action-per-turn cap hides toggle!
    await expect(page.getByTestId('veil-zone')).toContainText('2 cards');
    await expect(page.getByTestId('resolve-event-btn')).toBeVisible();
    await expect(page.getByTestId('mode-elemental-btn')).toHaveCount(0);
  });

  test('Walkthrough F (R1.1 AB-1 Abandonment & Bot Evaluation): abandoning off-color replacement no longer loses Turn 2 Human Reading because Bot declines unhelpful card', async ({
    page
  }) => {
    await page.goto('/?table=1');
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e');

    // Seed v3-e2e-10: P1 (Earth) vs P2 (Air), Event = 6♣ Barrier, Reject replacement = 2♥ (off-color for Air Bot!)
    const seedInput = page.locator('input[placeholder="custom seed"]');
    await seedInput.fill('v3-e2e-10');
    await page.getByRole('button', { name: 'New Game' }).click();
    await expect(page.getByTestId('reject-center-btn')).toBeVisible({ timeout: 10_000 });

    // Reject Center -> replacement 2♥ (off-color for Air Bot!) vs 6♣ Barrier -> Abandon 2♥ -> Finish Turn 1
    await page.getByTestId('reject-center-btn').click();
    await page.getByTestId('abandon-center-btn').click();
    await expect(page.getByTestId('end-turn-btn')).toBeVisible();
    await page.getByTestId('end-turn-btn').click();

    // Turn 2: Bot evaluates 3♦ (unhelpful off-color) -> declines to Veil -> takes normal turn -> prompts Human to offer Turn 2 Reading!
    await expect(page.getByTestId('advise-good-btn')).toBeVisible({ timeout: 12_000 });
    await expect(page.getByTestId('advise-bad-btn')).toBeVisible();
    await expect(page.getByText('Round 1 · Turn 2')).toBeVisible();
  });
});
