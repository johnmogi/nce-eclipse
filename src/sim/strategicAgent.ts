import { areEclipsePair, isMinorCard } from '../engine/cards.js';
import { isEligibleEvolution } from '../engine/evolution.js';
import { isMajorCard } from '../engine/majors.js';
import { evaluateReconciliation, eventCardToReality } from '../engine/reconciliation.js';
import type {
  BackGroup,
  BoardTargetSlot,
  Card,
  Command,
  Element,
  PlayerState,
  ProjectedGameView,
  ProjectedPlayerView,
  ReadingAdvice,
  Ruleset
} from '../engine/types.js';

export function isMajorBackGroup(backGroup: BackGroup | null | undefined): boolean {
  return backGroup === 'major' || backGroup === 'sun-major' || backGroup === 'moon-major';
}

export function isMinorBackGroup(backGroup: BackGroup | null | undefined): boolean {
  return backGroup === 'minor' || backGroup === 'sun-minor' || backGroup === 'moon-minor';
}

function getRequiredEclipsesFromRuleset(ruleset: Ruleset): number {
  return ruleset.eclipseVictoryCount === 'players-plus-one'
    ? ruleset.playerCount + 1
    : ruleset.eclipseVictoryCount;
}

function cardMatchesFutureLineage(
  player: ProjectedPlayerView,
  card: Card,
  ruleset: Ruleset
): boolean {
  if (!isMinorCard(card) || !card.color || !card.element) return false;
  if (card.rank <= player.lineage.rank) return false;
  if (ruleset.allowedEvolutionColors === 'same-element') {
    return card.element === player.lineage.element;
  }
  if (ruleset.allowedEvolutionColors === 'same-color') {
    return card.color === player.lineage.color;
  }
  return true;
}

function evolvesImmediately(
  player: ProjectedPlayerView,
  card: Card,
  ruleset: Ruleset
): boolean {
  return isEligibleEvolution(
    {
      rank: player.lineage.rank,
      element: player.lineage.element,
      color: player.lineage.color,
      cardIds: player.lineage.cardIds
    },
    card,
    ruleset
  );
}

function isCardHelpful(
  player: ProjectedPlayerView,
  card: Card,
  ruleset: Ruleset
): boolean {
  return evolvesImmediately(player, card, ruleset) || cardMatchesFutureLineage(player, card, ruleset);
}

function computeStrength(
  player: ProjectedPlayerView,
  card: Card,
  ruleset: Ruleset
): number {
  const nativeBonus =
    card.element && card.element === player.primaryElement
      ? ruleset.elementalNativePrimaryBonusVP
      : 0;
  return Math.max(1, Math.min(ruleset.maxEffectiveVP, card.vp + nativeBonus));
}

function scoreCardForHand(
  player: ProjectedPlayerView,
  card: Card,
  ruleset: Ruleset
): number {
  if (evolvesImmediately(player, card, ruleset)) {
    const sameElBonus = card.element === player.lineage.element ? 1.5 : 0;
    return 18 + card.vp + sameElBonus;
  }
  if (cardMatchesFutureLineage(player, card, ruleset)) {
    const gap = Math.max(1, card.rank - player.lineage.rank);
    const proximityBonus = Math.max(0, 6 - gap);
    return 8 + card.vp + proximityBonus * 0.5;
  }
  // Off-color or obsolete cards are still useful for elemental effects & trade bait
  const elementUtility =
    card.element === 'earth'
      ? 2.2
      : card.element === 'fire'
        ? 1.5
        : card.element === 'water'
          ? 1.2
          : 0.8;
  return card.vp + elementUtility;
}

function toEvalPlayer(p: ProjectedPlayerView): PlayerState {
  return {
    id: p.id,
    name: p.name,
    primaryElement: p.primaryElement,
    lineage: {
      rank: p.lineage.rank,
      element: p.lineage.element,
      color: p.lineage.color,
      cardIds: p.lineage.cardIds
    },
    hand: p.hand ? p.hand.map((c) => c.id) : [],
    eclipseCount: p.eclipseCount,
    eclipseBonusVP: p.eclipseBonusVP,
    effectUsedThisTurn: p.effectUsedThisTurn,
    pendingReaderBonuses: p.pendingReaderBonuses,
    evolutionsCompleted: p.evolutionsCompleted,
    maxChainLength: p.maxChainLength,
    turnsTaken: p.turnsTaken
  };
}

function findCheapestLegalSacrifice(
  view: ProjectedGameView,
  player: ProjectedPlayerView,
  eventCard: Card,
  centerCard: Card
): string[] | null {
  const handCards = player.hand ?? [];
  const catalogSubset: Record<string, Card> = {
    [eventCard.id]: eventCard,
    [centerCard.id]: centerCard,
    [player.lineage.topCard.id]: player.lineage.topCard
  };
  for (const c of handCards) catalogSubset[c.id] = c;

  const evalPlayer = toEvalPlayer(player);
  const auraVP = player.activeCourtAuraVP;

  const zero = evaluateReconciliation({
    player: evalPlayer,
    eventCard,
    centerCard,
    sacrificeCardIds: [],
    cards: catalogSubset,
    ruleset: view.ruleset,
    activeCourtAuraVP: auraVP
  });
  if (zero.passes) return [];

  const sortedHand = [...handCards].sort((a, b) => {
    const scoreDiff = scoreCardForHand(player, a, view.ruleset) - scoreCardForHand(player, b, view.ruleset);
    if (scoreDiff !== 0) return scoreDiff;
    return a.id.localeCompare(b.id);
  });

  for (const card of sortedHand) {
    const check = evaluateReconciliation({
      player: evalPlayer,
      eventCard,
      centerCard,
      sacrificeCardIds: [card.id],
      cards: catalogSubset,
      ruleset: view.ruleset,
      activeCourtAuraVP: auraVP
    });
    if (check.passes) return [card.id];
  }

  for (let i = 0; i < sortedHand.length; i++) {
    for (let j = i + 1; j < sortedHand.length; j++) {
      const pair = [sortedHand[i]!.id, sortedHand[j]!.id];
      const check = evaluateReconciliation({
        player: evalPlayer,
        eventCard,
        centerCard,
        sacrificeCardIds: pair,
        cards: catalogSubset,
        ruleset: view.ruleset,
        activeCourtAuraVP: auraVP
      });
      if (check.passes) return pair;
    }
  }

  return null;
}

function areEclipsePartners(
  a: Card | undefined,
  b: Card | undefined,
  ruleset?: Ruleset
): boolean {
  return areEclipsePair(a, b, ruleset?.majorEclipsePairingPolicy ?? 'paired_number');
}

function getVisibleParallelCourts(view: ProjectedGameView): Card[] {
  const out: Card[] = [];
  for (const slot of view.board.parallel) {
    if (!slot.hidden && isMajorCard(slot.card)) {
      out.push(slot.card);
    }
  }
  return out;
}

function getVisibleEventCard(view: ProjectedGameView): Card | null {
  const slot = view.board.event[0];
  return slot && !slot.hidden ? slot.card : null;
}

function getVisibleCenterCard(view: ProjectedGameView): Card | null {
  const slot = view.board.center[0];
  return slot && !slot.hidden ? slot.card : null;
}

function getVisibleBoardCourts(view: ProjectedGameView): Card[] {
  const out: Card[] = [...getVisibleParallelCourts(view)];
  const ev = getVisibleEventCard(view);
  if (ev && isMajorCard(ev)) out.push(ev);
  const ctr = getVisibleCenterCard(view);
  if (ctr && isMajorCard(ctr)) out.push(ctr);
  return out;
}

/**
 * Visibility-safe inspection of the Immediate Future card backs (minor vs major ONLY).
 * Mirrors what a human player physically sees on the top of the Deck of Days.
 */
function getImmediateFutureMajorPositions(view: ProjectedGameView, maxDepth: number): number[] {
  const positions: number[] = [];
  const limit = Math.min(maxDepth, view.daysBrowserItems.length);
  for (let i = 0; i < limit; i++) {
    const item = view.daysBrowserItems[i];
    if (item && isMajorBackGroup(item.backGroup)) {
      positions.push(item.position); // 1-based: 1 = #1 Next Upcoming, 2 = #2 Upcoming
    }
  }
  return positions;
}

function generatePermutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  const result: T[][] = [];
  for (let i = 0; i < items.length; i++) {
    const head = items[i]!;
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const sub of generatePermutations(rest)) {
      result.push([head, ...sub]);
    }
  }
  return result;
}

function findAvailableReaderBonuses(
  view: ProjectedGameView,
  player: ProjectedPlayerView,
  element?: Element
) {
  if (view.ruleset.readerBonusPolicy !== 'free_tier1_elemental_next_turn') return [];
  if (view.ruleset.readerBonusConsumesTurnAction && player.effectUsedThisTurn) return [];
  return player.pendingReaderBonuses.filter(
    (b) =>
      b.status === 'available' &&
      b.earnedOnTurn < view.turn &&
      Boolean(b.sourceElement) &&
      (!element || b.sourceElement === element)
  );
}

function pickBestHandCardForElement(
  player: ProjectedPlayerView,
  element: Element,
  ruleset: Ruleset,
  options: {
    minStrength?: number;
    allowImmediateEvo?: boolean;
    allowFutureLineage?: boolean;
  } = {}
): { card: Card; strength: number } | null {
  const minStrength = options.minStrength ?? 1;
  const allowImmediateEvo = options.allowImmediateEvo ?? false;
  const allowFutureLineage = options.allowFutureLineage ?? false;

  const hand = player.hand ?? [];
  const candidates = hand
    .filter((c) => c.element === element)
    .map((c) => ({
      card: c,
      strength: computeStrength(player, c, ruleset),
      evolvesNow: evolvesImmediately(player, c, ruleset),
      future: cardMatchesFutureLineage(player, c, ruleset),
      handValue: scoreCardForHand(player, c, ruleset)
    }))
    .filter((x) => {
      if (x.strength < minStrength) return false;
      if (!allowImmediateEvo && x.evolvesNow) return false;
      if (!allowFutureLineage && x.future) return false;
      return true;
    })
    .sort((a, b) => {
      // Spend the cheapest/least-essential card that meets the required strength
      if (a.handValue !== b.handValue) return a.handValue - b.handValue;
      return a.card.id.localeCompare(b.card.id);
    });

  const best = candidates[0];
  return best ? { card: best.card, strength: best.strength } : null;
}

function chooseEarthTriangulationOrEclipsePeek(
  view: ProjectedGameView,
  me: ProjectedPlayerView,
  actorId: string
): Command | null {
  if (
    me.effectUsedThisTurn ||
    view.zoneAccess.disableBoardEarthReorder ||
    !view.legalActions.includes('UseElementalEffect') ||
    !view.legalActions.includes('StartEarthPeek')
  ) {
    return null;
  }
  if (!view.ruleset.features.majors || (!view.ruleset.features.eclipse && !view.ruleset.features.triangulation)) {
    return null;
  }

  const parallelCourts = getVisibleParallelCourts(view);
  const evCard = getVisibleEventCard(view);
  const eventIsCourt = Boolean(evCard && isMajorCard(evCard));
  const hasEventSlot = view.board.event.length > 0;
  const hasCenterSlot = view.board.center.length > 0;
  const maxDaysDepth = view.zoneAccess.daysAccessTopOnly ? 1 : 2;
  const majorPositions = getImmediateFutureMajorPositions(view, maxDaysDepth);
  if (majorPositions.length === 0) return null;

  const minMajorPos = majorPositions[0]!; // 1 or 2
  const requiredStrength = 1 + minMajorPos; // 2 if #1 is Major, 3 if #2 is Major
  const capDays = (rawDays: number): number =>
    view.zoneAccess.daysAccessTopOnly ? Math.min(1, rawDays) : rawDays;

  // 1. WINNING / HIGH-CONVICTION STRIKE: 1-Slot Triangulation Completion (Event Court + Parallel Court + Major -> Center)
  if (
    view.ruleset.features.triangulation &&
    eventIsCourt &&
    parallelCourts.length >= 1 &&
    hasCenterSlot
  ) {
    const earthPick = pickBestHandCardForElement(me, 'earth', view.ruleset, {
      minStrength: requiredStrength,
      allowImmediateEvo: true, // Worth spending ANY Earth card for an immediate Triangulation Win or Eclipse!
      allowFutureLineage: true
    });
    if (earthPick) {
      const daysCount = capDays(Math.min(earthPick.strength - 1, view.daysCount));
      if (daysCount >= minMajorPos) {
        return {
          type: 'StartEarthPeek',
          playerId: actorId,
          sourceCardId: earthPick.card.id,
          targetBoardSlots: ['center'],
          daysCount
        };
      }
    }
  }

  // 2. WINNING / HIGH-CONVICTION STRIKE: 2-Slot Deliberate Triangulation (2 Courts in Parallel + Major -> Event)
  if (
    view.ruleset.features.triangulation &&
    view.ruleset.twoSlotTriangulationMode === 'parallel_plus_board' &&
    !eventIsCourt &&
    parallelCourts.length >= 2 &&
    hasEventSlot
  ) {
    const earthPick = pickBestHandCardForElement(me, 'earth', view.ruleset, {
      minStrength: requiredStrength,
      allowImmediateEvo: true,
      allowFutureLineage: true
    });
    if (earthPick) {
      const daysCount = capDays(Math.min(earthPick.strength - 1, view.daysCount));
      if (daysCount >= minMajorPos) {
        return {
          type: 'StartEarthPeek',
          playerId: actorId,
          sourceCardId: earthPick.card.id,
          targetBoardSlots: ['event'],
          daysCount
        };
      }
    }
  }

  // 3. ECLIPSE HUNT & TRIANGULATION ANCHOR SETUP: 1 Court in Parallel + Major -> Event!
  //    Places the Major into Event -> either immediately completes an Eclipse OR anchors Court #2 in Event for Triangulation + free Major Resonance!
  if (!eventIsCourt && parallelCourts.length >= 1 && hasEventSlot) {
    const requiredEclipses = getRequiredEclipsesFromRuleset(view.ruleset);
    const desperateForWin = me.eclipseCount >= requiredEclipses - 1;
    const earthPick = pickBestHandCardForElement(me, 'earth', view.ruleset, {
      minStrength: requiredStrength,
      allowImmediateEvo: desperateForWin,
      allowFutureLineage: true
    });
    if (earthPick) {
      const daysCount = capDays(Math.min(earthPick.strength - 1, view.daysCount));
      if (daysCount >= minMajorPos) {
        return {
          type: 'StartEarthPeek',
          playerId: actorId,
          sourceCardId: earthPick.card.id,
          targetBoardSlots: ['event'],
          daysCount
        };
      }
    }
  }

  return null;
}

function chooseWaterCourtResurface(
  view: ProjectedGameView,
  me: ProjectedPlayerView,
  actorId: string,
  options: { requireBoardMatch: boolean; allowFutureLineageSpend: boolean }
): Command | null {
  const boardCourts = getVisibleBoardCourts(view);
  const matchingVeilCourts = view.veil.filter(
    (v) => isMajorCard(v) && boardCourts.some((bc) => areEclipsePartners(v, bc, view.ruleset))
  );
  const anyVeilCourts = view.veil.filter((v) => isMajorCard(v));

  if (options.requireBoardMatch && matchingVeilCourts.length === 0) {
    return null;
  }

  const pickVeilTargets = (strength: number, excludedId: string | null): string[] => {
    if (!view.zoneAccess.canResurfaceFromVeil) return [];
    const basePool =
      view.zoneAccess.veilAccessTopOnly && view.veil.length > 0
        ? [view.veil[view.veil.length - 1]!]
        : view.veil;
    const eligible = basePool.filter((c) => c.id !== excludedId);
    if (eligible.length === 0) return [];
    const ranked = [...eligible].sort((a, b) => {
      const score = (c: Card): number => {
        if (isMajorCard(c) && boardCourts.some((bc) => areEclipsePartners(c, bc, view.ruleset))) {
          return 100 + (c.courtBonus ?? 1);
        }
        if (evolvesImmediately(me, c, view.ruleset)) return 60 + c.vp;
        if (isMajorCard(c)) return 40 + (c.courtBonus ?? 1);
        if (cardMatchesFutureLineage(me, c, view.ruleset)) return 25 + c.vp;
        return c.vp;
      };
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });
    const maxCount = view.zoneAccess.veilAccessTopOnly ? 1 : strength;
    return ranked.slice(0, Math.min(maxCount, ranked.length)).map((c) => c.id);
  };

  // Prefer Free Water Reader Bonus first (0 hand cost!)
  if (view.legalActions.includes('UseReaderBonus')) {
    const waterBonuses = findAvailableReaderBonuses(view, me, 'water');
    if (waterBonuses.length > 0) {
      const targets = pickVeilTargets(1, null);
      if (targets.length > 0) {
        return {
          type: 'UseReaderBonus',
          playerId: actorId,
          bonusId: waterBonuses[0]!.id,
          targetZone: 'veil',
          targetCardIds: targets
        };
      }
    }
  }

  if (!view.legalActions.includes('UseElementalEffect')) return null;
  if (matchingVeilCourts.length === 0 && anyVeilCourts.length === 0) return null;

  const requiredEclipses = getRequiredEclipsesFromRuleset(view.ruleset);
  const waterPick = pickBestHandCardForElement(me, 'water', view.ruleset, {
    minStrength: 1,
    allowImmediateEvo: false,
    allowFutureLineage:
      options.allowFutureLineageSpend &&
      matchingVeilCourts.length > 0 &&
      me.eclipseCount >= requiredEclipses - 1
  });
  if (!waterPick) return null;

  const targets = pickVeilTargets(waterPick.strength, waterPick.card.id);
  if (targets.length === 0) return null;

  return {
    type: 'UseElementalEffect',
    playerId: actorId,
    element: 'water',
    sourceCardId: waterPick.card.id,
    targetZone: 'veil',
    targetCardIds: targets
  };
}

function chooseEarthReorderCommit(
  view: ProjectedGameView,
  me: ProjectedPlayerView,
  actorId: string
): Command {
  const pending = view.pendingEarthReorder!;
  const cards = pending.cards ?? [];
  const boardSlots = pending.boardSlots;

  // Infer the return context strictly from visible ProjectedGameView fields
  const isRevealedEncounter =
    Boolean(view.board.event[0] && !view.board.event[0].hidden) &&
    Boolean(view.board.center[0] && !view.board.center[0].hidden);
  const isReadingDecision = !isRevealedEncounter && Boolean(view.currentReading);
  const isTargetSelection =
    !isRevealedEncounter &&
    !isReadingDecision &&
    Boolean(view.ruleset.selectableReadingTarget) &&
    view.board.event.length > 0 &&
    view.board.center.length > 0;
  const isEndTurnContext =
    !isRevealedEncounter && !isReadingDecision && !isTargetSelection && view.board.center.length === 0;

  // Tier-1 Days-only peek (1 card): decide keep-on-top vs move-to-bottom
  if (boardSlots.length === 0 && cards.length === 1) {
    const topCard = cards[0]!;
    const boardCourts = getVisibleBoardCourts(view);
    const opponent = view.players.find((p) => p.id !== actorId);
    const requiredEclipses = getRequiredEclipsesFromRuleset(view.ruleset);

    if (isEndTurnContext) {
      // Opponent will draw this next turn! Bury it if it's a Court that eclipses for opponent or evolves opponent
      const dangerousCourt =
        isMajorCard(topCard) &&
        (boardCourts.some((bc) => areEclipsePartners(topCard, bc, view.ruleset)) ||
          (opponent && opponent.eclipseCount >= requiredEclipses - 1));
      const helpsOpponent = opponent ? isCardHelpful(opponent, topCard, view.ruleset) : false;
      if (dangerousCourt || helpsOpponent) {
        return { type: 'CommitEarthReorder', playerId: actorId, moveTopToBottom: true };
      }
      return { type: 'CommitEarthReorder', playerId: actorId, newOrder: [topCard.id] };
    }

    // Before our own encounter/redraw: keep matching Court or helpful card on top; bury junk/bad obstacles
    const goodCourt =
      isMajorCard(topCard) &&
      (boardCourts.length > 0 || boardCourts.some((bc) => areEclipsePartners(topCard, bc, view.ruleset)));
    const goodMinor = isCardHelpful(me, topCard, view.ruleset) || topCard.rank >= 7;
    if (goodCourt || goodMinor) {
      return { type: 'CommitEarthReorder', playerId: actorId, newOrder: [topCard.id] };
    }
    return { type: 'CommitEarthReorder', playerId: actorId, moveTopToBottom: true };
  }

  const perms = generatePermutations(cards);
  const existingEvSlot = view.board.event[0];
  const existingCtrSlot = view.board.center[0];
  const existingParSlots = view.board.parallel;
  const requiredEclipses = getRequiredEclipsesFromRuleset(view.ruleset);
  const opponent = view.players.find((p) => p.id !== actorId);

  const visibleEvBase = existingEvSlot && !existingEvSlot.hidden ? existingEvSlot.card : undefined;
  const visibleCtrBase = existingCtrSlot && !existingCtrSlot.hidden ? existingCtrSlot.card : undefined;
  const visibleParBase = existingParSlots.map((s) => (s.hidden ? undefined : s.card));

  let bestOrder: string[] | null = null;
  let bestScore = -Infinity;

  for (const perm of perms) {
    const newBoardCards = perm.slice(0, boardSlots.length);
    const newDaysCards = perm.slice(boardSlots.length);

    let simEv: Card | undefined = visibleEvBase;
    let simCtr: Card | undefined = visibleCtrBase;
    const simPar: (Card | undefined)[] = [...visibleParBase];
    let simEvOccupied = Boolean(existingEvSlot);
    let simCtrOccupied = Boolean(existingCtrSlot);

    boardSlots.forEach((slot: BoardTargetSlot, idx: number) => {
      const placed = newBoardCards[idx]!;
      if (slot === 'event') {
        simEv = placed;
        simEvOccupied = true;
      } else if (slot === 'center') {
        simCtr = placed;
        simCtrOccupied = true;
      } else if (slot === 'parallel') {
        if (simPar.length > 0) simPar[0] = placed;
        else simPar.push(placed);
      }
    });

    // Enforce exact engine Center-Court guard (RD-07):
    // Placing a Major into Center via Earth is ONLY legal if Board Majors form an Eclipse or Triangulation.
    const simParMajors = simPar.filter((c): c is Card => isMajorCard(c));
    const allBoardMajors: Card[] = [
      ...simParMajors,
      ...(isMajorCard(simEv) ? [simEv!] : []),
      ...(isMajorCard(simCtr) ? [simCtr!] : [])
    ];
    const centerSlotIdx = boardSlots.indexOf('center');
    if (centerSlotIdx >= 0 && isMajorCard(newBoardCards[centerSlotIdx])) {
      const guardTriThree = isMajorCard(simEv) && isMajorCard(simCtr) && simParMajors.length >= 1;
      const guardTriTwo =
        view.ruleset.twoSlotTriangulationMode === 'parallel_plus_board' &&
        simParMajors.length >= 2 &&
        (isMajorCard(simEv) || isMajorCard(simCtr));
      const guardTri = view.ruleset.features.triangulation && (guardTriThree || guardTriTwo);
      let guardEclipse = false;
      if (view.ruleset.features.eclipse) {
        for (let i = 0; i < allBoardMajors.length; i++) {
          for (let j = i + 1; j < allBoardMajors.length; j++) {
            if (areEclipsePartners(allBoardMajors[i], allBoardMajors[j], view.ruleset)) {
              guardEclipse = true;
            }
          }
        }
      }
      if (!guardTri && !guardEclipse) {
        continue; // Illegal permutation — skip!
      }
    }

    let eclipsePair: [Card, Card] | null = null;
    if (view.ruleset.features.eclipse) {
      for (let i = 0; i < allBoardMajors.length && !eclipsePair; i++) {
        for (let j = i + 1; j < allBoardMajors.length; j++) {
          if (areEclipsePartners(allBoardMajors[i], allBoardMajors[j], view.ruleset)) {
            eclipsePair = [allBoardMajors[i]!, allBoardMajors[j]!];
            break;
          }
        }
      }
    }

    const triThreeSlots = isMajorCard(simEv) && isMajorCard(simCtr) && simParMajors.length >= 1;
    const triTwoSlot =
      view.ruleset.twoSlotTriangulationMode === 'parallel_plus_board' &&
      simParMajors.length >= 2 &&
      (isMajorCard(simEv) || isMajorCard(simCtr));
    const hasTriangulation = view.ruleset.features.triangulation && (triThreeSlots || triTwoSlot);

    let score = 0;

    if (
      hasTriangulation &&
      (!eclipsePair ||
        view.ruleset.triangulationBeforeEclipse ||
        view.ruleset.deferMajorResolutionUntilLock)
    ) {
      score += 16000; // Triangulation!
    } else if (eclipsePair) {
      const bonusVP = eclipsePair[0].courtBonus ?? 1;
      if (me.eclipseCount + 1 >= requiredEclipses) {
        score += 15000; // Immediate Eclipse Victory!
      } else {
        score += 3500 + bonusVP * 150;
      }
    } else if (hasTriangulation) {
      score += 14000;
    }

    // Triangulation anchor setup: placing a Major into Event when Parallel already holds >=1 Court
    const parMajorCount = simPar.filter((c): c is Card => isMajorCard(c)).length;
    if (!eclipsePair && isMajorCard(simEv)) {
      if (parMajorCount >= 1) {
        score += 1400; // 2 of 3 Courts locked on Board + Major Resonance free claim!
      } else {
        score += 450; // 1st Court anchored in Event + Major Resonance free claim!
      }
    }

    // Revealed-board encounter quality (when returning to AWAITING_EVENT_RESOLUTION)
    if (isRevealedEncounter && simEv && simCtr && simEvOccupied && simCtrOccupied) {
      const reality = eventCardToReality(simEv);
      if (reality === 'treasure' || reality === 'major_resonance') {
        score += 420 + scoreCardForHand(me, simCtr, view.ruleset) * 20;
      } else {
        const sac = findCheapestLegalSacrifice(view, me, simEv, simCtr);
        if (sac === null) {
          score -= 260;
        } else {
          const sacPenalty = sac.reduce((sum, id) => {
            const c = (me.hand ?? []).find((h) => h.id === id);
            return sum + (c ? scoreCardForHand(me, c, view.ruleset) * 14 : 60);
          }, 0);
          score += 220 + scoreCardForHand(me, simCtr, view.ruleset) * 20 - sacPenalty;
        }
      }
    } else if ((isReadingDecision || isTargetSelection) && simEv) {
      // Pre-reveal Event quality: prefer Treasure (7-9) or Major Resonance in Event!
      const reality = eventCardToReality(simEv);
      if (reality === 'treasure' || reality === 'major_resonance') {
        score += 280;
      } else if (reality === 'trial') {
        score -= 120;
      }
      if (simCtr) {
        score += scoreCardForHand(me, simCtr, view.ruleset) * 16;
      }
    }

    // Immediate Future ordering (newDaysCards[0] is drawn next!)
    if (newDaysCards.length > 0) {
      const nextTop = newDaysCards[0]!;
      const remainingBoardMajors = eclipsePair
        ? allBoardMajors.filter((m) => m.id !== eclipsePair![0].id && m.id !== eclipsePair![1].id)
        : allBoardMajors;

      const willDrawThisTurn = isRevealedEncounter || isReadingDecision || isTargetSelection;

      if (willDrawThisTurn) {
        if (isMajorCard(nextTop) && remainingBoardMajors.some((m) => areEclipsePartners(nextTop, m, view.ruleset))) {
          score += 650; // Next refill triggers an Eclipse on OUR turn!
        } else if (isMajorCard(nextTop) && remainingBoardMajors.length > 0) {
          score += 220;
        } else if (evolvesImmediately(me, nextTop, view.ruleset)) {
          score += 110;
        } else if (nextTop.rank >= 7) {
          score += 60;
        }
      } else if (opponent) {
        // Opponent draws next: avoid handing opponent an immediate Eclipse or evolution
        if (isMajorCard(nextTop) && remainingBoardMajors.some((m) => areEclipsePartners(nextTop, m, view.ruleset))) {
          score -= 500;
        }
        if (evolvesImmediately(opponent, nextTop, view.ruleset)) {
          score -= 120;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestOrder = perm.map((c) => c.id);
    }
  }

  return {
    type: 'CommitEarthReorder',
    playerId: actorId,
    newOrder: bestOrder ?? cards.map((c) => c.id)
  };
}

function chooseRevealedBoardIntervention(
  view: ProjectedGameView,
  me: ProjectedPlayerView,
  actorId: string,
  evCard: Card,
  centerCard: Card,
  sac: string[] | null
): Command | null {
  if (!view.ruleset.features.elementalEffects || !view.ruleset.allowRevealedBoardElemental) {
    return null;
  }

  const reality = eventCardToReality(evCard);
  const eventIsCourt = isMajorCard(evCard);
  const parallelCourts = getVisibleParallelCourts(view);
  const centerEvolves = evolvesImmediately(me, centerCard, view.ruleset);
  const centerFuture = cardMatchesFutureLineage(me, centerCard, view.ruleset);
  const centerValue = scoreCardForHand(me, centerCard, view.ruleset);

  // PRIORITY 1: Deliberate Earth Triangulation / Eclipse Hunt!
  const earthComboCmd = chooseEarthTriangulationOrEclipsePeek(view, me, actorId);
  if (earthComboCmd) return earthComboCmd;

  // PRIORITY 2: Water — Resurface a direct Eclipse partner from the Veil into Days!
  const waterMatchCmd = chooseWaterCourtResurface(view, me, actorId, {
    requireBoardMatch: true,
    allowFutureLineageSpend: true
  });
  if (waterMatchCmd) return waterMatchCmd;

  // Evaluate whether the current obstacle is painful (unaffordable or costs valuable cards)
  const isObstacle = !eventIsCourt && (reality === 'barrier' || reality === 'trial');
  const sacValue =
    sac === null
      ? Infinity
      : sac.reduce((sum, id) => {
          const c = (me.hand ?? []).find((h) => h.id === id);
          return sum + (c ? scoreCardForHand(me, c, view.ruleset) : 0);
        }, 0);
  const sacContainsFutureLineage =
    sac !== null &&
    sac.some((id) => {
      const c = (me.hand ?? []).find((h) => h.id === id);
      return Boolean(c && isCardHelpful(me, c, view.ruleset));
    });
  const wantCenter = centerEvolves || centerFuture || centerValue >= 7;

  // PRIORITY 3: Revealed-Board Earth Swap (Event <-> Center) when Center is a Treasure (7-9)
  //             and Event is a Barrier/Trial blocking us!
  if (
    isObstacle &&
    centerCard.rank >= 7 &&
    (sac === null || sac.length >= 2 || sacContainsFutureLineage) &&
    !me.effectUsedThisTurn &&
    !view.zoneAccess.disableBoardEarthReorder &&
    view.legalActions.includes('UseElementalEffect') &&
    view.legalActions.includes('StartEarthPeek')
  ) {
    const earthSwap = pickBestHandCardForElement(me, 'earth', view.ruleset, {
      minStrength: 2,
      allowImmediateEvo: false,
      allowFutureLineage: sac === null && isCardHelpful(me, evCard, view.ruleset)
    });
    if (earthSwap) {
      // Only swap if Event is worth claiming for free OR we'd otherwise abandon a high card
      if (isCardHelpful(me, evCard, view.ruleset) || sac === null) {
        return {
          type: 'StartEarthPeek',
          playerId: actorId,
          sourceCardId: earthSwap.card.id,
          targetBoardSlots: ['event', 'center'],
          daysCount: 0
        };
      }
    }
  }

  // PRIORITY 4: Revealed-Board Fire — Burn blocking Event (Barriers/Trials) to rescue Center & draw replacement Event!
  //             Also burns blocking Event when #1 Days is Major & Parallel holds a Court (instant Major arrival!).
  if (isObstacle && view.daysCount >= 1) {
    const majorOnTopWithCourt = isMajorBackGroup(view.daysTopBackGroup) && parallelCourts.length >= 1;
    const needFireRescue =
      (sac === null && wantCenter) ||
      (sac !== null && (sac.length >= 2 || sacContainsFutureLineage) && wantCenter) ||
      majorOnTopWithCourt;

    if (needFireRescue) {
      // 4a. Free Fire Reader Bonus first!
      if (view.legalActions.includes('UseReaderBonus')) {
        const fireBonuses = findAvailableReaderBonuses(view, me, 'fire');
        if (fireBonuses.length > 0) {
          return {
            type: 'UseReaderBonus',
            playerId: actorId,
            bonusId: fireBonuses[0]!.id,
            targetZone: 'board',
            targetBoardSlots: ['event']
          };
        }
      }
      // 4b. Expendable Fire hand card (strictly cheaper than the sacrifice we'd otherwise pay!)
      if (view.legalActions.includes('UseElementalEffect')) {
        const firePick = pickBestHandCardForElement(me, 'fire', view.ruleset, {
          minStrength: 1,
          allowImmediateEvo: false,
          allowFutureLineage: majorOnTopWithCourt && me.eclipseCount >= getRequiredEclipsesFromRuleset(view.ruleset) - 1
        });
        if (firePick && scoreCardForHand(me, firePick.card, view.ruleset) < sacValue) {
          return {
            type: 'UseElementalEffect',
            playerId: actorId,
            element: 'fire',
            sourceCardId: firePick.card.id,
            targetZone: 'board',
            targetBoardSlots: ['event']
          };
        }
      }
    }
  }

  // PRIORITY 5: Revealed-Board Earth (Event -> Bottom) — Rescue unaffordable/costly obstacle!
  // Respect Garden Gates (MOON-MAJ-05): disableBoardEarthReorder blocks Earth targeting Board slots.
  if (
    isObstacle &&
    view.daysCount >= 1 &&
    !view.zoneAccess.disableBoardEarthReorder &&
    (sac === null || sacContainsFutureLineage) &&
    wantCenter
  ) {
    if (view.legalActions.includes('UseReaderBonus')) {
      const earthBonuses = findAvailableReaderBonuses(view, me, 'earth');
      if (earthBonuses.length > 0) {
        return {
          type: 'UseReaderBonus',
          playerId: actorId,
          bonusId: earthBonuses[0]!.id,
          targetZone: 'board',
          targetBoardSlots: ['event'],
          placement: 'bottom'
        };
      }
    }
    if (view.legalActions.includes('UseElementalEffect')) {
      const earthPick = pickBestHandCardForElement(me, 'earth', view.ruleset, {
        minStrength: 1,
        allowImmediateEvo: false,
        allowFutureLineage: false
      });
      if (earthPick && scoreCardForHand(me, earthPick.card, view.ruleset) < sacValue) {
        return {
          type: 'UseElementalEffect',
          playerId: actorId,
          element: 'earth',
          sourceCardId: earthPick.card.id,
          targetZone: 'board',
          targetBoardSlots: ['event'],
          placement: 'bottom'
        };
      }
    }
  }

  // PRIORITY 6: Revealed-Board Air — Shuffle unaffordable/costly Event back into Days!
  if (isObstacle && view.daysCount >= 1 && sac === null && wantCenter) {
    if (view.legalActions.includes('UseReaderBonus')) {
      const airBonuses = findAvailableReaderBonuses(view, me, 'air');
      if (airBonuses.length > 0) {
        return {
          type: 'UseReaderBonus',
          playerId: actorId,
          bonusId: airBonuses[0]!.id,
          targetZone: 'board',
          targetBoardSlots: ['event']
        };
      }
    }
    if (view.legalActions.includes('UseElementalEffect')) {
      const airPick = pickBestHandCardForElement(me, 'air', view.ruleset, {
        minStrength: 1,
        allowImmediateEvo: false,
        allowFutureLineage: false
      });
      if (airPick) {
        return {
          type: 'UseElementalEffect',
          playerId: actorId,
          element: 'air',
          sourceCardId: airPick.card.id,
          targetZone: 'board',
          targetBoardSlots: ['event']
        };
      }
    }
  }

  return null;
}

function chooseProactivePreRevealElemental(
  view: ProjectedGameView,
  me: ProjectedPlayerView,
  actorId: string
): Command | null {
  if (!view.ruleset.features.elementalEffects) return null;

  // 1. High-conviction Earth Triangulation or Eclipse Peek BEFORE reveal!
  //    Crucial both in 1-slot & 2-slot (especially when autoClaimTreasures skips AWAITING_EVENT_RESOLUTION).
  const earthComboCmd = chooseEarthTriangulationOrEclipsePeek(view, me, actorId);
  if (earthComboCmd) return earthComboCmd;

  // 2. Water — Resurface an Eclipse partner matching a Board Court so our draws/refills can hit it!
  const waterMatchCmd = chooseWaterCourtResurface(view, me, actorId, {
    requireBoardMatch: true,
    allowFutureLineageSpend: false
  });
  if (waterMatchCmd) return waterMatchCmd;

  // 3. Fire — Expose a #2 Major back in Immediate Future by burning #1 Minor!
  //    Then our upcoming DiscardCenter redraw or post-claim refill pulls that Major on OUR turn!
  const parallelCourts = getVisibleParallelCourts(view);
  const top1 = view.daysBrowserItems[0];
  const top2 = view.daysBrowserItems[1];
  if (
    parallelCourts.length >= 1 &&
    isMinorBackGroup(top1?.backGroup) &&
    isMajorBackGroup(top2?.backGroup) &&
    view.daysCount >= 2
  ) {
    if (view.legalActions.includes('UseReaderBonus')) {
      const fireBonuses = findAvailableReaderBonuses(view, me, 'fire');
      if (fireBonuses.length > 0) {
        return {
          type: 'UseReaderBonus',
          playerId: actorId,
          bonusId: fireBonuses[0]!.id,
          targetZone: 'days',
          daysCount: 1
        };
      }
    }
    if (view.legalActions.includes('UseElementalEffect') && (me.hand?.length ?? 0) >= 3) {
      const firePick = pickBestHandCardForElement(me, 'fire', view.ruleset, {
        minStrength: 1,
        allowImmediateEvo: false,
        allowFutureLineage: false
      });
      if (firePick) {
        return {
          type: 'UseElementalEffect',
          playerId: actorId,
          element: 'fire',
          sourceCardId: firePick.card.id,
          targetZone: 'days',
          daysCount: 1
        };
      }
    }
  }

  // Otherwise, conserve our 1/turn elemental action for Revealed-Board Intervention during AWAITING_EVENT_RESOLUTION!
  return null;
}

function chooseExpiringBonusAtEndTurn(
  view: ProjectedGameView,
  me: ProjectedPlayerView,
  actorId: string
): Command | null {
  if (!view.legalActions.includes('UseReaderBonus')) return null;
  const bonuses = findAvailableReaderBonuses(view, me);
  if (bonuses.length === 0) return null;

  const boardCourts = getVisibleBoardCourts(view);
  const opponent = view.players.find((p) => p.id !== actorId);
  const requiredEclipses = getRequiredEclipsesFromRuleset(view.ruleset);
  const oppThreatensEclipse =
    boardCourts.length > 0 &&
    Boolean(opponent && opponent.eclipseCount >= requiredEclipses - 1);

  for (const bonus of bonuses) {
    const el = bonus.sourceElement!;
    if (el === 'water' && view.veil.length > 0) {
      const waterCmd = chooseWaterCourtResurface(view, me, actorId, {
        requireBoardMatch: false,
        allowFutureLineageSpend: false
      });
      if (waterCmd && waterCmd.type === 'UseReaderBonus') return waterCmd;
    }
    if (el === 'fire' && view.daysCount >= 2) {
      // Burn #1 Major to deny opponent if they threaten an Eclipse; otherwise burn #1 Minor if deck is healthy
      if (isMajorBackGroup(view.daysTopBackGroup) && (oppThreatensEclipse || boardCourts.length > 0)) {
        return {
          type: 'UseReaderBonus',
          playerId: actorId,
          bonusId: bonus.id,
          targetZone: 'days',
          daysCount: 1
        };
      }
      if (isMinorBackGroup(view.daysTopBackGroup) && view.daysCount >= 4) {
        return {
          type: 'UseReaderBonus',
          playerId: actorId,
          bonusId: bonus.id,
          targetZone: 'days',
          daysCount: 1
        };
      }
    }
    if (el === 'earth' && view.daysCount >= 2 && view.legalActions.includes('StartEarthPeek')) {
      return {
        type: 'StartEarthPeek',
        playerId: actorId,
        bonusId: bonus.id,
        daysCount: 1
      };
    }
    if (el === 'air' && view.daysCount >= 2) {
      if (isMajorBackGroup(view.daysTopBackGroup) && boardCourts.length > 0) {
        return {
          type: 'UseReaderBonus',
          playerId: actorId,
          bonusId: bonus.id,
          targetZone: 'days',
          daysCount: 1
        };
      }
    }
  }
  return null;
}

function chooseStrategicReaderAdvice(
  view: ProjectedGameView,
  me: ProjectedPlayerView
): ReadingAdvice {
  const reading = view.currentReading;
  const centerSlot = view.board.center[0];
  if (!reading || !centerSlot || centerSlot.hidden) return 'good';

  const card = centerSlot.card;
  const recipient = view.players.find((p) => p.id === reading.recipientId);
  if (!recipient) return 'good';

  const evolvesNow = evolvesImmediately(recipient, card, view.ruleset);
  const helpful = isCardHelpful(recipient, card, view.ruleset);
  const boardCourts = getVisibleBoardCourts(view);
  const requiredEclipses = getRequiredEclipsesFromRuleset(view.ruleset);

  // Strategic Court denial: if #1 Days is a Major back and Board already holds a Court,
  // advising "BAD" invites recipient to Discard & Redraw (pulling that Major on THEIR turn!).
  if (
    isMajorBackGroup(view.daysTopBackGroup) &&
    boardCourts.length > 0 &&
    (recipient.eclipseCount >= requiredEclipses - 1 || !evolvesNow)
  ) {
    return 'good';
  }

  // Deny dangerous high-rank or leading immediate evolutions by bluffing "BAD"
  if (evolvesNow && (recipient.lineage.rank >= me.lineage.rank || card.rank >= 6)) {
    return 'bad';
  }

  // Otherwise be truthful so recipient follows advice and earns us our Reader Reward!
  return helpful ? 'good' : 'bad';
}

/**
 * Strictly visibility-safe strategic policy for Nexus Eclipse simulation and playtesting.
 *
 * Accepts ONLY a masked `ProjectedGameView` for `{ role: 'player', playerId: actorId }`.
 * It is structurally impossible for this policy to inspect hidden Deck of Days faces,
 * concealed Event/Center faces (unless authorized as Reader), seed, or opponent's private hand.
 */
export function chooseStrategicTacticianCommand(
  view: ProjectedGameView,
  actorId: string
): Command | null {
  if (view.status !== 'playing') return null;
  if (view.viewer.role !== 'player' || view.viewer.playerId !== actorId) {
    throw new Error(
      `Visibility-safety violation: chooseStrategicTacticianCommand requires a masked player view for "${actorId}".`
    );
  }

  const me = view.players.find((p) => p.id === actorId);
  if (!me) return null;

  // 1. Reader Role (strictly authorized Center peek)
  if (view.phase === 'AWAITING_READING') {
    if (view.currentReading?.readerId !== actorId) return null;
    return {
      type: 'GiveReading',
      playerId: actorId,
      advice: chooseStrategicReaderAdvice(view, me)
    };
  }

  // 2. Reader Event-Card Reward (Take < threshold / Swap >= threshold)
  if (view.phase === 'AWAITING_READER_EVENT_REWARD' && view.pendingReaderEventReward) {
    const rew = view.pendingReaderEventReward;
    if (rew.readerId !== actorId) return null;
    const evCard = rew.eventCard;
    const hand = me.hand ?? [];
    const evScore = scoreCardForHand(me, evCard, view.ruleset);

    if (rew.mode === 'take') {
      // Taking a free card is almost always positive unless hand is already near cap and card is useless
      if (evScore >= 2.5 || hand.length <= 2) {
        return { type: 'ResolveReaderEventReward', playerId: actorId, action: 'take' };
      }
      return { type: 'ResolveReaderEventReward', playerId: actorId, action: 'decline' };
    }

    if (hand.length > 0) {
      const sortedWeakest = [...hand].sort(
        (a, b) =>
          scoreCardForHand(me, a, view.ruleset) - scoreCardForHand(me, b, view.ruleset) ||
          a.id.localeCompare(b.id)
      );
      const weakest = sortedWeakest[0]!;
      if (evScore > scoreCardForHand(me, weakest, view.ruleset) + 0.5) {
        return {
          type: 'ResolveReaderEventReward',
          playerId: actorId,
          action: 'exchange',
          exchangeCardId: weakest.id
        };
      }
    }
    return { type: 'ResolveReaderEventReward', playerId: actorId, action: 'decline' };
  }

  // 3. Rank 7–9 Major Contention Choice
  if (view.phase === 'AWAITING_MAJOR_CONTENTION' && view.pendingMajorContention) {
    if (view.pendingMajorContention.playerId !== actorId) return null;
    const { incumbentCard, incumbentCards, arrivingCard } = view.pendingMajorContention;
    const candidates = [...(incumbentCards ?? [incumbentCard]), arrivingCard];
    const opponent = view.players.find((p) => p.id !== actorId);

    const scoreKeepCourt = (c: Card): number => {
      let s = (c.courtBonus ?? 1) * 2;
      if (c.element === me.lineage.element) s += 10;
      if (opponent && c.element === opponent.lineage.element) s -= 5;
      // Keep Courts whose opposite-color Eclipse partner has NOT already entered the Veil
      const partnerInVeil = view.veil.some((v) => areEclipsePartners(v, c, view.ruleset));
      if (!partnerInVeil) s += 6;
      return s;
    };

    // Lowest keep-score Court exits to the Veil
    const sorted = [...candidates].sort(
      (a, b) => scoreKeepCourt(a) - scoreKeepCourt(b) || a.id.localeCompare(b.id)
    );
    return {
      type: 'ChooseMajorExit',
      playerId: actorId,
      cardId: sorted[0]!.id
    };
  }

  // 4. Trading Market Negotiation (strictly masked hand + public lineages + offered cards)
  if (view.phase === 'AWAITING_MARKET' && view.market) {
    const market = view.market;
    const hand = me.hand ?? [];

    if (market.activeOffer) {
      const offer = market.activeOffer;
      if (offer.targetPlayerId !== actorId) return null;

      if (offer.requestedCount === 0) {
        return { type: 'AcceptTrade', playerId: actorId, offerId: offer.id };
      }

      const incomingValue = offer.offerCards.reduce(
        (sum, c) => sum + scoreCardForHand(me, c, view.ruleset),
        0
      );
      const incomingEvolves = offer.offerCards.some((c) =>
        evolvesImmediately(me, c, view.ruleset)
      );

      if (offer.requestCards.length > 0) {
        const outgoingValue = offer.requestCards.reduce(
          (sum, c) => sum + scoreCardForHand(me, c, view.ruleset),
          0
        );
        if (incomingValue >= outgoingValue || (incomingEvolves && incomingValue >= outgoingValue - 2)) {
          return { type: 'AcceptTrade', playerId: actorId, offerId: offer.id };
        }
        return { type: 'RejectTrade', playerId: actorId, offerId: offer.id };
      }

      if (hand.length < offer.requestedCount) {
        return { type: 'RejectTrade', playerId: actorId, offerId: offer.id };
      }

      const opponent = view.players.find((p) => p.id !== actorId);
      const sortedGive = [...hand].sort((a, b) => {
        const valA = scoreCardForHand(me, a, view.ruleset);
        const valB = scoreCardForHand(me, b, view.ruleset);
        if (valA !== valB) return valA - valB;
        // Prefer giving a card that doesn't immediately evolve opponent if tied
        const oppEvoA = opponent && evolvesImmediately(opponent, a, view.ruleset) ? 1 : 0;
        const oppEvoB = opponent && evolvesImmediately(opponent, b, view.ruleset) ? 1 : 0;
        if (oppEvoA !== oppEvoB) return oppEvoA - oppEvoB;
        return a.id.localeCompare(b.id);
      });
      const chosenGive = sortedGive.slice(0, offer.requestedCount);
      const outgoingValue = chosenGive.reduce(
        (sum, c) => sum + scoreCardForHand(me, c, view.ruleset),
        0
      );

      if (incomingValue >= outgoingValue || (incomingEvolves && incomingValue >= outgoingValue - 2)) {
        return {
          type: 'AcceptTrade',
          playerId: actorId,
          offerId: offer.id,
          counterCardIds: chosenGive.map((c) => c.id)
        };
      }
      return { type: 'RejectTrade', playerId: actorId, offerId: offer.id };
    }

    // Propose a 1-for-1 trade with an off-color card that helps opponent evolve (so they'll trade back!)
    const opponent = view.players.find((p) => p.id !== actorId);
    const made = market.offersMadeByPlayer[actorId] ?? 0;
    if (
      opponent &&
      opponent.handCount > 0 &&
      hand.length > 0 &&
      made < market.maxOffersPerPlayer &&
      market.completedTrades === 0
    ) {
      const offColorForOpp = hand
        .filter(
          (c) =>
            !isCardHelpful(me, c, view.ruleset) &&
            c.color === opponent.lineage.color &&
            c.rank > opponent.lineage.rank
        )
        .sort((a, b) => {
          // Prefer non-Earth cards so we keep Earth for Triangulation/Eclipse combos!
          const earthA = a.element === 'earth' ? 1 : 0;
          const earthB = b.element === 'earth' ? 1 : 0;
          if (earthA !== earthB) return earthA - earthB;
          return a.rank - b.rank || a.id.localeCompare(b.id);
        });
      const offerCard = offColorForOpp[0];
      if (offerCard) {
        return {
          type: 'ProposeTrade',
          playerId: actorId,
          targetPlayerId: opponent.id,
          offerCardIds: [offerCard.id],
          requestedCount: 1
        };
      }
    }

    return { type: 'CloseMarket', playerId: actorId };
  }

  // Remaining phases require active player
  if (view.activePlayerId !== actorId) return null;

  // 5. Private Earth Reorder Commit (Exact legal permutation search!)
  if (view.phase === 'AWAITING_EARTH_REORDER' && view.pendingEarthReorder) {
    return chooseEarthReorderCommit(view, me, actorId);
  }

  // 5b. Track C Prepare & Lock Major Chain — stage a legal 3rd Major before pair resolves if possible, else Lock!
  if (view.phase === 'AWAITING_MAJOR_CHAIN_LOCK' && view.pendingMajorChainLock) {
    const lockInfo = view.pendingMajorChainLock;
    if (lockInfo.hasTriangulationReady) {
      return { type: 'LockMajorChain', playerId: actorId };
    }
    if (lockInfo.canStageAnotherAction) {
      // 1. Direct Earth strike: pull a visible Major back from Immediate Future #1/#2 into Event/Center!
      const earthTriCmd = chooseEarthTriangulationOrEclipsePeek(view, me, actorId);
      if (earthTriCmd) return earthTriCmd;

      // 2. Two-step Water-to-top Reader Bonus + Earth Hand strike:
      //    If Veil holds an accessible Major and we hold a strength-2+ Earth card + a free Water Bonus,
      //    surface the Major to #1 Days so our next step pulls it into Event for Triangulation!
      const evCard = getVisibleEventCard(view);
      const parallelCourts = getVisibleParallelCourts(view);
      if (
        view.ruleset.waterResurfaceDestination === 'top' &&
        parallelCourts.length >= 2 &&
        view.board.event.length > 0 &&
        !(evCard && isMajorCard(evCard)) &&
        !me.effectUsedThisTurn &&
        !view.zoneAccess.disableBoardEarthReorder &&
        view.zoneAccess.canResurfaceFromVeil &&
        view.legalActions.includes('UseReaderBonus') &&
        view.legalActions.includes('StartEarthPeek')
      ) {
        const waterBonuses = findAvailableReaderBonuses(view, me, 'water');
        const earthFuel = pickBestHandCardForElement(me, 'earth', view.ruleset, {
          minStrength: 2,
          allowImmediateEvo: true,
          allowFutureLineage: true
        });
        if (waterBonuses.length > 0 && earthFuel) {
          const veilPool =
            view.zoneAccess.veilAccessTopOnly && view.veil.length > 0
              ? [view.veil[view.veil.length - 1]!]
              : view.veil;
          const veilMajor = veilPool.find((c) => isMajorCard(c));
          if (veilMajor) {
            return {
              type: 'UseReaderBonus',
              playerId: actorId,
              bonusId: waterBonuses[0]!.id,
              targetZone: 'veil',
              targetCardIds: [veilMajor.id]
            };
          }
        }
      }
    }
    return { type: 'LockMajorChain', playerId: actorId };
  }

  // 6. Abandoned Center Claim Choice
  if (view.phase === 'AWAITING_ABANDONED_CHOICE') {
    const centerSlot = view.board.center[0];
    if (!centerSlot || centerSlot.hidden) {
      return { type: 'DeclineAbandonedCard', playerId: actorId };
    }
    const card = centerSlot.card;
    const evolvesNow = evolvesImmediately(me, card, view.ruleset);
    const futureUseful = cardMatchesFutureLineage(me, card, view.ruleset);
    const usefulEarthFuel = card.element === 'earth' && card.vp >= 2 && me.handCount < view.ruleset.maxHandSize;
    if (evolvesNow || futureUseful || usefulEarthFuel || me.handCount <= 1) {
      return { type: 'ClaimAbandonedCard', playerId: actorId };
    }
    return { type: 'DeclineAbandonedCard', playerId: actorId };
  }

  // 6b. Selectable Target Reading (Left vs. Center) — strictly visibility-safe!
  if (view.phase === 'AWAITING_TARGET_SELECTION') {
    // High-conviction Earth Triangulation / Eclipse strike before Reading if Major is in Immediate Future!
    const earthComboCmd = chooseEarthTriangulationOrEclipsePeek(view, me, actorId);
    if (earthComboCmd) return earthComboCmd;

    // If holding a spare off-color strength 2+ Earth card and hand is full (>= maxHandSize), peek Left & Center!
    if (
      !me.effectUsedThisTurn &&
      !view.zoneAccess.disableBoardEarthReorder &&
      (me.hand?.length ?? 0) >= view.ruleset.maxHandSize &&
      view.legalActions.includes('StartEarthPeek') &&
      view.legalActions.includes('UseElementalEffect')
    ) {
      const spareEarth = pickBestHandCardForElement(me, 'earth', view.ruleset, {
        minStrength: 2,
        allowImmediateEvo: false,
        allowFutureLineage: false
      });
      if (spareEarth) {
        return {
          type: 'StartEarthPeek',
          playerId: actorId,
          sourceCardId: spareEarth.card.id,
          targetBoardSlots: ['event', 'center'],
          daysCount: 0
        };
      }
    }

    // If we already reordered Left & Center via Earth this turn, optimal target is already in Center!
    if (me.effectUsedThisTurn) {
      return { type: 'ChooseReadingTarget', playerId: actorId, slot: 'center' };
    }
    const slot = (view.turn + view.daysCount) % 2 === 0 ? 'event' : 'center';
    return { type: 'ChooseReadingTarget', playerId: actorId, slot };
  }

  // 7. Reading Decision (with proactive Earth Triangulation/Eclipse & Water/Fire opportunities)
  if (view.phase === 'AWAITING_READING_DECISION' && view.currentReading?.advice) {
    if (view.ruleset.elementalTiming === 'after_reading_before_reveal') {
      const preRevealCmd = chooseProactivePreRevealElemental(view, me, actorId);
      if (preRevealCmd) return preRevealCmd;
    }

    const advice = view.currentReading.advice;
    const hints = view.currentReading.hints;

    if (
      hints?.color &&
      view.ruleset.allowedEvolutionColors === 'same-color' &&
      hints.color !== me.lineage.color
    ) {
      return { type: 'DiscardCenter', playerId: actorId };
    }

    // Eclipse-hunting redraw: if #1 Days is a Major back and Board holds >= 1 Court,
    // DiscardCenter immediately draws that Major on OUR turn!
    const boardCourts = getVisibleBoardCourts(view);
    const requiredEclipses = getRequiredEclipsesFromRuleset(view.ruleset);
    if (isMajorBackGroup(view.daysTopBackGroup) && boardCourts.length > 0) {
      if (advice === 'bad' || me.eclipseCount >= requiredEclipses - 1) {
        return { type: 'DiscardCenter', playerId: actorId };
      }
    }

    // Track observed Reader deception rate from public readingHistory
    const prior = view.readingHistory.filter(
      (r) => r.recipientId === actorId && r.adviceTruthful !== null
    );
    const priorDeceptions = prior.filter((r) => r.adviceTruthful === false).length;
    if (prior.length >= 2 && priorDeceptions / prior.length >= 0.5) {
      return advice === 'good'
        ? { type: 'DiscardCenter', playerId: actorId }
        : { type: 'PursueCenter', playerId: actorId };
    }

    return advice === 'good'
      ? { type: 'PursueCenter', playerId: actorId }
      : { type: 'DiscardCenter', playerId: actorId };
  }

  // 8. Revealed-Board Encounter Resolution — EVALUATE ELEMENTAL INTERVENTIONS BEFORE RECONCILING!
  if (view.phase === 'AWAITING_EVENT_RESOLUTION') {
    const evCard = getVisibleEventCard(view);
    const centerCard = getVisibleCenterCard(view);
    if (!evCard || !centerCard) {
      return { type: 'EndTurn', playerId: actorId };
    }

    const reality = eventCardToReality(evCard);
    const sac =
      reality === 'treasure' || reality === 'major_resonance'
        ? []
        : findCheapestLegalSacrifice(view, me, evCard, centerCard);

    // Evaluate legal revealed-board elemental intervention BEFORE reconciling or abandoning!
    const intervention = chooseRevealedBoardIntervention(view, me, actorId, evCard, centerCard, sac);
    if (intervention) return intervention;

    if (reality === 'treasure' || reality === 'major_resonance') {
      return { type: 'ResolveEvent', playerId: actorId, sacrificeCardIds: [] };
    }

    if (sac === null) {
      return { type: 'AbandonCenter', playerId: actorId };
    }

    if (sac.length === 0) {
      return { type: 'ResolveEvent', playerId: actorId, sacrificeCardIds: [] };
    }

    const centerEvolves = evolvesImmediately(me, centerCard, view.ruleset);
    const centerFuture = cardMatchesFutureLineage(me, centerCard, view.ruleset);
    const sacCost = sac.reduce((sum, id) => {
      const c = (me.hand ?? []).find((h) => h.id === id);
      return sum + (c ? scoreCardForHand(me, c, view.ruleset) : 0);
    }, 0);
    const centerVal = scoreCardForHand(me, centerCard, view.ruleset);

    if (centerEvolves || (centerFuture && centerVal >= sacCost - 1) || centerVal > sacCost) {
      return { type: 'ResolveEvent', playerId: actorId, sacrificeCardIds: sac };
    }

    return { type: 'AbandonCenter', playerId: actorId };
  }

  // 9. Hand Limit Discard
  if (view.phase === 'AWAITING_HAND_DISCARD') {
    const hand = me.hand ?? [];
    if (hand.length === 0) return { type: 'EndTurn', playerId: actorId };
    const sorted = [...hand].sort(
      (a, b) =>
        scoreCardForHand(me, a, view.ruleset) - scoreCardForHand(me, b, view.ruleset) ||
        a.id.localeCompare(b.id)
    );
    return { type: 'DiscardHandCard', playerId: actorId, cardId: sorted[0]!.id };
  }

  // 10. Dedicated Elemental Action Phase (for rulesets with before_reading / after_encounter timing)
  if (view.phase === 'AWAITING_ELEMENTAL_ACTION') {
    const preCmd = chooseProactivePreRevealElemental(view, me, actorId);
    if (preCmd) return preCmd;
    if (view.ruleset.elementalTiming === 'after_encounter') {
      const expiringBonus = chooseExpiringBonusAtEndTurn(view, me, actorId);
      if (expiringBonus) return expiringBonus;
      return { type: 'EndTurn', playerId: actorId };
    }
    return { type: 'AdvanceToReading', playerId: actorId };
  }

  // 11. Legacy Center Decision (non-Reading rulesets)
  if (view.phase === 'AWAITING_CENTER_DECISION') {
    const centerCard = getVisibleCenterCard(view);
    if (!centerCard) return { type: 'EndTurn', playerId: actorId };
    if (
      isCardHelpful(me, centerCard, view.ruleset) ||
      me.handCount < view.ruleset.maxHandSize - 1
    ) {
      return { type: 'ClaimCenterCard', playerId: actorId };
    }
    return { type: 'DiscardCenterCard', playerId: actorId };
  }

  // 12. Ready to End Turn — spend any expiring Free Reader Bonus intelligently before EndTurn!
  if (view.phase === 'READY_TO_END_TURN') {
    const expiringBonus = chooseExpiringBonusAtEndTurn(view, me, actorId);
    if (expiringBonus) return expiringBonus;
    return { type: 'EndTurn', playerId: actorId };
  }

  return null;
}
