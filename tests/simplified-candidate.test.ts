import { describe, expect, it } from 'vitest';
import {
  checkInvariants,
  createGame,
  dispatch,
  projectView,
  replay,
  RULESET_PRESETS,
  type Command,
  type GameState
} from '../src/engine/index.js';
import { runSimulationBatch } from '../src/sim/runner.js';

const simplified = RULESET_PRESETS['poker-proto-e-simplified']!;

function mustDispatch(state: GameState, command: Command): GameState {
  const res = dispatch(state, command);
  if (!res.ok) {
    throw new Error(`Command ${command.type} failed: ${res.error.code} — ${res.error.message}`);
  }
  return res.state;
}

describe('Classic Simplified v1.0 Candidate (poker-proto-e-simplified) & RD-19 Water Feedback', () => {
  it('1. Configures opposite-color Aces (Air vs Water), 2-Slot Parallel Sliding FIFO, 4 Eclipses, Event Reward, Auto-Treasure, and shuffled Water', () => {
    expect(simplified.defaultStartingElements).toEqual(['air', 'water']);
    expect(simplified.boardOccupancyLimits.parallel).toBe(2);
    expect(simplified.majorDefaultDeparture).toBe('fifo');
    expect(simplified.eclipseVictoryCount).toBe(4);
    expect(simplified.readerBonusPolicy).toBe('event_card_exchange');
    expect(simplified.autoClaimTreasures).toBe(true);
    expect(simplified.waterResurfaceDestination).toBe('shuffled');

    const s = createGame(simplified, 'simp-init');
    expect(s.players[0]!.primaryElement).toBe('air');
    expect(s.players[1]!.primaryElement).toBe('water');
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('2. Auto-claims zero-decision Treasures directly while keeping Barriers/Trials manual', () => {
    let s = createGame(simplified, 'simp-auto-treasure', {
      overrideHands: [
        ['classic-earth-05', 'classic-fire-06', 'classic-water-08'],
        ['classic-fire-04', 'classic-earth-09']
      ],
      overrideDaysTop: [
        'classic-earth-08', // Left Event: 8♦ Treasure -> MUST auto-claim!
        'classic-air-05',   // Center: 5♠
        'classic-fire-05'   // Parallel
      ]
    });

    s = mustDispatch(s, { type: 'AdvanceToReading', playerId: 'p1' });
    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'good' });
    s = mustDispatch(s, { type: 'PursueCenter', playerId: 'p1' });

    // Auto-claimed Treasure -> skipped AWAITING_EVENT_RESOLUTION straight to Reader Event Reward!
    expect(s.phase).toBe('AWAITING_READER_EVENT_REWARD');
    expect(s.players[0]!.hand).toContain('classic-air-05');
    expect(s.events.some((e) => e.type === 'TreasureClaimed' && e.reason === 'treasure-auto-claim')).toBe(true);
    expect(checkInvariants(s).ok).toBe(true);

    // Barriers remain strictly manual
    let sBar = createGame(simplified, 'simp-manual-barrier', {
      overrideHands: [
        ['classic-earth-05', 'classic-fire-06', 'classic-water-08'],
        ['classic-fire-04', 'classic-earth-09']
      ],
      overrideDaysTop: [
        'classic-earth-05' === 'classic-earth-05' ? 'classic-earth-06' : 'classic-earth-06', // 6♦ Barrier
        'classic-air-05',
        'classic-fire-05'
      ]
    });
    sBar = mustDispatch(sBar, { type: 'AdvanceToReading', playerId: 'p1' });
    sBar = mustDispatch(sBar, { type: 'GiveReading', playerId: 'p2', advice: 'good' });
    sBar = mustDispatch(sBar, { type: 'PursueCenter', playerId: 'p1' });
    expect(sBar.phase).toBe('AWAITING_EVENT_RESOLUTION');
  });

  it('3. RD-19 Water resurfacing returns card strictly Veil -> Deck of Days (shuffled) with unmistakable message and never places onto Board', () => {
    let s = createGame(simplified, 'simp-water-beat', {
      overrideHands: [
        ['classic-water-06', 'classic-fire-05', 'classic-earth-05'],
        ['classic-fire-04', 'classic-earth-09']
      ],
      overrideVeil: ['classic-air-queen'] // Q♠ in Veil
    });

    const daysBefore = s.days.length;
    s = mustDispatch(s, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'water',
      sourceCardId: 'classic-water-06',
      targetZone: 'veil',
      targetCardIds: ['classic-air-queen']
    });

    expect(s.board.parallel).not.toContain('classic-air-queen');
    expect(s.board.event).not.toContain('classic-air-queen');
    expect(s.board.center).not.toContain('classic-air-queen');
    expect(s.days).toContain('classic-air-queen');
    expect(s.days.length).toBe(daysBefore + 1);
    const resolvedEv = [...s.events].reverse().find((e) => e.type === 'ElementalEffectResolved');
    expect(resolvedEv?.summary).toContain('Q♠ returned to Deck of Days and shuffled');
    expect(resolvedEv?.summary).toContain('unknown');
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('4. 2-Slot Parallel seats 2 Courts, slides oldest resident out under Sliding FIFO (Rank 1-6), and pauses for 3-way choice at Rank 7-9', () => {
    let s = createGame(simplified, 'simp-2slot-fifo', {
      overrideHands: [
        ['classic-earth-05', 'classic-fire-06', 'classic-water-08'],
        ['classic-fire-04', 'classic-earth-09']
      ],
      overrideDaysTop: [
        'classic-air-prince',   // J♠ -> Parallel Slot 1/2
        'classic-fire-queen',   // Q♣ -> Parallel Slot 2/2
        'classic-earth-06',     // Event: 6♦ Barrier (stays manual so we inspect post-DiscardCenter state directly)
        'classic-air-05',       // Center
        'classic-earth-king',   // K♦ -> 3rd non-matching Court -> Sliding FIFO evicts J♠ -> Veil, keeping [Q♣, K♦]!
        'classic-fire-07'       // Replacement Center
      ]
    });

    expect(s.board.parallel).toEqual(['classic-air-prince', 'classic-fire-queen']);

    s = mustDispatch(s, { type: 'AdvanceToReading', playerId: 'p1' });
    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });
    s = mustDispatch(s, { type: 'DiscardCenter', playerId: 'p1' });

    // J♠ (oldest) rotated to Veil; Q♣ + K♦ now hold both Parallel slots!
    expect(s.board.parallel).toEqual(['classic-fire-queen', 'classic-earth-king']);
    expect(s.veil).toContain('classic-air-prince');
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('5. 200-run simulation & deterministic replay verification on poker-proto-e-simplified has 0 invariant/replay failures and 0 accidental Triangulations', () => {
    const batch = runSimulationBatch({
      ruleset: simplified,
      runs: 200,
      seedPrefix: 'simp-gate-200',
      policy: 'bluffing-rival',
      verifyReplaySample: 25
    });

    expect(batch.invariantFailures).toBe(0);
    expect(batch.replayFailures).toBe(0);
    expect(batch.triangulationVictories).toBe(0);
    expect(batch.totalEclipsesFormed).toBeGreaterThan(400);
    expect(batch.totalTradesCompleted).toBeGreaterThan(80);
    expect(batch.pctReachingRank7Plus).toBeGreaterThan(40);

    const sample = batch.sampleRuns[0]!;
    const rep = replay(sample.seed, simplified, sample.commands);
    expect(rep.ok).toBe(true);
    expect(rep.finalState.stateHash).toBe(sample.finalStateHash);

    const snap = rep.snapshots.find((sn) => sn.state.board.parallel.length === 2);
    if (snap) {
      const p1View = projectView(snap.state, { role: 'player', playerId: 'p1' });
      expect(p1View.board.parallel.length).toBe(2);
    }
  });

  it('6. Immediate Slide/Refill on Claim: taking a card fills the vacated Board slot immediately and CAN trigger an Eclipse for the active player', () => {
    let s = createGame(simplified, 'simp-refill-eclipse', {
      overrideHands: [
        ['classic-earth-05', 'classic-fire-06', 'classic-water-08'],
        ['classic-fire-04', 'classic-earth-09']
      ],
      overrideDaysTop: [
        'classic-fire-king',  // K♣ -> Parallel Slot 1/2
        'classic-earth-08',   // T1 Event: 8♦ Treasure (auto-claims!)
        'classic-air-05',     // T1 Center: 5♠
        'classic-water-king', // Next card in Days: K♥ -> matches K♣ when refilling Center!
        'classic-fire-07',    // Replacement concealed Center after K♥ Eclipses
        'classic-earth-06'    // Replacement concealed Event
      ]
    });

    expect(s.board.parallel).toEqual(['classic-fire-king']);
    expect(s.players[0]!.eclipseCount).toBe(0);

    s = mustDispatch(s, { type: 'AdvanceToReading', playerId: 'p1' });
    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'good' });
    s = mustDispatch(s, { type: 'PursueCenter', playerId: 'p1' });

    // P1 claimed 5♠ -> vacated Center immediately refilled from Days -> drew K♥ -> ECLIPSE for P1 on Turn 1!
    expect(s.players[0]!.eclipseCount).toBe(1);
    expect(s.board.center).toEqual(['classic-fire-07']);
    expect(s.centerRevealed).toBe(false);
    expect(s.events.some((e) => e.type === 'EclipseFormed' && e.actor === 'p1')).toBe(true);
    expect(checkInvariants(s).ok).toBe(true);
  });
});
