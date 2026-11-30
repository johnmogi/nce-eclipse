import { describe, expect, it } from 'vitest';
import {
  checkInvariants,
  createGame,
  dispatch,
  projectView,
  RULESET_PRESETS,
  type Command,
  type GameState
} from '../src/engine/index.js';
import { advanceAutomatedStepsUntilHumanTurn } from '../src/sim/botController.js';

function mustDispatch(state: GameState, cmd: Command): GameState {
  const res = dispatch(state, cmd);
  if (!res.ok) {
    throw new Error(`Expected ${cmd.type} to succeed, got ${res.error.code}: ${res.error.message}`);
  }
  return res.state;
}

describe('RD-21 — Reading-First Turn Entry & Elemental Reading Bypass', () => {
  const classic = RULESET_PRESETS['poker-proto-e']!;

  it('1. Opens Turn 1 directly in AWAITING_READING (and Human vs Bot lands immediately on AWAITING_READING_DECISION with zero Get Reading click)', () => {
    const fresh = createGame(classic, 'rd21-entry-01');
    expect(fresh.phase).toBe('AWAITING_READING');
    expect(fresh.currentReading?.readerId).toBe('p2');
    expect(fresh.board.event).toHaveLength(1);
    expect(fresh.board.center).toHaveLength(1);
    expect(fresh.board.parallel).toHaveLength(1);

    const booted = advanceAutomatedStepsUntilHumanTurn(fresh, {
      mode: 'human-vs-bot',
      humanPlayerId: 'p1',
      botPolicy: 'bluffing-rival',
      fastTestAutoHumanReading: false
    });
    expect(booted.state.phase).toBe('AWAITING_READING_DECISION');
    expect(booted.state.currentReading?.advice).toMatch(/good|bad/);

    const p1View = projectView(booted.state, { role: 'player', playerId: 'p1' });
    expect(p1View.legalActions).toContain('PursueCenter');
    expect(p1View.legalActions).toContain('DiscardCenter');
    expect(p1View.legalActions).toContain('UseElementalEffect');
    expect(checkInvariants(booted.state).ok).toBe(true);
  });

  it('2. Elemental effect on Event/Days/Parallel after Reading preserves the Reading and Reader reward', () => {
    let s = createGame(classic, 'rd21-non-center-effect', {
      startingElements: ['air', 'water'],
      overrideHands: [
        ['classic-fire-04', 'classic-earth-05', 'classic-water-06'],
        ['classic-earth-09', 'classic-water-08', 'classic-fire-08']
      ],
      overrideDaysTop: [
        'classic-air-05',   // T1 Event (to be burned)
        'classic-air-03',   // T1 Center (3♠ -> evolves P1!)
        'classic-earth-06', // T1 Parallel
        'classic-earth-08'  // Replacement Event (8♦ Treasure!)
      ]
    });

    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'good' });
    expect(s.phase).toBe('AWAITING_READING_DECISION');

    // P1 burns concealed Event (5♠) with Fire (4♣) after Reading -> Event refills with 8♦, Reading stays live!
    s = mustDispatch(s, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'fire',
      sourceCardId: 'classic-fire-04',
      targetZone: 'board',
      targetBoardSlots: ['event']
    });
    expect(s.phase).toBe('AWAITING_READING_DECISION');
    expect(s.currentReading?.advice).toBe('good');
    expect(s.board.event).toEqual(['classic-earth-08']);
    expect(s.eventRevealed).toBe(false);
    expect(s.centerRevealed).toBe(false);
    expect(s.players[0]!.effectUsedThisTurn).toBe(true);

    // P1 follows GOOD -> claims 3♠ -> P2 still earns Reader Bonus!
    s = mustDispatch(s, { type: 'PursueCenter', playerId: 'p1' });
    s = mustDispatch(s, { type: 'ResolveEvent', playerId: 'p1', sacrificeCardIds: [] });
    expect(s.players[0]!.lineage.rank).toBe(3);
    expect(s.players[1]!.pendingReaderBonuses).toHaveLength(1);
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('3. Fire on Center after Reading is a PAID BYPASS: consumes card -> cancels Reading (no reward) -> refills Center -> immediately flips Center + Event (no free Reject)', () => {
    let s = createGame(classic, 'rd21-fire-bypass-center', {
      startingElements: ['air', 'water'],
      overrideHands: [
        ['classic-fire-04', 'classic-earth-05', 'classic-water-06'],
        ['classic-earth-09', 'classic-water-08', 'classic-fire-08']
      ],
      overrideDaysTop: [
        'classic-earth-08', // T1 Event (8♦ Treasure)
        'classic-water-03', // T1 Center (bad off-color card read by P2)
        'classic-earth-06', // T1 Parallel
        'classic-air-02'    // Replacement Center drawn on bypass!
      ]
    });

    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });
    expect(s.phase).toBe('AWAITING_READING_DECISION');

    // P1 pays 4♣ (Fire) to burn Center (3♥) directly -> bypasses Reading!
    s = mustDispatch(s, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'fire',
      sourceCardId: 'classic-fire-04',
      targetZone: 'board',
      targetBoardSlots: ['center']
    });

    // Must immediately flip replacement Center (2♠) + Left Event (8♦) into AWAITING_EVENT_RESOLUTION!
    expect(s.phase).toBe('AWAITING_EVENT_RESOLUTION');
    expect(s.currentReading).toBeNull();
    expect(s.board.center).toEqual(['classic-air-02']);
    expect(s.centerRevealed).toBe(true);
    expect(s.board.event).toEqual(['classic-earth-08']);
    expect(s.eventRevealed).toBe(true);
    expect(s.veil).toContain('classic-fire-04'); // Paid Fire card cost
    expect(s.veil).toContain('classic-water-03'); // Burned original read Center
    // Reader gets NO reward because Reading was bypassed
    expect(s.players[1]!.pendingReaderBonuses).toHaveLength(0);
    expect(s.readingHistory.at(-1)?.readerReward).toBe('withheld');
    expect(s.readingHistory.at(-1)?.readerRewardReason).toBe('center_removed_by_elemental');

    // Cannot Reject & Redraw after bypass!
    const illegalReject = dispatch(s, { type: 'DiscardCenter', playerId: 'p1' });
    expect(illegalReject.ok).toBe(false);
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('4. Earth on Center after Reading: leaving Center unchanged keeps Reading intact, while swapping Center triggers the Paid Bypass & immediate flip', () => {
    const base = createGame(classic, 'rd21-earth-center', {
      startingElements: ['air', 'water'],
      overrideHands: [
        ['classic-earth-07', 'classic-fire-05', 'classic-water-06'], // 7♦ = 3 VP Earth
        ['classic-earth-08', 'classic-water-08', 'classic-fire-08']
      ],
      overrideDaysTop: [
        'classic-earth-06', // Event (6♦ Barrier)
        'classic-water-04', // Center (4♥)
        'classic-fire-06',  // Parallel
        'classic-air-03'    // Days #1 (3♠!)
      ]
    });
    const afterRead = mustDispatch(base, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });

    // Branch A: Earth peeks Center + Days #1 and leaves 4♥ in Center -> Reading stays live!
    let sKeep = mustDispatch(afterRead, {
      type: 'StartEarthPeek',
      playerId: 'p1',
      sourceCardId: 'classic-earth-07',
      targetBoardSlots: ['center'],
      daysCount: 1
    });
    sKeep = mustDispatch(sKeep, {
      type: 'CommitEarthReorder',
      playerId: 'p1',
      newOrder: ['classic-water-04', 'classic-air-03']
    });
    expect(sKeep.phase).toBe('AWAITING_READING_DECISION');
    expect(sKeep.currentReading?.advice).toBe('bad');
    expect(sKeep.centerRevealed).toBe(false);
    expect(sKeep.eventRevealed).toBe(false);
    expect(checkInvariants(sKeep).ok).toBe(true);

    // Branch B: Earth swaps 3♠ into Center -> Paid Bypass cancels Reading & flips 3♠ + 6♦ Barrier immediately!
    let sSwap = mustDispatch(afterRead, {
      type: 'StartEarthPeek',
      playerId: 'p1',
      sourceCardId: 'classic-earth-07',
      targetBoardSlots: ['center'],
      daysCount: 1
    });
    sSwap = mustDispatch(sSwap, {
      type: 'CommitEarthReorder',
      playerId: 'p1',
      newOrder: ['classic-air-03', 'classic-water-04']
    });
    expect(sSwap.phase).toBe('AWAITING_EVENT_RESOLUTION');
    expect(sSwap.currentReading).toBeNull();
    expect(sSwap.board.center).toEqual(['classic-air-03']);
    expect(sSwap.centerRevealed).toBe(true);
    expect(sSwap.eventRevealed).toBe(true);
    expect(sSwap.readingHistory.at(-1)?.readerReward).toBe('withheld');
    expect(sSwap.readingHistory.at(-1)?.readerRewardReason).toBe('center_altered_by_elemental');
    expect(checkInvariants(sSwap).ok).toBe(true);
  });
});
