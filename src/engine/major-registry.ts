import type { BoardState, Element, MajorPendingEntry, Ruleset } from './types.js';

export type MajorSpecStatus = 'agreed' | 'working' | 'experimental' | 'open';
export type MajorArcanaRole = 'gatekeeper' | 'champion' | 'board_major';
export type MajorHookPoint =
  | 'onEnter'
  | 'onActivate'
  | 'onAction'
  | 'onMove'
  | 'onExit'
  | 'onCycleEnd';

export interface MajorArcanaSpec {
  readonly id: string;
  readonly deck: 'sunlight' | 'moonlight';
  readonly rank: number;
  readonly title: string;
  readonly pairedId: string;
  readonly role: MajorArcanaRole;
  readonly championElement?: Element;
  readonly specStatus: MajorSpecStatus;
  readonly defaultEnabled: boolean;
  readonly hooks: readonly MajorHookPoint[];
  readonly abilitySummary: string;
}

/**
 * Level 2 — Complete 20-Card Sunlight & Moonlight Major Arcana Registry.
 * Uses reconciled Nov 26 Game Blueprint & Low-Poly Art numbering:
 *   00: The Sun / The Moon (Gatekeepers — held outside ordinary Days draws)
 *   01: The Wise (Earth Champion) / The Daydreamer (Air Champion)
 *   02: Connection / The Reflection
 *   03: The Lucid Dreamer (Water Champion) / She-Man (Fire Champion)
 *   04..09: Board Majors & Cycle Harbingers
 */
export const LEVEL2_MAJOR_REGISTRY: readonly MajorArcanaSpec[] = [
  // SUNLIGHT — 10 CARDS
  {
    id: 'SUN-MAJ-00',
    deck: 'sunlight',
    rank: 0,
    title: 'The Sun',
    pairedId: 'MOON-MAJ-00',
    role: 'gatekeeper',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onCycleEnd'],
    abilitySummary:
      'Gatekeeper (held outside Days): Restarts the timeline after a successful rescue — returns the Veil to Days while preserving personal progression.'
  },
  {
    id: 'SUN-MAJ-01',
    deck: 'sunlight',
    rank: 1,
    title: 'The Wise',
    pairedId: 'MOON-MAJ-01',
    role: 'champion',
    championElement: 'earth',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction'],
    abilitySummary:
      'Champion of Earth (♦). Acquired persistently on qualifying Eclipse by Earth Primary Ace; grants a provisional +1 Earth elemental bonus.'
  },
  {
    id: 'SUN-MAJ-02',
    deck: 'sunlight',
    rank: 2,
    title: 'Connection',
    pairedId: 'MOON-MAJ-02',
    role: 'board_major',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction', 'onExit'],
    abilitySummary:
      'Links two players, granting reciprocal access to elemental resources and eligible evolution opportunities while active.'
  },
  {
    id: 'SUN-MAJ-03',
    deck: 'sunlight',
    rank: 3,
    title: 'The Lucid Dreamer',
    pairedId: 'MOON-MAJ-03',
    role: 'champion',
    championElement: 'water',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction'],
    abilitySummary:
      'Champion of Water (♥). Acquired persistently on qualifying Eclipse by Water Primary Ace; grants a provisional +1 Water elemental bonus.'
  },
  {
    id: 'SUN-MAJ-04',
    deck: 'sunlight',
    rank: 4,
    title: 'Sun Lighthouse',
    pairedId: 'MOON-MAJ-04',
    role: 'board_major',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onExit'],
    abilitySummary:
      'Reveals all player hands publicly while concealing the normally public Veil.'
  },
  {
    id: 'SUN-MAJ-05',
    deck: 'sunlight',
    rank: 5,
    title: 'The Hidden Garden',
    pairedId: 'MOON-MAJ-05',
    role: 'board_major',
    specStatus: 'working',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction', 'onExit'],
    abilitySummary:
      'Expands Earth reordering: grants +1 card reordered (and +2 for Earth lineage) when reordering eligible cards.'
  },
  {
    id: 'SUN-MAJ-06',
    deck: 'sunlight',
    rank: 6,
    title: 'The Rising Star',
    pairedId: 'MOON-MAJ-06',
    role: 'board_major',
    specStatus: 'experimental',
    defaultEnabled: false,
    hooks: ['onActivate', 'onAction', 'onExit'],
    abilitySummary:
      'Experimental: +1 elemental effectiveness to Red elements (Water & Earth) while active.'
  },
  {
    id: 'SUN-MAJ-07',
    deck: 'sunlight',
    rank: 7,
    title: 'The Tree of Life',
    pairedId: 'MOON-MAJ-07',
    role: 'board_major',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction', 'onMove', 'onExit'],
    abilitySummary:
      'Amplifies ordinary Water resurfacing from the Veil to Deck of Days (+1 additional card resurfaced).'
  },
  {
    id: 'SUN-MAJ-08',
    deck: 'sunlight',
    rank: 8,
    title: 'Pangaea',
    pairedId: 'MOON-MAJ-08',
    role: 'board_major',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction', 'onExit'],
    abilitySummary:
      'Connects all players at the table through shared resources and eligible evolution relationships while active.'
  },
  {
    id: 'SUN-MAJ-09',
    deck: 'sunlight',
    rank: 9,
    title: 'Dual Harmony Creator',
    pairedId: 'MOON-MAJ-09',
    role: 'board_major',
    specStatus: 'open',
    defaultEnabled: false,
    hooks: ['onActivate', 'onCycleEnd'],
    abilitySummary:
      'Open Candidate: Early-Sun or partial Nexus transition without a full timeline reset (disabled by default until finalized).'
  },

  // MOONLIGHT — 10 CARDS
  {
    id: 'MOON-MAJ-00',
    deck: 'moonlight',
    rank: 0,
    title: 'The Moon',
    pairedId: 'SUN-MAJ-00',
    role: 'gatekeeper',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onCycleEnd'],
    abilitySummary:
      'Gatekeeper (held outside Days): Appears when Deck of Days is exhausted, initiating the Entropy phase and final opportunity to rescue the timeline.'
  },
  {
    id: 'MOON-MAJ-01',
    deck: 'moonlight',
    rank: 1,
    title: 'The Daydreamer',
    pairedId: 'SUN-MAJ-01',
    role: 'champion',
    championElement: 'air',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction'],
    abilitySummary:
      'Champion of Air (♠). Acquired persistently on qualifying Eclipse by Air Primary Ace; grants a provisional +1 Air elemental bonus.'
  },
  {
    id: 'MOON-MAJ-02',
    deck: 'moonlight',
    rank: 2,
    title: 'The Reflection',
    pairedId: 'SUN-MAJ-02',
    role: 'board_major',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onExit'],
    abilitySummary:
      'Reveals the next Deck of Days card (#1) publicly while concealing all Veil cards except the top card (Water may still target deep Veil cards).'
  },
  {
    id: 'MOON-MAJ-03',
    deck: 'moonlight',
    rank: 3,
    title: 'She-Man',
    pairedId: 'SUN-MAJ-03',
    role: 'champion',
    championElement: 'fire',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction'],
    abilitySummary:
      'Champion of Fire (♣). Acquired persistently on qualifying Eclipse by Fire Primary Ace; grants a provisional +1 Fire elemental bonus.'
  },
  {
    id: 'MOON-MAJ-04',
    deck: 'moonlight',
    rank: 4,
    title: 'The Split Moon Tower',
    pairedId: 'SUN-MAJ-04',
    role: 'board_major',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction', 'onMove', 'onExit'],
    abilitySummary:
      'Doubles Fire discard effects while active, allowing Fire to burn up to 2× strength (up to 6 cards) into the Veil.'
  },
  {
    id: 'MOON-MAJ-05',
    deck: 'moonlight',
    rank: 5,
    title: 'Garden Gates',
    pairedId: 'SUN-MAJ-05',
    role: 'board_major',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction', 'onMove', 'onExit'],
    abilitySummary:
      'Restricts Deck of Days and Veil access to their top card only and disables Earth reordering of Board slots.'
  },
  {
    id: 'MOON-MAJ-06',
    deck: 'moonlight',
    rank: 6,
    title: 'The Falling Star',
    pairedId: 'SUN-MAJ-06',
    role: 'board_major',
    specStatus: 'experimental',
    defaultEnabled: false,
    hooks: ['onActivate', 'onAction', 'onExit'],
    abilitySummary:
      'Experimental: +1 elemental effectiveness to Black elements (Air & Fire) while active.'
  },
  {
    id: 'MOON-MAJ-07',
    deck: 'moonlight',
    rank: 7,
    title: 'Death / Rebirth',
    pairedId: 'SUN-MAJ-07',
    role: 'board_major',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onAction', 'onMove', 'onExit'],
    abilitySummary:
      'With Water, permits direct Veil → Board resurfacing (including Majors onto Parallel to spark an Eclipse or Triangulation).'
  },
  {
    id: 'MOON-MAJ-08',
    deck: 'moonlight',
    rank: 8,
    title: 'The Merkabah',
    pairedId: 'SUN-MAJ-08',
    role: 'board_major',
    specStatus: 'open',
    defaultEnabled: false,
    hooks: ['onActivate', 'onMove'],
    abilitySummary:
      'Open Candidate: Controlled zone movement or non-Major retrieval into hand (disabled by default until finalized).'
  },
  {
    id: 'MOON-MAJ-09',
    deck: 'moonlight',
    rank: 9,
    title: 'The Shekhinah',
    pairedId: 'SUN-MAJ-09',
    role: 'board_major',
    specStatus: 'agreed',
    defaultEnabled: true,
    hooks: ['onActivate', 'onCycleEnd', 'onExit'],
    abilitySummary:
      'Opens an early Nexus Point: the Trading Market opens every turn while active on the Board.'
  }
] as const;

export const LEVEL2_MAJOR_BY_ID: Readonly<Record<string, MajorArcanaSpec>> = Object.fromEntries(
  LEVEL2_MAJOR_REGISTRY.map((spec) => [spec.id, spec])
);

export const CHAMPION_MAJOR_BY_ELEMENT: Readonly<Record<Element, MajorArcanaSpec>> = {
  air: LEVEL2_MAJOR_BY_ID['MOON-MAJ-01']!,
  fire: LEVEL2_MAJOR_BY_ID['MOON-MAJ-03']!,
  water: LEVEL2_MAJOR_BY_ID['SUN-MAJ-03']!,
  earth: LEVEL2_MAJOR_BY_ID['SUN-MAJ-01']!
};

export const LEVEL2_AGREED_MAJOR_FLAGS: Readonly<Record<string, boolean>> = Object.fromEntries(
  LEVEL2_MAJOR_REGISTRY.map((spec) => [spec.id, spec.defaultEnabled])
);

export function getMajorSpec(cardId: string): MajorArcanaSpec | null {
  return LEVEL2_MAJOR_BY_ID[cardId] ?? null;
}

export function getChampionMajorForElement(element: Element): MajorArcanaSpec {
  return CHAMPION_MAJOR_BY_ELEMENT[element];
}

export function isMajorEffectEnabled(ruleset: Ruleset, majorId: string): boolean {
  if (!ruleset.features.majors) return false;
  const flag = ruleset.features.majorEffects[majorId];
  return flag === true;
}

export interface ActiveMajorModifiers {
  readonly activeMajors: readonly MajorArcanaSpec[];
  readonly revealAllHands: boolean;
  readonly veilVisibility: 'public' | 'top_only' | 'hidden';
  readonly revealTopDaysCard: boolean;
  readonly veilAccess: 'all' | 'top_only';
  readonly daysAccessTopOnly: boolean;
  readonly disableBoardEarthReorder: boolean;
  readonly fireDiscardMultiplier: 1 | 2;
  readonly hiddenGardenActive: boolean;
  readonly treeOfLifeWaterBonus: number;
  readonly deathRebirthVeilToBoard: boolean;
  readonly marketEveryTurn: boolean;
  readonly redElementBonus: number;
  readonly blackElementBonus: number;
  readonly connectionActive: boolean;
  readonly pangaeaActive: boolean;
}

/**
 * Evaluates all currently active (non-dormant, feature-flagged) Level 2 Majors on the Board.
 * Automatically recalculates whenever a Major enters, awakens, or exits the Board.
 */
export function computeActiveMajorModifiers(params: {
  readonly ruleset: Ruleset;
  readonly board: BoardState;
  readonly majorPending: readonly MajorPendingEntry[];
}): ActiveMajorModifiers {
  const { ruleset, board, majorPending } = params;
  const dormantSet = new Set(majorPending.map((m) => m.cardId));

  const activeMajors: MajorArcanaSpec[] = [];
  const activeSet = new Set<string>();

  if (ruleset.features.majors) {
    const latestOnly = ruleset.parallelActiveRulePolicy === 'latest_only';

    // Parallel Dimension: newest-first when `latest_only` so only the most recently arrived
    // awake Major governs table rules, while an older resident stays as an Eclipse/Triangulation Anchor.
    // If the newest arrival is still Dormant (1 turn), the older awake Major stays Lead until it awakens.
    if (latestOnly) {
      for (let i = board.parallel.length - 1; i >= 0; i--) {
        const id = board.parallel[i]!;
        if (dormantSet.has(id)) continue;
        const spec = LEVEL2_MAJOR_BY_ID[id];
        if (!spec || !isMajorEffectEnabled(ruleset, id)) continue;
        activeSet.add(id);
        activeMajors.push(spec);
        break;
      }
    } else {
      for (const id of board.parallel) {
        if (dormantSet.has(id)) continue;
        const spec = LEVEL2_MAJOR_BY_ID[id];
        if (!spec || !isMajorEffectEnabled(ruleset, id)) continue;
        if (!activeSet.has(id)) {
          activeSet.add(id);
          activeMajors.push(spec);
        }
      }
    }

    // Event / Center board slots (e.g., Majors placed deliberately via Earth/Water)
    for (const id of [...board.event, ...board.center]) {
      if (dormantSet.has(id)) continue;
      const spec = LEVEL2_MAJOR_BY_ID[id];
      if (!spec || !isMajorEffectEnabled(ruleset, id)) continue;
      if (!activeSet.has(id)) {
        activeSet.add(id);
        activeMajors.push(spec);
      }
    }
  }

  const has = (id: string): boolean => activeSet.has(id);

  // Visibility permissions (Sun Lighthouse conceals all Veil; Reflection reveals Days #1 & keeps top Veil visible)
  const revealAllHands = has('SUN-MAJ-04');
  const veilVisibility: 'public' | 'top_only' | 'hidden' = has('SUN-MAJ-04')
    ? 'hidden'
    : has('MOON-MAJ-02')
      ? 'top_only'
      : 'public';
  const revealTopDaysCard = has('MOON-MAJ-02');

  // Access permissions (explicitly decoupled from visibility! Reflection does NOT restrict Water access; Garden Gates DOES)
  const veilAccess: 'all' | 'top_only' = has('MOON-MAJ-05') ? 'top_only' : 'all';
  const daysAccessTopOnly = has('MOON-MAJ-05');
  const disableBoardEarthReorder = has('MOON-MAJ-05');

  return {
    activeMajors,
    revealAllHands,
    veilVisibility,
    revealTopDaysCard,
    veilAccess,
    daysAccessTopOnly,
    disableBoardEarthReorder,
    fireDiscardMultiplier: has('MOON-MAJ-04') ? 2 : 1,
    hiddenGardenActive: has('SUN-MAJ-05'),
    treeOfLifeWaterBonus: has('SUN-MAJ-07') ? 1 : 0,
    deathRebirthVeilToBoard: has('MOON-MAJ-07'),
    marketEveryTurn: has('MOON-MAJ-09'),
    redElementBonus: has('SUN-MAJ-06') ? 1 : 0,
    blackElementBonus: has('MOON-MAJ-06') ? 1 : 0,
    connectionActive: has('SUN-MAJ-02'),
    pangaeaActive: has('SUN-MAJ-08')
  };
}
