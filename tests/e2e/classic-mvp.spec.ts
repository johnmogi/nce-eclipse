import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOT_DIR = path.resolve(process.cwd(), 'test-results', 'classic-mvp-shots');

function ensureShotDir() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
}

test.describe('Classic MVP Re-Scaffold — Full-Game Browser Acceptance (Scenarios A–E)', () => {
  test.beforeAll(() => {
    ensureShotDir();
  });

  test('Scenario B (Strategic Turn-1 Eclipse on v3-e2e-151): Fire burns Event -> Q♣ meets Q♦ in Parallel -> Eclipse Resolution Spotlight pauses -> persistent ☀ Q +2 trophy locks beside Ace -> continues to Reading', async ({
    page
  }) => {
    await page.goto('/?table=1');
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e');

    const seedInput = page.locator('input[placeholder="custom seed"]');
    await seedInput.fill('v3-e2e-151');
    await page.getByRole('button', { name: 'New Game' }).click();

    // Verify Parallel holds Q♦ (Dormant) and Deck of Days #1 Next Upcoming shows a Major back!
    await expect(page.getByTestId('board-slot-parallel')).toContainText('Q♦');
    await expect(page.getByTestId('board-slot-parallel')).toContainText('Dormant');
    await page.getByTestId('deck-of-days-zone').click();
    await expect(page.getByTestId('immediate-future-card-1')).toContainText('Major back');
    await page.getByRole('button', { name: 'Close Browser' }).click();

    // Activate 9♣ (Fire) on Board Event right after Reading -> burns Event -> draws Q♣ -> Q♣ meets Q♦ in Parallel -> ECLIPSE!
    await page.locator('.hand-cards-grid .tarot-card', { hasText: '9♣' }).click();
    await page.getByTestId('board-slot-event').click();
    await page.getByTestId('confirm-reading-elemental-btn').click();

    // Verify the Eclipse Resolution Spotlight pauses clearly showing both Courts + structured trigger context + permanent +2 VP + 1/3 Eclipses!
    // Behind the overlay, Parallel STILL visibly shows BOTH Q♦ and Q♣ paired together before Veil departure!
    const overlay = page.getByTestId('eclipse-resolution-overlay');
    await expect(overlay).toBeVisible({ timeout: 8_000 });
    await expect(overlay).toHaveAttribute('data-trigger-kind', 'elemental_action');
    await expect(overlay).toContainText('ECLIPSE FORMED');
    await expect(overlay).toContainText('Q♦');
    await expect(overlay).toContainText('Q♣');
    await expect(overlay).toContainText('+2 VP');
    await expect(overlay).toContainText('1 / 3');
    await expect(page.getByTestId('board-slot-parallel')).toContainText('Q♦');
    await expect(page.getByTestId('board-slot-parallel')).toContainText('Q♣');
    await page.screenshot({ path: path.join(SHOT_DIR, 'mvp-01-eclipse-spotlight.png'), fullPage: true });

    // Acknowledge Eclipse -> spotlight closes, Courts move to Veil, persistent trophy ☀ Q +2 sits beside Player 1's Ace, Reading proceeds!
    await page.getByTestId('acknowledge-eclipse-btn').click();
    await expect(overlay).toHaveCount(0);
    await expect(page.getByTestId('player-eclipse-trophies-p1')).toContainText('☀ Q +2');
    await expect(page.getByTestId('player-eclipse-count-p1')).toContainText('1/3');
    await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, 'mvp-02-after-eclipse-trophy-and-reading.png'), fullPage: true });
  });

  test('Scenario C (Contested Major on v3-e2e-3): non-matching Q♦ arrival resolves via Parallel LIFO contention with zero overflow into Event/Center', async ({
    page
  }) => {
    await page.goto('/?table=1');
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e');

    const seedInput = page.locator('input[placeholder="custom seed"]');
    await seedInput.fill('v3-e2e-3');
    await page.getByRole('button', { name: 'New Game' }).click();

    // Turn 1: K♠ starts in Parallel, Q♦ is #1 Next Upcoming in Deck of Days; burning Event with 3♣ draws Q♦ -> LIFO bounces Q♦ to Veil!
    await expect(page.getByTestId('board-slot-parallel')).toContainText('K♠');
    await page.locator('.hand-cards-grid .tarot-card', { hasText: '3♣' }).click();
    await page.getByTestId('board-slot-event').click();
    await page.getByTestId('confirm-reading-elemental-btn').click();

    await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('board-slot-parallel')).toContainText('K♠');
    await page.getByTestId('veil-zone').click();
    await expect(page.getByTestId('veil-browser')).toContainText('Q♦');
  });

  test('Scenarios A, D & E (Full Multi-Round Human vs Bot: Earn & Spend Free Bonus with Clear Guidance, Round-2 Trading Market Exchange, and Legal Endgame)', async ({
    page
  }) => {
    test.setTimeout(90_000);
    await page.goto('/?table=1');
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e');

    const seedInput = page.locator('input[placeholder="custom seed"]');
    await seedInput.fill('v3-e2e-9');
    await page.getByRole('button', { name: 'New Game' }).click();

    // Round 1 Turn 1: Reading is ready immediately (RD-21)! Human pursues Treasure, acknowledges post-claim Eclipse, finishes Turn 1
    await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('accept-center-btn').click();
    await page.getByTestId('resolve-event-btn').click();
    await expect(page.getByTestId('acknowledge-eclipse-btn')).toBeVisible({ timeout: 8_000 });
    await page.getByTestId('acknowledge-eclipse-btn').click();
    await expect(page.getByTestId('end-turn-btn')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('end-turn-btn').click();

    // Round 1 Turn 2: Human advises BAD -> Bot follows & discards -> grants Human a Free Reader Bonus!
    const adviseBad = page.getByTestId('advise-bad-btn');
    await expect(adviseBad).toBeVisible({ timeout: 12_000 });
    await adviseBad.click();

    // Round 2 Turn 3: Verify clickable Reader Bonus pill on Player Identity Bar AND explicit guidance strip!
    await expect(page.getByText('Round 2 · Turn 3')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('player-bonus-pill-p1')).toBeVisible();
    await expect(page.getByTestId('reader-bonus-guidance')).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'mvp-03-bonus-pill-and-guidance.png'), fullPage: true });

    // Spend Free Reader Bonus cleanly right from the player identity pill!
    await page.getByTestId('player-bonus-pill-p1').click();
    const peekBtn = page.getByTestId('start-earth-peek-btn');
    if (await peekBtn.isVisible().catch(() => false)) {
      await peekBtn.click();
      await expect(page.getByTestId('earth-peek-cards')).toBeVisible();
      await page.getByTestId('earth-send-bottom-btn').click();
    } else if (await page.getByTestId('veil-browser').isVisible().catch(() => false)) {
      await page.getByTestId('veil-browser').locator('.browser-item-card.clickable').first().click();
      await page.getByTestId('confirm-bonus-elemental-btn').click();
    } else {
      await page.getByTestId('immediate-future-card-1').click();
      await page.getByTestId('confirm-bonus-elemental-btn').click();
    }

    // Complete Turn 3 (close browser if open; handle AB-1 abandoned card if Bot abandoned on Turn 2, else normal Reading -> Resolve -> End Turn)
    const closeBrowser = page.getByRole('button', { name: 'Close Browser' });
    if (await closeBrowser.isVisible().catch(() => false)) await closeBrowser.click();
    const closeVeil = page.getByRole('button', { name: 'Close Veil' });
    if (await closeVeil.isVisible().catch(() => false)) await closeVeil.click();
    if (await page.getByTestId('claim-abandoned-btn').isVisible().catch(() => false)) {
      await page.getByTestId('claim-abandoned-btn').click();
    } else {
      if (await page.getByTestId('proceed-to-reading-btn').isVisible().catch(() => false)) {
        await page.getByTestId('proceed-to-reading-btn').click();
      }
      await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('accept-center-btn').click();
      const resolveBtn = page.getByTestId('resolve-event-btn');
      if (await resolveBtn.isVisible().catch(() => false)) {
        if (await resolveBtn.isEnabled()) {
          await resolveBtn.click();
        } else {
          await page.getByTestId('abandon-center-btn').click();
        }
      }
    }
    // Dismiss any Eclipse spotlight if one formed
    if (await page.getByTestId('acknowledge-eclipse-btn').isVisible().catch(() => false)) {
      await page.getByTestId('acknowledge-eclipse-btn').click();
    }
    await expect(page.getByTestId('end-turn-btn')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('end-turn-btn').click();

    // Round 2 Turn 4: Bot takes Prep then prompts Human as Reader -> advise GOOD -> Round 2 ends -> Trading Market opens!
    const adviseGood = page.getByTestId('advise-good-btn');
    await expect(adviseGood).toBeVisible({ timeout: 12_000 });
    await adviseGood.click();

    // Trading Market MUST open automatically after Round 2!
    // If Bot's Turn-4 immediate post-abandon/claim refill triggers a live Eclipse, the Bot pauses cleanly
    // so the player sees and acknowledges the Eclipse BEFORE Market opens!
    const marketPanel = page.getByTestId('market-panel');
    const ackEclipse = page.getByTestId('acknowledge-eclipse-btn');
    await expect(marketPanel.or(ackEclipse)).toBeVisible({ timeout: 15_000 });
    while (await ackEclipse.isVisible().catch(() => false)) {
      await ackEclipse.click();
      await expect(marketPanel.or(ackEclipse)).toBeVisible({ timeout: 15_000 });
    }
    await expect(marketPanel).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, 'mvp-04-trading-market-open.png'), fullPage: true });

    // Test on-demand Ask Bot for Offer button (two-sided market in Human vs Bot)
    const askBotBtn = page.getByTestId('ask-bot-offer-btn');
    await expect(askBotBtn).toBeVisible();
    await askBotBtn.click();
    if (await page.getByTestId('market-active-offer').isVisible().catch(() => false)) {
      await page.getByTestId('reject-trade-btn').click();
    }

    // Propose a 1-way gift or 1-for-1 trade to Bot so Bot evaluates & accepts cleanly!
    const firstMarketCard = page.getByTestId('market-hand-grid').locator('.card-chip').first();
    if (await firstMarketCard.isVisible().catch(() => false)) {
      await firstMarketCard.click();
      await page.getByTestId('market-req-count-0').click();
      await page.getByTestId('propose-trade-btn').click();
      await expect(marketPanel).toContainText('1 completed', { timeout: 10_000 });
    }

    // Close Market -> Round 3 begins cleanly!
    await page.getByTestId('close-market-btn').click();
    await expect(page.getByText('Round 3 · Turn 5')).toBeVisible({ timeout: 10_000 });

    // Acknowledge Eclipse Spotlight if Turn 5's Board refill formed a live Eclipse!
    if (await page.getByTestId('acknowledge-eclipse-btn').isVisible().catch(() => false)) {
      await page.getByTestId('acknowledge-eclipse-btn').click();
    }

    // Switch to Auto-Sim (via Tools drawer) to drive remaining rounds cleanly to a legal endgame summary!
    await page.getByTestId('tools-menu-btn').click();
    await page.getByRole('button', { name: 'Auto-Sim' }).click();
    // Dismiss any Eclipse spotlight triggered during Auto-Sim if present, then assert legal endgame
    await expect(page.getByTestId('endgame-summary')).toBeVisible({ timeout: 45_000 });
    while (await page.getByTestId('acknowledge-eclipse-btn').isVisible().catch(() => false)) {
      await page.getByTestId('acknowledge-eclipse-btn').click();
    }
    await page.screenshot({ path: path.join(SHOT_DIR, 'mvp-05-endgame-summary.png'), fullPage: true });
  });

  test('Scenario F (Experimental Reader Event-Card Reward): selecting poker-proto-e-event-reward replaces delayed bonus with immediate Take/Exchange of resolved Minor Event', async ({
    page
  }) => {
    await page.goto('/?table=1');

    // Select the dedicated experimental preset without modifying standard Classic default
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e-event-reward');
    const seedInput = page.locator('input[placeholder="custom seed"]');
    await seedInput.fill('v2-e2e-11');
    await page.getByRole('button', { name: 'New Game' }).click();

    // Turn 1: Reading is ready immediately (RD-21)! Human accepts Center, pays obstacle cost if needed (or abandons if unaffordable), finishes Turn 1
    await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('accept-center-btn').click();
    const resolveBtn = page.getByTestId('resolve-event-btn');
    await expect(resolveBtn).toBeVisible({ timeout: 10_000 });
    if (await resolveBtn.isDisabled()) {
      const cards = page.locator('.hand-cards-grid .tarot-card');
      const cardCount = await cards.count();
      for (let i = 0; i < cardCount; i++) {
        await cards.nth(i).click();
        if (await resolveBtn.isEnabled()) break;
      }
    }
    if (await resolveBtn.isEnabled()) {
      await resolveBtn.click();
    } else {
      await page.getByTestId('abandon-center-btn').click();
    }
    while (await page.getByTestId('acknowledge-eclipse-btn').isVisible().catch(() => false)) {
      await page.getByTestId('acknowledge-eclipse-btn').click();
    }
    await expect(page.getByTestId('end-turn-btn')).toBeVisible({ timeout: 12_000 });
    await page.getByTestId('end-turn-btn').click();

    // Turn 2: Human advises BAD -> Bot follows & rejects -> faces replacement encounter
    // If Bot's replacement draw triggers an Eclipse, the Eclipse sequence pauses BEFORE revealing the Reader Event-Card Reward panel!
    const adviseBad = page.getByTestId('advise-bad-btn');
    await expect(adviseBad).toBeVisible({ timeout: 12_000 });
    await adviseBad.click();

    const rewardPanel = page.getByTestId('reader-event-reward-panel');
    const ackEclipse = page.getByTestId('acknowledge-eclipse-btn');
    await expect(rewardPanel.or(ackEclipse)).toBeVisible({ timeout: 15_000 });
    if (await ackEclipse.isVisible().catch(() => false)) {
      await ackEclipse.click();
    }
    await expect(rewardPanel).toBeVisible({ timeout: 12_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, 'mvp-06-reader-event-reward.png'), fullPage: true });

    // Human holds >= 3 cards -> select 1 hand card to exchange (or take freely if <3)
    const takeBtn = page.getByTestId('take-event-reward-btn');
    if (await takeBtn.isVisible().catch(() => false)) {
      await takeBtn.click();
    } else {
      await page.locator('.hand-cards-grid .tarot-card').first().click();
      const exchBtn = page.getByTestId('exchange-event-reward-btn');
      await expect(exchBtn).toBeEnabled();
      await exchBtn.click();
    }

    // Turn 3 begins cleanly with ZERO delayed elemental Reader Bonus pills!
    await expect(page.getByText('Round 2 · Turn 3')).toBeVisible({ timeout: 12_000 });
    await expect(page.getByTestId('player-bonus-pill-p1')).toHaveCount(0);
  });

  test('Scenario G (Classic Simplified v1.0 Candidate): selects 2-Slot Parallel / 4-Eclipse / Auto-Treasure / Event-Reward preset and verifies Parallel (x/2), Latest Beat, and Bot Recap strips', async ({
    page
  }) => {
    await page.goto('/?table=1');

    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e-simplified');
    const seedInput = page.locator('input[placeholder="custom seed"]');
    await seedInput.fill('court3-0027');
    await page.getByRole('button', { name: 'New Game' }).click();

    await expect(page.getByText('Round 1 · Turn 1')).toBeVisible();
    await expect(page.getByTestId('board-slot-parallel')).toContainText('Parallel (1/2)');
    await expect(page.getByText('Eclipse: 0/4').first()).toBeVisible();

    // Reading arrives immediately on Turn 1 (RD-21) -> Bot Recap strip & Keep/Flip are live immediately!
    await expect(page.getByTestId('accept-center-btn')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('bot-recap-strip')).toBeVisible();
    await page.screenshot({
      path: path.join(SHOT_DIR, 'mvp-07-simplified-candidate-2slot.png'),
      fullPage: true
    });
  });

  test('Scenario H (Sequential Reject & Redraw Eclipse Presentation + Configurable Starting Aces Policy): player sees paired Courts in Parallel BEFORE final replacement Board reveals, and Rules UI toggles Fixed vs Random Aces', async ({
    page
  }) => {
    await page.goto('/?table=1');

    // 1. Verify active Starting Aces policy is visibly badged on the table and configurable in Rules
    await expect(page.getByTestId('starting-ace-policy-badge')).toContainText(
      'Aces: Random Opposite-Color'
    );
    await page.getByTestId('tools-menu-btn').click();
    await page.getByRole('button', { name: 'Rules' }).click();
    const acePolicySelect = page.getByTestId('starting-ace-policy-select');
    await expect(acePolicySelect).toHaveValue('random_opposite_color');
    await acePolicySelect.selectOption('fixed');
    await page.getByRole('button', { name: 'Apply Custom Rules & Start Seeded Game' }).click();
    await expect(page.getByTestId('starting-ace-policy-badge')).toContainText('Aces: Fixed');

    // 2. Load v3-e2e-151 on Classic MVP (Q♦ resident in Parallel, Q♣ at Days #1!)
    await page.getByLabel('Select game mode or tutorial').selectOption('poker-proto-e');
    const seedInput = page.locator('input[placeholder="custom seed"]');
    await seedInput.fill('v3-e2e-151');
    await page.getByRole('button', { name: 'New Game' }).click();

    await expect(page.getByTestId('board-slot-parallel')).toContainText('Q♦');
    await expect(page.getByTestId('reject-center-btn')).toBeVisible({ timeout: 10_000 });

    // 3. Click Reject & Redraw -> sequential Eclipse presentation MUST pause BEFORE final replacement Center & Event reveal!
    await page.getByTestId('reject-center-btn').click();

    const overlay = page.getByTestId('eclipse-resolution-overlay');
    await expect(overlay).toBeVisible({ timeout: 8_000 });
    await expect(overlay).toHaveAttribute('data-trigger-kind', 'discard_center_replacement');
    await expect(page.getByTestId('eclipse-trigger-label')).toContainText('Reject & Redraw');
    await expect(overlay).toContainText('Q♦');
    await expect(overlay).toContainText('Q♣');
    await expect(overlay).toContainText('+2 VP');
    await expect(overlay).toContainText('☀ Q +2');

    // CRITICAL TABLETOP CHECK: While Eclipse overlay is paused (before Continue):
    // - Parallel STILL shows BOTH Q♦ and Q♣ paired together!
    // - Final Left Event is STILL face-down (NOT TREASURE/BARRIER/TRIAL yet)!
    // - Final Encounter buttons (resolve-event-btn) are NOT displayed behind the overlay!
    // - Trophy ☀ Q +2 is already locked beside Player 1's Ace!
    await expect(page.getByTestId('board-slot-parallel')).toContainText('Q♦');
    await expect(page.getByTestId('board-slot-parallel')).toContainText('Q♣');
    await expect(page.getByTestId('board-slot-event')).not.toContainText(/TREASURE|BARRIER|TRIAL/);
    await expect(page.getByTestId('resolve-event-btn')).toHaveCount(0);
    await expect(page.getByTestId('player-eclipse-trophies-p1')).toContainText('☀ Q +2');
    await page.screenshot({
      path: path.join(SHOT_DIR, 'mvp-08-sequential-reject-redraw-eclipse.png'),
      fullPage: true
    });

    // 4. Acknowledge Eclipse -> overlay closes, both Queens transfer to Veil, THEN final replacement Center & Event reveal!
    await page.getByTestId('acknowledge-eclipse-btn').click();
    await expect(overlay).toHaveCount(0);

    await expect(page.getByTestId('resolve-event-btn')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('board-slot-parallel')).toContainText('◇');
    await expect(page.getByTestId('veil-zone')).toContainText('3 cards');
    await expect(page.getByTestId('board-slot-event')).toContainText(/TREASURE|BARRIER|TRIAL/);
  });
});
