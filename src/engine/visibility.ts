import { buildActionDescriptors } from './actions.js';
import {
  canActivateHandElementalInPhase,
  canSpendReaderBonusInPhase,
  getAvailableReaderBonusesForTurn,
  getElementalActionsUsedCount,
  hasRemainingHandElementalAction
} from './elemental-effects.js';
import { computeActiveMajorModifiers } from './major-registry.js';
import {
  detectTriangulationOnBoard,
  findBestEclipsePairOnBoard,
  getActiveCourtAuraVP,
  isMajorCard,
  isMajorDormant
} from './majors.js';
import { eventCardToReality } from './reconciliation.js';
import type {
  Card,
  Command,
  DeckComponentStatus,
  EventReality,
  GameEvent,
  GameState,
  ProjectedBoardSlotItem,
  ProjectedEarthReorderView,
  ProjectedGameView,
  ProjectedMajorChainLockView,
  ProjectedMajorContentionView,
  ProjectedMarketView,
  ProjectedOrderedZoneItem,
  ProjectedPlayerView,
  ProjectedReaderEventRewardView,
  ProjectedReadingView,
  Viewer,
  ZoneAccessState,
  ZoneVisibilityState
} from './types.js';

function mapCardIds(ids: readonly string[], cards: Readonly<Record<string, Card>>): Card[] {
  return ids.map((id) => {
    const c = cards[id];
    if (!c) throw new Error(`Card "${id}" missing from catalog`);
    return c;
  });
}

export function getLegalActionsForState(state: GameState, viewer: Viewer): Command['type'][] {
  if (state.status !== 'playing') return [];

  if (state.phase === 'AWAITING_READING') {
    if (!state.currentReading) return [];
    if (viewer.role === 'admin' || viewer.playerId === state.currentReading.readerId) {
      return ['GiveReading'];
    }
    return [];
  }

  if (state.phase === 'AWAITING_MARKET' && state.market) {
    if (state.market.activeOffer) {
      const offer = state.market.activeOffer;
      if (viewer.role === 'admin') return ['AcceptTrade', 'RejectTrade'];
      const out: Command['type'][] = [];
      if (viewer.playerId === offer.targetPlayerId) out.push('AcceptTrade', 'RejectTrade');
      else if (viewer.playerId === offer.proposerId) out.push('RejectTrade');
      return out;
    }
    return ['ProposeTrade', 'CloseMarket'];
  }

  if (state.phase === 'AWAITING_MAJOR_CONTENTION' && state.pendingMajorContention) {
    if (viewer.role === 'admin' || viewer.playerId === state.pendingMajorContention.playerId) {
      return ['ChooseMajorExit'];
    }
    return [];
  }

  if (state.phase === 'AWAITING_READER_EVENT_REWARD' && state.pendingReaderEventReward) {
    if (viewer.role === 'admin' || viewer.playerId === state.pendingReaderEventReward.readerId) {
      return ['ResolveReaderEventReward'];
    }
    return [];
  }

  if (viewer.role === 'player' && viewer.playerId !== state.activePlayerId) {
    return [];
  }

  const activePlayer = state.players[state.activePlayerIndex];

  const appendAnytimeReaderBonus = (actions: Command['type'][]): Command['type'][] => {
    if (
      activePlayer &&
      state.ruleset.features.elementalEffects &&
      canSpendReaderBonusInPhase(state.phase, state.ruleset)
    ) {
      const availBonuses = getAvailableReaderBonusesForTurn(activePlayer, state.turn, state.ruleset);
      const canUseBonus =
        availBonuses.length > 0 &&
        (!state.ruleset.readerBonusConsumesTurnAction || !activePlayer.effectUsedThisTurn);
      if (canUseBonus && !actions.includes('UseReaderBonus')) {
        actions.push('UseReaderBonus');
      }
      if (
        canUseBonus &&
        availBonuses.some((b) => b.sourceElement === 'earth') &&
        state.days.length >= 2 &&
        !actions.includes('StartEarthPeek')
      ) {
        actions.push('StartEarthPeek');
      }
    }
    return actions;
  };

  switch (state.phase) {
    case 'AWAITING_ABANDONED_CHOICE':
      return appendAnytimeReaderBonus(['ClaimAbandonedCard', 'DeclineAbandonedCard']);
    case 'AWAITING_TARGET_SELECTION': {
      const actions: Command['type'][] = ['ChooseReadingTarget'];
      if (
        activePlayer &&
        state.ruleset.features.elementalEffects &&
        canActivateHandElementalInPhase(state.phase, state.ruleset)
      ) {
        const boardOccupied =
          state.board.event.length + state.board.center.length + state.board.parallel.length;
        if (
          hasRemainingHandElementalAction(activePlayer, state.ruleset) &&
          activePlayer.hand.length > 0
        ) {
          actions.push('UseElementalEffect');
          if (
            (state.days.length >= 2 ||
              boardOccupied >= 2 ||
              (boardOccupied >= 1 && state.days.length >= 1)) &&
            activePlayer.hand.some((id) => state.cards[id]?.element === 'earth')
          ) {
            actions.push('StartEarthPeek');
          }
        }
      }
      return appendAnytimeReaderBonus(actions);
    }
    case 'AWAITING_READING_DECISION': {
      const actions: Command['type'][] = ['PursueCenter', 'DiscardCenter'];
      if (
        activePlayer &&
        state.ruleset.features.elementalEffects &&
        canActivateHandElementalInPhase(state.phase, state.ruleset)
      ) {
        const boardOccupied =
          state.board.event.length + state.board.center.length + state.board.parallel.length;
        if (
          hasRemainingHandElementalAction(activePlayer, state.ruleset) &&
          activePlayer.hand.length > 0
        ) {
          actions.push('UseElementalEffect');
          if (
            (state.days.length >= 2 ||
              boardOccupied >= 2 ||
              (boardOccupied >= 1 && state.days.length >= 1)) &&
            activePlayer.hand.some((id) => state.cards[id]?.element === 'earth')
          ) {
            actions.push('StartEarthPeek');
          }
        }
      }
      return appendAnytimeReaderBonus(actions);
    }
    case 'AWAITING_EVENT_RESOLUTION': {
      const eventId = state.board.event[0];
      const eventCard = eventId ? state.cards[eventId] : undefined;
      const reality = eventCard ? eventCardToReality(eventCard) : 'treasure';
      const actions: Command['type'][] =
        reality === 'treasure' || reality === 'major_resonance'
          ? ['ResolveEvent']
          : ['ResolveEvent', 'AbandonCenter'];
      if (
        activePlayer &&
        state.ruleset.features.elementalEffects &&
        canActivateHandElementalInPhase(state.phase, state.ruleset)
      ) {
        const boardOccupied =
          state.board.event.length + state.board.center.length + state.board.parallel.length;
        if (
          hasRemainingHandElementalAction(activePlayer, state.ruleset) &&
          activePlayer.hand.length > 0
        ) {
          actions.push('UseElementalEffect');
          if (
            (state.days.length >= 2 ||
              boardOccupied >= 2 ||
              (boardOccupied >= 1 && state.days.length >= 1)) &&
            activePlayer.hand.some((id) => state.cards[id]?.element === 'earth')
          ) {
            actions.push('StartEarthPeek');
          }
        }
      }
      return appendAnytimeReaderBonus(actions);
    }
    case 'AWAITING_CENTER_DECISION':
      return state.board.center.length > 0 ? ['ClaimCenterCard', 'DiscardCenterCard'] : ['EndTurn'];
    case 'AWAITING_HAND_DISCARD':
      return ['DiscardHandCard'];
    case 'AWAITING_EARTH_REORDER':
      return ['CommitEarthReorder'];
    case 'AWAITING_MAJOR_CHAIN_LOCK': {
      const actions: Command['type'][] = ['LockMajorChain'];
      if (activePlayer && state.ruleset.features.elementalEffects) {
        const boardOccupied =
          state.board.event.length + state.board.center.length + state.board.parallel.length;
        if (hasRemainingHandElementalAction(activePlayer, state.ruleset) && activePlayer.hand.length > 0) {
          actions.push('UseElementalEffect');
          if (
            (state.days.length >= 2 ||
              boardOccupied >= 2 ||
              (boardOccupied >= 1 && state.days.length >= 1)) &&
            activePlayer.hand.some((id) => state.cards[id]?.element === 'earth')
          ) {
            actions.push('StartEarthPeek');
          }
        }
      }
      return appendAnytimeReaderBonus(actions);
    }
    case 'AWAITING_ELEMENTAL_ACTION': {
      const actions: Command['type'][] = [];
      if (activePlayer && state.ruleset.features.elementalEffects) {
        const boardOccupied =
          state.board.event.length + state.board.center.length + state.board.parallel.length;
        if (hasRemainingHandElementalAction(activePlayer, state.ruleset) && activePlayer.hand.length > 0) {
          actions.push('UseElementalEffect');
          if (
            (state.days.length >= 2 || boardOccupied >= 2 || (boardOccupied >= 1 && state.days.length >= 1)) &&
            activePlayer.hand.some((id) => state.cards[id]?.element === 'earth')
          ) {
            actions.push('StartEarthPeek');
          }
        }
        appendAnytimeReaderBonus(actions);
      }
      if (state.ruleset.elementalTiming === 'before_reading') {
        actions.push('AdvanceToReading');
      } else {
        actions.push('EndTurn');
      }
      return actions;
    }
    case 'READY_TO_END_TURN':
      return appendAnytimeReaderBonus(['EndTurn']);
    case 'GAME_OVER':
    default:
      return [];
  }
}

function projectEvents(events: readonly GameEvent[], viewer: Viewer, rulesetName: string): GameEvent[] {
  if (viewer.role === 'admin') {
    return [...events];
  }

  const out: GameEvent[] = [];
  for (const ev of events) {
    if (ev.visibility === 'admin_only') continue;
    if (ev.type === 'GameCreated') {
      // D0 Finding E: Strip deterministic seed from player event logs
      out.push({
        ...ev,
        summary: `Started ${rulesetName} (v${ev.rulesetVersion}).`,
        payload: {
          rulesetId: ev.payload?.rulesetId ?? null,
          rulesetVersion: ev.rulesetVersion
        }
      });
      continue;
    }
    if (ev.visibility === 'private_to_actor' && ev.actor !== viewer.playerId) {
      out.push({
        ...ev,
        affectedCardIds: [],
        summary: `${ev.actor} completed a private card movement (${ev.affectedCardIds.length} card${ev.affectedCardIds.length === 1 ? '' : 's'}).`,
        payload: { redacted: true, cardCount: ev.affectedCardIds.length }
      });
      continue;
    }
    out.push(ev);
  }
  return out;
}

function buildDeckComponents(
  state: GameState,
  viewer: Viewer,
  canInspectCenter: boolean
): DeckComponentStatus[] {
  const isAdmin = viewer.role === 'admin';
  const locationById = new Map<string, string>();

  state.veil.forEach((id) => locationById.set(id, 'Veil (Public Discard)'));
  state.board.parallel.forEach((id) => {
    const card = state.cards[id];
    if (isAdmin || isMajorCard(card)) {
      locationById.set(id, 'Board · Parallel');
    } else {
      locationById.set(id, 'Deck / Hidden');
    }
  });

  state.board.event.forEach((id) => {
    if (state.eventRevealed) {
      locationById.set(id, 'Board · Event (Revealed)');
    } else if (isAdmin) {
      locationById.set(id, 'Board · Event (Concealed)');
    } else {
      locationById.set(id, 'Deck / Hidden');
    }
  });

  state.board.center.forEach((id) => {
    if (state.centerRevealed) {
      locationById.set(
        id,
        state.centerAbandoned ? 'Board · Center (Abandoned)' : 'Board · Center (Revealed)'
      );
    } else if (isAdmin) {
      locationById.set(id, 'Board · Center (Concealed)');
    } else if (canInspectCenter) {
      locationById.set(id, 'Board · Center (Reader Peek)');
    } else {
      locationById.set(id, 'Deck / Hidden');
    }
  });

  state.players.forEach((p) => {
    p.lineage.cardIds.forEach((id, idx) => {
      const top = idx === p.lineage.cardIds.length - 1;
      locationById.set(id, top ? `${p.name} Lineage (Active)` : `${p.name} Lineage (Stack)`);
    });
    p.hand.forEach((id) => {
      if (isAdmin) {
        locationById.set(id, `${p.name} Hand`);
      } else if (viewer.role === 'player' && viewer.playerId === p.id) {
        locationById.set(id, 'Your Hand');
      } else {
        locationById.set(id, 'Deck / Hidden');
      }
    });
  });

  state.days.forEach((id, idx) => {
    locationById.set(id, isAdmin ? `Deck of Days (#${idx + 1})` : 'Deck / Hidden');
  });

  state.reserve.forEach((id) => {
    const card = state.cards[id];
    const isAce = card?.rank === 1;
    locationById.set(
      id,
      isAdmin
        ? isAce
          ? 'Reserve (Unused Ace)'
          : 'Reserve (Catalyst Exiled)'
        : isAce
          ? 'Unused Ace (Out of Play)'
          : 'Deck / Hidden'
    );
  });

  return state.deckCardIds.map((id) => {
    const card = state.cards[id]!;
    return {
      card,
      knownLocation: locationById.get(id) ?? 'Unknown'
    };
  });
}

/**
 * Produces a strictly masked view for a specific player or full God Mode for admin.
 * Guarantees deterministic seed, concealed Center, concealed Left Event, private opponent hands,
 * and Days order never leak to unauthorized players.
 */
export function projectView(state: GameState, viewer: Viewer): ProjectedGameView {
  const isAdmin = viewer.role === 'admin';
  const isCurrentReader =
    viewer.role === 'player' &&
    state.phase === 'AWAITING_READING' &&
    state.currentReading?.readerId === viewer.playerId;
  const canInspectCenter = state.centerRevealed || isAdmin || isCurrentReader;
  const canInspectEvent = state.eventRevealed || isAdmin;

  const topDaysId = state.days[0];
  const topDaysCard = topDaysId ? state.cards[topDaysId] : undefined;

  const eventItems: ProjectedBoardSlotItem[] = state.board.event.map((id) => {
    const card = state.cards[id]!;
    if (canInspectEvent) {
      return {
        hidden: false,
        card,
        privateToReader: !state.eventRevealed
      };
    }
    return {
      hidden: true,
      backGroup: card.backGroup,
      label: 'Event Modifier (Reveals on Pursue)'
    };
  });

  const centerItems: ProjectedBoardSlotItem[] = state.board.center.map((id) => {
    const card = state.cards[id]!;
    if (canInspectCenter) {
      return {
        hidden: false,
        card,
        privateToReader: !state.centerRevealed
      };
    }
    return {
      hidden: true,
      backGroup: card.backGroup,
      label: 'Concealed Center Card'
    };
  });

  const parallelItems: ProjectedBoardSlotItem[] = state.board.parallel.map((id) => {
    const card = state.cards[id]!;
    if (isAdmin || isMajorCard(card)) {
      return {
        hidden: false,
        card,
        privateToReader: !isMajorCard(card)
      };
    }
    return {
      hidden: true,
      backGroup: card.backGroup,
      label: 'Incoming Timeline (Concealed)'
    };
  });

  let eventReality: EventReality | null = null;
  if (state.board.event.length > 0 && canInspectEvent) {
    eventReality = eventCardToReality(state.cards[state.board.event[0]!]!);
  }

  let currentReadingView: ProjectedReadingView | null = null;
  if (state.currentReading) {
    const reader = state.players.find((p) => p.id === state.currentReading!.readerId);
    const recipient = state.players.find((p) => p.id === state.currentReading!.recipientId);
    currentReadingView = {
      readerId: state.currentReading.readerId,
      readerName: reader?.name ?? state.currentReading.readerId,
      recipientId: state.currentReading.recipientId,
      recipientName: recipient?.name ?? state.currentReading.recipientId,
      advice: state.currentReading.advice,
      hints: state.currentReading.hints,
      playerAction: state.currentReading.playerAction,
      adviceFollowed: state.currentReading.adviceFollowed,
      resolution: state.currentReading.resolution,
      readerReward: state.currentReading.readerReward,
      canViewerInspectCenter: canInspectCenter,
      adviceTruthful: isAdmin || state.centerRevealed ? state.currentReading.adviceTruthful : null
    };
  }

  const majorMods = computeActiveMajorModifiers({
    ruleset: state.ruleset,
    board: state.board,
    majorPending: state.majorPending
  });

  const players: ProjectedPlayerView[] = state.players.map((p) => {
    const canSeeHand =
      isAdmin || majorMods.revealAllHands || (viewer.role === 'player' && viewer.playerId === p.id);
    const primaryAceId = p.lineage.cardIds[0]!;
    const primaryAceCard = state.cards[primaryAceId]!;
    const topLineageId = p.lineage.cardIds[p.lineage.cardIds.length - 1]!;
    const topCard = state.cards[topLineageId]!;
    const availableCount = getAvailableReaderBonusesForTurn(p, state.turn, state.ruleset).length;

    return {
      id: p.id,
      name: p.name,
      primaryElement: p.primaryElement,
      lineage: {
        rank: p.lineage.rank,
        element: p.lineage.element,
        color: p.lineage.color,
        primaryAceCard,
        topCard,
        stackDepth: p.lineage.cardIds.length,
        cardIds: [...p.lineage.cardIds]
      },
      handCount: p.hand.length,
      hand: canSeeHand ? mapCardIds(p.hand, state.cards) : null,
      eclipseCount: p.eclipseCount,
      eclipseBonusVP: p.eclipseBonusVP,
      eclipseTrophies: [...(p.eclipseTrophies ?? [])],
      championPatronId: p.championPatronId ?? null,
      activeCourtAuraVP: getActiveCourtAuraVP({
        player: p,
        board: state.board,
        majorPending: state.majorPending,
        cards: state.cards
      }),
      effectUsedThisTurn: p.effectUsedThisTurn,
      elementalActionsUsedThisTurn: getElementalActionsUsedCount(p),
      pendingReaderBonusCount: p.pendingReaderBonuses.filter(
        (b) => b.status === 'pending_spec' || b.status === 'available'
      ).length,
      availableReaderBonusCount: availableCount,
      pendingReaderBonuses: [...p.pendingReaderBonuses],
      evolutionsCompleted: p.evolutionsCompleted,
      maxChainLength: p.maxChainLength,
      turnsTaken: p.turnsTaken,
      isActive: p.id === state.activePlayerId,
      isCurrentReader: state.currentReading?.readerId === p.id
    };
  });

function resolveZoneVisibilityAndAccess(
  state: GameState,
  viewer: Viewer
): { zoneVisibility: ZoneVisibilityState; zoneAccess: ZoneAccessState } {
  const isAdmin = viewer.role === 'admin';
  const mods = computeActiveMajorModifiers({
    ruleset: state.ruleset,
    board: state.board,
    majorPending: state.majorPending
  });
  const hasReflection =
    mods.revealTopDaysCard || state.activeEffects.some((e) => e.effectId === 'moon_reflection');
  // Admin God Mode always retains full read-only visibility across all zones.
  // Level 2: Sun Lighthouse conceals Veil; Reflection reveals Days #1 & keeps top Veil visible.
  const zoneVisibility: ZoneVisibilityState = isAdmin
    ? { days: 'full', veil: 'full' }
    : {
        days: hasReflection ? 'top_only' : 'hidden',
        veil:
          mods.veilVisibility !== 'public'
            ? mods.veilVisibility
            : hasReflection
              ? 'top_only'
              : 'full'
      };

  const hasLegacyGardenGates = state.activeEffects.some((e) => e.effectId === 'garden_gates');
  const hasLevel2GardenGates = mods.veilAccess === 'top_only';

  // Accessibility is strictly separated from visibility:
  // Moon Reflection alters visibility WITHOUT removing Water's underlying Veil retrieval ability;
  // Garden Gates restricts Days & Veil access to top card only and disables Board Earth reordering.
  const zoneAccess: ZoneAccessState = {
    canInspectDays: true,
    canManipulateDays: !hasLegacyGardenGates,
    canInspectVeil: true,
    canResurfaceFromVeil: !hasLegacyGardenGates,
    ...(mods.daysAccessTopOnly ? { daysAccessTopOnly: true } : {}),
    ...(hasLevel2GardenGates ? { veilAccessTopOnly: true } : {}),
    ...(mods.disableBoardEarthReorder ? { disableBoardEarthReorder: true } : {})
  };

  return { zoneVisibility, zoneAccess };
}

function buildMovementHistoryByCard(events: readonly GameEvent[]): Map<string, string[]> {
  const history = new Map<string, string[]>();
  for (const ev of events) {
    if (ev.affectedCardIds.length === 0) continue;
    if (
      ev.type !== 'CardMoved' &&
      ev.type !== 'CenterDiscarded' &&
      ev.type !== 'CenterAbandoned' &&
      ev.type !== 'AbandonedCardDeclined' &&
      ev.type !== 'HandCardDiscarded' &&
      ev.type !== 'ElementalEffectResolved'
    ) {
      continue;
    }
    const label = `R${ev.round}·T${ev.turn} · ${ev.reason}`;
    for (const id of ev.affectedCardIds) {
      const list = history.get(id) ?? [];
      if (list[list.length - 1] !== label) {
        list.push(label);
      }
      history.set(id, list);
    }
  }
  return history;
}

function buildOrderedZoneItems(params: {
  cardIds: readonly string[];
  cards: Readonly<Record<string, Card>>;
  visibilityMode: 'full' | 'top_only' | 'hidden';
  movementHistory: Map<string, string[]>;
  hiddenLabel: string;
}): ProjectedOrderedZoneItem[] {
  const { cardIds, cards, visibilityMode, movementHistory, hiddenLabel } = params;
  return cardIds.map((id, idx) => {
    const card = cards[id]!;
    const position = idx + 1;
    const isVisible =
      visibilityMode === 'full' || (visibilityMode === 'top_only' && idx === 0);

    if (!isVisible) {
      return {
        position,
        hidden: true,
        backGroup: card.backGroup,
        label: hiddenLabel
      };
    }

    return {
      position,
      hidden: false,
      card,
      backGroup: card.backGroup,
      movementHistory: movementHistory.get(id) ?? ['Setup deal']
    };
  });
}

  const projectedEvents = projectEvents(state.events, viewer, state.ruleset.name);
  const { zoneVisibility, zoneAccess } = resolveZoneVisibilityAndAccess(state, viewer);
  const movementHistory = buildMovementHistoryByCard(projectedEvents);

  const daysBrowserItems = buildOrderedZoneItems({
    cardIds: state.days,
    cards: state.cards,
    visibilityMode: zoneVisibility.days,
    movementHistory,
    hiddenLabel: 'Concealed draw card'
  });

  // Veil browser is ordered newest discard first (#1 = Top)
  const veilNewestFirstIds = [...state.veil].reverse();
  const veilBrowserItems = buildOrderedZoneItems({
    cardIds: veilNewestFirstIds,
    cards: state.cards,
    visibilityMode: zoneVisibility.veil,
    movementHistory,
    hiddenLabel: 'Concealed Veil history'
  });

  const pendingEarthReorder: ProjectedEarthReorderView | null = state.pendingEarthReorder
    ? {
        playerId: state.pendingEarthReorder.playerId,
        strength: state.pendingEarthReorder.strength,
        boardSlots: [...state.pendingEarthReorder.boardSlots],
        daysCount: state.pendingEarthReorder.daysCount,
        count: state.pendingEarthReorder.peekedCardIds.length,
        cards:
          isAdmin ||
          (viewer.role === 'player' && viewer.playerId === state.pendingEarthReorder.playerId)
            ? mapCardIds(state.pendingEarthReorder.peekedCardIds, state.cards)
            : null
      }
    : null;

  const pendingMajorChainLock: ProjectedMajorChainLockView | null = state.pendingMajorChainLock
    ? (() => {
        const stagedIds = [
          ...state.board.parallel,
          ...state.board.event,
          ...state.board.center
        ].filter((id) => isMajorCard(state.cards[id]));
        const stagedMajorCards = mapCardIds(stagedIds, state.cards);
        const triReady = Boolean(
          detectTriangulationOnBoard({
            cards: state.cards,
            ruleset: state.ruleset,
            boardEvent: [...state.board.event],
            boardCenter: [...state.board.center],
            boardParallel: [...state.board.parallel]
          })
        );
        const eclipseReady = Boolean(
          findBestEclipsePairOnBoard({
            cards: state.cards,
            ruleset: state.ruleset,
            turn: state.turn,
            round: state.round,
            phase: state.phase,
            activePlayerIndex: state.activePlayerIndex,
            players: [...state.players],
            days: [...state.days],
            veil: [...state.veil],
            boardEvent: [...state.board.event],
            boardCenter: [...state.board.center],
            boardParallel: [...state.board.parallel],
            eventRevealed: state.eventRevealed,
            centerRevealed: state.centerRevealed,
            centerAbandoned: state.centerAbandoned,
            abandonedByPlayerId: state.abandonedByPlayerId,
            majorPending: [...state.majorPending],
            newEvents: [],
            nextSeq: () => 0
          })
        );
        const parMajorCount = state.board.parallel.filter((id) => isMajorCard(state.cards[id])).length;
        const hasParallelOverflow =
          parMajorCount > Math.max(1, state.ruleset.boardOccupancyLimits.parallel);
        const activeP = state.players[state.activePlayerIndex];
        const canStageAnotherAction = Boolean(
          activeP &&
            state.ruleset.features.elementalEffects &&
            ((hasRemainingHandElementalAction(activeP, state.ruleset) && activeP.hand.length > 0) ||
              getAvailableReaderBonusesForTurn(activeP, state.turn, state.ruleset).length > 0)
        );
        return {
          playerId: state.pendingMajorChainLock.playerId,
          stagedMajorCards,
          hasTriangulationReady: triReady,
          hasEclipsePairReady: eclipseReady,
          hasParallelOverflow,
          canStageAnotherAction,
          summary: triReady
            ? `Triangulation ready (${stagedMajorCards.map((c) => c.shortLabel).join(' · ')}) — Lock Major Chain to resolve Triangulation first!`
            : eclipseReady
              ? `Major pair staged (${stagedMajorCards.map((c) => c.shortLabel).join(' · ')}) — stage a 3rd Major for Triangulation or Lock Major Chain to resolve Eclipse.`
              : `Parallel overflow staged (${stagedMajorCards.map((c) => c.shortLabel).join(' · ')}) — stage a follow-up or Lock Major Chain to resolve.`
        };
      })()
    : null;

  const pendingMajorContention: ProjectedMajorContentionView | null = state.pendingMajorContention
    ? {
        playerId: state.pendingMajorContention.playerId,
        incumbentCard: state.cards[state.pendingMajorContention.incumbentCardId]!,
        incumbentCards: (
          state.pendingMajorContention.incumbentCardIds ?? [
            state.pendingMajorContention.incumbentCardId
          ]
        ).map((id) => state.cards[id]!),
        arrivingCard: state.cards[state.pendingMajorContention.arrivingCardId]!,
        incumbentDormant: isMajorDormant(
          state.pendingMajorContention.incumbentCardId,
          state.majorPending
        ),
        reason: `Rank 7–9 Major Contention: choose whether resident ${state.cards[state.pendingMajorContention.incumbentCardId]!.shortLabel} or arriving ${state.cards[state.pendingMajorContention.arrivingCardId]!.shortLabel} exits Parallel Dimension to the Veil.`
      }
    : null;

  const pendingReaderEventReward: ProjectedReaderEventRewardView | null =
    state.pendingReaderEventReward
      ? (() => {
          const rew = state.pendingReaderEventReward!;
          const reader = state.players.find((p) => p.id === rew.readerId);
          return {
            readerId: rew.readerId,
            readerName: reader?.name ?? rew.readerId,
            eventCard: state.cards[rew.eventCardId]!,
            trigger: rew.trigger,
            reason: rew.reason,
            mode: rew.mode,
            freeThreshold: rew.freeThreshold,
            readerHandCount: reader?.hand.length ?? 0
          };
        })()
      : null;

  const market: ProjectedMarketView | null = state.market
    ? {
        openedAfterRound: state.market.openedAfterRound,
        activeOffer: state.market.activeOffer
          ? {
              id: state.market.activeOffer.id,
              proposerId: state.market.activeOffer.proposerId,
              proposerName:
                state.players.find((p) => p.id === state.market!.activeOffer!.proposerId)?.name ??
                state.market.activeOffer.proposerId,
              targetPlayerId: state.market.activeOffer.targetPlayerId,
              targetPlayerName:
                state.players.find((p) => p.id === state.market!.activeOffer!.targetPlayerId)
                  ?.name ?? state.market.activeOffer.targetPlayerId,
              offerCards: mapCardIds(state.market.activeOffer.offerCardIds, state.cards),
              requestCards: mapCardIds(state.market.activeOffer.requestCardIds, state.cards),
              requestedCount: state.market.activeOffer.requestedCount,
              status: state.market.activeOffer.status
            }
          : null,
        offersMadeByPlayer: { ...state.market.offersMadeByPlayer },
        maxOffersPerPlayer: state.market.maxOffersPerPlayer,
        completedTrades: state.market.completedTrades,
        passedPlayerIds: [...state.market.passedPlayerIds]
      }
    : null;

  return {
    viewer,
    engineVersion: state.engineVersion,
    ruleset: state.ruleset,
    seed: isAdmin ? state.seed : null,
    phase: state.phase,
    round: state.round,
    turn: state.turn,
    activePlayerId: state.activePlayerId,
    status: state.status,
    outcome: state.outcome,
    stateHash: state.stateHash,
    daysCount: state.days.length,
    daysTopBackGroup: topDaysCard ? topDaysCard.backGroup : null,
    daysCards: isAdmin ? mapCardIds(state.days, state.cards) : null,
    veil: mapCardIds(state.veil, state.cards),
    zoneVisibility,
    zoneAccess,
    daysBrowserItems,
    veilBrowserItems,
    reserveCount: state.reserve.length,
    reserveCards: isAdmin ? mapCardIds(state.reserve, state.cards) : null,
    catalystTriggered: Boolean(state.catalystTriggered),
    nexusCycleCount: state.nexusCycleCount ?? 0,
    nexusOpenerPlayerId: state.nexusOpenerPlayerId ?? null,
    eventRevealed: state.eventRevealed,
    eventReality,
    centerRevealed: state.centerRevealed,
    centerAbandoned: state.centerAbandoned,
    abandonedByPlayerId: state.abandonedByPlayerId,
    currentReading: currentReadingView,
    readingHistory: [...state.readingHistory],
    pendingEarthReorder,
    pendingMajorChainLock,
    pendingMajorContention,
    pendingReaderEventReward,
    market,
    dormantMajorCardIds: state.majorPending.map((m) => m.cardId),
    activeMajorEffects: majorMods.activeMajors.map((m) => ({
      id: m.id,
      title: m.title,
      abilitySummary: m.abilitySummary,
      specStatus: m.specStatus
    })),
    board: {
      event: eventItems,
      center: centerItems,
      parallel: parallelItems
    },
    players,
    deckComponents: buildDeckComponents(state, viewer, canInspectCenter),
    legalActions: getLegalActionsForState(state, viewer),
    actionDescriptors: buildActionDescriptors(state, viewer),
    events: projectedEvents,
    commandCount: state.commandHistory.length
  };
}

export interface ExportBundle {
  readonly formatVersion: '1.0';
  readonly scope: 'admin' | 'player';
  readonly viewerPlayerId?: string;
  readonly exportedAt: string;
  readonly engineVersion: string;
  readonly seed: string | null;
  readonly ruleset: GameState['ruleset'];
  readonly finalStateHash: string;
  readonly commands?: readonly Command[];
  readonly events: readonly GameEvent[];
  readonly view: ProjectedGameView;
}

export function buildExportBundle(
  state: GameState,
  viewer: Viewer,
  exportedAt = new Date().toISOString()
): ExportBundle {
  const view = projectView(state, viewer);
  if (viewer.role === 'admin') {
    return {
      formatVersion: '1.0',
      scope: 'admin',
      exportedAt,
      engineVersion: state.engineVersion,
      seed: state.seed,
      ruleset: state.ruleset,
      finalStateHash: state.stateHash,
      commands: state.commandHistory.map((r) => r.command),
      events: view.events,
      view
    };
  }

  return {
    formatVersion: '1.0',
    scope: 'player',
    viewerPlayerId: viewer.playerId,
    exportedAt,
    engineVersion: state.engineVersion,
    seed: null,
    ruleset: state.ruleset,
    finalStateHash: state.stateHash,
    events: view.events,
    view
  };
}
