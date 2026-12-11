import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  buildTurn3TriangulationCheckpoint,
  dispatch,
  extractTriangulationResolution,
  projectView,
  replay,
  RULESET_PRESETS,
  TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE
} from '../src/engine/index.js';

describe('V2 Milestone 1 — Engine-Driven Turn-3 Triangulation Lesson (Dual-Seat, Resolution Payload & Retry)', () => {
  it('verifies both seats at Turn-3 checkpoint, private Earth peek, winning Triangulation payload, and surviving 3-slot identities', () => {
    const cp = buildTurn3TriangulationCheckpoint();
    assertInvariants(cp.state);

    expect(cp.seed).toBe('track-c-1slot-triangulation-v1');
    expect(cp.presetId).toBe('nexus-92-track-c');
    expect(cp.checkpointCommandCount).toBe(12);
    expect(cp.state.turn).toBe(3);
    expect(cp.state.phase).toBe('AWAITING_READING_DECISION');

    // 1. Intentional Sun Lighthouse (SUN-MAJ-04) behavior: both hands visible, while hidden zones remain strictly masked!
    expect(cp.p1View.activeMajorEffects.some((m) => m.id === 'SUN-MAJ-04')).toBe(true);
    expect(cp.p1View.players.find((p) => p.id === 'p2')!.hand).not.toBeNull();
    expect(cp.p2View.players.find((p) => p.id === 'p1')!.hand).not.toBeNull();

    // P2 MUST NOT see concealed Center, hidden Days order, or deterministic seed
    expect(cp.p2View.board.center[0]?.hidden).toBe(true);
    expect(cp.p2View.daysCards).toBeNull();
    expect(cp.p2View.seed).toBeNull();
    expect(cp.p2View.legalActions).toEqual([]);

    // P1 also sees concealed Center (reading only gave advice), public 'moon-major' top back, and legal Earth actions
    expect(cp.p1View.board.center[0]?.hidden).toBe(true);
    expect(cp.p1View.daysCards).toBeNull();
    expect(cp.p1View.seed).toBeNull();
    expect(cp.p1View.daysTopBackGroup).toBe('moon-major');
    expect(cp.p1View.legalActions).toContain('StartEarthPeek');

    // Anchored Sun Majors stand cleanly in Event and Parallel (strictly 1 card per slot)
    expect(cp.p1View.board.event[0]?.hidden).toBe(false);
    if (cp.p1View.board.event[0] && !cp.p1View.board.event[0].hidden) {
      expect(cp.p1View.board.event[0].card.id).toBe('SUN-MAJ-07');
    }
    expect(cp.p1View.board.parallel[0]?.hidden).toBe(false);
    if (cp.p1View.board.parallel[0] && !cp.p1View.board.parallel[0].hidden) {
      expect(cp.p1View.board.parallel[0].card.id).toBe('SUN-MAJ-04');
    }

    // 2. Spend Earth (MOON-EARTH-06) -> private peek for P1 ONLY
    const peekRes = dispatch(cp.state, cp.earthPeekCommand);
    expect(peekRes.ok, peekRes.ok ? '' : peekRes.error.message).toBe(true);
    if (!peekRes.ok) throw new Error(peekRes.error.message);
    assertInvariants(peekRes.state);

    const p1Peek = projectView(peekRes.state, { role: 'player', playerId: 'p1' });
    const p2Peek = projectView(peekRes.state, { role: 'player', playerId: 'p2' });

    expect(p1Peek.phase).toBe('AWAITING_EARTH_REORDER');
    expect(p1Peek.pendingEarthReorder?.cards?.map((c) => c.id)).toEqual([
      'SUN-ROSES-08',
      'MOON-MAJ-04'
    ]);
    expect(p1Peek.legalActions).toEqual(['CommitEarthReorder']);

    // P2 MUST NOT see P1's Earth peek, concealed Center, hidden Days order, or seed
    expect(p2Peek.pendingEarthReorder?.cards).toBeNull();
    expect(p2Peek.board.center[0]?.hidden).toBe(true);
    expect(p2Peek.daysCards).toBeNull();
    expect(p2Peek.seed).toBeNull();
    expect(p2Peek.legalActions).toEqual([]);

    // 3. Winning CommitEarthReorder: put Split Moon Tower (MOON-MAJ-04) in Center -> atomic Triangulation FIRST!
    const winRes = dispatch(peekRes.state, cp.winningCommitCommand);
    expect(winRes.ok, winRes.ok ? '' : winRes.error.message).toBe(true);
    if (!winRes.ok) throw new Error(winRes.error.message);
    const winState = winRes.state;
    assertInvariants(winState);

    expect(winState.status).toBe('completed');
    expect(winState.outcome?.reason).toBe('triangulation_victory');
    expect(winState.outcome?.winnerIds).toEqual(['p1']);
    expect(winState.players[0]!.eclipseCount).toBe(0);
    expect(winState.events.some((e) => e.type === 'EclipseFormed')).toBe(false);

    // Strictly 3 Board cards survive cleanup with exact slot identities!
    expect(winState.board.event).toEqual(['SUN-MAJ-07']);
    expect(winState.board.center).toEqual(['MOON-MAJ-04']);
    expect(winState.board.parallel).toEqual(['SUN-MAJ-04']);

    // Authoritative resolution payload carries slotCards + preemptedEclipseKind + preemptedEclipsePairIds
    const resolution = extractTriangulationResolution(winState);
    expect(resolution).toEqual({
      cardIds: ['SUN-MAJ-07', 'MOON-MAJ-04', 'SUN-MAJ-04'],
      slotCards: {
        event: 'SUN-MAJ-07',
        center: 'MOON-MAJ-04',
        parallel: 'SUN-MAJ-04'
      },
      preemptedEclipsePairIds: ['SUN-MAJ-04', 'MOON-MAJ-04'],
      preemptedEclipseKind: 'grand_mirror',
      opensNexus: false,
      nexusCycleCount: 0
    });

    // Both player views receive the public resolution event & surviving 3-slot board without hidden Days/seed
    const p1Win = projectView(winState, { role: 'player', playerId: 'p1' });
    const p2Win = projectView(winState, { role: 'player', playerId: 'p2' });
    for (const view of [p1Win, p2Win]) {
      expect(view.daysCards).toBeNull();
      expect(view.seed).toBeNull();
      expect(view.legalActions).toEqual([]);
      expect(view.board.event[0]?.hidden).toBe(false);
      expect(view.board.center[0]?.hidden).toBe(false);
      expect(view.board.parallel[0]?.hidden).toBe(false);
      const triEv = [...view.events].reverse().find((e) => e.type === 'TriangulationCompleted');
      expect(triEv?.payload).toEqual(resolution);
    }

    // Full deterministic replay check from Turn 1 matches exact final stateHash
    const fullRep = replay(
      TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE.seed,
      RULESET_PRESETS[TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE.presetId]!,
      TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE.commands,
      TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE.options
    );
    expect(fullRep.ok).toBe(true);
    expect(fullRep.finalState.stateHash).toBe(winState.stateHash);
  });

  it('handles wrong legal Earth choice cleanly and retries by restoring immutable Turn-3 checkpoint (no reducer undo)', () => {
    const cp = buildTurn3TriangulationCheckpoint();

    // 1. Spend Earth, then make the WRONG legal choice (leave SUN-ROSES-08 in Center, MOON-MAJ-04 on Days #1)
    const peekRes = dispatch(cp.state, cp.earthPeekCommand);
    expect(peekRes.ok).toBe(true);
    if (!peekRes.ok) throw new Error(peekRes.error.message);

    const wrongRes = dispatch(peekRes.state, cp.wrongLegalCommitCommand);
    expect(wrongRes.ok, wrongRes.ok ? '' : wrongRes.error.message).toBe(true);
    if (!wrongRes.ok) throw new Error(wrongRes.error.message);
    assertInvariants(wrongRes.state);

    // Wrong choice does NOT win or trigger Eclipse; Earth card was consumed into Veil; returns to reading decision
    expect(wrongRes.state.status).toBe('playing');
    expect(wrongRes.state.phase).toBe('AWAITING_READING_DECISION');
    expect(wrongRes.state.board.event).toEqual(['SUN-MAJ-07']);
    expect(wrongRes.state.board.center).toEqual(['SUN-ROSES-08']);
    expect(wrongRes.state.board.parallel).toEqual(['SUN-MAJ-04']);
    expect(wrongRes.state.days[0]).toBe('MOON-MAJ-04');
    expect(wrongRes.state.veil).toContain('MOON-EARTH-06');
    expect(wrongRes.state.players[0]!.effectUsedThisTurn).toBe(true);
    expect(extractTriangulationResolution(wrongRes.state)).toBeNull();

    // Seat privacy still holds after wrong legal choice
    const p2AfterWrong = projectView(wrongRes.state, { role: 'player', playerId: 'p2' });
    expect(p2AfterWrong.board.center[0]?.hidden).toBe(true);
    expect(p2AfterWrong.daysCards).toBeNull();
    expect(p2AfterWrong.seed).toBeNull();

    // 2. Lesson retry restores immutable Turn-3 checkpoint (pure replay, zero reducer undo!)
    const retryCp = buildTurn3TriangulationCheckpoint();
    expect(retryCp.state.stateHash).toBe(cp.state.stateHash);
    expect(retryCp.state.players[0]!.hand).toContain('MOON-EARTH-06');
    expect(retryCp.state.players[0]!.effectUsedThisTurn).toBe(false);

    // 3. Replaying the correct choice from the restored checkpoint achieves exact triangulation_victory!
    const peekAgain = dispatch(retryCp.state, retryCp.earthPeekCommand);
    expect(peekAgain.ok).toBe(true);
    if (!peekAgain.ok) throw new Error(peekAgain.error.message);
    const winAgain = dispatch(peekAgain.state, retryCp.winningCommitCommand);
    expect(winAgain.ok).toBe(true);
    if (!winAgain.ok) throw new Error(winAgain.error.message);
    assertInvariants(winAgain.state);

    expect(winAgain.state.outcome?.reason).toBe('triangulation_victory');
    expect(winAgain.state.outcome?.winnerIds).toEqual(['p1']);
    expect(extractTriangulationResolution(winAgain.state)?.preemptedEclipseKind).toBe('grand_mirror');
  });
});
