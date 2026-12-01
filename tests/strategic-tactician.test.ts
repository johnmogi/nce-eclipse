import { describe, expect, it } from 'vitest';
import {
  checkInvariants,
  cloneRulesetWithOverrides,
  computeStateHash,
  createGame,
  dispatch,
  projectView,
  RULESET_PRESETS,
  type Command,
  type GameState
} from '../src/engine/index.js';
import { runSimulationBatch } from '../src/sim/runner.js';
import { chooseStrategicTacticianCommand } from '../src/sim/strategicAgent.js';

function mustDispatch(state: GameState, cmd: Command): GameState {
  const res = dispatch(state, cmd);
  if (!res.ok) {
    throw new Error(`Expected ${cmd.type} to succeed, got ${res.error.code}: ${res.error.message}`);
  }
  return res.state;
}

/**
 * Places specific cards across zones in a real GameState while preserving strict 48-card conservation and stateHash.
 */
function placeCardsForFixture(
  base: GameState,
  placements: {
    p1Hand?: string[];
    boardEvent?: string[];
    boardCenter?: string[];
    boardParallel?: string[];
    daysPrefix?: string[];
    veil?: string[];
    phase?: GameState['phase'];
    eventRevealed?: boolean;
    centerRevealed?: boolean;
  }
): GameState {
  const used = new Set<string>([
    ...base.players[0]!.lineage.cardIds,
    ...base.players[1]!.lineage.cardIds,
    ...base.reserve
  ]);

  const p1Hand = placements.p1Hand ?? base.players[0]!.hand;
  const boardEvent = placements.boardEvent ?? base.board.event;
  const boardCenter = placements.boardCenter ?? base.board.center;
  const boardParallel = placements.boardParallel ?? base.board.parallel;
  const daysPrefix = placements.daysPrefix ?? [];
  const veil = placements.veil ?? [];

  for (const id of [...p1Hand, ...boardEvent, ...boardCenter, ...boardParallel, ...daysPrefix, ...veil]) {
    if (used.has(id)) {
      throw new Error(`Fixture collision on card "${id}"`);
    }
    used.add(id);
  }

  const remaining = Object.keys(base.cards).filter((id) => !used.has(id));
  const p2Hand = remaining.slice(0, 3);
  const restDays = remaining.slice(3);

  const draft: GameState = {
    ...base,
    phase: placements.phase ?? base.phase,
    eventRevealed: placements.eventRevealed ?? base.eventRevealed,
    centerRevealed: placements.centerRevealed ?? base.centerRevealed,
    currentReading: placements.phase === 'AWAITING_EVENT_RESOLUTION' ? null : base.currentReading,
    majorPending: [],
    board: {
      event: boardEvent,
      center: boardCenter,
      parallel: boardParallel
    },
    days: [...daysPrefix, ...restDays],
    veil,
    players: [
      { ...base.players[0]!, hand: p1Hand, effectUsedThisTurn: false, elementalActionsUsedThisTurn: 0 },
      { ...base.players[1]!, hand: p2Hand }
    ]
  };
  const nextState: GameState = {
    ...draft,
    stateHash: computeStateHash(draft)
  };

  const inv = checkInvariants(nextState);
  if (!inv.ok) {
    throw new Error(`Fixture violated invariants: ${inv.violations.join('; ')}`);
  }
  return nextState;
}

describe('Strategic Tactician Policy (Visibility-Safe Simulation Intelligence)', () => {
  const classic = RULESET_PRESETS['poker-proto-e']!;
  const simplified = RULESET_PRESETS['poker-proto-e-simplified']!;

  it('1. Rejects admin views and mismatched player views (strict visibility safety)', () => {
    const state = createGame(classic, 'strat-vis-guard', { startingElements: ['air', 'water'] });
    const adminView = projectView(state, { role: 'admin' });
    const p2View = projectView(state, { role: 'player', playerId: 'p2' });

    expect(() => chooseStrategicTacticianCommand(adminView, 'p1')).toThrow(/Visibility-safety/);
    expect(() => chooseStrategicTacticianCommand(p2View, 'p1')).toThrow(/Visibility-safety/);
  });

  it('2. Produces identical decisions when hidden Days faces and opponent hand change under identical visible backs', () => {
    const base = createGame(classic, 'strat-vis-inv', { startingElements: ['air', 'water'] });
    // Two states identical in every player-visible detail for p1, but different hidden Days minor faces & p2 hand
    const stateA = placeCardsForFixture(base, {
      phase: 'AWAITING_EVENT_RESOLUTION',
      eventRevealed: true,
      centerRevealed: true,
      p1Hand: ['classic-fire-02', 'classic-earth-05', 'classic-water-04'],
      boardEvent: ['classic-earth-03'], // 1 VP Trial (Air is vulnerable to Earth! Unaffordable!)
      boardCenter: ['classic-air-02'], // Immediate evolution for p1 (Air Rank 1 -> 2)
      boardParallel: ['classic-air-prince'], // Prince of Air in Parallel
      daysPrefix: ['classic-earth-02', 'classic-fire-04'] // Both minor backs
    });

    const stateB = placeCardsForFixture(base, {
      phase: 'AWAITING_EVENT_RESOLUTION',
      eventRevealed: true,
      centerRevealed: true,
      p1Hand: ['classic-fire-02', 'classic-earth-05', 'classic-water-04'],
      boardEvent: ['classic-earth-03'],
      boardCenter: ['classic-air-02'],
      boardParallel: ['classic-air-prince'],
      daysPrefix: ['classic-water-08', 'classic-air-09'] // Still both minor backs, completely different hidden faces!
    });

    const viewA = projectView(stateA, { role: 'player', playerId: 'p1' });
    const viewB = projectView(stateB, { role: 'player', playerId: 'p1' });

    const cmdA = chooseStrategicTacticianCommand(viewA, 'p1');
    const cmdB = chooseStrategicTacticianCommand(viewB, 'p1');

    expect(cmdA).toEqual(cmdB);
    // And verify it actually chose a revealed-board elemental intervention targeting the blocking Trial Event
    // (preserving same-color black Fire 2♠/♣ for Air's lineage and spending off-color red Earth 5♦ instead!)
    expect(cmdA?.type).toBe('UseElementalEffect');
    if (cmdA?.type === 'UseElementalEffect') {
      expect(cmdA.element).toBe('earth');
      expect(cmdA.targetZone).toBe('board');
      expect(cmdA.targetBoardSlots).toEqual(['event']);
      expect(cmdA.placement).toBe('bottom');
    }
  });

  it('3. Executes revealed-board Earth Triangulation legally in 1-Slot LIFO (Event Court + Parallel Court + Major -> Center)', () => {
    const base = createGame(classic, 'strat-tri-1slot', { startingElements: ['air', 'water'] });
    const state = placeCardsForFixture(base, {
      phase: 'AWAITING_EVENT_RESOLUTION',
      eventRevealed: true,
      centerRevealed: true,
      p1Hand: ['classic-earth-05', 'classic-water-04'], // 5 of Earth = strength 2
      boardEvent: ['classic-fire-prince'], // Prince of Fire (black) anchored in Event
      boardCenter: ['classic-air-02'],
      boardParallel: ['classic-air-queen'], // Queen of Air (black) in Parallel
      daysPrefix: ['classic-water-king'] // King of Water (red) at #1 Days -> non-eclipsing 3rd Court!
    });

    const view1 = projectView(state, { role: 'player', playerId: 'p1' });
    const peekCmd = chooseStrategicTacticianCommand(view1, 'p1');
    expect(peekCmd).toEqual({
      type: 'StartEarthPeek',
      playerId: 'p1',
      sourceCardId: 'classic-earth-05',
      targetBoardSlots: ['center'],
      daysCount: 1
    });

    const afterPeek = mustDispatch(state, peekCmd!);
    expect(afterPeek.phase).toBe('AWAITING_EARTH_REORDER');

    const view2 = projectView(afterPeek, { role: 'player', playerId: 'p1' });
    const commitCmd = chooseStrategicTacticianCommand(view2, 'p1');
    expect(commitCmd?.type).toBe('CommitEarthReorder');

    const afterCommit = mustDispatch(afterPeek, commitCmd!);
    expect(afterCommit.status).toBe('completed');
    expect(afterCommit.outcome?.reason).toBe('triangulation_victory');
    expect(afterCommit.outcome?.winnerIds).toEqual(['p1']);
  });

  it('4. Executes deliberate 1-step Earth Triangulation in 2-Slot Parallel (2 Parallel Courts + Major -> Event)', () => {
    const twoSlot = cloneRulesetWithOverrides(classic, {
      boardOccupancyLimits: { event: 1, center: 1, parallel: 2 },
      majorDefaultDeparture: 'fifo',
      twoSlotTriangulationMode: 'parallel_plus_board',
      eclipseVictoryCount: 4
    });
    const base = createGame(twoSlot, 'strat-tri-2slot', { startingElements: ['air', 'water'] });
    const state = placeCardsForFixture(base, {
      phase: 'AWAITING_EVENT_RESOLUTION',
      eventRevealed: true,
      centerRevealed: true,
      p1Hand: ['classic-earth-06', 'classic-water-04'], // 6 of Earth = strength 2
      boardEvent: ['classic-fire-05'],
      boardCenter: ['classic-air-02'],
      boardParallel: ['classic-air-prince', 'classic-fire-queen'], // 2 Courts in Parallel
      daysPrefix: ['classic-water-king'] // King of Water at #1 Days -> 3rd non-eclipsing Court!
    });

    const view1 = projectView(state, { role: 'player', playerId: 'p1' });
    const peekCmd = chooseStrategicTacticianCommand(view1, 'p1');
    expect(peekCmd).toEqual({
      type: 'StartEarthPeek',
      playerId: 'p1',
      sourceCardId: 'classic-earth-06',
      targetBoardSlots: ['event'],
      daysCount: 1
    });

    const afterPeek = mustDispatch(state, peekCmd!);
    const view2 = projectView(afterPeek, { role: 'player', playerId: 'p1' });
    const commitCmd = chooseStrategicTacticianCommand(view2, 'p1');
    const afterCommit = mustDispatch(afterPeek, commitCmd!);

    expect(afterCommit.status).toBe('completed');
    expect(afterCommit.outcome?.reason).toBe('triangulation_victory');
    expect(afterCommit.outcome?.winnerIds).toEqual(['p1']);
  });

  it('5. Hunts opposite-color Eclipse matches via Earth peek AND Water Court resurfacing from Veil', () => {
    const base = createGame(classic, 'strat-eclipse-hunt', { startingElements: ['air', 'water'] });
    // 5a: Earth peek pulls Q♥ into Event to immediately Eclipse Q♠ in Parallel
    const earthState = placeCardsForFixture(base, {
      phase: 'AWAITING_EVENT_RESOLUTION',
      eventRevealed: true,
      centerRevealed: true,
      p1Hand: ['classic-earth-05', 'classic-air-03'],
      boardEvent: ['classic-fire-04'],
      boardCenter: ['classic-air-02'],
      boardParallel: ['classic-air-queen'], // Queen of Air (black)
      daysPrefix: ['classic-water-queen'] // Queen of Water (red) -> exact Eclipse partner!
    });
    const e1 = chooseStrategicTacticianCommand(
      projectView(earthState, { role: 'player', playerId: 'p1' }),
      'p1'
    );
    expect(e1?.type).toBe('StartEarthPeek');
    const afterPeek = mustDispatch(earthState, e1!);
    const e2 = chooseStrategicTacticianCommand(
      projectView(afterPeek, { role: 'player', playerId: 'p1' }),
      'p1'
    );
    const afterEclipse = mustDispatch(afterPeek, e2!);
    expect(afterEclipse.players[0]!.eclipseCount).toBe(1);
    expect(afterEclipse.events.some((ev) => ev.type === 'EclipseFormed')).toBe(true);

    // 5b: Water resurfaces matching Eclipse partner Q♥ from Veil when no Major is in Immediate Future
    const waterState = placeCardsForFixture(base, {
      phase: 'AWAITING_EVENT_RESOLUTION',
      eventRevealed: true,
      centerRevealed: true,
      p1Hand: ['classic-water-04', 'classic-fire-05'],
      boardEvent: ['classic-fire-08'],
      boardCenter: ['classic-air-02'],
      boardParallel: ['classic-air-queen'], // Queen of Air (black)
      daysPrefix: ['classic-earth-03', 'classic-fire-02'],
      veil: ['classic-earth-02', 'classic-water-queen'] // Matching Queen of Water sitting in Veil!
    });
    const w1 = chooseStrategicTacticianCommand(
      projectView(waterState, { role: 'player', playerId: 'p1' }),
      'p1'
    );
    expect(w1?.type).toBe('UseElementalEffect');
    if (w1?.type === 'UseElementalEffect') {
      expect(w1.element).toBe('water');
      expect(w1.targetCardIds).toContain('classic-water-queen');
    }
  });

  it('6. Runs 100-game strategic batches cleanly on both 1-Slot LIFO and 2-Slot Simplified with 0 failures and active revealed-board play', () => {
    const batch1 = runSimulationBatch({
      ruleset: classic,
      runs: 100,
      seedPrefix: 'strat-smoke-1slot',
      policy: 'strategic-tactician',
      verifyReplaySample: 10,
      maxSampleRuns: 5
    });
    expect(batch1.invariantFailures).toBe(0);
    expect(batch1.replayFailures).toBe(0);
    expect(batch1.totalRevealedBoardElementalActions).toBeGreaterThan(20);
    expect(batch1.totalEclipsesFormed).toBeGreaterThan(50);

    const batch2 = runSimulationBatch({
      ruleset: simplified,
      runs: 100,
      seedPrefix: 'strat-smoke-2slot',
      policy: 'strategic-tactician',
      verifyReplaySample: 10,
      maxSampleRuns: 5
    });
    expect(batch2.invariantFailures).toBe(0);
    expect(batch2.replayFailures).toBe(0);
    expect(batch2.totalRevealedBoardElementalActions).toBeGreaterThan(20);
    expect(batch2.totalEclipsesFormed).toBeGreaterThan(100);
    expect(batch2.triangulationVictories).toBeGreaterThan(0);

    // Baseline bluffing-rival remains completely intact
    const baseline = runSimulationBatch({
      ruleset: classic,
      runs: 25,
      seedPrefix: 'strat-baseline-check',
      policy: 'bluffing-rival',
      verifyReplaySample: 5,
      maxSampleRuns: 3
    });
    expect(baseline.invariantFailures).toBe(0);
    expect(baseline.replayFailures).toBe(0);
  });
});
