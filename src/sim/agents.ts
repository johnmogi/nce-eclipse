import { isMinorCard } from '../engine/cards.js';
import {
  computeElementalStrength,
  getAvailableReaderBonusesForTurn
} from '../engine/elemental-effects.js';
import { isEligibleEvolution } from '../engine/evolution.js';
import { computeActiveMajorModifiers } from '../engine/major-registry.js';
import { getActiveCourtAuraVP } from '../engine/majors.js';
import { projectView } from '../engine/visibility.js';
import { chooseFairBotCommand } from './botController.js';
import { chooseStrategicTacticianCommand } from './strategicAgent.js';
import { isCardObjectivelyHelpful } from '../engine/readings.js';
import { evaluateReconciliation, eventCardToReality } from '../engine/reconciliation.js';
import type {
  Card,
  Command,
  Element,
  ElementalEffectPayload,
  GameState,
  PlayerState,
  ReadingAdvice,
  Ruleset
} from '../engine/types.js';

export type AgentPolicyId =
  | 'bluffing-rival'
  | 'evolution-greedy'
  | 'selective-chain'
  | 'always-claim'
  | 'strategic-tactician';

function cardMatchesFutureLineage(
  player: PlayerState,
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

function chooseWorstHandCardToDiscard(state: GameState, player: PlayerState): string {
  const scored = player.hand.map((id) => {
    const card = state.cards[id]!;
    const useful = cardMatchesFutureLineage(player, card, state.ruleset) ? 10 : 0;
    const rankGap =
      card.rank > player.lineage.rank ? Math.max(0, 6 - (card.rank - player.lineage.rank)) : -5;
    return { id, score: useful + rankGap };
  });
  scored.sort((a, b) => a.score - b.score || a.id.localeCompare(b.id));
  return scored[0]!.id;
}

/**
 * Finds the cheapest valid sacrifice combination (0, 1, or 2 cards) to reconcile a Barrier/Trial.
 */
function findCheapestLegalSacrifice(
  state: GameState,
  player: PlayerState,
  eventCard: Card,
  centerCard: Card
): string[] | null {
  const activeCourtAuraVP = getActiveCourtAuraVP({
    player,
    board: state.board,
    majorPending: state.majorPending,
    cards: state.cards
  });
  const zero = evaluateReconciliation({
    player,
    eventCard,
    centerCard,
    sacrificeCardIds: [],
    cards: state.cards,
    ruleset: state.ruleset,
    activeCourtAuraVP
  });
  if (zero.passes) return [];

  const sortedHand = [...player.hand].sort((a, b) => {
    const ca = state.cards[a]!;
    const cb = state.cards[b]!;
    const keepA = cardMatchesFutureLineage(player, ca, state.ruleset) ? 10 : 0;
    const keepB = cardMatchesFutureLineage(player, cb, state.ruleset) ? 10 : 0;
    if (keepA !== keepB) return keepA - keepB;
    if (ca.vp !== cb.vp) return ca.vp - cb.vp;
    return a.localeCompare(b);
  });

  for (const id of sortedHand) {
    const check = evaluateReconciliation({
      player,
      eventCard,
      centerCard,
      sacrificeCardIds: [id],
      cards: state.cards,
      ruleset: state.ruleset,
      activeCourtAuraVP
    });
    if (check.passes) return [id];
  }

  for (let i = 0; i < sortedHand.length; i++) {
    for (let j = i + 1; j < sortedHand.length; j++) {
      const pair = [sortedHand[i]!, sortedHand[j]!];
      const check = evaluateReconciliation({
        player,
        eventCard,
        centerCard,
        sacrificeCardIds: pair,
        cards: state.cards,
        ruleset: state.ruleset,
        activeCourtAuraVP
      });
      if (check.passes) return pair;
    }
  }

  return null;
}

function buildElementalPayloadForAgent(
  state: GameState,
  player: PlayerState,
  element: Element,
  strength: number
): ElementalEffectPayload | null {
  const majorMods = computeActiveMajorModifiers({
    ruleset: state.ruleset,
    board: state.board,
    majorPending: state.majorPending
  });

  if (element === 'water') {
    if (state.veil.length === 0) return null;
    const pool =
      majorMods.veilAccess === 'top_only' ? [state.veil[state.veil.length - 1]!] : state.veil;
    const rankedVeil = [...pool].sort((a, b) => {
      const ca = state.cards[a]!;
      const cb = state.cards[b]!;
      const scoreA = cardMatchesFutureLineage(player, ca, state.ruleset) ? 10 : 0;
      const scoreB = cardMatchesFutureLineage(player, cb, state.ruleset) ? 10 : 0;
      if (scoreA !== scoreB) return scoreB - scoreA;
      return b.localeCompare(a);
    });
    const maxCount = majorMods.veilAccess === 'top_only' ? 1 : strength;
    const selected = rankedVeil.slice(0, Math.min(maxCount, rankedVeil.length));
    return { targetZone: 'veil', targetCardIds: selected };
  }

  if (element === 'fire') {
    if (state.centerAbandoned && state.board.center.length > 0) {
      return { targetZone: 'board', targetBoardSlots: ['center'] };
    }
    if (state.days.length >= 4) {
      const cap = majorMods.daysAccessTopOnly ? 1 : strength;
      const count = Math.min(cap, state.days.length - 2);
      if (count >= 1) return { targetZone: 'days', daysCount: count };
    }
    return null;
  }

  if (element === 'air') {
    if (state.centerAbandoned && state.board.center.length > 0) {
      return { targetZone: 'board', targetBoardSlots: ['center'] };
    }
    if (state.days.length >= 2) {
      const cap = majorMods.daysAccessTopOnly ? 1 : strength;
      const count = Math.min(cap, state.days.length);
      if (count >= 1) return { targetZone: 'days', daysCount: count };
    }
    return null;
  }

  // Earth
  if (!majorMods.daysAccessTopOnly && strength >= 2 && state.days.length >= 2) {
    const count = Math.min(strength, state.days.length);
    const indexOrder = count === 3 ? [1, 2, 0] : [1, 0];
    return { targetZone: 'days', indexOrder };
  }
  if (state.days.length >= 2) {
    return { targetZone: 'days', daysCount: 1, placement: 'bottom' };
  }
  return null;
}

function chooseElementalAction(state: GameState, player: PlayerState): Command {
  const playerId = player.id;

  // 1. Spend an available provisional Reader Bonus if useful (costs 0 hand cards!)
  const bonuses = getAvailableReaderBonusesForTurn(player, state.turn, state.ruleset);
  if (
    bonuses.length > 0 &&
    (!state.ruleset.readerBonusConsumesTurnAction || !player.effectUsedThisTurn)
  ) {
    for (const bonus of bonuses) {
      if (!bonus.sourceElement) continue;
      const payload = buildElementalPayloadForAgent(state, player, bonus.sourceElement, 1);
      if (payload) {
        return {
          type: 'UseReaderBonus',
          playerId,
          bonusId: bonus.id,
          ...payload
        };
      }
    }
  }

  // 2. Otherwise consider activating a physical hand card (consumes card -> Veil)
  if (!player.effectUsedThisTurn && player.hand.length >= 2) {
    // Prefer spending cards that do NOT advance our own future lineage
    const candidates = player.hand
      .map((id) => ({ id, card: state.cards[id]! }))
      .filter(({ card }) => Boolean(card.element))
      .sort((a, b) => {
        const keepA = cardMatchesFutureLineage(player, a.card, state.ruleset) ? 1 : 0;
        const keepB = cardMatchesFutureLineage(player, b.card, state.ruleset) ? 1 : 0;
        if (keepA !== keepB) return keepA - keepB;
        return a.card.vp - b.card.vp || a.id.localeCompare(b.id);
      });

    for (const { id, card } of candidates) {
      const keep = cardMatchesFutureLineage(player, card, state.ruleset);
      // Don't burn a future evolution card unless hand is full
      if (keep && player.hand.length < state.ruleset.maxHandSize) continue;
      const element = card.element!;
      // Exercise Water preferentially when Veil has a helpful card; otherwise allow tactical plays
      if (element === 'water' && state.veil.length === 0) continue;
      const { strength } = computeElementalStrength(player, card, state.ruleset);
      const payload = buildElementalPayloadForAgent(state, player, element, strength);
      if (payload) {
        return {
          type: 'UseElementalEffect',
          playerId,
          element,
          sourceCardId: id,
          ...payload
        };
      }
    }
  }

  return state.ruleset.elementalTiming === 'before_reading'
    ? { type: 'AdvanceToReading', playerId }
    : { type: 'EndTurn', playerId };
}

export function chooseReaderAdvice(state: GameState, policy: AgentPolicyId): ReadingAdvice {
  const centerId = state.board.center[0];
  const reading = state.currentReading;
  if (!centerId || !reading) return 'good';

  const card = state.cards[centerId]!;
  const recipient = state.players.find((p) => p.id === reading.recipientId)!;
  const reader = state.players.find((p) => p.id === reading.readerId)!;

  const evolvesNow = isEligibleEvolution(recipient.lineage, card, state.ruleset);
  const helpful = isCardObjectivelyHelpful(recipient, card, state.ruleset);

  if (policy === 'bluffing-rival') {
    if (evolvesNow && recipient.lineage.rank >= reader.lineage.rank) {
      return 'bad';
    }
    if (!helpful && Math.floor((state.turn - 1) / 2) % 2 === 1) {
      return 'good';
    }
    return helpful ? 'good' : 'bad';
  }

  return helpful ? 'good' : 'bad';
}

/**
 * Deterministic policy selecting the next legal command for Milestones A + B + C + D1.
 */
export function chooseNextCommand(state: GameState, policy: AgentPolicyId): Command | null {
  if (state.status !== 'playing') return null;

  if (policy === 'strategic-tactician') {
    const actorId =
      state.phase === 'AWAITING_READING' && state.currentReading
        ? state.currentReading.readerId
        : state.phase === 'AWAITING_MAJOR_CHAIN_LOCK' && state.pendingMajorChainLock
          ? state.pendingMajorChainLock.playerId
          : state.phase === 'AWAITING_MAJOR_CONTENTION' && state.pendingMajorContention
            ? state.pendingMajorContention.playerId
            : state.phase === 'AWAITING_READER_EVENT_REWARD' && state.pendingReaderEventReward
              ? state.pendingReaderEventReward.readerId
              : state.phase === 'AWAITING_MARKET' && state.market?.activeOffer
                ? state.market.activeOffer.targetPlayerId
                : state.phase === 'AWAITING_EARTH_REORDER' && state.pendingEarthReorder
                  ? state.pendingEarthReorder.playerId
                  : state.activePlayerId;
    const maskedView = projectView(state, { role: 'player', playerId: actorId });
    return chooseStrategicTacticianCommand(maskedView, actorId);
  }

  const player = state.players[state.activePlayerIndex]!;
  const playerId = player.id;

  if (state.phase === 'AWAITING_TARGET_SELECTION') {
    const slot = (state.turn + state.days.length) % 2 === 0 ? 'event' : 'center';
    return { type: 'ChooseReadingTarget', playerId, slot };
  }

  if (state.phase === 'AWAITING_ABANDONED_CHOICE') {
    const centerId = state.board.center[0];
    if (!centerId) return { type: 'EndTurn', playerId };
    const card = state.cards[centerId]!;
    const helpful = isCardObjectivelyHelpful(player, card, state.ruleset);
    if (policy === 'always-claim' || helpful || player.hand.length <= 2) {
      return { type: 'ClaimAbandonedCard', playerId };
    }
    return { type: 'DeclineAbandonedCard', playerId };
  }

  if (state.phase === 'AWAITING_READING' && state.currentReading) {
    return {
      type: 'GiveReading',
      playerId: state.currentReading.readerId,
      advice: chooseReaderAdvice(state, policy)
    };
  }

  if (state.phase === 'AWAITING_READING_DECISION' && state.currentReading?.advice) {
    if (
      state.ruleset.features.elementalEffects &&
      state.ruleset.elementalTiming === 'after_reading_before_reveal' &&
      policy !== 'always-claim'
    ) {
      const elCmd = chooseElementalAction(state, player);
      if (elCmd.type === 'UseElementalEffect' || elCmd.type === 'UseReaderBonus') {
        return elCmd;
      }
    }

    const advice = state.currentReading.advice;
    const hints = state.currentReading.hints;

    if (policy === 'always-claim') {
      return { type: 'PursueCenter', playerId };
    }

    if (
      hints?.color &&
      state.ruleset.allowedEvolutionColors === 'same-color' &&
      hints.color !== player.lineage.color
    ) {
      return { type: 'DiscardCenter', playerId };
    }

    if (policy === 'bluffing-rival') {
      const priorDeceptions = state.readingHistory.filter(
        (r) => r.recipientId === playerId && r.adviceTruthful === false
      ).length;
      if (priorDeceptions > 0 && state.turn % 3 === 0) {
        return advice === 'good'
          ? { type: 'DiscardCenter', playerId }
          : { type: 'PursueCenter', playerId };
      }
    }

    return advice === 'good'
      ? { type: 'PursueCenter', playerId }
      : { type: 'DiscardCenter', playerId };
  }

  if (state.phase === 'AWAITING_MAJOR_CHAIN_LOCK' && state.pendingMajorChainLock) {
    return { type: 'LockMajorChain', playerId: state.pendingMajorChainLock.playerId };
  }

  if (state.phase === 'AWAITING_MAJOR_CONTENTION' && state.pendingMajorContention) {
    const chooserId = state.pendingMajorContention.playerId;
    return chooseFairBotCommand(
      projectView(state, { role: 'player', playerId: chooserId }),
      chooserId,
      policy
    );
  }

  if (state.phase === 'AWAITING_READER_EVENT_REWARD' && state.pendingReaderEventReward) {
    const readerId = state.pendingReaderEventReward.readerId;
    return chooseFairBotCommand(
      projectView(state, { role: 'player', playerId: readerId }),
      readerId,
      policy
    );
  }

  if (state.phase === 'AWAITING_MARKET' && state.market) {
    const actorId = state.market.activeOffer
      ? state.market.activeOffer.targetPlayerId
      : state.activePlayerId;
    return chooseFairBotCommand(
      projectView(state, { role: 'player', playerId: actorId }),
      actorId,
      policy
    );
  }

  if (state.phase === 'AWAITING_EVENT_RESOLUTION') {
    const eventId = state.board.event[0];
    const centerId = state.board.center[0];
    if (!eventId || !centerId) return { type: 'EndTurn', playerId };
    const eventCard = state.cards[eventId]!;
    const centerCard = state.cards[centerId]!;
    const reality = eventCardToReality(eventCard);

    if (reality === 'treasure' || reality === 'major_resonance') {
      return { type: 'ResolveEvent', playerId, sacrificeCardIds: [] };
    }

    const sac = findCheapestLegalSacrifice(state, player, eventCard, centerCard);
    if (sac === null) {
      return { type: 'AbandonCenter', playerId };
    }

    const evolvesNow = isEligibleEvolution(player.lineage, centerCard, state.ruleset);
    const futureUseful = cardMatchesFutureLineage(player, centerCard, state.ruleset);

    if (sac.length === 0 || evolvesNow || futureUseful || policy === 'always-claim') {
      return { type: 'ResolveEvent', playerId, sacrificeCardIds: sac };
    }

    return { type: 'AbandonCenter', playerId };
  }

  if (state.phase === 'AWAITING_HAND_DISCARD') {
    return {
      type: 'DiscardHandCard',
      playerId,
      cardId: chooseWorstHandCardToDiscard(state, player)
    };
  }

  if (state.phase === 'AWAITING_ELEMENTAL_ACTION') {
    return chooseElementalAction(state, player);
  }

  if (state.phase === 'AWAITING_EARTH_REORDER' && state.pendingEarthReorder) {
    const ids = state.pendingEarthReorder.peekedCardIds;
    if (ids.length >= 2) {
      return {
        type: 'CommitEarthReorder',
        playerId,
        newOrder: [...ids.slice(1), ids[0]!]
      };
    }
    return { type: 'CommitEarthReorder', playerId, moveTopToBottom: true };
  }

  if (state.phase === 'READY_TO_END_TURN') {
    return { type: 'EndTurn', playerId };
  }

  if (state.phase === 'AWAITING_CENTER_DECISION') {
    const centerId = state.board.center[0];
    if (!centerId) return { type: 'EndTurn', playerId };
    const centerCard = state.cards[centerId]!;

    if (policy === 'always-claim' || isEligibleEvolution(player.lineage, centerCard, state.ruleset)) {
      return { type: 'ClaimCenterCard', playerId };
    }
    const helpsFuture = cardMatchesFutureLineage(player, centerCard, state.ruleset);
    if (policy === 'selective-chain') {
      return helpsFuture
        ? { type: 'ClaimCenterCard', playerId }
        : { type: 'DiscardCenterCard', playerId };
    }
    return helpsFuture || player.hand.length < state.ruleset.maxHandSize - 1
      ? { type: 'ClaimCenterCard', playerId }
      : { type: 'DiscardCenterCard', playerId };
  }

  return null;
}
