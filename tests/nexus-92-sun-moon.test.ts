import { describe, expect, it } from 'vitest';
import {
  areEclipsePair,
  buildCardCatalog,
  checkInvariants,
  createGame,
  dispatch,
  isMajorCard,
  isMinorCard,
  RULESET_PRESETS
} from '../src/engine/index.js';
import { runSimulationBatch } from '../src/sim/runner.js';

describe('Sun & Moon Nexus — 92-Card Double Deck Engine Mode (Start Small)', () => {
  const ruleset = RULESET_PRESETS['nexus-92-sun-moon']!;

  it('builds all 92 canonical cards: 36 Sun Minors (Roses/Vines/Vessels/Crystals), 36 Moon Minors, and 20 Paired Majors', () => {
    const catalog = buildCardCatalog(ruleset);
    const all = Object.values(catalog);
    expect(all).toHaveLength(92);

    const sunMinors = all.filter((c) => c.family === 'sun-minor');
    const moonMinors = all.filter((c) => c.family === 'moon-minor');
    const sunMajors = all.filter((c) => c.family === 'sun-major');
    const moonMajors = all.filter((c) => c.family === 'moon-major');

    expect(sunMinors).toHaveLength(36);
    expect(moonMinors).toHaveLength(36);
    expect(sunMajors).toHaveLength(10);
    expect(moonMajors).toHaveLength(10);

    for (const suit of ['roses', 'vines', 'vessels', 'crystals'] as const) {
      expect(sunMinors.filter((c) => c.lineageSuit === suit)).toHaveLength(9);
    }
    for (const suit of ['air', 'fire', 'water', 'earth'] as const) {
      expect(moonMinors.filter((c) => c.lineageSuit === suit)).toHaveLength(9);
    }

    // Verify Sun-Moon Major pairing across all 10 ranks (00..09)
    for (let r = 0; r <= 9; r++) {
      const rr = String(r).padStart(2, '0');
      const sun = catalog[`SUN-MAJ-${rr}`];
      const moon = catalog[`MOON-MAJ-${rr}`];
      expect(isMajorCard(sun)).toBe(true);
      expect(isMajorCard(moon)).toBe(true);
      expect(areEclipsePair(sun, moon)).toBe(true);
      expect(sun?.pairedMajorId).toBe(moon?.id);
      expect(moon?.pairedMajorId).toBe(sun?.id);
    }
  });

  it('initializes Sunlight (P1) vs Moonlight (P2) starting Aces and keeps Rank-1 Majors in Deck of Days', () => {
    const state = createGame(ruleset, 'sunmoon-init-001');
    expect(checkInvariants(state).ok).toBe(true);
    expect(state.deckCardIds).toHaveLength(92);

    const p1Ace = state.cards[state.players[0]!.lineage.cardIds[0]!]!;
    const p2Ace = state.cards[state.players[1]!.lineage.cardIds[0]!]!;
    expect(p1Ace.family).toBe('sun-minor');
    expect(p1Ace.color).toBe('red');
    expect(p2Ace.family).toBe('moon-minor');
    expect(p2Ace.color).toBe('black');

    // Reserve holds ONLY the 6 unused Minor Aces + 2 Gatekeepers (SUN-MAJ-00 The Sun & MOON-MAJ-00 The Moon) —
    // NEVER Rank-1 playable Majors (The Wise / The Daydreamer)!
    expect(state.reserve).toHaveLength(8);
    expect(state.reserve).toContain('SUN-MAJ-00');
    expect(state.reserve).toContain('MOON-MAJ-00');
    const nonGatekeeperReserve = state.reserve.filter((id) => id !== 'SUN-MAJ-00' && id !== 'MOON-MAJ-00');
    expect(nonGatekeeperReserve).toHaveLength(6);
    expect(
      nonGatekeeperReserve.every((id) => isMinorCard(state.cards[id]) && state.cards[id]!.rank === 1)
    ).toBe(true);
    expect(state.reserve).not.toContain('SUN-MAJ-01');
    expect(state.reserve).not.toContain('MOON-MAJ-01');
  });

  it('forms a Sun–Moon Eclipse when paired Sun and Moon Majors collide via Fire burn', () => {
    let state = createGame(ruleset, 'sunmoon-eclipse-test', {
      startingElements: ['air', 'water'],
      overrideHands: [
        ['SUN-VINES-09', 'SUN-VESSELS-07', 'SUN-CRYSTALS-08'],
        ['MOON-EARTH-07', 'MOON-AIR-08', 'MOON-FIRE-09']
      ],
      overrideDaysTop: [
        'SUN-ROSES-05', // Event
        'SUN-VINES-04', // Center
        'SUN-MAJ-03', // Parallel (Connection)
        'MOON-MAJ-03', // Days #1 (The Reflection — Eclipse partner!)
        'SUN-VESSELS-06',
        'MOON-EARTH-05'
      ]
    });

    expect(checkInvariants(state).ok).toBe(true);
    expect(state.board.parallel).toContain('SUN-MAJ-03');

    // Burn Event with SUN-VINES-09 (Fire) -> draws MOON-MAJ-03 -> meets SUN-MAJ-03 -> Sun-Moon Eclipse!
    const res = dispatch(state, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'fire',
      sourceCardId: 'SUN-VINES-09',
      targetZone: 'board',
      targetBoardSlots: ['event']
    });
    expect(res.ok).toBe(true);
    state = res.state;
    expect(checkInvariants(state).ok).toBe(true);
    expect(state.players[0]!.eclipseCount).toBe(1);
    expect(state.players[0]!.eclipseTrophies?.[0]?.shortLabel).toBe('☀ M03 +1');
    expect(state.veil).toContain('SUN-MAJ-03');
    expect(state.veil).toContain('MOON-MAJ-03');
  });

  it('passes a 50-run strategic-tactician & bluffing-rival simulation and deterministic replay gate with zero failures', () => {
    const strat = runSimulationBatch({
      ruleset,
      runs: 25,
      seedPrefix: 'n92-strat',
      policy: 'strategic-tactician',
      verifyReplaySample: 10
    });
    expect(strat.invariantFailures).toBe(0);
    expect(strat.replayFailures).toBe(0);
    expect(strat.runs).toBe(25);
    expect(strat.avgTurns).toBeGreaterThan(2);

    const bluff = runSimulationBatch({
      ruleset,
      runs: 25,
      seedPrefix: 'n92-bluff',
      policy: 'bluffing-rival',
      verifyReplaySample: 10
    });
    expect(bluff.invariantFailures).toBe(0);
    expect(bluff.replayFailures).toBe(0);
    expect(bluff.runs).toBe(25);
    expect(bluff.avgTurns).toBeGreaterThan(2);
  });
});
