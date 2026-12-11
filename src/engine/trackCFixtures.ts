import type { Command, CreateGameOptions } from './types.js';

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
