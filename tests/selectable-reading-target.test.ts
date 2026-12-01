import { describe, expect, it } from 'vitest';
import {
  checkInvariants,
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

describe('Feature Branch: Selectable Reading Target (Left vs. Center)', () => {
  const targetPreset = RULESET_PRESETS['poker-proto-e-target-choice']!;

  it('1. Opens Turn 1 in AWAITING_TARGET_SELECTION with both Left and Center strictly concealed from both players', () => {
    const s = createGame(targetPreset, 'target-choice-001');
    expect(s.phase).toBe('AWAITING_TARGET_SELECTION');
    expect(s.currentReading).toBeNull();
    expect(checkInvariants(s).ok).toBe(true);

    const p1View = projectView(s, { role: 'player', playerId: 'p1' });
    const p2View = projectView(s, { role: 'player', playerId: 'p2' });
    expect(p1View.board.event[0]?.hidden).toBe(true);
    expect(p1View.board.center[0]?.hidden).toBe(true);
    expect(p2View.board.event[0]?.hidden).toBe(true);
    expect(p2View.board.center[0]?.hidden).toBe(true);
    expect(p1View.legalActions).toContain('ChooseReadingTarget');
    expect(p2View.legalActions).toEqual([]);
  });

  it('2. Pointing at Left swaps Left <-> Center cleanly and makes the original Left card the Reader peek target', () => {
    const s0 = createGame(targetPreset, 'target-choice-002');
    const origLeft = s0.board.event[0]!;
    const origCenter = s0.board.center[0]!;

    const s1 = mustDispatch(s0, { type: 'ChooseReadingTarget', playerId: 'p1', slot: 'event' });
    expect(s1.phase).toBe('AWAITING_READING');
    expect(s1.board.center[0]).toBe(origLeft);
    expect(s1.board.event[0]).toBe(origCenter);
    expect(s1.currentReading?.centerCardId).toBe(origLeft);

    // Reader (p2) legally sees the swapped-in Left card in Center; Event stays concealed!
    const p2View = projectView(s1, { role: 'player', playerId: 'p2' });
    expect(p2View.board.center[0]?.hidden).toBe(false);
    if (p2View.board.center[0] && !p2View.board.center[0].hidden) {
      expect(p2View.board.center[0].card.id).toBe(origLeft);
    }
    expect(p2View.board.event[0]?.hidden).toBe(true);

    // Active player (p1) still sees both concealed until Reading & decision
    const p1View = projectView(s1, { role: 'player', playerId: 'p1' });
    expect(p1View.board.center[0]?.hidden).toBe(true);
    expect(p1View.board.event[0]?.hidden).toBe(true);

    const rep = replay(
      'target-choice-002',
      targetPreset,
      s1.commandHistory.map((r) => r.command)
    );
    expect(rep.ok).toBe(true);
    expect(rep.finalState.stateHash).toBe(s1.stateHash);
  });

  it('3. Pointing at Center preserves slot positions and transitions cleanly to Reading', () => {
    const s0 = createGame(targetPreset, 'target-choice-003');
    const origLeft = s0.board.event[0]!;
    const origCenter = s0.board.center[0]!;

    const s1 = mustDispatch(s0, { type: 'ChooseReadingTarget', playerId: 'p1', slot: 'center' });
    expect(s1.phase).toBe('AWAITING_READING');
    expect(s1.board.event[0]).toBe(origLeft);
    expect(s1.board.center[0]).toBe(origCenter);
    expect(s1.currentReading?.centerCardId).toBe(origCenter);
    expect(checkInvariants(s1).ok).toBe(true);
  });

  it('4. Allows Earth peek of Left & Center BEFORE pointing, and auto-skips target selection if a Major Court enters Left Event', () => {
    // 4a: Earth peek Left + Center during AWAITING_TARGET_SELECTION -> stays in AWAITING_TARGET_SELECTION
    const s0 = createGame(targetPreset, 'target-choice-earth', {
      startingElements: ['air', 'water'],
      overrideHands: [
        ['classic-earth-05', 'classic-fire-04', 'classic-water-06'],
        ['classic-air-04', 'classic-fire-05', 'classic-earth-06']
      ]
    });
    expect(s0.phase).toBe('AWAITING_TARGET_SELECTION');
    const origEv = s0.board.event[0]!;
    const origCtr = s0.board.center[0]!;

    const sPeek = mustDispatch(s0, {
      type: 'StartEarthPeek',
      playerId: 'p1',
      sourceCardId: 'classic-earth-05',
      targetBoardSlots: ['event', 'center'],
      daysCount: 0
    });
    expect(sPeek.phase).toBe('AWAITING_EARTH_REORDER');

    // Privately reorder Left <-> Center and commit
    const sCommit = mustDispatch(sPeek, {
      type: 'CommitEarthReorder',
      playerId: 'p1',
      newOrder: [origCtr, origEv]
    });
    expect(sCommit.phase).toBe('AWAITING_TARGET_SELECTION');
    expect(sCommit.board.event[0]).toBe(origCtr);
    expect(sCommit.board.center[0]).toBe(origEv);

    // Now point at Center (no Reading bypass penalty!)
    const sRead = mustDispatch(sCommit, {
      type: 'ChooseReadingTarget',
      playerId: 'p1',
      slot: 'center'
    });
    expect(sRead.phase).toBe('AWAITING_READING');
    expect(sRead.currentReading?.centerCardId).toBe(origEv);

    // 4b: If Earth anchors a Major Court into Left Event during AWAITING_TARGET_SELECTION,
    // target selection auto-skips directly to AWAITING_READING!
    const sMaj0 = createGame(targetPreset, 'target-choice-major-skip', {
      startingElements: ['air', 'water'],
      overrideHands: [
        ['classic-earth-05', 'classic-fire-04', 'classic-water-06'],
        ['classic-air-04', 'classic-fire-05', 'classic-earth-06']
      ],
      overrideDaysTop: [
        'classic-fire-02', // Event
        'classic-water-03', // Center
        'classic-air-06', // Parallel
        'classic-air-queen' // #1 Immediate Future = Major Court!
      ]
    });
    expect(sMaj0.phase).toBe('AWAITING_TARGET_SELECTION');
    const sMajPeek = mustDispatch(sMaj0, {
      type: 'StartEarthPeek',
      playerId: 'p1',
      sourceCardId: 'classic-earth-05',
      targetBoardSlots: ['event'],
      daysCount: 1
    });
    const sMajCommit = mustDispatch(sMajPeek, {
      type: 'CommitEarthReorder',
      playerId: 'p1',
      newOrder: ['classic-air-queen', 'classic-fire-02']
    });
    // Left Event is now a Major Court -> cannot select Left as Reading target -> auto-skips to AWAITING_READING!
    expect(isMajorCard(sMajCommit.cards[sMajCommit.board.event[0]!])).toBe(true);
    expect(sMajCommit.phase).toBe('AWAITING_READING');
    expect(checkInvariants(sMajCommit).ok).toBe(true);
  });

  it('5. Passes 100-run simulation & deterministic replay gates under both strategic-tactician and bluffing-rival', () => {
    for (const policy of ['strategic-tactician', 'bluffing-rival'] as const) {
      const batch = runSimulationBatch({
        ruleset: targetPreset,
        runs: 100,
        seedPrefix: `target-sim-${policy}`,
        policy,
        verifyReplaySample: 15,
        maxSampleRuns: 5
      });
      expect(batch.invariantFailures).toBe(0);
      expect(batch.replayFailures).toBe(0);
      expect(batch.totalReadings).toBeGreaterThan(200);
    }
  });
});
