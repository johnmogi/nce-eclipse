import { replay } from './reducer.js';
import { RULESET_PRESETS } from './rulesets.js';
import type {
  Command,
  CreateGameOptions,
  GameState,
  ProjectedGameView,
  TriangulationResolutionPayload
} from './types.js';
import { projectView } from './visibility.js';

export interface ScriptedScenarioFixture {
  readonly id: string;
  readonly presetId: string;
  readonly seed: string;
  readonly title: string;
  readonly description: string;
  readonly options: CreateGameOptions;
  readonly commands: readonly Command[];
}

/**
 * Core 1-Slot (1·1·1) Fixture A — Standard Eclipse (+1 VP):
 * Parallel holds SUN-MAJ-04; P1 uses Earth to place opposite-realm non-mirror MOON-MAJ-02
 * into Event, resolving an atomic Standard Eclipse (+1 VP) with strictly <= 3 Board cards.
 */
export const TRACK_C_STANDARD_ECLIPSE_FIXTURE: ScriptedScenarioFixture = {
  id: 'track-c-1slot-standard-eclipse',
  presetId: 'nexus-92-track-c',
  seed: 'track-c-1slot-standard-eclipse-v1',
  title: '1-Slot Standard Eclipse (+1 VP)',
  description:
    'One Major in Parallel (SUN-MAJ-04) + Earth places opposite-realm MOON-MAJ-02 into Event -> atomic Standard Eclipse (+1 VP), Champion awakened, Catalyst triggered, never >1 card per Board slot.',
  options: {
    startingElements: ['earth', 'air'],
    overrideHands: [
      ['MOON-EARTH-05', 'MOON-WATER-04', 'SUN-ROSES-06'],
      ['MOON-FIRE-06', 'SUN-VESSELS-02', 'SUN-CRYSTALS-03']
    ],
    overrideDaysTop: [
      'SUN-VESSELS-06', // T1 Left Event (Barrier, 2 VP)
      'MOON-AIR-02', // T1 Center (concealed)
      'SUN-MAJ-04', // T1 Parallel (Sun Lighthouse, 04☀)
      'MOON-MAJ-02', // #1 Days (The Reflection, 02☾ — opposite-realm non-mirror!)
      'SUN-VESSELS-08' // Refill card after Eclipse clears Event
    ]
  },
  commands: [
    { type: 'ChooseReadingTarget', playerId: 'p1', slot: 'center' },
    { type: 'GiveReading', playerId: 'p2', advice: 'bad' },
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
      newOrder: ['MOON-MAJ-02', 'SUN-VESSELS-06']
    }
  ]
};

/**
 * Core 1-Slot (1·1·1) Fixture B — Grand Mirror Eclipse (+2 VP):
 * Parallel holds SUN-MAJ-04; P1 uses Earth to place exact mirror MOON-MAJ-04
 * into Event, resolving an atomic Grand Mirror Eclipse (+2 VP) with strictly <= 3 Board cards.
 */
export const TRACK_C_GRAND_MIRROR_ECLIPSE_FIXTURE: ScriptedScenarioFixture = {
  id: 'track-c-1slot-grand-mirror-eclipse',
  presetId: 'nexus-92-track-c',
  seed: 'track-c-1slot-grand-mirror-eclipse-v1',
  title: '1-Slot Grand Mirror Eclipse (+2 VP)',
  description:
    'One Major in Parallel (SUN-MAJ-04) + Earth places exact mirror MOON-MAJ-04 into Event -> atomic Grand Mirror Eclipse (+2 VP), strictly <= 3 Board cards.',
  options: {
    startingElements: ['earth', 'air'],
    overrideHands: [
      ['MOON-EARTH-05', 'MOON-WATER-04', 'SUN-ROSES-06'],
      ['MOON-FIRE-06', 'SUN-VESSELS-02', 'SUN-CRYSTALS-03']
    ],
    overrideDaysTop: [
      'SUN-VESSELS-06', // T1 Left Event (Barrier, 2 VP)
      'MOON-AIR-02', // T1 Center (concealed)
      'SUN-MAJ-04', // T1 Parallel (Sun Lighthouse, 04☀)
      'MOON-MAJ-04', // #1 Days (The Split Moon Tower, 04☾ — exact mirror!)
      'SUN-VESSELS-08' // Refill card after Eclipse clears Event
    ]
  },
  commands: [
    { type: 'ChooseReadingTarget', playerId: 'p1', slot: 'center' },
    { type: 'GiveReading', playerId: 'p2', advice: 'bad' },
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
      newOrder: ['MOON-MAJ-04', 'SUN-VESSELS-06']
    }
  ]
};

/**
 * Core 1-Slot (1·1·1) Fixture C — 3-Slot Triangulation Across Turn Boundary (Event · Center · Parallel):
 * - Turn 1 (P1): Parallel holds SUN-MAJ-04; P1 uses Earth to anchor same-realm SUN-MAJ-07 in Event (no Eclipse).
 *   P1 claims Center via Major Resonance and ends Turn 1.
 * - Turn 2 (P2): Anchored Event (SUN-MAJ-07) + Parallel (SUN-MAJ-04) survive P2's entire turn intact!
 * - Turn 3 (P1): P1 uses Earth to place opposite-realm exact mirror MOON-MAJ-04 into Center.
 *   Resolves ATOMICALLY: Triangulation FIRST (before SUN-MAJ-04 + MOON-MAJ-04 Eclipse), with strictly 3 Board cards!
 */
export const TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE: ScriptedScenarioFixture = {
  id: 'track-c-1slot-three-slot-triangulation',
  presetId: 'nexus-92-track-c',
  seed: 'track-c-1slot-triangulation-v1',
  title: '1-Slot 3-Zone Triangulation (Event · Center · Parallel)',
  description:
    'Turn 1 anchors same-realm SUN-MAJ-07 in Event alongside SUN-MAJ-04 in Parallel; setup survives Turn 2; Turn 3 Earth places opposite-realm MOON-MAJ-04 into Center -> atomic Triangulation FIRST before Eclipse with zero 4th Board card.',
  options: {
    startingElements: ['earth', 'air'],
    overrideHands: [
      ['MOON-EARTH-05', 'MOON-EARTH-06', 'MOON-WATER-04'],
      ['MOON-FIRE-06', 'SUN-VESSELS-02', 'SUN-CRYSTALS-03']
    ],
    overrideDaysTop: [
      'SUN-VESSELS-06', // T1 Left Event (Barrier, 2 VP)
      'MOON-AIR-02', // T1 Center (concealed)
      'SUN-MAJ-04', // T1 Parallel (Sun Lighthouse, 04☀)
      'SUN-MAJ-07', // T1 #1 Days (The Tree of Life, 07☀ — same-realm Sun anchor into Event!)
      'SUN-ROSES-08', // T3 Center refill (drawn at end of T2 after P2 claims SUN-VESSELS-06)
      'MOON-MAJ-04' // T3 #1 Days (The Split Moon Tower, 04☾ — opposite-realm mirror placed in Center -> Triangulation beats Eclipse!)
    ]
  },
  commands: [
    // Turn 1 (P1): Target select -> Reading -> Earth anchors same-realm SUN-MAJ-07 in Event -> Pursue & Claim -> EndTurn
    { type: 'ChooseReadingTarget', playerId: 'p1', slot: 'center' },
    { type: 'GiveReading', playerId: 'p2', advice: 'bad' },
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
    { type: 'PursueCenter', playerId: 'p1' },
    { type: 'ResolveEvent', playerId: 'p1', sacrificeCardIds: [] },
    { type: 'EndTurn', playerId: 'p1' },
    // Turn 2 (P2): Event (SUN-MAJ-07) + Parallel (SUN-MAJ-04) survive intact! Reading (P1 -> P2) -> Pursue & Claim -> EndTurn
    { type: 'GiveReading', playerId: 'p1', advice: 'good' },
    { type: 'PursueCenter', playerId: 'p2' },
    { type: 'ResolveEvent', playerId: 'p2', sacrificeCardIds: [] },
    { type: 'EndTurn', playerId: 'p2' },
    // Turn 3 (P1): Reading (P2 -> P1) -> Earth puts opposite-realm MOON-MAJ-04 into Center -> Atomic Triangulation FIRST!
    { type: 'GiveReading', playerId: 'p2', advice: 'good' },
    {
      type: 'StartEarthPeek',
      playerId: 'p1',
      sourceCardId: 'MOON-EARTH-06',
      targetBoardSlots: ['center'],
      daysCount: 1
    },
    {
      type: 'CommitEarthReorder',
      playerId: 'p1',
      newOrder: ['MOON-MAJ-04', 'SUN-ROSES-08']
    }
  ]
};

export const TRACK_C_FIXTURES = {
  standardEclipse: TRACK_C_STANDARD_ECLIPSE_FIXTURE,
  grandMirrorEclipse: TRACK_C_GRAND_MIRROR_ECLIPSE_FIXTURE,
  threeSlotTriangulation: TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE
} as const;

export const TURN3_LESSON_CHECKPOINT_COMMAND_COUNT = 12;

export interface Turn3TriangulationLessonCheckpoint {
  readonly fixtureId: string;
  readonly presetId: string;
  readonly seed: string;
  readonly checkpointCommandCount: number;
  readonly state: GameState;
  readonly p1View: ProjectedGameView;
  readonly p2View: ProjectedGameView;
  readonly earthPeekCommand: Command;
  readonly winningCommitCommand: Command;
  readonly wrongLegalCommitCommand: Command;
}

/**
 * Pure deterministic checkpoint builder for the V2 Milestone 1 Turn-3 Triangulation lesson.
 * Replays TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE through Turn 3's Reading (commands 0..11).
 * Lesson retry restores this immutable checkpoint rather than adding undo to the core reducer.
 */
export function buildTurn3TriangulationCheckpoint(
  presetId: string = TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE.presetId
): Turn3TriangulationLessonCheckpoint {
  const f = TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE;
  const preset = RULESET_PRESETS[presetId];
  if (!preset) {
    throw new Error(`Unknown preset "${presetId}" for Turn-3 Triangulation lesson checkpoint.`);
  }
  const rep = replay(
    f.seed,
    preset,
    f.commands.slice(0, TURN3_LESSON_CHECKPOINT_COMMAND_COUNT),
    f.options
  );
  if (!rep.ok) {
    throw new Error(
      `Failed to build Turn-3 lesson checkpoint at command ${rep.failedAtCommandIndex}: ${rep.error?.message}`
    );
  }
  const state = rep.finalState;
  return {
    fixtureId: f.id,
    presetId: preset.id,
    seed: f.seed,
    checkpointCommandCount: TURN3_LESSON_CHECKPOINT_COMMAND_COUNT,
    state,
    p1View: projectView(state, { role: 'player', playerId: 'p1' }),
    p2View: projectView(state, { role: 'player', playerId: 'p2' }),
    earthPeekCommand: f.commands[12]!,
    winningCommitCommand: f.commands[13]!,
    wrongLegalCommitCommand: {
      type: 'CommitEarthReorder',
      playerId: 'p1',
      newOrder: ['SUN-ROSES-08', 'MOON-MAJ-04']
    }
  };
}

/**
 * Extracts the authoritative TriangulationCompleted resolution payload from a post-command state
 * so UI confirmation panels never reimplement rules logic.
 */
export function extractTriangulationResolution(
  state: GameState
): TriangulationResolutionPayload | null {
  const ev = [...state.events].reverse().find((e) => e.type === 'TriangulationCompleted');
  if (!ev?.payload) return null;
  const p = ev.payload as Partial<TriangulationResolutionPayload>;
  if (!p.cardIds || !p.slotCards) return null;
  return {
    cardIds: p.cardIds,
    slotCards: p.slotCards,
    preemptedEclipsePairIds: p.preemptedEclipsePairIds ?? null,
    preemptedEclipseKind: p.preemptedEclipseKind ?? null,
    opensNexus: Boolean(p.opensNexus),
    nexusCycleCount: p.nexusCycleCount ?? 0
  };
}
