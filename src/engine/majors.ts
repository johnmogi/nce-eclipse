import { areEclipsePair, isExactMirrorMajorPair, rankToName, rankToShort } from './cards.js';
import { makeEvent } from './event-helpers.js';
import { getChampionMajorForElement } from './major-registry.js';
import { deterministicShuffle } from './rng.js';
import type {
  BoardState,
  BoardTargetSlot,
  Card,
  EclipseProvenance,
  EclipseTrophy,
  GameEvent,
  GameOutcome,
  GamePhase,
  MajorContentionResumeContext,
  MajorPendingEntry,
  PendingMajorContentionState,
  PlayerState,
  Ruleset
} from './types.js';

export function isMajorCard(card: Card | undefined): boolean {
  if (!card) return false;
  return (
    card.family === 'classic-court' ||
    card.family === 'sun-major' ||
    card.family === 'moon-major'
  );
}

export function getRequiredEclipses(ruleset: Ruleset): number {
  return ruleset.eclipseVictoryCount === 'players-plus-one'
    ? ruleset.playerCount + 1
    : ruleset.eclipseVictoryCount;
}

export function isMajorDormant(
  cardId: string,
  majorPending: readonly MajorPendingEntry[]
): boolean {
  return majorPending.some((m) => m.cardId === cardId);
}

/**
 * RD-08: Computes active (non-dormant) Classic Court aura VP for a player.
 * Applies ONLY to non-dormant Courts standing on the Board whose element
 * matches the player's current lineage element.
 */
export function getActiveCourtAuraVP(params: {
  player: PlayerState;
  board: BoardState;
  majorPending: readonly MajorPendingEntry[];
  cards: Readonly<Record<string, Card>>;
}): number {
  const { player, board, majorPending, cards } = params;
  const dormantSet = new Set(majorPending.map((m) => m.cardId));
  const boardIds = [...board.parallel, ...board.event, ...board.center];
  let total = 0;
  for (const id of boardIds) {
    if (dormantSet.has(id)) continue;
    const card = cards[id];
    if (card?.family === 'classic-court' && card.element === player.lineage.element) {
      total += card.courtBonus ?? 1;
    } else if (
      (card?.family === 'sun-major' && player.lineage.color === 'red') ||
      (card?.family === 'moon-major' && player.lineage.color === 'black')
    ) {
      total += 1;
    }
  }
  return total;
}

export interface MajorMutableBoard {
  readonly cards: Readonly<Record<string, Card>>;
  readonly ruleset: Ruleset;
  readonly turn: number;
  readonly round: number;
  readonly phase: GamePhase;
  readonly activePlayerIndex: number;
  readonly players: PlayerState[];
  days: string[];
  veil: string[];
  boardEvent: string[];
  boardCenter: string[];
  boardParallel: string[];
  eventRevealed: boolean;
  centerRevealed: boolean;
  centerAbandoned: boolean;
  abandonedByPlayerId: string | null;
  majorPending: MajorPendingEntry[];
  rngState?: number;
  nexusCycleCount?: number;
  nexusOpenerPlayerId?: string | null;
  nexusOpenedThisStep?: boolean;
  readonly provenance?: EclipseProvenance;
  readonly newEvents: GameEvent[];
  readonly nextSeq: () => number;
}

export interface MajorArrivalResult {
  readonly status:
    | 'placed'
    | 'eclipsed'
    | 'contended_resolved'
    | 'awaiting_choice'
    | 'awaiting_chain_lock'
    | 'game_over';
  readonly outcome?: GameOutcome;
  readonly pendingContention?: PendingMajorContentionState;
}

export function activateReadyDormantMajors(ctx: MajorMutableBoard): void {
  if (ctx.majorPending.length === 0) return;
  const stillDormant: MajorPendingEntry[] = [];
  for (const entry of ctx.majorPending) {
    const onBoard =
      ctx.boardParallel.includes(entry.cardId) ||
      ctx.boardEvent.includes(entry.cardId) ||
      ctx.boardCenter.includes(entry.cardId);
    if (!onBoard) continue;
    if (entry.dormantUntilTurn <= ctx.turn) {
      const card = ctx.cards[entry.cardId]!;
      ctx.newEvents.push(
        makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
          actor: 'system',
          type: 'MajorActivated',
          affectedCardIds: [entry.cardId],
          source: 'major-lifecycle',
          reason: 'dormancy-complete',
          visibility: 'public',
          summary: `Classic Court ${card.label} (${card.shortLabel}, +${card.courtBonus ?? 1} ${card.element ?? ''} aura) awakened from dormancy and is now active on the Board.`,
          payload: {
            cardId: entry.cardId,
            courtBonus: card.courtBonus ?? null,
            element: card.element ?? null
          }
        })
      );
    } else {
      stillDormant.push(entry);
    }
  }
  ctx.majorPending = stillDormant;
}

function removeCardFromBoardSlot(ctx: MajorMutableBoard, cardId: string): void {
  const evIdx = ctx.boardEvent.indexOf(cardId);
  if (evIdx >= 0) {
    ctx.boardEvent.splice(evIdx, 1);
    if (ctx.boardEvent.length === 0) ctx.eventRevealed = false;
  }
  const ctrIdx = ctx.boardCenter.indexOf(cardId);
  if (ctrIdx >= 0) {
    ctx.boardCenter.splice(ctrIdx, 1);
    if (ctx.boardCenter.length === 0) {
      ctx.centerRevealed = false;
      ctx.centerAbandoned = false;
      ctx.abandonedByPlayerId = null;
    }
  }
  const parIdx = ctx.boardParallel.indexOf(cardId);
  if (parIdx >= 0) {
    ctx.boardParallel.splice(parIdx, 1);
  }
  ctx.majorPending = ctx.majorPending.filter((p) => p.cardId !== cardId);
}

const DEFAULT_ECLIPSE_PROVENANCE: EclipseProvenance = {
  triggerKind: 'board_arrival',
  label: 'Triggered on Board Court arrival'
};

function findBoardSlotForCard(ctx: MajorMutableBoard, cardId: string): BoardTargetSlot {
  if (ctx.boardParallel.includes(cardId)) return 'parallel';
  if (ctx.boardEvent.includes(cardId)) return 'event';
  if (ctx.boardCenter.includes(cardId)) return 'center';
  return 'parallel';
}

function awardClassicEclipse(
  ctx: MajorMutableBoard,
  residentCard: Card,
  arrivingCard: Card,
  source: string,
  provenanceOverride?: EclipseProvenance
): GameOutcome | undefined {
  const activePlayer = ctx.players[ctx.activePlayerIndex]!;
  const disposition = ctx.ruleset.eclipseCardDisposition ?? 'both_to_veil';
  const residentSlot = findBoardSlotForCard(ctx, residentCard.id);
  const provenance = provenanceOverride ?? ctx.provenance ?? DEFAULT_ECLIPSE_PROVENANCE;

  removeCardFromBoardSlot(ctx, residentCard.id);
  removeCardFromBoardSlot(ctx, arrivingCard.id);

  let keptCardIds: string[] = [];
  let veiledIds: string[] = [];
  if (disposition === 'keep_pair_beside_ace') {
    keptCardIds = [residentCard.id, arrivingCard.id];
  } else if (disposition === 'keep_one_beside_ace') {
    const preferred =
      residentCard.element === activePlayer.primaryElement
        ? residentCard
        : arrivingCard.element === activePlayer.primaryElement
          ? arrivingCard
          : residentCard;
    const other = preferred.id === residentCard.id ? arrivingCard : residentCard;
    keptCardIds = [preferred.id];
    veiledIds = [other.id];
  } else {
    veiledIds = [residentCard.id, arrivingCard.id];
  }

  if (veiledIds.length > 0) {
    ctx.veil.push(...veiledIds);
  }

  const isSunMoonMajor =
    residentCard.family === 'sun-major' || residentCard.family === 'moon-major';
  const isHybridSunMoon =
    ctx.ruleset.majorEclipsePairingPolicy === 'hybrid_sun_moon' && isSunMoonMajor;
  const isGrandMirror = isExactMirrorMajorPair(residentCard, arrivingCard);
  const eclipseKind: 'grand_mirror' | 'standard' | 'classic' = isHybridSunMoon
    ? isGrandMirror
      ? 'grand_mirror'
      : 'standard'
    : isSunMoonMajor
      ? 'grand_mirror'
      : 'classic';
  const bonusVP = (
    isHybridSunMoon ? (isGrandMirror ? 2 : 1) : (residentCard.courtBonus ?? 1)
  ) as 1 | 2 | 3;
  const existingTrophies = activePlayer.eclipseTrophies ?? [];
  const rankName = isSunMoonMajor
    ? `Major ${String(residentCard.rank).padStart(2, '0')}`
    : rankToName(residentCard.rank);
  const rankShort = isSunMoonMajor
    ? `M${String(residentCard.rank).padStart(2, '0')}`
    : rankToShort(residentCard.rank);
  const trophyLabel = isHybridSunMoon
    ? isGrandMirror
      ? `Grand Mirror Eclipse (${rankName}, +2 VP)`
      : `Standard Eclipse (${residentCard.shortLabel}+${arrivingCard.shortLabel}, +1 VP)`
    : `${rankName} Eclipse (+${bonusVP} VP)`;
  const trophyShortLabel = isHybridSunMoon
    ? isGrandMirror
      ? `☀☾ ${rankShort} +2`
      : `☀☾ +1`
    : `☀ ${rankShort} +${bonusVP}`;
  const trophy: EclipseTrophy = {
    id: `eclipse-t${ctx.turn}-${existingTrophies.length + 1}`,
    rank: residentCard.rank,
    label: trophyLabel,
    shortLabel: trophyShortLabel,
    bonusVP,
    cardIds: [residentCard.id, arrivingCard.id],
    keptCardIds,
    earnedOnTurn: ctx.turn
  };

  // Level 2 Persistent Elemental Champion acquisition:
  // Completing a qualifying Sun/Moon Eclipse grants the active player's Primary Ace Champion (duplicate-safe).
  const isLevel2SunMoon = ctx.ruleset.deckProfile === 'nexus-92';
  const championSpec = isLevel2SunMoon ? getChampionMajorForElement(activePlayer.primaryElement) : null;
  const newlyAcquiredChampion =
    championSpec && !activePlayer.championPatronId ? championSpec : null;

  const updatedPlayer: PlayerState = {
    ...activePlayer,
    eclipseCount: activePlayer.eclipseCount + 1,
    eclipseBonusVP: activePlayer.eclipseBonusVP + bonusVP,
    eclipseTrophies: [...existingTrophies, trophy],
    championPatronId: activePlayer.championPatronId ?? championSpec?.id ?? null
  };
  ctx.players[ctx.activePlayerIndex] = updatedPlayer;

  const required = getRequiredEclipses(ctx.ruleset);
  const eclipseBanner =
    eclipseKind === 'grand_mirror' && isHybridSunMoon
      ? 'GRAND MIRROR ECLIPSE'
      : eclipseKind === 'standard'
        ? 'STANDARD ECLIPSE'
        : 'ECLIPSE';
  ctx.newEvents.push(
    makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
      actor: activePlayer.id,
      type: 'EclipseFormed',
      affectedCardIds: [residentCard.id, arrivingCard.id],
      source,
      reason: isLevel2SunMoon ? 'sun-moon-eclipse' : 'classic-court-eclipse',
      visibility: 'public',
      summary: `${eclipseBanner}! ${activePlayer.name} aligned ${residentCard.label} (${residentCard.shortLabel}) + ${arrivingCard.label} (${arrivingCard.shortLabel}) → +${bonusVP} persistent Eclipse VP (${updatedPlayer.eclipseCount}/${required} Eclipses)${newlyAcquiredChampion ? ` · Acquired Champion ${newlyAcquiredChampion.title} (+1 ${activePlayer.primaryElement})` : ''}!`,
      payload: {
        residentCardId: residentCard.id,
        arrivingCardId: arrivingCard.id,
        residentSlot,
        cardIds: [residentCard.id, arrivingCard.id],
        rank: residentCard.rank,
        eclipseKind,
        courtBonusVP: bonusVP,
        eclipseCount: updatedPlayer.eclipseCount,
        requiredEclipses: required,
        disposition,
        keptCardIds,
        veiledCardIds: veiledIds,
        championAcquiredId: newlyAcquiredChampion?.id ?? null,
        trophy,
        provenance
      }
    })
  );

  if (veiledIds.length > 0) {
    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: 'system',
        type: 'CardMoved',
        affectedCardIds: veiledIds,
        source,
        reason: 'eclipse-resolved',
        visibility: 'public',
        summary: `Eclipsed Court${veiledIds.length === 1 ? '' : 's'} (${veiledIds
          .map((id) => ctx.cards[id]!.label)
          .join(', ')}) moved to the Veil. Permanent ${trophy.label} locked beside ${activePlayer.name}'s Ace.`,
        payload: { from: 'board', to: 'veil', keptCardIds }
      })
    );
  }

  if (updatedPlayer.eclipseCount >= required) {
    const highestRank = Math.max(...ctx.players.map((p) => p.lineage.rank));
    return {
      reason: 'eclipse_victory',
      winnerIds: [updatedPlayer.id],
      highestRank,
      summary: `${updatedPlayer.name} achieved Eclipse Victory (${updatedPlayer.eclipseCount}/${required} Eclipses)!`
    };
  }

  return undefined;
}

/**
 * Checks whether a candidate Court forms an opposite-color same-rank Classic Eclipse
 * with any Court currently standing on the Board (Parallel, Event, or Center).
 */
export function findMatchingEclipsePartnerOnBoard(
  ctx: MajorMutableBoard,
  candidate: Card
): Card | null {
  if (!isMajorCard(candidate)) return null;
  const boardMajorIds = [
    ...ctx.boardParallel,
    ...ctx.boardEvent,
    ...ctx.boardCenter
  ].filter((id) => id !== candidate.id && isMajorCard(ctx.cards[id]));

  const pairingPolicy = ctx.ruleset.majorEclipsePairingPolicy ?? 'paired_number';
  let fallbackMatch: Card | null = null;
  for (const id of boardMajorIds) {
    const other = ctx.cards[id]!;
    if (areEclipsePair(candidate, other, pairingPolicy)) {
      if (pairingPolicy === 'hybrid_sun_moon' && isExactMirrorMajorPair(candidate, other)) {
        return other;
      }
      if (!fallbackMatch) fallbackMatch = other;
    }
  }
  return fallbackMatch;
}

export function findBestEclipsePairOnBoard(ctx: MajorMutableBoard): [Card, Card] | null {
  if (!ctx.ruleset.features.eclipse) return null;
  const pairingPolicy = ctx.ruleset.majorEclipsePairingPolicy ?? 'paired_number';
  const boardMajorIds = [
    ...ctx.boardParallel,
    ...ctx.boardEvent,
    ...ctx.boardCenter
  ].filter((id) => isMajorCard(ctx.cards[id]));

  let fallbackPair: [Card, Card] | null = null;
  for (let i = 0; i < boardMajorIds.length; i++) {
    const a = ctx.cards[boardMajorIds[i]!]!;
    for (let j = i + 1; j < boardMajorIds.length; j++) {
      const b = ctx.cards[boardMajorIds[j]!]!;
      if (areEclipsePair(a, b, pairingPolicy)) {
        if (pairingPolicy === 'hybrid_sun_moon' && isExactMirrorMajorPair(a, b)) {
          return [a, b];
        }
        if (!fallbackPair) {
          fallbackPair = [a, b];
        }
      }
    }
  }
  return fallbackPair;
}

export function detectTriangulationOnBoard(
  ctx: Pick<MajorMutableBoard, 'cards' | 'ruleset' | 'boardEvent' | 'boardCenter' | 'boardParallel'>
): { readonly cards: readonly Card[]; readonly reason: string } | null {
  if (!ctx.ruleset.features.triangulation) return null;
  const evCard = ctx.boardEvent[0] ? ctx.cards[ctx.boardEvent[0]] : undefined;
  const ctrCard = ctx.boardCenter[0] ? ctx.cards[ctx.boardCenter[0]] : undefined;
  const parCards = ctx.boardParallel
    .map((id) => ctx.cards[id])
    .filter((c): c is Card => isMajorCard(c));

  const triThreeSlots = isMajorCard(evCard) && isMajorCard(ctrCard) && parCards.length >= 1;
  // Explicit 2-slot deliberate Triangulation: 3 Majors on Board with >= 1 intentionally placed in Event or Center
  const triTwoSlotDeliberate =
    ctx.ruleset.twoSlotTriangulationMode === 'parallel_plus_board' &&
    parCards.length >= 2 &&
    (isMajorCard(evCard) || isMajorCard(ctrCard));

  if (triThreeSlots) {
    return {
      cards: [evCard!, ctrCard!, parCards[0]!],
      reason: 'three-slot-triangulation'
    };
  }
  if (triTwoSlotDeliberate) {
    return {
      cards: [...parCards.slice(0, 2), isMajorCard(evCard) ? evCard! : ctrCard!],
      reason: 'two-slot-deliberate-triangulation'
    };
  }
  return null;
}

export function hasPendingMajorChainWork(ctx: MajorMutableBoard): {
  readonly hasTriangulation: boolean;
  readonly hasEclipsePair: boolean;
  readonly hasParallelOverflow: boolean;
  readonly shouldStageLock: boolean;
} {
  const hasTriangulation = Boolean(detectTriangulationOnBoard(ctx));
  const hasEclipsePair = Boolean(findBestEclipsePairOnBoard(ctx));
  const parallelCap = Math.max(1, ctx.ruleset.boardOccupancyLimits.parallel);
  const parallelMajorCount = ctx.boardParallel.filter((id) => isMajorCard(ctx.cards[id])).length;
  const hasParallelOverflow = parallelMajorCount > parallelCap;
  return {
    hasTriangulation,
    hasEclipsePair,
    hasParallelOverflow,
    shouldStageLock: hasTriangulation || hasEclipsePair || hasParallelOverflow
  };
}

function executeTriangulationOrNexus(
  ctx: MajorMutableBoard,
  triCards: readonly Card[],
  reason: string,
  source: string
): GameOutcome | undefined {
  const activePlayer = ctx.players[ctx.activePlayerIndex]!;
  const currentCycle = ctx.nexusCycleCount ?? 0;
  const opensNexus = Boolean(ctx.ruleset.firstTriangulationOpensNexus) && currentCycle === 0;

  const slotCards = {
    event: ctx.boardEvent[0] ?? null,
    center: ctx.boardCenter[0] ?? null,
    parallel: ctx.boardParallel[0] ?? null
  };
  const preemptedPair = findBestEclipsePairOnBoard(ctx);
  const preemptedEclipsePairIds = preemptedPair
    ? ([preemptedPair[0].id, preemptedPair[1].id] as const)
    : null;
  let preemptedEclipseKind: 'grand_mirror' | 'standard' | 'classic' | null = null;
  if (preemptedPair) {
    const [a, b] = preemptedPair;
    const isSunMoon = a.family === 'sun-major' || a.family === 'moon-major';
    const isHybrid =
      ctx.ruleset.majorEclipsePairingPolicy === 'hybrid_sun_moon' && isSunMoon;
    preemptedEclipseKind = isHybrid
      ? isExactMirrorMajorPair(a, b)
        ? 'grand_mirror'
        : 'standard'
      : isSunMoon
        ? 'grand_mirror'
        : 'classic';
  }

  ctx.newEvents.push(
    makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
      actor: activePlayer.id,
      type: 'TriangulationCompleted',
      affectedCardIds: triCards.map((c) => c.id),
      source,
      reason,
      visibility: 'public',
      summary: opensNexus
        ? `TRIANGULATION OPENS THE NEXUS! ${activePlayer.name} aligned three Major Arcana (${triCards.map((c) => c.shortLabel).join(' · ')}) — first Triangulation opens Nexus Cycle 2 (second Triangulation wins)!`
        : `TRIANGULATION! ${activePlayer.name} aligned three Major Arcana across the Board (${triCards.map((c) => c.shortLabel).join(' · ')})!`,
      payload: {
        cardIds: triCards.map((c) => c.id),
        slotCards,
        preemptedEclipsePairIds,
        preemptedEclipseKind,
        opensNexus,
        nexusCycleCount: opensNexus ? currentCycle + 1 : currentCycle
      }
    })
  );

  if (opensNexus) {
    // Award/awaken opener's Primary Ace Champion if in Nexus 92 and not yet acquired
    const isLevel2SunMoon = ctx.ruleset.deckProfile === 'nexus-92';
    const championSpec = isLevel2SunMoon
      ? getChampionMajorForElement(activePlayer.primaryElement)
      : null;
    const newlyAcquiredChampion =
      championSpec && !activePlayer.championPatronId ? championSpec : null;
    if (newlyAcquiredChampion) {
      ctx.players[ctx.activePlayerIndex] = {
        ...activePlayer,
        championPatronId: newlyAcquiredChampion.id
      };
    }

    const recycledIds = [
      ...ctx.boardEvent,
      ...ctx.boardCenter,
      ...ctx.boardParallel,
      ...ctx.veil
    ];
    ctx.boardEvent = [];
    ctx.boardCenter = [];
    ctx.boardParallel = [];
    ctx.veil = [];
    ctx.majorPending = [];
    ctx.eventRevealed = false;
    ctx.centerRevealed = false;
    ctx.centerAbandoned = false;
    ctx.abandonedByPlayerId = null;

    const combinedDays = [...ctx.days, ...recycledIds];
    const shuf = deterministicShuffle(combinedDays, ctx.rngState ?? 1);
    ctx.days = shuf.shuffled;
    ctx.rngState = shuf.nextState;
    ctx.nexusCycleCount = currentCycle + 1;
    ctx.nexusOpenerPlayerId = activePlayer.id;
    ctx.nexusOpenedThisStep = true;

    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: 'system',
        type: 'CardMoved',
        affectedCardIds: [],
        source,
        reason: 'nexus-opened-recycle-to-days',
        visibility: 'public',
        summary: `The Nexus opened: ${recycledIds.length} card${recycledIds.length === 1 ? '' : 's'} from the Shared Board and the Veil cycled back into Deck of Days and shuffled (${ctx.days.length} cards in Days). Hands, Lineages, Champions, and Eclipse trophies remain intact.`,
        payload: {
          from: 'board_and_veil',
          to: 'days',
          recycledCount: recycledIds.length,
          daysCount: ctx.days.length
        }
      })
    );
    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: activePlayer.id,
        type: 'NexusOpened',
        affectedCardIds: triCards.map((c) => c.id),
        source,
        reason: 'first-triangulation-opens-nexus',
        visibility: 'public',
        summary: `NEXUS OPENED (Cycle ${ctx.nexusCycleCount}) by ${activePlayer.name}!${newlyAcquiredChampion ? ` Awakened Champion ${newlyAcquiredChampion.title} (+1 ${activePlayer.primaryElement}).` : ''} The next Triangulation wins immediately.`,
        payload: {
          openerPlayerId: activePlayer.id,
          nexusCycleCount: ctx.nexusCycleCount,
          recycledCount: recycledIds.length,
          daysCount: ctx.days.length,
          championAcquiredId: newlyAcquiredChampion?.id ?? null
        }
      })
    );
    return undefined;
  }

  const highestRank = Math.max(...ctx.players.map((p) => p.lineage.rank));
  return {
    reason: 'triangulation_victory',
    winnerIds: [activePlayer.id],
    highestRank,
    summary: `${activePlayer.name} achieved Triangulation Victory (${triCards.map((c) => c.shortLabel).join(' · ')})!`
  };
}

/**
 * Central combo evaluator: runs after Board mutations (or explicitly at LockMajorChain).
 * - Under Track C (`triangulationFirst` / `deferMajorResolutionUntilLock`): checks Triangulation FIRST, then Hybrid Eclipse!
 * - Under Legacy presets: preserves Eclipse FIRST, then Triangulation!
 */
export function evaluateCombos(
  ctx: MajorMutableBoard,
  options: { triangulationFirst?: boolean } = {}
): GameOutcome | undefined {
  const checkTriFirst = Boolean(
    options.triangulationFirst ||
      ctx.ruleset.triangulationBeforeEclipse ||
      ctx.ruleset.deferMajorResolutionUntilLock
  );

  if (checkTriFirst) {
    const tri = detectTriangulationOnBoard(ctx);
    if (tri) {
      return executeTriangulationOrNexus(ctx, tri.cards, tri.reason, 'evaluateCombos');
    }

    if (ctx.ruleset.features.eclipse) {
      let pair = findBestEclipsePairOnBoard(ctx);
      while (pair) {
        const [resident, arriving] = pair;
        const win = awardClassicEclipse(ctx, resident, arriving, 'evaluateCombos', ctx.provenance);
        if (win) return win;
        pair = findBestEclipsePairOnBoard(ctx);
      }
    }
    return undefined;
  }

  // Legacy ordering: 1. Eclipse FIRST, 2. Triangulation SECOND
  if (ctx.ruleset.features.eclipse) {
    const eclipsedPair = findBestEclipsePairOnBoard(ctx);
    if (eclipsedPair) {
      const [resident, arriving] = eclipsedPair;
      const win = awardClassicEclipse(ctx, resident, arriving, 'evaluateCombos', ctx.provenance);
      if (win) return win;
    }
  }

  const tri = detectTriangulationOnBoard(ctx);
  if (tri) {
    return executeTriangulationOrNexus(ctx, tri.cards, tri.reason, 'evaluateCombos');
  }

  return undefined;
}

/**
 * Classic MVP R2 Explicit Major Arcana Arrival State Machine (RD-06):
 * 1. Check Eclipse FIRST against all Courts on the Board (even if resident is dormant).
 * 2. Route to dedicated Parallel Dimension ONLY (NO automatic overflow into Event or Center!).
 *    - If Parallel holds a Minor: displace Minor face-up -> Veil; Court enters Parallel dormant 1 turn.
 * 3. If Parallel already holds a non-matching Court (Contention):
 *    - Rank 7–9 active player (outside initial setup): pause in AWAITING_MAJOR_CONTENTION for ChooseMajorExit.
 *    - Rank 1–6 active player: resolve via configured departure policy (default true LIFO: arriving exits -> Veil, resident stays).
 */
export function resolveMajorArrival(
  ctx: MajorMutableBoard,
  majorCardId: string,
  source: string,
  resumeContext: MajorContentionResumeContext,
  options: {
    allowContentionPause?: boolean;
    allowChainLockDefer?: boolean;
    deferReadingForPreElemental?: boolean;
  } = {}
): MajorArrivalResult {
  const arrivingCard = ctx.cards[majorCardId]!;
  const activePlayer = ctx.players[ctx.activePlayerIndex]!;

  // Track C Prepare & Lock Chain: stage arriving Major into Parallel BEFORE resolving pairs or overflow,
  // so the active player can legally stage a 3rd Major before LockMajorChain checks Triangulation first!
  if (ctx.ruleset.deferMajorResolutionUntilLock && options.allowChainLockDefer !== false) {
    const minorIdsInParallel = ctx.boardParallel.filter((id) => !isMajorCard(ctx.cards[id]));
    if (minorIdsInParallel.length > 0) {
      for (const mId of minorIdsInParallel) {
        const mCard = ctx.cards[mId]!;
        removeCardFromBoardSlot(ctx, mId);
        ctx.veil.push(mId);
        ctx.newEvents.push(
          makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
            actor: 'system',
            type: 'CardMoved',
            affectedCardIds: [mId],
            source,
            reason: 'displaced-by-major-arrival',
            visibility: 'public',
            summary: `${mCard.label} displaced from Parallel chamber to the Veil by arriving Major ${arrivingCard.label}.`,
            payload: { from: 'parallel', to: 'veil' }
          })
        );
      }
    }

    ctx.boardParallel.push(majorCardId);
    ctx.majorPending.push({ cardId: majorCardId, dormantUntilTurn: ctx.turn + 1 });
    const parallelCap = Math.max(1, ctx.ruleset.boardOccupancyLimits.parallel);
    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: 'system',
        type: 'MajorArrived',
        affectedCardIds: [majorCardId],
        source,
        reason: 'major-staged-in-parallel',
        visibility: 'public',
        summary: `Major ${arrivingCard.label} (${arrivingCard.shortLabel}) staged in Parallel Dimension (dormant until Turn ${ctx.turn + 1}).`,
        payload: {
          cardId: majorCardId,
          destination: 'parallel',
          slotCount: ctx.boardParallel.length,
          parallelCap,
          courtBonus: arrivingCard.courtBonus ?? null,
          dormantUntilTurn: ctx.turn + 1
        }
      })
    );

    const work = hasPendingMajorChainWork(ctx);
    if (work.shouldStageLock) {
      const stagedIds = [
        ...ctx.boardParallel,
        ...ctx.boardEvent,
        ...ctx.boardCenter
      ].filter((id) => isMajorCard(ctx.cards[id]));
      ctx.newEvents.push(
        makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, 'AWAITING_MAJOR_CHAIN_LOCK', ctx.ruleset.version, {
          actor: activePlayer.id,
          type: 'MajorChainStaged',
          affectedCardIds: stagedIds,
          source,
          reason: work.hasTriangulation
            ? 'triangulation-ready-for-lock'
            : work.hasEclipsePair
              ? 'eclipse-pair-deferred-for-lock'
              : 'parallel-overflow-deferred-for-lock',
          visibility: 'public',
          summary: `Major Chain staged (${stagedIds.map((id) => ctx.cards[id]!.shortLabel).join(' · ')}): ${activePlayer.name} may stage a legal follow-up elemental action or Lock Major Chain (Triangulation checked first).`,
          payload: {
            stagedMajorIds: stagedIds,
            hasTriangulation: work.hasTriangulation,
            hasEclipsePair: work.hasEclipsePair,
            hasParallelOverflow: work.hasParallelOverflow
          }
        })
      );
      return { status: 'awaiting_chain_lock' };
    }
    return { status: 'placed' };
  }

  // Step 1: Eclipse checked FIRST on arrival/contention!
  if (ctx.ruleset.features.eclipse) {
    const partner = findMatchingEclipsePartnerOnBoard(ctx, arrivingCard);
    if (partner) {
      const partnerSlot = findBoardSlotForCard(ctx, partner.id);
      const provenance = ctx.provenance ?? DEFAULT_ECLIPSE_PROVENANCE;
      ctx.newEvents.push(
        makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
          actor: 'system',
          type: 'MajorArrived',
          affectedCardIds: [majorCardId],
          source,
          reason: 'major-arrived-for-eclipse',
          visibility: 'public',
          summary: `Classic Court ${arrivingCard.label} (${arrivingCard.shortLabel}) arrived at Parallel Dimension and met matching ${partner.label} (${partner.shortLabel})!`,
          payload: {
            cardId: majorCardId,
            destination: 'parallel',
            courtBonus: arrivingCard.courtBonus ?? null,
            eclipseMatchWith: partner.id,
            residentSlot: partnerSlot,
            provenance
          }
        })
      );
      const outcome = awardClassicEclipse(ctx, partner, arrivingCard, source, provenance);
      if (outcome) {
        return { status: 'game_over', outcome };
      }
      return { status: 'eclipsed' };
    }
  }

  // Step 2: Parallel has open Court capacity (supports both 1-slot and 2-slot Parallel)
  const parallelCap = Math.max(1, ctx.ruleset.boardOccupancyLimits.parallel);
  const minorIdsInParallel = ctx.boardParallel.filter((id) => !isMajorCard(ctx.cards[id]));
  if (minorIdsInParallel.length > 0) {
    for (const mId of minorIdsInParallel) {
      const mCard = ctx.cards[mId]!;
      removeCardFromBoardSlot(ctx, mId);
      ctx.veil.push(mId);
      ctx.newEvents.push(
        makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
          actor: 'system',
          type: 'CardMoved',
          affectedCardIds: [mId],
          source,
          reason: 'displaced-by-major-arrival',
          visibility: 'public',
          summary: `${mCard.label} displaced from Parallel chamber to the Veil by arriving Classic Court ${arrivingCard.label}.`,
          payload: { from: 'parallel', to: 'veil' }
        })
      );
    }
  }

  const residentMajorIds = ctx.boardParallel.filter((id) => isMajorCard(ctx.cards[id]));
  if (residentMajorIds.length < parallelCap) {
    ctx.boardParallel.push(majorCardId);
    ctx.majorPending.push({ cardId: majorCardId, dormantUntilTurn: ctx.turn + 1 });

    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: 'system',
        type: 'MajorArrived',
        affectedCardIds: [majorCardId],
        source,
        reason: 'major-routed-to-parallel',
        visibility: 'public',
        summary: `Classic Court ${arrivingCard.label} (${arrivingCard.shortLabel}, +${arrivingCard.courtBonus ?? 1} ${arrivingCard.element ?? ''}) entered Parallel Dimension (dormant until Turn ${ctx.turn + 1}).`,
        payload: {
          cardId: majorCardId,
          destination: 'parallel',
          slotCount: ctx.boardParallel.length,
          parallelCap,
          courtBonus: arrivingCard.courtBonus ?? null,
          dormantUntilTurn: ctx.turn + 1
        }
      })
    );

    const outcome = evaluateCombos(ctx);
    if (outcome) {
      return { status: 'game_over', outcome };
    }
    return { status: 'placed' };
  }

  // Step 3: Non-Matching Court Contention in Full Parallel Dimension!
  const parallelResident = ctx.cards[residentMajorIds[0]!]!;
  const allowPause = options.allowContentionPause !== false && ctx.ruleset.majorContentionEnabled !== false;
  if (allowPause && activePlayer.lineage.rank >= 7) {
    const pendingContention: PendingMajorContentionState = {
      playerId: activePlayer.id,
      incumbentCardId: parallelResident.id,
      incumbentCardIds: [...residentMajorIds],
      arrivingCardId: arrivingCard.id,
      source,
      resumeContext,
      deferReadingForPreElemental: options.deferReadingForPreElemental
    };

    const resSummary = residentMajorIds.map((id) => ctx.cards[id]!.shortLabel).join(' & ');
    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, 'AWAITING_MAJOR_CONTENTION', ctx.ruleset.version, {
        actor: activePlayer.id,
        type: 'MajorContentionPaused',
        affectedCardIds: [...residentMajorIds, arrivingCard.id],
        source,
        reason: 'rank7-major-contention',
        visibility: 'public',
        summary: `Major Contention! ${arrivingCard.label} (${arrivingCard.shortLabel}) challenges resident ${resSummary} in Parallel — ${activePlayer.name} (Rank ${activePlayer.lineage.rank}) chooses which Court exits to the Veil.`,
        payload: {
          playerId: activePlayer.id,
          incumbentCardId: parallelResident.id,
          incumbentCardIds: [...residentMajorIds],
          arrivingCardId: arrivingCard.id
        }
      })
    );

    return { status: 'awaiting_choice', pendingContention };
  }

  // Default Rank 1–6 arrival-order contention policy (true LIFO default: arriving exits -> Veil, resident stays!)
  const policy = ctx.ruleset.majorDefaultDeparture ?? 'lifo';
  if (policy === 'fifo') {
    // Incumbent exits -> Veil; arriving enters Parallel dormant 1 turn
    removeCardFromBoardSlot(ctx, parallelResident.id);
    ctx.veil.push(parallelResident.id);
    ctx.boardParallel.push(majorCardId);
    ctx.majorPending.push({ cardId: majorCardId, dormantUntilTurn: ctx.turn + 1 });

    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: 'system',
        type: 'MajorContentionResolved',
        affectedCardIds: [parallelResident.id, arrivingCard.id],
        source,
        reason: 'major-contention-fifo',
        visibility: 'public',
        summary: `Major Contention (FIFO): arriving ${arrivingCard.label} replaced ${parallelResident.label} in Parallel (${parallelResident.shortLabel} → Veil; ${arrivingCard.shortLabel} dormant until Turn ${ctx.turn + 1}).`,
        payload: {
          policy: 'fifo',
          incumbentCardId: parallelResident.id,
          arrivingCardId: arrivingCard.id,
          keptCardId: arrivingCard.id,
          exitedCardId: parallelResident.id
        }
      })
    );
    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: 'system',
        type: 'CardMoved',
        affectedCardIds: [parallelResident.id],
        source,
        reason: 'major-contention-fifo',
        visibility: 'public',
        summary: `${parallelResident.label} exited Parallel Dimension to the Veil.`,
        payload: { from: 'parallel', to: 'veil' }
      })
    );
    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: 'system',
        type: 'MajorArrived',
        affectedCardIds: [arrivingCard.id],
        source,
        reason: 'major-routed-to-parallel',
        visibility: 'public',
        summary: `Classic Court ${arrivingCard.label} (${arrivingCard.shortLabel}) entered Parallel Dimension (dormant until Turn ${ctx.turn + 1}).`,
        payload: {
          cardId: arrivingCard.id,
          destination: 'parallel',
          courtBonus: arrivingCard.courtBonus ?? null,
          dormantUntilTurn: ctx.turn + 1
        }
      })
    );
  } else {
    // True LIFO (default): arriving (last-in) exits -> Veil; resident (first-in) stays in Parallel!
    ctx.veil.push(majorCardId);
    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: 'system',
        type: 'MajorContentionResolved',
        affectedCardIds: [parallelResident.id, arrivingCard.id],
        source,
        reason: 'major-contention-lifo',
        visibility: 'public',
        summary: `Major Contention (LIFO): resident ${parallelResident.label} (${parallelResident.shortLabel}) holds Parallel Dimension; arriving ${arrivingCard.label} (${arrivingCard.shortLabel}) departed to the Veil.`,
        payload: {
          policy: 'lifo',
          incumbentCardId: parallelResident.id,
          arrivingCardId: arrivingCard.id,
          keptCardId: parallelResident.id,
          exitedCardId: arrivingCard.id
        }
      })
    );
    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: 'system',
        type: 'CardMoved',
        affectedCardIds: [arrivingCard.id],
        source,
        reason: 'major-contention-lifo',
        visibility: 'public',
        summary: `Arriving Classic Court ${arrivingCard.label} departed to the Veil under LIFO contention.`,
        payload: { from: 'days', to: 'veil' }
      })
    );
  }

  return { status: 'contended_resolved' };
}

/**
 * Resolves a Rank 7–9 player's explicit ChooseMajorExit decision.
 */
export function resolveRank7MajorChoice(
  ctx: MajorMutableBoard,
  pending: PendingMajorContentionState,
  chosenExitCardId: string
): GameOutcome | undefined {
  const incumbentIds = pending.incumbentCardIds ?? [pending.incumbentCardId];
  const arriving = ctx.cards[pending.arrivingCardId]!;
  const activePlayer = ctx.players[ctx.activePlayerIndex]!;

  if (chosenExitCardId === pending.arrivingCardId) {
    const keptSummary = incumbentIds.map((id) => ctx.cards[id]!.shortLabel).join(' & ');
    ctx.veil.push(arriving.id);
    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: activePlayer.id,
        type: 'MajorContentionResolved',
        affectedCardIds: [...incumbentIds, arriving.id],
        source: 'ChooseMajorExit',
        reason: 'rank7-major-choice',
        visibility: 'public',
        summary: `${activePlayer.name} (Rank ${activePlayer.lineage.rank}) kept resident ${keptSummary} in Parallel and sent arriving ${arriving.label} (${arriving.shortLabel}) to the Veil.`,
        payload: {
          policy: 'rank7_choice',
          incumbentCardId: pending.incumbentCardId,
          incumbentCardIds: incumbentIds,
          arrivingCardId: arriving.id,
          keptCardId: pending.incumbentCardId,
          exitedCardId: arriving.id
        }
      })
    );
    ctx.newEvents.push(
      makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
        actor: activePlayer.id,
        type: 'CardMoved',
        affectedCardIds: [arriving.id],
        source: 'ChooseMajorExit',
        reason: 'rank7-major-choice',
        visibility: 'public',
        summary: `${arriving.label} moved to the Veil.`,
        payload: { from: 'days', to: 'veil' }
      })
    );
    return undefined;
  }

  // Exit the chosen resident Court to Veil; arriving enters Parallel dormant 1 turn
  const exitedIncumbent = ctx.cards[chosenExitCardId]!;
  removeCardFromBoardSlot(ctx, exitedIncumbent.id);
  ctx.veil.push(exitedIncumbent.id);
  ctx.boardParallel.push(arriving.id);
  ctx.majorPending.push({ cardId: arriving.id, dormantUntilTurn: ctx.turn + 1 });

  ctx.newEvents.push(
    makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
      actor: activePlayer.id,
      type: 'MajorContentionResolved',
      affectedCardIds: [...incumbentIds, arriving.id],
      source: 'ChooseMajorExit',
      reason: 'rank7-major-choice',
      visibility: 'public',
      summary: `${activePlayer.name} (Rank ${activePlayer.lineage.rank}) sent resident ${exitedIncumbent.label} (${exitedIncumbent.shortLabel}) to the Veil and welcomed ${arriving.label} (${arriving.shortLabel}) into Parallel (dormant until Turn ${ctx.turn + 1}).`,
      payload: {
        policy: 'rank7_choice',
        incumbentCardId: exitedIncumbent.id,
        incumbentCardIds: incumbentIds,
        arrivingCardId: arriving.id,
        keptCardId: arriving.id,
        exitedCardId: exitedIncumbent.id
      }
    })
  );
  ctx.newEvents.push(
    makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
      actor: activePlayer.id,
      type: 'CardMoved',
      affectedCardIds: [exitedIncumbent.id],
      source: 'ChooseMajorExit',
      reason: 'rank7-major-choice',
      visibility: 'public',
      summary: `${exitedIncumbent.label} exited Parallel Dimension to the Veil.`,
      payload: { from: 'parallel', to: 'veil' }
    })
  );
  ctx.newEvents.push(
    makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
      actor: 'system',
      type: 'MajorArrived',
      affectedCardIds: [arriving.id],
      source: 'ChooseMajorExit',
      reason: 'major-routed-to-parallel',
      visibility: 'public',
      summary: `Classic Court ${arriving.label} (${arriving.shortLabel}) entered Parallel Dimension (dormant until Turn ${ctx.turn + 1}).`,
      payload: {
        cardId: arriving.id,
        destination: 'parallel',
        courtBonus: arriving.courtBonus ?? null,
        dormantUntilTurn: ctx.turn + 1
      }
    })
  );

  return evaluateCombos(ctx);
}

/**
 * Resolves any staged Parallel capacity overflow remaining AFTER LockMajorChain
 * checks Triangulation first and Hybrid Eclipse second.
 */
export function resolveParallelOverflowAfterLock(
  ctx: MajorMutableBoard,
  source: string,
  resumeContext: MajorContentionResumeContext,
  options: {
    allowContentionPause?: boolean;
    returnPhase?: GamePhase;
    prevEventId?: string | null;
    prevCenterId?: string | null;
    deferReadingForPreElemental?: boolean;
  } = {}
): {
  readonly status: 'resolved' | 'awaiting_choice';
  readonly pendingContention?: PendingMajorContentionState;
} {
  const parallelCap = Math.max(1, ctx.ruleset.boardOccupancyLimits.parallel);
  const activePlayer = ctx.players[ctx.activePlayerIndex]!;

  while (ctx.boardParallel.filter((id) => isMajorCard(ctx.cards[id])).length > parallelCap) {
    const arrivingId = ctx.boardParallel.pop()!;
    ctx.majorPending = ctx.majorPending.filter((p) => p.cardId !== arrivingId);
    const arrivingCard = ctx.cards[arrivingId]!;
    const residentMajorIds = ctx.boardParallel.filter((id) => isMajorCard(ctx.cards[id]));
    const parallelResident = ctx.cards[residentMajorIds[0]!]!;

    const allowPause =
      options.allowContentionPause !== false && ctx.ruleset.majorContentionEnabled !== false;
    if (allowPause && activePlayer.lineage.rank >= 7) {
      const pendingContention: PendingMajorContentionState = {
        playerId: activePlayer.id,
        incumbentCardId: parallelResident.id,
        incumbentCardIds: [...residentMajorIds],
        arrivingCardId: arrivingCard.id,
        source,
        resumeContext,
        returnPhase: options.returnPhase,
        prevEventId: options.prevEventId,
        prevCenterId: options.prevCenterId,
        deferReadingForPreElemental: options.deferReadingForPreElemental
      };
      const resSummary = residentMajorIds.map((id) => ctx.cards[id]!.shortLabel).join(' & ');
      ctx.newEvents.push(
        makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, 'AWAITING_MAJOR_CONTENTION', ctx.ruleset.version, {
          actor: activePlayer.id,
          type: 'MajorContentionPaused',
          affectedCardIds: [...residentMajorIds, arrivingCard.id],
          source,
          reason: 'rank7-major-contention',
          visibility: 'public',
          summary: `Major Contention! ${arrivingCard.label} (${arrivingCard.shortLabel}) challenges resident ${resSummary} in Parallel — ${activePlayer.name} (Rank ${activePlayer.lineage.rank}) chooses which Major exits to the Veil.`,
          payload: {
            playerId: activePlayer.id,
            incumbentCardId: parallelResident.id,
            incumbentCardIds: [...residentMajorIds],
            arrivingCardId: arrivingCard.id
          }
        })
      );
      return { status: 'awaiting_choice', pendingContention };
    }

    const policy = ctx.ruleset.majorDefaultDeparture ?? 'lifo';
    if (policy === 'fifo') {
      removeCardFromBoardSlot(ctx, parallelResident.id);
      ctx.veil.push(parallelResident.id);
      ctx.boardParallel.push(arrivingCard.id);
      ctx.majorPending.push({ cardId: arrivingCard.id, dormantUntilTurn: ctx.turn + 1 });

      ctx.newEvents.push(
        makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
          actor: 'system',
          type: 'MajorContentionResolved',
          affectedCardIds: [parallelResident.id, arrivingCard.id],
          source,
          reason: 'major-contention-fifo',
          visibility: 'public',
          summary: `Major Contention (FIFO): arriving ${arrivingCard.label} replaced ${parallelResident.label} in Parallel (${parallelResident.shortLabel} → Veil; ${arrivingCard.shortLabel} dormant until Turn ${ctx.turn + 1}).`,
          payload: {
            policy: 'fifo',
            incumbentCardId: parallelResident.id,
            arrivingCardId: arrivingCard.id,
            keptCardId: arrivingCard.id,
            exitedCardId: parallelResident.id
          }
        })
      );
      ctx.newEvents.push(
        makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
          actor: 'system',
          type: 'CardMoved',
          affectedCardIds: [parallelResident.id],
          source,
          reason: 'major-contention-fifo',
          visibility: 'public',
          summary: `${parallelResident.label} exited Parallel Dimension to the Veil.`,
          payload: { from: 'parallel', to: 'veil' }
        })
      );
    } else {
      ctx.veil.push(arrivingCard.id);
      ctx.newEvents.push(
        makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
          actor: 'system',
          type: 'MajorContentionResolved',
          affectedCardIds: [parallelResident.id, arrivingCard.id],
          source,
          reason: 'major-contention-lifo',
          visibility: 'public',
          summary: `Major Contention (LIFO): resident ${parallelResident.label} (${parallelResident.shortLabel}) holds Parallel Dimension; arriving ${arrivingCard.label} (${arrivingCard.shortLabel}) departed to the Veil.`,
          payload: {
            policy: 'lifo',
            incumbentCardId: parallelResident.id,
            arrivingCardId: arrivingCard.id,
            keptCardId: parallelResident.id,
            exitedCardId: arrivingCard.id
          }
        })
      );
      ctx.newEvents.push(
        makeEvent(ctx.nextSeq(), ctx.turn, ctx.round, ctx.phase, ctx.ruleset.version, {
          actor: 'system',
          type: 'CardMoved',
          affectedCardIds: [arrivingCard.id],
          source,
          reason: 'major-contention-lifo',
          visibility: 'public',
          summary: `Arriving Major ${arrivingCard.label} departed to the Veil under LIFO contention.`,
          payload: { from: 'parallel', to: 'veil' }
        })
      );
    }
  }

  return { status: 'resolved' };
}

/**
 * Draws from the top of Deck of Days for a Minor slot (Event or Center).
 * Any Classic Court drawn along the way routes cleanly through resolveMajorArrival()
 * (dedicated Parallel -> Eclipse check -> Contention / Rank 7-9 pause — NEVER overflowing into Event/Center!).
 */
export function drawNextMinorRoutingMajors(
  ctx: MajorMutableBoard,
  forSlot: 'event' | 'center',
  source: string,
  resumeContext: MajorContentionResumeContext = forSlot === 'event' ? 'populate_event' : 'populate_center_reading',
  options: {
    allowContentionPause?: boolean;
    allowChainLockDefer?: boolean;
    deferReadingForPreElemental?: boolean;
  } = {}
): {
  minorCardId: string | null;
  outcome?: GameOutcome;
  pendingContention?: PendingMajorContentionState;
  pendingChainLock?: boolean;
} {
  while (ctx.days.length > 0) {
    if (forSlot === 'event' && ctx.boardEvent.length > 0) {
      return { minorCardId: null };
    }
    if (forSlot === 'center' && ctx.boardCenter.length > 0) {
      return { minorCardId: null };
    }

    const nextId = ctx.days.shift()!;
    const card = ctx.cards[nextId]!;
    if (ctx.ruleset.features.majors && isMajorCard(card)) {
      const arrival = resolveMajorArrival(ctx, nextId, source, resumeContext, options);
      if (arrival.status === 'game_over') {
        return { minorCardId: null, outcome: arrival.outcome };
      }
      if (arrival.status === 'awaiting_choice') {
        return { minorCardId: null, pendingContention: arrival.pendingContention };
      }
      if (arrival.status === 'awaiting_chain_lock') {
        return { minorCardId: null, pendingChainLock: true };
      }
      continue;
    }

    return { minorCardId: nextId };
  }

  return { minorCardId: null };
}
