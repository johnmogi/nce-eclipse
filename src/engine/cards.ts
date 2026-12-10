import type {
  Card,
  CardTier,
  Color,
  Element,
  MajorEclipsePairingPolicy,
  NexusLineageSuit,
  Ruleset
} from './types.js';

export interface ElementMeta {
  readonly element: Element;
  readonly label: string;
  readonly color: Color;
  readonly classicSuit: string;
  readonly suitSymbol: string;
  readonly beats: Element;
  readonly vulnerableTo: Element;
}

export const ELEMENTS: readonly Element[] = ['air', 'fire', 'water', 'earth'] as const;

export const ELEMENT_META: Readonly<Record<Element, ElementMeta>> = {
  air: {
    element: 'air',
    label: 'Air',
    color: 'black',
    classicSuit: 'Spades',
    suitSymbol: '♠',
    beats: 'water',
    vulnerableTo: 'earth'
  },
  fire: {
    element: 'fire',
    label: 'Fire',
    color: 'black',
    classicSuit: 'Clubs',
    suitSymbol: '♣',
    beats: 'earth',
    vulnerableTo: 'water'
  },
  water: {
    element: 'water',
    label: 'Water',
    color: 'red',
    classicSuit: 'Hearts',
    suitSymbol: '♥',
    beats: 'fire',
    vulnerableTo: 'air'
  },
  earth: {
    element: 'earth',
    label: 'Earth',
    color: 'red',
    classicSuit: 'Diamonds',
    suitSymbol: '♦',
    beats: 'air',
    vulnerableTo: 'fire'
  }
};

/** Agreed VP scale: 1–3 -> 1, 4–6 -> 2, 7–9 -> 3. */
export function rankToVP(rank: number): 0 | 1 | 2 | 3 {
  if (rank >= 1 && rank <= 3) return 1;
  if (rank >= 4 && rank <= 6) return 2;
  if (rank >= 7 && rank <= 9) return 3;
  return 0;
}

export function rankToTier(rank: number): CardTier {
  if (rank >= 1 && rank <= 3) return 'low';
  if (rank >= 4 && rank <= 6) return 'med';
  if (rank >= 7 && rank <= 9) return 'high';
  return 'court';
}

export function rankToName(rank: number): string {
  switch (rank) {
    case 1:
      return 'Ace';
    case 11:
      return 'Prince';
    case 12:
      return 'Queen';
    case 13:
      return 'King';
    default:
      return String(rank);
  }
}

export function rankToShort(rank: number): string {
  switch (rank) {
    case 1:
      return 'A';
    case 11:
      return 'J';
    case 12:
      return 'Q';
    case 13:
      return 'K';
    default:
      return String(rank);
  }
}

/** Agreed four-element advantage cycle: Water > Fire > Earth > Air > Water. */
export function elementBeats(attacker: Element, defender: Element): boolean {
  return ELEMENT_META[attacker].beats === defender;
}

export function getElementAdvantage(attacker: Element, defender: Element): -1 | 0 | 1 {
  if (ELEMENT_META[attacker].beats === defender) return 1;
  if (ELEMENT_META[defender].beats === attacker) return -1;
  return 0;
}

export function capEffectiveVP(rawVP: number, maxEffectiveVP: number): {
  rawVP: number;
  effectiveVP: number;
  wasCapped: boolean;
} {
  const effectiveVP = Math.min(rawVP, maxEffectiveVP);
  return { rawVP, effectiveVP, wasCapped: rawVP > maxEffectiveVP };
}

export function isMinorCard(card: Card | undefined): boolean {
  if (!card) return false;
  return (
    card.family === 'classic-number' ||
    card.family === 'sun-minor' ||
    card.family === 'moon-minor'
  );
}

export function isExactMirrorMajorPair(a: Card | undefined, b: Card | undefined): boolean {
  if (!a || !b || a.id === b.id) return false;
  return (
    ((a.family === 'sun-major' && b.family === 'moon-major') ||
      (a.family === 'moon-major' && b.family === 'sun-major')) &&
    a.rank === b.rank
  );
}

export function areEclipsePair(
  a: Card | undefined,
  b: Card | undefined,
  pairingPolicy: MajorEclipsePairingPolicy = 'paired_number'
): boolean {
  if (!a || !b || a.id === b.id) return false;
  if (a.family === 'classic-court' && b.family === 'classic-court') {
    return Boolean(a.color && b.color) && a.rank === b.rank && a.color !== b.color;
  }
  if (
    (a.family === 'sun-major' && b.family === 'moon-major') ||
    (a.family === 'moon-major' && b.family === 'sun-major')
  ) {
    return pairingPolicy === 'any_sun_moon_opposite_realm' || pairingPolicy === 'hybrid_sun_moon'
      ? true
      : a.rank === b.rank;
  }
  return false;
}

const SUN_MINOR_SUITS: readonly {
  readonly suit: NexusLineageSuit;
  readonly label: string;
  readonly element: Element;
  readonly symbol: string;
}[] = [
  { suit: 'roses', label: 'Roses', element: 'air', symbol: '🌹' },
  { suit: 'vines', label: 'Vines', element: 'fire', symbol: '🌿' },
  { suit: 'vessels', label: 'Vessels', element: 'water', symbol: '🏺' },
  { suit: 'crystals', label: 'Crystals', element: 'earth', symbol: '💎' }
];

const MOON_MINOR_SUITS: readonly {
  readonly suit: NexusLineageSuit;
  readonly label: string;
  readonly element: Element;
  readonly symbol: string;
}[] = [
  { suit: 'air', label: 'Air', element: 'air', symbol: '♠' },
  { suit: 'fire', label: 'Fire', element: 'fire', symbol: '♣' },
  { suit: 'water', label: 'Water', element: 'water', symbol: '♥' },
  { suit: 'earth', label: 'Earth', element: 'earth', symbol: '♦' }
];

const NEXUS_92_MAJORS: readonly {
  readonly rank: number;
  readonly sunTitle: string;
  readonly moonTitle: string;
}[] = [
  { rank: 0, sunTitle: 'The Sun', moonTitle: 'The Moon' },
  { rank: 1, sunTitle: 'The Wise', moonTitle: 'The Daydreamer' },
  { rank: 2, sunTitle: 'Connection', moonTitle: 'The Reflection' },
  { rank: 3, sunTitle: 'The Lucid Dreamer', moonTitle: 'She-Man' },
  { rank: 4, sunTitle: 'Sun Lighthouse', moonTitle: 'The Split Moon Tower' },
  { rank: 5, sunTitle: 'The Hidden Garden', moonTitle: 'Garden Gates' },
  { rank: 6, sunTitle: 'The Rising Star', moonTitle: 'The Falling Star' },
  { rank: 7, sunTitle: 'The Tree of Life', moonTitle: 'Death / Rebirth' },
  { rank: 8, sunTitle: 'Pangaea', moonTitle: 'The Merkabah' },
  { rank: 9, sunTitle: 'Dual Harmony Creator', moonTitle: 'The Shekhinah' }
];

export function getNexus92AceId(realm: 'sunlight' | 'moonlight', element: Element): string {
  if (realm === 'sunlight') {
    const entry = SUN_MINOR_SUITS.find((s) => s.element === element)!;
    return `SUN-${entry.suit.toUpperCase()}-01`;
  }
  const entry = MOON_MINOR_SUITS.find((s) => s.element === element)!;
  return `MOON-${entry.suit.toUpperCase()}-01`;
}

function buildNexus92Catalog(): Record<string, Card> {
  const catalog: Record<string, Card> = {};

  // 36 Sunlight Minors (Roses/Air, Vines/Fire, Vessels/Water, Crystals/Earth) — Solar Realm (red)
  for (const s of SUN_MINOR_SUITS) {
    for (let rank = 1; rank <= 9; rank++) {
      const rr = String(rank).padStart(2, '0');
      const id = `SUN-${s.suit.toUpperCase()}-${rr}`;
      catalog[id] = {
        id,
        family: 'sun-minor',
        rank,
        label: `${rankToName(rank)} of ${s.label}`,
        shortLabel: `${rankToShort(rank)}${s.symbol}`,
        element: s.element,
        color: 'red',
        suitSymbol: s.symbol,
        vp: rankToVP(rank),
        tier: rankToTier(rank),
        backGroup: 'sun-minor',
        realm: 'sunlight',
        lineageSuit: s.suit
      };
    }
  }

  // 36 Moonlight Minors (Air, Fire, Water, Earth) — Lunar Realm (black)
  for (const s of MOON_MINOR_SUITS) {
    for (let rank = 1; rank <= 9; rank++) {
      const rr = String(rank).padStart(2, '0');
      const id = `MOON-${s.suit.toUpperCase()}-${rr}`;
      catalog[id] = {
        id,
        family: 'moon-minor',
        rank,
        label: `${rankToName(rank)} of ${s.label}`,
        shortLabel: `${rankToShort(rank)}${s.symbol}`,
        element: s.element,
        color: 'black',
        suitSymbol: s.symbol,
        vp: rankToVP(rank),
        tier: rankToTier(rank),
        backGroup: 'moon-minor',
        realm: 'moonlight',
        lineageSuit: s.suit
      };
    }
  }

  // 20 Paired Sun & Moon Majors (00..09)
  for (const m of NEXUS_92_MAJORS) {
    const rr = String(m.rank).padStart(2, '0');
    const bonus: 1 | 2 | 3 = m.rank <= 3 ? 1 : m.rank <= 6 ? 2 : 3;
    const sunId = `SUN-MAJ-${rr}`;
    const moonId = `MOON-MAJ-${rr}`;

    catalog[sunId] = {
      id: sunId,
      family: 'sun-major',
      rank: m.rank,
      label: m.sunTitle,
      shortLabel: `${rr}☀`,
      color: 'red',
      suitSymbol: '☀',
      vp: 0,
      tier: 'major',
      backGroup: 'sun-major',
      courtBonus: bonus,
      realm: 'sunlight',
      pairedMajorId: moonId
    };

    catalog[moonId] = {
      id: moonId,
      family: 'moon-major',
      rank: m.rank,
      label: m.moonTitle,
      shortLabel: `${rr}☾`,
      color: 'black',
      suitSymbol: '☾',
      vp: 0,
      tier: 'major',
      backGroup: 'moon-major',
      courtBonus: bonus,
      realm: 'moonlight',
      pairedMajorId: sunId
    };
  }

  return catalog;
}

/** Build the card catalog strictly matching the active ruleset. */
export function buildCardCatalog(ruleset: Ruleset): Record<string, Card> {
  if (ruleset.deckProfile === 'nexus-92') {
    return buildNexus92Catalog();
  }
  const catalog: Record<string, Card> = {};

  for (const element of ELEMENTS) {
    const meta = ELEMENT_META[element];
    for (let rank = 1; rank <= ruleset.maxMinorRank; rank++) {
      const id = `classic-${element}-${String(rank).padStart(2, '0')}`;
      catalog[id] = {
        id,
        family: 'classic-number',
        rank,
        label: `${rankToName(rank)} of ${meta.label}`,
        shortLabel: `${rankToShort(rank)}${meta.suitSymbol}`,
        element,
        color: meta.color,
        suitSymbol: meta.suitSymbol,
        vp: rankToVP(rank),
        tier: rankToTier(rank),
        backGroup: 'minor'
      };
    }

    if (ruleset.includeCourts) {
      const courts: readonly { rank: number; name: string; bonus: 1 | 2 | 3 }[] = [
        { rank: 11, name: 'prince', bonus: 1 },
        { rank: 12, name: 'queen', bonus: 2 },
        { rank: 13, name: 'king', bonus: 3 }
      ];
      for (const court of courts) {
        const id = `classic-${element}-${court.name}`;
        catalog[id] = {
          id,
          family: 'classic-court',
          rank: court.rank,
          label: `${rankToName(court.rank)} of ${meta.label}`,
          shortLabel: `${rankToShort(court.rank)}${meta.suitSymbol}`,
          element,
          color: meta.color,
          suitSymbol: meta.suitSymbol,
          vp: 0,
          tier: 'court',
          backGroup: 'major',
          courtBonus: court.bonus
        };
      }
    }
  }

  return catalog;
}
