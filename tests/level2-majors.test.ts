import { describe, expect, it } from 'vitest';
import {
  CHAMPION_MAJOR_BY_ELEMENT,
  checkInvariants,
  cloneRulesetWithOverrides,
  createGame,
  dispatch,
  LEVEL2_MAJOR_BY_ID,
  LEVEL2_MAJOR_REGISTRY,
  projectView,
  RULESET_PRESETS,
  type GameState
} from '../src/engine/index.js';
import { runSimulationBatch } from '../src/sim/runner.js';

function awakenParallel(state: GameState, majorId: string): GameState {
  // Move majorId onto Parallel & clear dormancy cleanly (also drop displaced Majors from majorPending)
  const fromDays = state.days.filter((id) => id !== majorId);
  const fromVeil = state.veil.filter((id) => id !== majorId);
  const fromReserve = state.reserve.filter((id) => id !== majorId);
  const displaced = state.board.parallel.filter((id) => id !== majorId);
  return {
    ...state,
    days: fromDays,
    reserve: fromReserve,
    veil: [...fromVeil, ...displaced],
    board: {
      ...state.board,
      parallel: [majorId]
    },
    majorPending: []
  };
}

describe('Level 2 — Sunlight & Moonlight Major Arcana Specification v0.1', () => {
  const baseRuleset = RULESET_PRESETS['nexus-92-sun-moon']!;

  it('reconciles 02/03 numbering and registers all 20 Majors with 4 Champions & 2 Gatekeepers', () => {
    expect(LEVEL2_MAJOR_REGISTRY).toHaveLength(20);
    expect(LEVEL2_MAJOR_BY_ID['SUN-MAJ-02']?.title).toBe('Connection');
    expect(LEVEL2_MAJOR_BY_ID['MOON-MAJ-02']?.title).toBe('The Reflection');
    expect(LEVEL2_MAJOR_BY_ID['SUN-MAJ-03']?.title).toBe('The Lucid Dreamer');
    expect(LEVEL2_MAJOR_BY_ID['MOON-MAJ-03']?.title).toBe('She-Man');

    expect(CHAMPION_MAJOR_BY_ELEMENT.air.id).toBe('MOON-MAJ-01');
    expect(CHAMPION_MAJOR_BY_ELEMENT.fire.id).toBe('MOON-MAJ-03');
    expect(CHAMPION_MAJOR_BY_ELEMENT.water.id).toBe('SUN-MAJ-03');
    expect(CHAMPION_MAJOR_BY_ELEMENT.earth.id).toBe('SUN-MAJ-01');

    // Experimental & Open candidates are explicitly disabled by default
    expect(baseRuleset.features.majorEffects['SUN-MAJ-06']).toBe(false);
    expect(baseRuleset.features.majorEffects['MOON-MAJ-06']).toBe(false);
    expect(baseRuleset.features.majorEffects['MOON-MAJ-08']).toBe(false);
    expect(baseRuleset.features.majorEffects['SUN-MAJ-09']).toBe(false);
  });

  it('Sun Lighthouse (SUN-MAJ-04) reveals all player hands while concealing the Veil', () => {
    const raw = createGame(baseRuleset, 'l2-lighthouse', {
      overrideVeil: ['SUN-ROSES-02', 'MOON-AIR-03']
    });
    const active = awakenParallel(raw, 'SUN-MAJ-04');
    const p1View = projectView(active, { role: 'player', playerId: 'p1' });

    expect(p1View.activeMajorEffects.some((m) => m.id === 'SUN-MAJ-04')).toBe(true);
    // Opponent hand is revealed publicly!
    expect(p1View.players[1]!.hand).not.toBeNull();
    expect(p1View.players[1]!.hand?.length).toBeGreaterThan(0);
    // Normally public Veil is concealed from player view!
    expect(p1View.zoneVisibility.veil).toBe('hidden');
    expect(p1View.veilBrowserItems.every((i) => i.hidden)).toBe(true);
  });

  it('The Reflection (MOON-MAJ-02) reveals Days #1 and hides deep Veil visually, yet keeps deep Veil Water-accessible', () => {
    const raw = createGame(baseRuleset, 'l2-reflection', {
      startingElements: ['water', 'air'],
      overrideHands: [
        ['SUN-VESSELS-04', 'SUN-ROSES-07', 'SUN-CRYSTALS-08'], // 4 Vessels = Water 2 VP
        ['MOON-AIR-07', 'MOON-FIRE-08', 'MOON-EARTH-09']
      ],
      overrideVeil: ['SUN-ROSES-05', 'MOON-AIR-06'] // SUN-ROSES-05 is DEEP (index 0); MOON-AIR-06 is TOP
    });
    const active = awakenParallel(raw, 'MOON-MAJ-02');
    const p1View = projectView(active, { role: 'player', playerId: 'p1' });

    expect(p1View.zoneVisibility).toEqual({ days: 'top_only', veil: 'top_only' });
    expect(p1View.daysBrowserItems[0]!.hidden).toBe(false);
    expect(p1View.daysBrowserItems[1]!.hidden).toBe(true);
    expect(p1View.veilBrowserItems[0]!.hidden).toBe(false);
    expect(p1View.veilBrowserItems[1]!.hidden).toBe(true);

    // Critical Interaction #1: Water can STILL resurface deep Veil card SUN-ROSES-05 under Reflection!
    const res = dispatch(active, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'water',
      sourceCardId: 'SUN-VESSELS-04',
      targetZone: 'veil',
      targetCardIds: ['SUN-ROSES-05']
    });
    expect(res.ok).toBe(true);
    expect(res.state.days).toContain('SUN-ROSES-05');
  });

  it('Garden Gates (MOON-MAJ-05) restricts Veil Water access to top card only and disables Board Earth reordering', () => {
    const raw = createGame(baseRuleset, 'l2-garden-gates', {
      startingElements: ['earth', 'air'],
      overrideHands: [
        ['SUN-VESSELS-07', 'SUN-CRYSTALS-08', 'SUN-ROSES-06'],
        ['MOON-AIR-07', 'MOON-FIRE-08', 'MOON-EARTH-09']
      ],
      overrideVeil: ['SUN-ROSES-04', 'MOON-AIR-06'] // SUN-ROSES-04 is deep; MOON-AIR-06 is top
    });
    const active = awakenParallel(raw, 'MOON-MAJ-05');
    const p1View = projectView(active, { role: 'player', playerId: 'p1' });
    expect(p1View.zoneAccess.veilAccessTopOnly).toBe(true);
    expect(p1View.zoneAccess.disableBoardEarthReorder).toBe(true);

    // Deep Veil Water attempt rejected!
    const deepWater = dispatch(active, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'water',
      sourceCardId: 'SUN-VESSELS-07',
      targetZone: 'veil',
      targetCardIds: ['SUN-ROSES-04']
    });
    expect(deepWater.ok).toBe(false);

    // Board Earth reorder rejected!
    const boardEarth = dispatch(active, {
      type: 'StartEarthPeek',
      playerId: 'p1',
      sourceCardId: 'SUN-CRYSTALS-08',
      targetBoardSlots: ['event', 'center'],
      daysCount: 0
    });
    expect(boardEarth.ok).toBe(false);

    // Top Veil card Water attempt succeeds!
    const topVeilId = active.veil[active.veil.length - 1]!;
    const topWater = dispatch(active, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'water',
      sourceCardId: 'SUN-VESSELS-07',
      targetZone: 'veil',
      targetCardIds: [topVeilId]
    });
    expect(topWater.ok).toBe(true);
  });

  it('Split Moon Tower (MOON-MAJ-04) doubles Fire burn capacity up to 6 cards into the Veil', () => {
    const raw = createGame(baseRuleset, 'l2-split-tower', {
      startingElements: ['fire', 'water'],
      overrideHands: [
        ['SUN-VINES-09', 'SUN-ROSES-07', 'SUN-CRYSTALS-08'], // 9 Vines = Fire 3 VP -> doubled to 6!
        ['MOON-WATER-07', 'MOON-AIR-08', 'MOON-EARTH-09']
      ]
    });
    const active = awakenParallel(raw, 'MOON-MAJ-04');
    const veilBefore = active.veil.length;
    const daysBefore = active.days.length;

    const res = dispatch(active, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'fire',
      sourceCardId: 'SUN-VINES-09',
      targetZone: 'days',
      daysCount: 6
    });
    expect(res.ok).toBe(true);
    expect(res.state.days.length).toBe(daysBefore - 6);
    expect(res.state.veil.length).toBe(veilBefore + 1 + 6); // consumed Fire card + 6 burned Days cards
  });

  it('Tree of Life (SUN-MAJ-07) amplifies Water resurfacing and Death / Rebirth (MOON-MAJ-07) permits Veil -> Board Major Eclipse', () => {
    // 1. Tree of Life (+1 Water resurface: 1 VP Water resurfaces 2 Veil cards!)
    const rawTree = createGame(baseRuleset, 'l2-tree-of-life', {
      startingElements: ['water', 'air'],
      overrideHands: [
        ['MOON-WATER-02', 'SUN-ROSES-07', 'SUN-CRYSTALS-08'], // 2 Water = 1 VP Water (black, won't setup-evolve red P1) -> +1 = 2 cards!
        ['MOON-AIR-07', 'MOON-FIRE-08', 'MOON-EARTH-09']
      ],
      overrideDaysTop: ['SUN-ROSES-09', 'SUN-VINES-08', 'SUN-CRYSTALS-07', 'MOON-EARTH-06'],
      overrideVeil: ['SUN-ROSES-04', 'SUN-VINES-05']
    });
    const activeTree = awakenParallel(rawTree, 'SUN-MAJ-07');
    const treeRes = dispatch(activeTree, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'water',
      sourceCardId: 'MOON-WATER-02',
      targetZone: 'veil',
      targetCardIds: ['SUN-ROSES-04', 'SUN-VINES-05']
    });
    expect(treeRes.ok).toBe(true);
    expect(treeRes.state.days).toContain('SUN-ROSES-04');
    expect(treeRes.state.days).toContain('SUN-VINES-05');

    // 2. Death / Rebirth: Water resurfaces SUN-MAJ-07 from Veil directly onto Parallel to Eclipse with MOON-MAJ-07!
    const rawDeath = createGame(baseRuleset, 'l2-death-rebirth', {
      startingElements: ['water', 'air'],
      overrideHands: [
        ['SUN-VESSELS-04', 'SUN-ROSES-07', 'SUN-CRYSTALS-08'],
        ['MOON-AIR-07', 'MOON-FIRE-08', 'MOON-EARTH-09']
      ],
      overrideVeil: ['SUN-MAJ-07']
    });
    const activeDeath = awakenParallel(rawDeath, 'MOON-MAJ-07');
    const deathRes = dispatch(activeDeath, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'water',
      sourceCardId: 'SUN-VESSELS-04',
      targetZone: 'veil',
      targetCardIds: ['SUN-MAJ-07'],
      waterDestination: 'board'
    });
    expect(deathRes.ok).toBe(true);
    expect(checkInvariants(deathRes.state).ok).toBe(true);
    // Forming the Eclipse also persistently acquires Water's Champion (SUN-MAJ-03 The Lucid Dreamer)!
    expect(deathRes.state.players[0]!.eclipseCount).toBe(1);
    expect(deathRes.state.players[0]!.championPatronId).toBe('SUN-MAJ-03');
  });

  it('The Shekhinah (MOON-MAJ-09) opens the Trading Market on Turn 1 end (non-round-boundary)', () => {
    const raw = createGame(baseRuleset, 'l2-shekhinah', {
      startingElements: ['air', 'water'],
      overrideHands: [
        ['SUN-ROSES-07', 'SUN-VINES-08', 'SUN-CRYSTALS-09'],
        ['MOON-WATER-07', 'MOON-AIR-08', 'MOON-EARTH-09']
      ],
      overrideDaysTop: ['SUN-ROSES-09', 'SUN-VINES-06', 'MOON-MAJ-09', 'SUN-VESSELS-05']
    });
    let s = awakenParallel(raw, 'MOON-MAJ-09');
    s = dispatch(s, { type: 'ChooseReadingTarget', playerId: 'p1', slot: 'center' }).state;
    s = dispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'good' }).state;
    s = dispatch(s, { type: 'PursueCenter', playerId: 'p1' }).state;
    s = dispatch(s, { type: 'ResolveEvent', playerId: 'p1', sacrificeCardIds: [] }).state;
    const endRes = dispatch(s, { type: 'EndTurn', playerId: 'p1' });
    expect(endRes.ok).toBe(true);
    expect(endRes.state.phase).toBe('AWAITING_MARKET');
  });

  it('2-slot Parallel latest_only: newest awake Major leads while older resident stays as Eclipse/Triangulation Anchor without colliding', () => {
    const raw = createGame(baseRuleset, 'l2-parallel-latest-only', {
      overrideVeil: ['SUN-ROSES-02', 'MOON-AIR-03']
    });
    const baseWithoutMajors: GameState = {
      ...raw,
      days: raw.days.filter((id) => id !== 'SUN-MAJ-04' && id !== 'MOON-MAJ-02'),
      veil: [...raw.veil.filter((id) => id !== 'SUN-MAJ-04' && id !== 'MOON-MAJ-02'), ...raw.board.parallel]
    };

    // Case 1: Sun Lighthouse (older) is awake, Reflection (newer) just arrived DORMANT -> Sun Lighthouse still leads!
    const arrivalTurn: GameState = {
      ...baseWithoutMajors,
      board: {
        ...baseWithoutMajors.board,
        parallel: ['SUN-MAJ-04', 'MOON-MAJ-02']
      },
      majorPending: [{ cardId: 'MOON-MAJ-02', dormantUntilTurn: raw.turn + 1 }]
    };
    const v1 = projectView(arrivalTurn, { role: 'player', playerId: 'p1' });
    expect(v1.activeMajorEffects.map((m) => m.id)).toEqual(['SUN-MAJ-04']);
    expect(v1.zoneVisibility.veil).toBe('hidden');
    expect(v1.players[1]!.hand).not.toBeNull();

    // Case 2: Next turn, Reflection awakens -> Reflection takes the Lead; Sun Lighthouse shifts to Anchor (no rule clash!)
    const nextTurnAwake: GameState = {
      ...arrivalTurn,
      majorPending: []
    };
    const v2 = projectView(nextTurnAwake, { role: 'player', playerId: 'p1' });
    expect(v2.activeMajorEffects.map((m) => m.id)).toEqual(['MOON-MAJ-02']);
    expect(v2.zoneVisibility).toEqual({ days: 'top_only', veil: 'top_only' });
    expect(v2.players[1]!.hand).toBeNull();
    // Both Majors still physically stand in Parallel so either can spark an Eclipse or Triangulation!
    expect(v2.board.parallel).toHaveLength(2);
  });

  it('supports comparative simulation between paired_number and any_sun_moon_opposite_realm Eclipse pairing with 0 failures', () => {
    const pairedBatch = runSimulationBatch({
      ruleset: baseRuleset,
      runs: 20,
      seedPrefix: 'l2-paired',
      policy: 'strategic-tactician',
      verifyReplaySample: 10
    });
    expect(pairedBatch.invariantFailures).toBe(0);
    expect(pairedBatch.replayFailures).toBe(0);

    const anySunMoonRuleset = cloneRulesetWithOverrides(baseRuleset, {
      id: 'nexus-92-any-sun-moon',
      majorEclipsePairingPolicy: 'any_sun_moon_opposite_realm'
    });
    const anyBatch = runSimulationBatch({
      ruleset: anySunMoonRuleset,
      runs: 20,
      seedPrefix: 'l2-any-pair',
      policy: 'strategic-tactician',
      verifyReplaySample: 10
    });
    expect(anyBatch.invariantFailures).toBe(0);
    expect(anyBatch.replayFailures).toBe(0);
    expect(anyBatch.totalEclipsesFormed).toBeGreaterThanOrEqual(pairedBatch.totalEclipsesFormed);
  });
});
