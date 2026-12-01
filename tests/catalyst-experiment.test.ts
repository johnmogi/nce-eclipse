import { describe, expect, it } from 'vitest';
import {
  checkInvariants,
  cloneRulesetWithOverrides,
  createGame,
  dispatch,
  isMajorCard,
  projectView,
  replay,
  RULESET_PRESETS,
  type Command,
  type GameState
} from '../src/engine/index.js';
import { runSimulationBatch } from '../src/sim/runner.js';

function mustDispatch(state: GameState, cmd: Command): GameState {
  const res = dispatch(state, cmd);
  if (!res.ok) {
    throw new Error(`Expected ${cmd.type} to succeed, got ${res.error.code}: ${res.error.message}`);
  }
  return res.state;
}

describe('Experimental Catalyst System (Configurable Ruleset Pacing Tweak)', () => {
  const classic = RULESET_PRESETS['poker-proto-e']!;

  it('1. Default preset keeps catalystTrigger="off" and never fires Catalyst', () => {
    expect(classic.catalystTrigger).toBe('off');
    const s = createGame(classic, 'cat-default-off');
    expect(Boolean(s.catalystTriggered)).toBe(false);
    expect(s.events.some((e) => e.type === 'CatalystTriggered')).toBe(false);
  });

  it('2. first_eclipse removes 9 cards from bottom of Days -> Veil once, preserves Immediate Future #1-#3, and passes 48-card conservation', () => {
    const withCatalyst = cloneRulesetWithOverrides(classic, {
      catalystTrigger: 'first_eclipse',
      catalystCardCount: 9,
      catalystDestination: 'veil'
    });

    let s = createGame(withCatalyst, 'v3-e2e-151');
    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });
    const daysBefore = s.days.length;
    // Cards at #2, #3, #4 (since #1 is Q♣ drawn on Reject & Redraw and #2 is replacement Minor)
    const immediateAfterReplacement = s.days.slice(2, 5);
    const fireId = s.players[0]!.hand.find((id) => s.cards[id]?.element === 'fire')!;

    // Trigger 1st Eclipse by burning Event -> draws Q♣ -> meets Q♦ in Parallel!
    s = mustDispatch(s, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'fire',
      sourceCardId: fireId,
      targetZone: 'board',
      targetBoardSlots: ['event']
    });

    expect(s.catalystTriggered).toBe(true);
    const catEv = s.events.find((e) => e.type === 'CatalystTriggered');
    expect(catEv).toBeDefined();
    expect(catEv?.payload?.removedCount).toBe(9);
    expect(catEv?.payload?.cause).toBe('first_eclipse');
    expect(catEv?.payload?.destination).toBe('veil');
    // Immediate Future cards right after replacement Event draw are preserved intact!
    expect(s.days.slice(0, 3)).toEqual(immediateAfterReplacement);
    // Days shrank by 2 (Q♣ + replacement Event) + 9 (Catalyst) = 11 cards!
    expect(s.days.length).toBe(daysBefore - 11);
    expect(checkInvariants(s).ok).toBe(true);

    // Exact replay hash consistency!
    const rep = replay(
      'v3-e2e-151',
      withCatalyst,
      s.commandHistory.map((r) => r.command)
    );
    expect(rep.ok).toBe(true);
    expect(rep.finalState.stateHash).toBe(s.stateHash);
  });

  it('3. exile destination moves cards to Reserve without leaking exiled IDs to player views, and veil_minors_only preserves all Courts in Days', () => {
    const exileCat = cloneRulesetWithOverrides(classic, {
      catalystTrigger: 'first_eclipse',
      catalystCardCount: 9,
      catalystDestination: 'exile'
    });
    let sEx = createGame(exileCat, 'v3-e2e-151');
    const reserveBefore = sEx.reserve.length;
    sEx = mustDispatch(sEx, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });
    sEx = mustDispatch(sEx, { type: 'DiscardCenter', playerId: 'p1' });

    expect(sEx.catalystTriggered).toBe(true);
    expect(sEx.reserve.length).toBe(reserveBefore + 9);
    const p1View = projectView(sEx, { role: 'player', playerId: 'p1' });
    const catPublic = p1View.events.find((e) => e.type === 'CatalystTriggered');
    expect(catPublic?.affectedCardIds).toEqual([]);
    expect(p1View.events.some((e) => e.reason === 'catalyst-exile-admin')).toBe(false);
    expect(checkInvariants(sEx).ok).toBe(true);

    const minorsOnlyCat = cloneRulesetWithOverrides(classic, {
      catalystTrigger: 'first_eclipse',
      catalystCardCount: 9,
      catalystDestination: 'veil_minors_only'
    });
    let sMin = createGame(minorsOnlyCat, 'v3-e2e-151');
    sMin = mustDispatch(sMin, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });
    const courtsInDaysBefore = sMin.days.filter((id) => isMajorCard(sMin.cards[id])).length;
    sMin = mustDispatch(sMin, { type: 'DiscardCenter', playerId: 'p1' });

    const catMinEv = sMin.events.find((e) => e.type === 'CatalystTriggered');
    expect(catMinEv?.payload?.removedMajorCount).toBe(0);
    // Only Q♣ left Days (to form Eclipse); ZERO Courts were removed by Catalyst!
    const courtsInDaysAfter = sMin.days.filter((id) => isMajorCard(sMin.cards[id])).length;
    expect(courtsInDaysAfter).toBe(courtsInDaysBefore - 1);
    expect(checkInvariants(sMin).ok).toBe(true);
  });

  it('4. 100-run simulation & replay gate passes cleanly for first_eclipse and round_3_start Catalysts', () => {
    for (const cfg of [
      { catalystTrigger: 'first_eclipse' as const, catalystCardCount: 9, catalystDestination: 'veil' as const },
      { catalystTrigger: 'round_3_start' as const, catalystCardCount: 9, catalystDestination: 'exile' as const }
    ]) {
      const ruleset = cloneRulesetWithOverrides(classic, cfg);
      const batch = runSimulationBatch({
        ruleset,
        runs: 100,
        seedPrefix: `cat-gate-${cfg.catalystTrigger}`,
        policy: 'bluffing-rival',
        verifyReplaySample: 15
      });
      expect(batch.invariantFailures).toBe(0);
      expect(batch.replayFailures).toBe(0);
    }
  });
});
