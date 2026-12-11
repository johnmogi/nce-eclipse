import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  checkInvariants,
  createGame,
  dispatch,
  projectView,
  replay,
  RULESET_PRESETS,
  TRACK_C_GRAND_MIRROR_ECLIPSE_FIXTURE,
  TRACK_C_STANDARD_ECLIPSE_FIXTURE,
  TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE,
  type Command,
  type GameState
} from '../src/engine/index.js';
import { runSingleSimulation } from '../src/sim/runner.js';
import { chooseStrategicTacticianCommand, isMajorBackGroup } from '../src/sim/strategicAgent.js';

function assertStrictThreeSlotBoard(state: GameState): void {
  expect(state.board.event.length).toBeLessThanOrEqual(1);
  expect(state.board.center.length).toBeLessThanOrEqual(1);
  expect(state.board.parallel.length).toBeLessThanOrEqual(1);
  const totalBoardCards =
    state.board.event.length + state.board.center.length + state.board.parallel.length;
  expect(totalBoardCards).toBeLessThanOrEqual(3);
  expect(state.phase).not.toBe('AWAITING_MAJOR_CHAIN_LOCK');
}

function assertDualSeatVisibilityIntegrity(state: GameState): {
  p1: ReturnType<typeof projectView>;
  p2: ReturnType<typeof projectView>;
} {
  const p1 = projectView(state, { role: 'player', playerId: 'p1' });
  const p2 = projectView(state, { role: 'player', playerId: 'p2' });

  // Neither player may EVER see raw Days deck faces or seed
  expect(p1.daysCards).toBeNull();
  expect(p2.daysCards).toBeNull();
  expect(p1.seed).toBeNull();
  expect(p2.seed).toBeNull();

  // Opponent hand privacy (unless Sun Lighthouse SUN-MAJ-04 is awake on Board!)
  const lighthouseAwake = p1.activeMajorEffects.some((m) => m.id === 'SUN-MAJ-04');
  if (!lighthouseAwake) {
    expect(p1.players.find((p) => p.id === 'p2')!.hand).toBeNull();
    expect(p2.players.find((p) => p.id === 'p1')!.hand).toBeNull();
  }

  // Strictly one player has legal actions during non-Market active phases
  if (state.status === 'playing' && state.phase !== 'AWAITING_MARKET') {
    const p1CanAct = p1.legalActions.length > 0;
    const p2CanAct = p2.legalActions.length > 0;
    expect(p1CanAct !== p2CanAct).toBe(true);
  }

  // Earth peek cards are strictly private to the caster
  if (state.phase === 'AWAITING_EARTH_REORDER' && state.pendingEarthReorder) {
    const caster = state.pendingEarthReorder.playerId;
    if (caster === 'p1') {
      expect(p1.pendingEarthReorder?.cards).not.toBeNull();
      expect(p2.pendingEarthReorder?.cards).toBeNull();
    } else {
      expect(p2.pendingEarthReorder?.cards).not.toBeNull();
      expect(p1.pendingEarthReorder?.cards).toBeNull();
    }
  }

  // Reader peek is strictly private to the designated Reader during AWAITING_READING
  if (state.phase === 'AWAITING_READING' && state.currentReading) {
    const readerId = state.currentReading.readerId;
    if (readerId === 'p2') {
      expect(p2.board.center[0]?.hidden).toBe(false);
      expect(p1.board.center[0]?.hidden).toBe(true);
      expect(p2.legalActions).toEqual(['GiveReading']);
      expect(p1.legalActions).toEqual([]);
    } else {
      expect(p1.board.center[0]?.hidden).toBe(false);
      expect(p2.board.center[0]?.hidden).toBe(true);
      expect(p1.legalActions).toEqual(['GiveReading']);
      expect(p2.legalActions).toEqual([]);
    }
  }

  return { p1, p2 };
}

describe('Level 1 Track C — Core 1·1·1 Board, Dual-Seat Fixtures, Regressions & Lab 2-Slot Separation', () => {
  it('Regression 1A: reproduces jarvis-rebaseline-dec10-0004 cleanly with strategic-tactician and respects Garden Gates', () => {
    const preset = RULESET_PRESETS['nexus-92-sun-moon']!;
    const report = runSingleSimulation(preset, 'jarvis-rebaseline-dec10-0004', 'strategic-tactician', {
      verifyReplay: true
    });
    expect(report.invariantOk).toBe(true);
    expect(report.replayVerified).toBe(true);
    expect(report.outcomeReason).not.toBe('step_limit');

    let s = createGame(preset, 'garden-gates-bot-guard', {
      startingElements: ['earth', 'air'],
      overrideHands: [
        ['SUN-CRYSTALS-05', 'SUN-CRYSTALS-02', 'SUN-ROSES-02'],
        ['MOON-AIR-06', 'MOON-FIRE-05', 'MOON-WATER-04']
      ],
      overrideDaysTop: [
        'SUN-VESSELS-08',
        'SUN-VESSELS-03',
        'MOON-MAJ-05', // Garden Gates (awakens Turn 2)
        'MOON-FIRE-04',
        'MOON-AIR-08',
        'SUN-MAJ-04',
        'MOON-MAJ-06',
        'SUN-VESSELS-04'
      ]
    });

    let sawAwakeGardenGates = false;
    for (let step = 0; step < 30 && s.status === 'playing'; step++) {
      const actorId =
        s.phase === 'AWAITING_READING' && s.currentReading
          ? s.currentReading.readerId
          : s.phase === 'AWAITING_MAJOR_CONTENTION' && s.pendingMajorContention
            ? s.pendingMajorContention.playerId
            : s.activePlayerId;
      const view = projectView(s, { role: 'player', playerId: actorId });
      if (view.zoneAccess.disableBoardEarthReorder) {
        sawAwakeGardenGates = true;
      }
      const cmd = chooseStrategicTacticianCommand(view, actorId);
      expect(cmd).not.toBeNull();
      if (view.zoneAccess.disableBoardEarthReorder && cmd) {
        if (cmd.type === 'StartEarthPeek') {
          expect(cmd.targetBoardSlots ?? []).toHaveLength(0);
          expect(cmd.daysCount ?? 0).toBeLessThanOrEqual(1);
        }
        if (cmd.type === 'UseElementalEffect' && cmd.element === 'earth') {
          expect(cmd.targetZone).toBe('days');
          expect(cmd.daysCount ?? 0).toBeLessThanOrEqual(1);
        }
      }
      const res = dispatch(s, cmd!);
      expect(res.ok, res.ok ? '' : res.error.message).toBe(true);
      if (!res.ok) break;
      s = res.state;
      assertInvariants(s);
    }
    expect(sawAwakeGardenGates).toBe(true);
  });

  it('Regression 1B: recognizes sun-major and moon-major public backs using strictly masked player views', () => {
    expect(isMajorBackGroup('major')).toBe(true);
    expect(isMajorBackGroup('sun-major')).toBe(true);
    expect(isMajorBackGroup('moon-major')).toBe(true);
    expect(isMajorBackGroup('minor')).toBe(false);
    expect(isMajorBackGroup('sun-minor')).toBe(false);
    expect(isMajorBackGroup('moon-minor')).toBe(false);

    const preset = RULESET_PRESETS['nexus-92-track-c']!;
    const state = createGame(preset, 'sun-moon-major-back-detect', {
      startingElements: ['earth', 'air'],
      overrideHands: [
        ['MOON-EARTH-05', 'MOON-WATER-02', 'SUN-ROSES-06'],
        ['MOON-AIR-06', 'MOON-FIRE-04', 'SUN-VESSELS-03']
      ],
      overrideDaysTop: [
        'SUN-VESSELS-05',
        'MOON-AIR-03',
        'SUN-MAJ-04',
        'MOON-MAJ-07', // Public moon-major back on #1 Days
        'SUN-VESSELS-07'
      ]
    });

    const masked = projectView(state, { role: 'player', playerId: 'p1' });
    expect(masked.daysCards).toBeNull();
    expect(masked.daysBrowserItems[0]?.hidden).toBe(true);
    expect(masked.daysBrowserItems[0]?.backGroup).toBe('moon-major');

    const cmd = chooseStrategicTacticianCommand(masked, 'p1');
    expect(cmd?.type).toBe('StartEarthPeek');
    if (cmd?.type === 'StartEarthPeek') {
      expect(cmd.targetBoardSlots).toEqual(['event']);
      expect(cmd.daysCount).toBe(1);
    }
  });

  it('1-Slot Fixture A: Standard Eclipse (+1 VP) with 1 Major in Parallel + 1 in Event, Water to top, strictly <= 3 Board cards, both seats verified', () => {
    const f = TRACK_C_STANDARD_ECLIPSE_FIXTURE;
    const preset = RULESET_PRESETS[f.presetId]!;
    let state = createGame(preset, f.seed, f.options);
    assertInvariants(state);
    assertStrictThreeSlotBoard(state);
    assertDualSeatVisibilityIntegrity(state);

    for (const cmd of f.commands) {
      const res = dispatch(state, cmd);
      expect(res.ok, res.ok ? '' : res.error.message).toBe(true);
      if (!res.ok) throw new Error(res.error.message);
      state = res.state;
      assertInvariants(state);
      assertStrictThreeSlotBoard(state);
      assertDualSeatVisibilityIntegrity(state);
    }

    const ecl = state.events.find((e) => e.type === 'EclipseFormed');
    expect(ecl?.payload?.eclipseKind).toBe('standard');
    expect(ecl?.payload?.courtBonusVP).toBe(1);
    expect(state.players[0]!.eclipseCount).toBe(1);
    expect(state.players[0]!.eclipseBonusVP).toBe(1);
    expect(state.players[0]!.championPatronId).toBe('SUN-MAJ-01');
    expect(state.catalystTriggered).toBe(true);
    expect(state.veil).toContain('SUN-MAJ-04');
    expect(state.veil).toContain('MOON-MAJ-02');

    // Verify deterministic replay
    const rep = replay(f.seed, preset, f.commands, f.options);
    expect(rep.ok).toBe(true);
    expect(rep.finalState.stateHash).toBe(state.stateHash);

    // Also verify Water resurfaces directly to TOP of Deck of Days (days[0]) on Turn 2 or via bonus:
    // Start a fresh state with Water in hand after Eclipse is in Veil
    const waterState = createGame(preset, 'water-top-check', {
      startingElements: ['earth', 'air'],
      overrideHands: [
        ['MOON-WATER-04', 'MOON-EARTH-05', 'SUN-ROSES-06'],
        ['MOON-FIRE-06', 'SUN-VESSELS-02', 'SUN-CRYSTALS-03']
      ],
      overrideDaysTop: ['SUN-VESSELS-06', 'MOON-AIR-02', 'SUN-VESSELS-08'],
      overrideVeil: ['SUN-MAJ-04']
    });
    const wRes = dispatch(waterState, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'water',
      sourceCardId: 'MOON-WATER-04',
      targetZone: 'veil',
      targetCardIds: ['SUN-MAJ-04']
    });
    expect(wRes.ok, wRes.ok ? '' : wRes.error.message).toBe(true);
    if (wRes.ok) {
      expect(wRes.state.days[0]).toBe('SUN-MAJ-04');
      assertInvariants(wRes.state);
      assertStrictThreeSlotBoard(wRes.state);
    }
  });

  it('1-Slot Fixture B: Grand Mirror Eclipse (+2 VP) with 1 Major in Parallel + exact mirror in Event, strictly <= 3 Board cards, both seats verified', () => {
    const f = TRACK_C_GRAND_MIRROR_ECLIPSE_FIXTURE;
    const preset = RULESET_PRESETS[f.presetId]!;
    let state = createGame(preset, f.seed, f.options);
    assertInvariants(state);
    assertStrictThreeSlotBoard(state);
    assertDualSeatVisibilityIntegrity(state);

    for (const cmd of f.commands) {
      const res = dispatch(state, cmd);
      expect(res.ok, res.ok ? '' : res.error.message).toBe(true);
      if (!res.ok) throw new Error(res.error.message);
      state = res.state;
      assertInvariants(state);
      assertStrictThreeSlotBoard(state);
      assertDualSeatVisibilityIntegrity(state);
    }

    const ecl = state.events.find((e) => e.type === 'EclipseFormed');
    expect(ecl?.payload?.eclipseKind).toBe('grand_mirror');
    expect(ecl?.payload?.courtBonusVP).toBe(2);
    expect(state.players[0]!.eclipseCount).toBe(1);
    expect(state.players[0]!.eclipseBonusVP).toBe(2);

    const rep = replay(f.seed, preset, f.commands, f.options);
    expect(rep.ok).toBe(true);
    expect(rep.finalState.stateHash).toBe(state.stateHash);
  });

  it('1-Slot Fixture C: same-realm Event + Parallel survives a turn, Earth places opposite-realm 3rd Major in Center -> atomic Triangulation FIRST before Eclipse, zero 4th board card, both seats verified', () => {
    const f = TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE;
    const preset = RULESET_PRESETS[f.presetId]!;
    let state = createGame(preset, f.seed, f.options);
    assertInvariants(state);
    assertStrictThreeSlotBoard(state);
    assertDualSeatVisibilityIntegrity(state);

    for (let i = 0; i < f.commands.length; i++) {
      const cmd = f.commands[i]!;
      const res = dispatch(state, cmd);
      expect(res.ok, `Step ${i} (${cmd.type}): ${res.ok ? '' : res.error.message}`).toBe(true);
      if (!res.ok) throw new Error(res.error.message);
      state = res.state;
      assertInvariants(state);
      assertStrictThreeSlotBoard(state);
      const { p1, p2 } = assertDualSeatVisibilityIntegrity(state);

      // Step 3 (after T1 CommitEarthReorder): same-realm SUN-MAJ-07 anchored in Event + SUN-MAJ-04 in Parallel, NO Eclipse!
      if (i === 3) {
        expect(state.board.event).toEqual(['SUN-MAJ-07']);
        expect(state.board.parallel).toEqual(['SUN-MAJ-04']);
        expect(state.players[0]!.eclipseCount).toBe(0);
      }
      // Step 6 (start of Turn 2 — P2's turn): Event + Parallel setup SURVIVED across the turn boundary!
      if (i === 6) {
        expect(state.turn).toBe(2);
        expect(state.activePlayerId).toBe('p2');
        expect(state.board.event).toEqual(['SUN-MAJ-07']);
        expect(state.board.parallel).toEqual(['SUN-MAJ-04']);
        // Both Majors awakened on Turn 2; P1 is Reader for P2's concealed Center
        expect(state.phase).toBe('AWAITING_READING');
        expect(p1.board.center[0]?.hidden).toBe(false);
        expect(p2.board.center[0]?.hidden).toBe(true);
      }
      // Step 10 (start of Turn 3 — P1's turn): Event + Parallel STILL survive into Turn 3, MOON-MAJ-04 on #1 Days!
      if (i === 10) {
        expect(state.turn).toBe(3);
        expect(state.activePlayerId).toBe('p1');
        expect(state.board.event).toEqual(['SUN-MAJ-07']);
        expect(state.board.parallel).toEqual(['SUN-MAJ-04']);
        expect(p1.daysTopBackGroup).toBe('moon-major');
        expect(p2.daysTopBackGroup).toBe('moon-major');
      }
      // Step 12 (T3 StartEarthPeek): P1 sees private peek cards [SUN-ROSES-08, MOON-MAJ-04], P2 sees null!
      if (i === 12) {
        expect(state.phase).toBe('AWAITING_EARTH_REORDER');
        expect(p1.pendingEarthReorder?.cards?.map((c) => c.id)).toEqual([
          'SUN-ROSES-08',
          'MOON-MAJ-04'
        ]);
        expect(p2.pendingEarthReorder?.cards).toBeNull();
      }
    }

    // Step 13 (T3 CommitEarthReorder placing opposite-realm MOON-MAJ-04 in Center):
    // Atomic Triangulation FIRST before SUN-MAJ-04 + MOON-MAJ-04 Grand Mirror Eclipse, with strictly 3 Board cards!
    expect(state.status).toBe('completed');
    expect(state.outcome?.reason).toBe('triangulation_victory');
    expect(state.outcome?.winnerIds).toEqual(['p1']);
    expect(state.board.event).toEqual(['SUN-MAJ-07']);
    expect(state.board.center).toEqual(['MOON-MAJ-04']);
    expect(state.board.parallel).toEqual(['SUN-MAJ-04']);
    expect(state.players[0]!.eclipseCount).toBe(0);
    expect(state.events.some((e) => e.type === 'EclipseFormed')).toBe(false);

    // Deterministic replay check
    const rep = replay(f.seed, preset, f.commands, f.options);
    expect(rep.ok).toBe(true);
    expect(rep.finalState.stateHash).toBe(state.stateHash);

    // Same 1-Slot fixture under nexus-92-track-c-nexus: 1st Triangulation opens Nexus Cycle 1!
    const nexusPreset = RULESET_PRESETS['nexus-92-track-c-nexus']!;
    const nexusRep = replay(f.seed, nexusPreset, f.commands, f.options);
    expect(nexusRep.ok).toBe(true);
    const ns = nexusRep.finalState;
    assertInvariants(ns);
    assertStrictThreeSlotBoard(ns);
    expect(ns.status).toBe('playing');
    expect(ns.phase).toBe('READY_TO_END_TURN');
    expect(ns.nexusCycleCount).toBe(1);
    expect(ns.nexusOpenerPlayerId).toBe('p1');
    expect(ns.players[0]!.championPatronId).toBe('SUN-MAJ-01');
    expect(ns.veil).toHaveLength(0);
    expect(ns.events.some((e) => e.type === 'NexusOpened')).toBe(true);
  });

  it('Lab-Only 2-Slot Prepare & Lock preset (nexus-92-lab-2slot-lock) stays functional and passes seed 0014 regression', () => {
    const labPreset = RULESET_PRESETS['nexus-92-lab-2slot-lock']!;
    expect(labPreset.boardOccupancyLimits.parallel).toBe(2);
    expect(labPreset.deferMajorResolutionUntilLock).toBe(true);

    const sim = runSingleSimulation(labPreset, 'track-c-matched-v1-0014', 'strategic-tactician', {
      verifyReplay: true,
      openingSeedKey: 'track-c-matched-v1-0014'
    });
    expect(sim.invariantOk).toBe(true);
    expect(sim.replayVerified).toBe(true);
    expect(sim.outcomeReason).toBe('triangulation_victory');

    // Sliding FIFO contention under Lab 2-Slot Lock
    let s3 = createGame(labPreset, 'lab-sliding-fifo', {
      startingElements: ['earth', 'air'],
      overrideHands: [
        ['MOON-EARTH-05', 'MOON-WATER-04', 'SUN-ROSES-06'],
        ['MOON-FIRE-06', 'SUN-VESSELS-02', 'SUN-CRYSTALS-03']
      ],
      overrideDaysTop: [
        'SUN-VESSELS-06',
        'MOON-AIR-02',
        'SUN-MAJ-04',
        'SUN-MAJ-06',
        'SUN-MAJ-08',
        'SUN-VESSELS-08'
      ]
    });
    const seq: Command[] = [
      { type: 'ChooseReadingTarget', playerId: 'p1', slot: 'center' },
      { type: 'GiveReading', playerId: 'p2', advice: 'bad' },
      { type: 'DiscardCenter', playerId: 'p1' }
    ];
    for (const c of seq) {
      const r = dispatch(s3, c);
      expect(r.ok).toBe(true);
      if (r.ok) s3 = r.state;
    }
    expect(s3.phase).toBe('AWAITING_MAJOR_CHAIN_LOCK');
    const locked = dispatch(s3, { type: 'LockMajorChain', playerId: 'p1' });
    expect(locked.ok).toBe(true);
    if (locked.ok) {
      expect(locked.state.board.parallel).toEqual(['SUN-MAJ-06', 'SUN-MAJ-08']);
      expect(locked.state.veil).toContain('SUN-MAJ-04');
      assertInvariants(locked.state);
    }
  });

  it('Matched-Opening Verification: openingSeedKey deals byte-for-byte identical openings across all Core & Lab 92-card presets', () => {
    const presets = [
      RULESET_PRESETS['nexus-92-sun-moon']!,
      RULESET_PRESETS['nexus-92-track-c']!,
      RULESET_PRESETS['nexus-92-track-c-nexus']!,
      RULESET_PRESETS['nexus-92-track-c-event-reward']!,
      RULESET_PRESETS['nexus-92-lab-2slot-immediate']!,
      RULESET_PRESETS['nexus-92-lab-2slot-lock']!
    ];

    for (let i = 1; i <= 20; i++) {
      const seed = `matched-opening-${String(i).padStart(4, '0')}`;
      const baseline = createGame(presets[0]!, seed, { openingSeedKey: seed });
      expect(checkInvariants(baseline).ok).toBe(true);

      for (const candidate of presets.slice(1)) {
        const other = createGame(candidate, seed, { openingSeedKey: seed });
        expect(checkInvariants(other).ok).toBe(true);
        expect(other.players.map((p) => p.lineage.cardIds)).toEqual(
          baseline.players.map((p) => p.lineage.cardIds)
        );
        expect(other.players.map((p) => p.hand)).toEqual(baseline.players.map((p) => p.hand));
        expect(other.board).toEqual(baseline.board);
        expect(other.days).toEqual(baseline.days);
        expect(other.reserve).toEqual(baseline.reserve);
        expect(other.veil).toEqual(baseline.veil);
      }
    }
  });
});
