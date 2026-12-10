import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  checkInvariants,
  createGame,
  dispatch,
  projectView,
  replay,
  RULESET_PRESETS,
  type Command,
  type CreateGameOptions
} from '../src/engine/index.js';
import { runSingleSimulation } from '../src/sim/runner.js';
import { chooseStrategicTacticianCommand, isMajorBackGroup } from '../src/sim/strategicAgent.js';

export const PREPARED_TRIANGULATION_SEED = 'jarvis-tutorial-triangulation-v1';
export const PREPARED_TRIANGULATION_OPTIONS: CreateGameOptions = {
  startingElements: ['earth', 'air'],
  overrideHands: [
    ['MOON-EARTH-05', 'MOON-WATER-04', 'SUN-ROSES-06'],
    ['MOON-FIRE-06', 'SUN-VESSELS-02', 'SUN-CRYSTALS-03']
  ],
  overrideDaysTop: [
    'SUN-VESSELS-06', // Turn 1 Left Event (Barrier, 2 VP)
    'MOON-AIR-02', // Turn 1 Center (off-color for P1)
    'SUN-MAJ-04', // Turn 1 Right Parallel (Sun Lighthouse, dormant)
    'MOON-MAJ-02', // Replacement draw -> stages opposite-realm Eclipse pair with SUN-MAJ-04 and pauses in AWAITING_MAJOR_CHAIN_LOCK!
    'SUN-MAJ-07', // #1 Top of Days right when Lock pauses -> Earth pulls onto Event for Triangulation!
    'SUN-VESSELS-08' // Next Minor drawn if player locks Eclipse instead of Triangulating
  ]
};

export const PREPARED_TRIANGULATION_COMMANDS: readonly Command[] = [
  { type: 'ChooseReadingTarget', playerId: 'p1', slot: 'center' },
  { type: 'GiveReading', playerId: 'p2', advice: 'bad' },
  { type: 'DiscardCenter', playerId: 'p1' },
  {
    type: 'StartEarthPeek',
    playerId: 'p1',
    sourceCardId: 'MOON-EARTH-05',
    targetBoardSlots: ['event'],
    daysCount: 1
  },
  {
    type: 'CommitEarthReorder',
    playerId: 'p1',
    newOrder: ['SUN-MAJ-07', 'SUN-VESSELS-06']
  },
  { type: 'LockMajorChain', playerId: 'p1' }
];

describe('Level 1 Track C Rebuild — Regressions, Prepare & Lock, Hybrid Eclipse, Nexus Reset & Matched Openings', () => {
  it('Regression 1A: reproduces jarvis-rebaseline-dec10-0004 cleanly with strategic-tactician and respects Garden Gates', () => {
    const preset = RULESET_PRESETS['nexus-92-sun-moon']!;
    const report = runSingleSimulation(preset, 'jarvis-rebaseline-dec10-0004', 'strategic-tactician', {
      verifyReplay: true
    });
    expect(report.invariantOk).toBe(true);
    expect(report.replayVerified).toBe(true);
    expect(report.outcomeReason).not.toBe('step_limit');

    // Direct Garden Gates (MOON-MAJ-05) board guard test:
    // Garden Gates awakens on Turn 2; when P1 faces an unaffordable Barrier with Earth in hand,
    // strategic-tactician MUST NOT emit Earth targeting the Board or daysCount > 1.
    let s = createGame(preset, 'garden-gates-bot-guard', {
      startingElements: ['earth', 'air'],
      overrideHands: [
        ['SUN-CRYSTALS-05', 'SUN-CRYSTALS-02', 'SUN-ROSES-02'],
        ['MOON-AIR-06', 'MOON-FIRE-05', 'MOON-WATER-04']
      ],
      overrideDaysTop: [
        'SUN-VESSELS-08', // T1 Event (Treasure)
        'SUN-VESSELS-03', // T1 Center
        'MOON-MAJ-05', // T1 Parallel -> Garden Gates (dormant T1, awakens T2!)
        'MOON-FIRE-04', // T2 Event (Barrier 2 VP)
        'MOON-AIR-08', // T2 Center
        'SUN-MAJ-04', // #1 Days Major back
        'MOON-MAJ-06', // #2 Days Major back
        'SUN-VESSELS-04'
      ]
    });

    // Play cleanly until Garden Gates is awakened in activeMajorEffects and P1/P2 is in AWAITING_EVENT_RESOLUTION or AWAITING_TARGET_SELECTION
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

    const preset = RULESET_PRESETS['nexus-92-sun-moon']!;
    const state = createGame(preset, 'sun-moon-major-back-detect', {
      startingElements: ['earth', 'air'],
      overrideHands: [
        ['SUN-CRYSTALS-05', 'MOON-WATER-02', 'SUN-ROSES-02'],
        ['MOON-AIR-06', 'MOON-FIRE-04', 'SUN-VESSELS-03']
      ],
      overrideDaysTop: [
        'SUN-VESSELS-05', // Event (concealed)
        'MOON-AIR-03', // Center (concealed)
        'SUN-MAJ-04', // Parallel (Sun Lighthouse)
        'MOON-MAJ-07', // #1 Days -> public moon-major back!
        'SUN-VESSELS-07'
      ]
    });

    const masked = projectView(state, { role: 'player', playerId: 'p1' });
    // Verify strictly zero hidden-card leakage in the view passed to the bot
    expect(masked.daysCards).toBeNull();
    expect(masked.daysBrowserItems[0]?.hidden).toBe(true);
    expect(masked.daysBrowserItems[0]?.backGroup).toBe('moon-major');

    const cmd = chooseStrategicTacticianCommand(masked, 'p1');
    expect(cmd).not.toBeNull();
    expect(cmd?.type).toBe('StartEarthPeek');
    if (cmd?.type === 'StartEarthPeek') {
      expect(cmd.targetBoardSlots).toEqual(['event']);
      expect(cmd.daysCount).toBe(1);
    }
  });

  it('Prepared Triangulation Proof (Track C instant win): stages 3rd Major before Eclipse pair resolves and checks Triangulation first at Lock', () => {
    const preset = RULESET_PRESETS['nexus-92-track-c']!;
    let state = createGame(preset, PREPARED_TRIANGULATION_SEED, PREPARED_TRIANGULATION_OPTIONS);
    assertInvariants(state);

    // Step 1-3: Target Select -> Reader advises BAD -> DiscardCenter pulls MOON-MAJ-02 into Parallel alongside SUN-MAJ-04
    for (let i = 0; i < 3; i++) {
      const res = dispatch(state, PREPARED_TRIANGULATION_COMMANDS[i]!);
      expect(res.ok, res.ok ? '' : res.error.message).toBe(true);
      if (!res.ok) throw new Error(res.error.message);
      state = res.state;
      assertInvariants(state);
    }

    // Verify Prepare & Lock deferred the SUN-MAJ-04 + MOON-MAJ-02 Eclipse pair instead of vanishing them!
    expect(state.phase).toBe('AWAITING_MAJOR_CHAIN_LOCK');
    expect(state.board.parallel).toEqual(['SUN-MAJ-04', 'MOON-MAJ-02']);
    expect(state.players[0]!.eclipseCount).toBe(0);

    // Verify public view shows the staged pair AND the visible sun-major back on top of Days
    const viewBeforeEarth = projectView(state, { role: 'player', playerId: 'p1' });
    expect(viewBeforeEarth.pendingMajorChainLock?.hasEclipsePairReady).toBe(true);
    expect(viewBeforeEarth.pendingMajorChainLock?.hasTriangulationReady).toBe(false);
    expect(viewBeforeEarth.daysTopBackGroup).toBe('sun-major');

    // Step 4-5: Spend Earth (SUN-CRYSTALS-05) during AWAITING_MAJOR_CHAIN_LOCK to pull SUN-MAJ-07 onto Event
    for (let i = 3; i < 5; i++) {
      const res = dispatch(state, PREPARED_TRIANGULATION_COMMANDS[i]!);
      expect(res.ok, res.ok ? '' : res.error.message).toBe(true);
      if (!res.ok) throw new Error(res.error.message);
      state = res.state;
      assertInvariants(state);
    }

    expect(state.phase).toBe('AWAITING_MAJOR_CHAIN_LOCK');
    expect(state.board.event).toEqual(['SUN-MAJ-07']);
    expect(state.board.parallel).toEqual(['SUN-MAJ-04', 'MOON-MAJ-02']);
    const viewBeforeLock = projectView(state, { role: 'player', playerId: 'p1' });
    expect(viewBeforeLock.pendingMajorChainLock?.hasTriangulationReady).toBe(true);

    // Step 6: LockMajorChain -> Triangulation checked FIRST, beating the Eclipse pair!
    const lockRes = dispatch(state, PREPARED_TRIANGULATION_COMMANDS[5]!);
    expect(lockRes.ok, lockRes.ok ? '' : lockRes.error.message).toBe(true);
    if (!lockRes.ok) throw new Error(lockRes.error.message);
    state = lockRes.state;
    assertInvariants(state);

    expect(state.status).toBe('completed');
    expect(state.outcome?.reason).toBe('triangulation_victory');
    expect(state.outcome?.winnerIds).toEqual(['p1']);
    expect(state.players[0]!.eclipseCount).toBe(0); // Triangulation won before pair could Eclipse!

    // Full deterministic replay proof
    const rep = replay(
      PREPARED_TRIANGULATION_SEED,
      preset,
      PREPARED_TRIANGULATION_COMMANDS,
      PREPARED_TRIANGULATION_OPTIONS
    );
    expect(rep.ok).toBe(true);
    expect(rep.finalState.stateHash).toBe(state.stateHash);
  });

  it('Independent Nexus Reset (nexus-92-track-c-nexus): 1st Triangulation opens Nexus preserving progression; 2nd Triangulation wins', () => {
    const preset = RULESET_PRESETS['nexus-92-track-c-nexus']!;
    const rep = replay(
      PREPARED_TRIANGULATION_SEED,
      preset,
      PREPARED_TRIANGULATION_COMMANDS,
      PREPARED_TRIANGULATION_OPTIONS
    );
    expect(rep.ok).toBe(true);
    let state = rep.finalState;
    assertInvariants(state);

    // 1st Triangulation opens Nexus Cycle 1 instead of ending the game!
    expect(state.status).toBe('playing');
    expect(state.phase).toBe('READY_TO_END_TURN');
    expect(state.nexusCycleCount).toBe(1);
    expect(state.nexusOpenerPlayerId).toBe('p1');
    expect(state.players[0]!.championPatronId).toBe('SUN-MAJ-01'); // The Wise (Earth Champion) awakened!
    expect(state.board.event).toHaveLength(0);
    expect(state.board.center).toHaveLength(0);
    expect(state.board.parallel).toHaveLength(0);
    expect(state.veil).toHaveLength(0); // Board + Veil recycled into shuffled Days
    expect(state.events.some((e) => e.type === 'NexusOpened')).toBe(true);

    // EndTurn cleanly deals Cycle 2 Board without false exhaustion
    const endRes = dispatch(state, { type: 'EndTurn', playerId: 'p1' });
    expect(endRes.ok, endRes.ok ? '' : endRes.error.message).toBe(true);
    if (!endRes.ok) throw new Error(endRes.error.message);
    state = endRes.state;
    assertInvariants(state);
    expect(state.status).toBe('playing');
    expect(state.activePlayerId).toBe('p2');
    expect(state.board.event.length).toBe(1);
    expect(state.board.center.length).toBe(1);

    // Verify a 2nd Triangulation (when nexusCycleCount >= 1) wins immediately as triangulation_victory!
    // Run a small deterministic batch on nexus-92-track-c-nexus and confirm any game with >= 2 Triangulations wins by triangulation_victory.
    let sawSecondTriangulationWin = false;
    for (let i = 1; i <= 40; i++) {
      const sim = runSingleSimulation(
        preset,
        `nexus-second-tri-${String(i).padStart(3, '0')}`,
        'strategic-tactician',
        { verifyReplay: i <= 5 }
      );
      expect(sim.invariantOk).toBe(true);
      expect(sim.replayVerified).toBe(true);
      if (sim.outcomeReason === 'triangulation_victory') {
        expect(sim.nexusOpenedCount).toBe(1);
        expect(sim.triangulationsCompleted).toBe(2);
        sawSecondTriangulationWin = true;
        break;
      }
    }
    expect(sawSecondTriangulationWin).toBe(true);
  });

  it('Regression: handles 3 staged Parallel Majors + 1 Event Major winning via Triangulation at LockMajorChain (track-c-matched-v1-0014)', () => {
    const preset = RULESET_PRESETS['nexus-92-track-c']!;
    const sim = runSingleSimulation(preset, 'track-c-matched-v1-0014', 'strategic-tactician', {
      verifyReplay: true,
      openingSeedKey: 'track-c-matched-v1-0014'
    });
    expect(sim.invariantOk).toBe(true);
    expect(sim.replayVerified).toBe(true);
    expect(sim.outcomeReason).toBe('triangulation_victory');
  });

  it('Hybrid Eclipse awards +1 VP for Standard opposite-realm pairs, +2 VP for Grand Mirror pairs, and respects Water to top & Sliding FIFO', () => {
    const preset = RULESET_PRESETS['nexus-92-track-c']!;

    // 1. Standard Eclipse (+1 VP) when player chooses LockMajorChain on non-mirror SUN-MAJ-04 + MOON-MAJ-02
    let s1 = createGame(preset, 'hybrid-standard-eclipse', {
      ...PREPARED_TRIANGULATION_OPTIONS,
      overrideDaysTop: [
        'SUN-VESSELS-06',
        'MOON-AIR-02',
        'SUN-MAJ-04',
        'MOON-MAJ-02',
        'SUN-VESSELS-08'
      ]
    });
    for (let i = 0; i < 3; i++) {
      const r = dispatch(s1, PREPARED_TRIANGULATION_COMMANDS[i]!);
      expect(r.ok).toBe(true);
      if (r.ok) s1 = r.state;
    }
    expect(s1.phase).toBe('AWAITING_MAJOR_CHAIN_LOCK');
    const lockStd = dispatch(s1, { type: 'LockMajorChain', playerId: 'p1' });
    expect(lockStd.ok).toBe(true);
    if (!lockStd.ok) throw new Error(lockStd.error.message);
    s1 = lockStd.state;
    assertInvariants(s1);

    const stdEv = s1.events.find((e) => e.type === 'EclipseFormed');
    expect(stdEv?.payload?.eclipseKind).toBe('standard');
    expect(stdEv?.payload?.courtBonusVP).toBe(1);
    expect(s1.players[0]!.eclipseBonusVP).toBe(1);
    expect(s1.players[0]!.championPatronId).toBe('SUN-MAJ-01');
    expect(s1.catalystTriggered).toBe(true); // First Eclipse triggered Catalyst (12 -> Veil)!

    // Verify Water resurfaces straight to TOP of Deck of Days (days[0])!
    // P1 is now in AWAITING_EVENT_RESOLUTION with MOON-WATER-04 in hand and SUN-MAJ-04 in Veil.
    const waterRes = dispatch(s1, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'water',
      sourceCardId: 'MOON-WATER-04',
      targetZone: 'veil',
      targetCardIds: ['SUN-MAJ-04']
    });
    expect(waterRes.ok, waterRes.ok ? '' : waterRes.error.message).toBe(true);
    if (!waterRes.ok) throw new Error(waterRes.error.message);
    expect(waterRes.state.days[0]).toBe('SUN-MAJ-04');
    assertInvariants(waterRes.state);

    // 2. Grand Mirror Eclipse (+2 VP) for SUN-MAJ-04 + MOON-MAJ-04
    let s2 = createGame(preset, 'hybrid-grand-mirror', {
      ...PREPARED_TRIANGULATION_OPTIONS,
      overrideDaysTop: [
        'SUN-VESSELS-06',
        'MOON-AIR-02',
        'SUN-MAJ-04',
        'MOON-MAJ-04', // Exact mirror!
        'SUN-VESSELS-08'
      ]
    });
    for (let i = 0; i < 3; i++) {
      const r = dispatch(s2, PREPARED_TRIANGULATION_COMMANDS[i]!);
      expect(r.ok).toBe(true);
      if (r.ok) s2 = r.state;
    }
    const lockGrand = dispatch(s2, { type: 'LockMajorChain', playerId: 'p1' });
    expect(lockGrand.ok).toBe(true);
    if (!lockGrand.ok) throw new Error(lockGrand.error.message);
    const grandEv = lockGrand.state.events.find((e) => e.type === 'EclipseFormed');
    expect(grandEv?.payload?.eclipseKind).toBe('grand_mirror');
    expect(grandEv?.payload?.courtBonusVP).toBe(2);
    expect(lockGrand.state.players[0]!.eclipseBonusVP).toBe(2);
    assertInvariants(lockGrand.state);

    // 3. Sliding FIFO Contention: 3 same-realm Sun Majors in Parallel evicts oldest (SUN-MAJ-04) on Lock
    let s3 = createGame(preset, 'sliding-fifo-contention', {
      ...PREPARED_TRIANGULATION_OPTIONS,
      overrideDaysTop: [
        'SUN-VESSELS-06',
        'MOON-AIR-02',
        'SUN-MAJ-04', // 1st in Parallel
        'SUN-MAJ-06', // 2nd in Parallel (no Eclipse, <= cap 2)
        'SUN-MAJ-08', // 3rd in Parallel -> overflows cap 2 -> stages Lock -> FIFO evicts SUN-MAJ-04!
        'SUN-VESSELS-08'
      ]
    });
    for (let i = 0; i < 3; i++) {
      const r = dispatch(s3, PREPARED_TRIANGULATION_COMMANDS[i]!);
      expect(r.ok).toBe(true);
      if (r.ok) s3 = r.state;
    }
    expect(s3.phase).toBe('AWAITING_MAJOR_CHAIN_LOCK');
    expect(s3.board.parallel).toEqual(['SUN-MAJ-04', 'SUN-MAJ-06', 'SUN-MAJ-08']);
    const lockFifo = dispatch(s3, { type: 'LockMajorChain', playerId: 'p1' });
    expect(lockFifo.ok).toBe(true);
    if (!lockFifo.ok) throw new Error(lockFifo.error.message);
    expect(lockFifo.state.board.parallel).toEqual(['SUN-MAJ-06', 'SUN-MAJ-08']);
    expect(lockFifo.state.veil).toContain('SUN-MAJ-04');
    assertInvariants(lockFifo.state);
  });

  it('Matched-Opening Verification: openingSeedKey deals byte-for-byte identical openings across all 92-card presets', () => {
    const presets = [
      RULESET_PRESETS['nexus-92-sun-moon']!,
      RULESET_PRESETS['nexus-92-track-c']!,
      RULESET_PRESETS['nexus-92-track-c-nexus']!,
      RULESET_PRESETS['nexus-92-track-c-event-reward']!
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
