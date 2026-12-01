import { describe, expect, it } from 'vitest';
import {
  checkInvariants,
  cloneRulesetWithOverrides,
  computeStateHash,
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

  it('5. Regression: shallow Deck of Days strictly preserves top-3 Immediate Future cards (veil and veil_minors_only)', () => {
    const withCat9 = cloneRulesetWithOverrides(classic, {
      catalystTrigger: 'first_eclipse',
      catalystCardCount: 9,
      catalystDestination: 'veil'
    });

    // Helper: shrink Days to a shallow depth while maintaining strict 48-card conservation (excess -> Veil)
    const makeShallowEclipseState = (
      ruleset: typeof withCat9,
      keepBelowImmediateCount: number,
      belowCards?: string[]
    ): { state: GameState; expectedTop3AfterEclipse: string[]; expectedExcavated: string[] } => {
      let s = createGame(ruleset, 'v3-e2e-151');
      s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });
      // On v3-e2e-151: days[0] is Q♣ (eclipses Q♦ in Parallel), days[1] is replacement Minor for Center
      const eclipseCourt = s.days[0]!;
      const repMinor = s.days[1]!;
      const protectedTop3 = s.days.slice(2, 5);
      const restPool = s.days.slice(5);
      const chosenBelow = belowCards ?? restPool.slice(0, keepBelowImmediateCount);
      const chosenSet = new Set([eclipseCourt, repMinor, ...protectedTop3, ...chosenBelow]);
      const movedToVeil = s.days.filter((id) => !chosenSet.has(id));

      const shallowDraft: GameState = {
        ...s,
        days: [eclipseCourt, repMinor, ...protectedTop3, ...chosenBelow],
        veil: [...s.veil, ...movedToVeil]
      };
      const shallowState: GameState = {
        ...shallowDraft,
        stateHash: computeStateHash(shallowDraft)
      };
      expect(checkInvariants(shallowState).ok).toBe(true);
      return {
        state: shallowState,
        expectedTop3AfterEclipse: protectedTop3,
        expectedExcavated: [...chosenBelow].reverse()
      };
    };

    // 5a: 6 cards remain in Days after Eclipse + replacement -> only bottom 3 excavated, top 3 preserved!
    const caseA = makeShallowEclipseState(withCat9, 3);
    const afterA = mustDispatch(caseA.state, { type: 'DiscardCenter', playerId: 'p1' });
    const evA = afterA.events.find((e) => e.type === 'CatalystTriggered');
    expect(afterA.catalystTriggered).toBe(true);
    expect(evA?.payload?.removedCount).toBe(3);
    expect(evA?.payload?.protectedImmediateCount).toBe(3);
    expect(afterA.days).toEqual(caseA.expectedTop3AfterEclipse);
    expect(evA?.affectedCardIds).toEqual(caseA.expectedExcavated);
    expect(checkInvariants(afterA).ok).toBe(true);

    // 5b: Only 3 cards remain in Days after Eclipse + replacement -> 0 cards excavated, all 3 preserved!
    const caseB = makeShallowEclipseState(withCat9, 0);
    const afterB = mustDispatch(caseB.state, { type: 'DiscardCenter', playerId: 'p1' });
    const evB = afterB.events.find((e) => e.type === 'CatalystTriggered');
    expect(afterB.catalystTriggered).toBe(true);
    expect(evB?.payload?.removedCount).toBe(0);
    expect(evB?.payload?.protectedImmediateCount).toBe(3);
    expect(afterB.days).toEqual(caseB.expectedTop3AfterEclipse);
    expect(checkInvariants(afterB).ok).toBe(true);

    // 5c: veil_minors_only on shallow Days preserves BOTH top 3 Minors AND any Courts below top 3!
    const withMinors9 = cloneRulesetWithOverrides(classic, {
      catalystTrigger: 'first_eclipse',
      catalystCardCount: 9,
      catalystDestination: 'veil_minors_only'
    });
    const probe = createGame(withMinors9, 'v3-e2e-151');
    const restAfterTop5 = probe.days.slice(5);
    const oneCourt = restAfterTop5.find((id) => isMajorCard(probe.cards[id]))!;
    const twoMinors = restAfterTop5.filter((id) => !isMajorCard(probe.cards[id])).slice(0, 2);
    const caseC = makeShallowEclipseState(withMinors9, 3, [twoMinors[0]!, oneCourt, twoMinors[1]!]);
    const afterC = mustDispatch(caseC.state, { type: 'DiscardCenter', playerId: 'p1' });
    const evC = afterC.events.find((e) => e.type === 'CatalystTriggered');
    expect(evC?.payload?.removedCount).toBe(2);
    expect(evC?.payload?.removedMajorCount).toBe(0);
    expect(afterC.days).toEqual([...caseC.expectedTop3AfterEclipse, oneCourt]);
    expect(checkInvariants(afterC).ok).toBe(true);
  });

  it('6. Triggers strictly once on the first Eclipse and never re-triggers on subsequent Eclipses', () => {
    const withCat3 = cloneRulesetWithOverrides(classic, {
      catalystTrigger: 'first_eclipse',
      catalystCardCount: 3,
      catalystDestination: 'veil'
    });
    // Run strategic-tactician on a seed known to form multiple Eclipses (strat-cmp-0008 forms 4 Eclipses)
    const batch = runSimulationBatch({
      ruleset: withCat3,
      runs: 25,
      seedPrefix: 'strat-cmp',
      policy: 'strategic-tactician',
      verifyReplaySample: 10
    });
    expect(batch.invariantFailures).toBe(0);
    expect(batch.replayFailures).toBe(0);

    // Verify directly on a multi-Eclipse seed that CatalystTriggered appears at most once
    let s = createGame(withCat3, 'v3-e2e-151');
    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });
    s = mustDispatch(s, { type: 'DiscardCenter', playerId: 'p1' });
    const catEventsAfter1st = s.events.filter((e) => e.type === 'CatalystTriggered');
    expect(catEventsAfter1st.length).toBe(1);
    expect(catEventsAfter1st[0]?.payload?.removedCount).toBe(3);

    // Inject a 2nd Eclipse via Earth peek if available or inspect via 2nd Eclipse in replay
    // Replay strat-cmp-0008 (which has multiple Eclipses) and confirm exact count === 1
    const multiRun = batch.sampleRuns.find((r) => r.eclipsesFormed >= 2);
    expect(multiRun).toBeDefined();
    const rep = replay(multiRun!.seed, withCat3, multiRun!.commands);
    expect(rep.ok).toBe(true);
    const totalCatTriggers = rep.finalState.events.filter((e) => e.type === 'CatalystTriggered').length;
    expect(totalCatTriggers).toBe(1);
  });
});
