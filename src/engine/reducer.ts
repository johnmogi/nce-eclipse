import { areEclipsePair } from './cards.js';
import { computeActiveMajorModifiers } from './major-registry.js';
import {
  canActivateHandElementalInPhase,
  canSpendReaderBonusInPhase,
  computeElementalStrength,
  expireUnusedReaderBonuses,
  getAvailableReaderBonusesForTurn,
  getElementalActionsUsedCount,
  hasAnyLegalElementalAction,
  hasRemainingHandElementalAction,
  validateAndExecuteElementalEffect,
  validateAndExecuteReaderBonus,
  type ElementalMutableContext
} from './elemental-effects.js';
import {
  applyEvolutionWithEvents,
  evaluateCompletion,
  fail,
  finalizeState,
  makeEvent
} from './event-helpers.js';
import { computeStateHash } from './hash.js';
import {
  activateReadyDormantMajors,
  drawNextMinorRoutingMajors,
  evaluateCombos,
  getActiveCourtAuraVP,
  hasPendingMajorChainWork,
  isMajorCard,
  resolveMajorArrival,
  resolveParallelOverflowAfterLock,
  resolveRank7MajorChoice,
  type MajorMutableBoard
} from './majors.js';
import {
  createMarketState,
  shouldOpenMarketAfterRound,
  validateAndExecuteAcceptTrade,
  validateAndExecuteProposeTrade,
  validateAndExecuteRejectTrade,
  type TradingMutableContext
} from './trading.js';
import {
  computeReadingHints,
  createReadingForTurn,
  finalizeReadingReward,
  isCardObjectivelyHelpful,
  isEventCardRewardPolicy
} from './readings.js';
import { evaluateReconciliation, eventCardToReality } from './reconciliation.js';
import { createGame } from './setup.js';
import type {
  BoardTargetSlot,
  Card,
  Command,
  CommandRecord,
  CreateGameOptions,
  DeferredReaderEventRewardState,
  DispatchResult,
  EclipseProvenance,
  GameEvent,
  GameOutcome,
  GamePhase,
  GameState,
  MajorContentionResumeContext,
  MajorPendingEntry,
  MarketState,
  PendingEarthReorderState,
  PendingMajorChainLockState,
  PendingMajorContentionState,
  PendingReaderEventRewardState,
  PlayerState,
  ReadingRecord,
  Ruleset,
  ValidationError
} from './types.js';

export { createGame, isCardObjectivelyHelpful };

const FUTURE_FEATURE_COMMANDS: Readonly<
  Record<string, { flag: keyof Ruleset['features']; label: string }>
> = {
  GiveReading: { flag: 'readings', label: 'Readings (Level 1.2)' },
  PursueCenter: { flag: 'readings', label: 'Readings (Level 1.2)' },
  DiscardCenter: { flag: 'readings', label: 'Readings (Level 1.2)' },
  ResolveEvent: { flag: 'barriersAndTrials', label: 'Event Realities (Milestone C / Level 1.3)' },
  AbandonCenter: { flag: 'barriersAndTrials', label: 'Event Realities (Milestone C / Level 1.3)' },
  ResolveReaderEventReward: { flag: 'readings', label: 'Reader Event-Card Reward' },
  ClaimAbandonedCard: { flag: 'barriersAndTrials', label: 'Event Realities (Milestone C / Level 1.3)' },
  DeclineAbandonedCard: { flag: 'barriersAndTrials', label: 'Event Realities (Milestone C / Level 1.3)' },
  UseElementalEffect: { flag: 'elementalEffects', label: 'Elemental Hand Effects (Milestone D1)' },
  UseReaderBonus: { flag: 'elementalEffects', label: 'Reader Bonus Elemental Action (Milestone D1)' },
  StartEarthPeek: { flag: 'elementalEffects', label: 'Earth Immediate Future Peek (Stage R1)' },
  CommitEarthReorder: { flag: 'elementalEffects', label: 'Earth Deliberate Reorder (Stage R1)' },
  AdvanceToReading: { flag: 'elementalEffects', label: 'Pre-Reading Elemental Prep (Milestone E)' },
  ProposeTrade: { flag: 'tradingMarket', label: 'Trading Market (Classic MVP)' },
  AcceptTrade: { flag: 'tradingMarket', label: 'Trading Market (Classic MVP)' },
  RejectTrade: { flag: 'tradingMarket', label: 'Trading Market (Classic MVP)' },
  CloseMarket: { flag: 'tradingMarket', label: 'Trading Market (Classic MVP)' },
  ChooseMajorExit: { flag: 'majors', label: 'Major Arcana Contention (Classic MVP)' },
  LockMajorChain: { flag: 'majors', label: 'Major Chain Lock (Track C)' },
  ResolveEntropy: { flag: 'moonSunCycle', label: 'Moon/Sun Entropy Cycle (Milestone F)' }
};

/**
 * Pure deterministic command dispatcher implementing Milestones A + B + C + D0 + D1.
 */
export function dispatch(state: GameState, command: Command): DispatchResult {
  const futureGate = FUTURE_FEATURE_COMMANDS[command.type];
  if (futureGate) {
    const enabled = state.ruleset.features[futureGate.flag];
    if (!enabled) {
      return fail(state, command, {
        code: 'FEATURE_DISABLED',
        message: `${command.type} is disabled in ruleset "${state.ruleset.id}" (${futureGate.label} is not active yet).`,
        details: { featureFlag: futureGate.flag }
      });
    }
  }

  if (state.status !== 'playing' || state.phase === 'GAME_OVER') {
    return fail(state, command, {
      code: 'GAME_OVER',
      message: 'Game has already completed; start a new game or replay from an earlier step.'
    });
  }

  const actorIndex = state.players.findIndex((p) => p.id === command.playerId);
  if (actorIndex === -1) {
    return fail(state, command, {
      code: 'INVALID_PLAYER',
      message: `Unknown player "${command.playerId}".`
    });
  }

  if (command.type === 'GiveReading') {
    if (state.phase !== 'AWAITING_READING' || !state.currentReading) {
      return fail(state, command, {
        code: 'INVALID_PHASE',
        message: `Cannot give a reading during phase ${state.phase}.`
      });
    }
    if (command.playerId !== state.currentReading.readerId) {
      return fail(state, command, {
        code: 'NOT_READER_PLAYER',
        message: `Only designated reader ${state.currentReading.readerId} can give the reading, not ${command.playerId}.`
      });
    }
  } else if (
    command.type === 'ProposeTrade' ||
    command.type === 'AcceptTrade' ||
    command.type === 'RejectTrade' ||
    command.type === 'CloseMarket'
  ) {
    if (state.phase !== 'AWAITING_MARKET' || !state.market) {
      return fail(state, command, {
        code: 'INVALID_PHASE',
        message: `Market command "${command.type}" is only valid during AWAITING_MARKET (current: ${state.phase}).`
      });
    }
  } else if (command.type === 'ChooseMajorExit') {
    if (state.phase !== 'AWAITING_MAJOR_CONTENTION' || !state.pendingMajorContention) {
      return fail(state, command, {
        code: 'INVALID_PHASE',
        message: `ChooseMajorExit is only valid during AWAITING_MAJOR_CONTENTION (current: ${state.phase}).`
      });
    }
    if (command.playerId !== state.pendingMajorContention.playerId) {
      return fail(state, command, {
        code: 'NOT_ACTIVE_PLAYER',
        message: `Only ${state.pendingMajorContention.playerId} can resolve this Major contention.`
      });
    }
  } else if (command.type === 'LockMajorChain') {
    if (state.phase !== 'AWAITING_MAJOR_CHAIN_LOCK' || !state.pendingMajorChainLock) {
      return fail(state, command, {
        code: 'INVALID_PHASE',
        message: `LockMajorChain is only valid during AWAITING_MAJOR_CHAIN_LOCK (current: ${state.phase}).`
      });
    }
    if (command.playerId !== state.pendingMajorChainLock.playerId) {
      return fail(state, command, {
        code: 'NOT_ACTIVE_PLAYER',
        message: `Only ${state.pendingMajorChainLock.playerId} can lock this staged Major chain.`
      });
    }
  } else if (command.type === 'ResolveReaderEventReward') {
    if (state.phase !== 'AWAITING_READER_EVENT_REWARD' || !state.pendingReaderEventReward) {
      return fail(state, command, {
        code: 'INVALID_PHASE',
        message: `ResolveReaderEventReward is only valid during AWAITING_READER_EVENT_REWARD (current: ${state.phase}).`
      });
    }
    if (command.playerId !== state.pendingReaderEventReward.readerId) {
      return fail(state, command, {
        code: 'NOT_READER_PLAYER',
        message: `Only Reader ${state.pendingReaderEventReward.readerId} can claim or decline this Event reward.`
      });
    }
  } else if (command.playerId !== state.activePlayerId) {
    return fail(state, command, {
      code: 'NOT_ACTIVE_PLAYER',
      message: `It is ${state.activePlayerId}'s turn, not ${command.playerId}'s.`
    });
  }

  const stateHashBefore = state.stateHash;
  const eventSeqStart = state.events.length + 1;
  let seqCounter = state.events.length;
  const nextSeq = (): number => {
    seqCounter += 1;
    return seqCounter;
  };

  const newEvents: GameEvent[] = [];
  const players: PlayerState[] = state.players.map((p) => ({
    ...p,
    hand: [...p.hand],
    pendingReaderBonuses: [...p.pendingReaderBonuses]
  }));
  let days = [...state.days];
  let veil = [...state.veil];
  let reserve = [...state.reserve];
  let catalystTriggered = Boolean(state.catalystTriggered);
  let nexusCycleCount = state.nexusCycleCount ?? 0;
  let nexusOpenerPlayerId: string | null = state.nexusOpenerPlayerId ?? null;
  let boardEvent = [...state.board.event];
  let boardCenter = [...state.board.center];
  let boardParallel = [...state.board.parallel];
  let majorPending: MajorPendingEntry[] = state.majorPending.map((m) => ({ ...m }));
  let eventRevealed = state.eventRevealed;
  let centerRevealed = state.centerRevealed;
  let centerAbandoned = state.centerAbandoned;
  let abandonedByPlayerId = state.abandonedByPlayerId;
  let discardedCenterThisTurn = state.discardedCenterThisTurn;
  let rngState = state.rngState;
  let currentReading: ReadingRecord | null = state.currentReading ? { ...state.currentReading } : null;
  const readingHistory: ReadingRecord[] = [...state.readingHistory];
  let pendingEarthReorder: PendingEarthReorderState | null = state.pendingEarthReorder
    ? { ...state.pendingEarthReorder, peekedCardIds: [...state.pendingEarthReorder.peekedCardIds] }
    : null;
  let pendingMajorChainLock: PendingMajorChainLockState | null = state.pendingMajorChainLock
    ? { ...state.pendingMajorChainLock }
    : null;
  let pendingMajorContention: PendingMajorContentionState | null = state.pendingMajorContention
    ? { ...state.pendingMajorContention }
    : null;
  let pendingReaderEventReward: PendingReaderEventRewardState | null =
    state.pendingReaderEventReward ? { ...state.pendingReaderEventReward } : null;
  let deferredReaderEventReward: DeferredReaderEventRewardState | null =
    state.deferredReaderEventReward ? { ...state.deferredReaderEventReward } : null;
  let market: MarketState | null = state.market
    ? {
        ...state.market,
        offersMadeByPlayer: { ...state.market.offersMadeByPlayer },
        passedPlayerIds: [...state.market.passedPlayerIds],
        activeOffer: state.market.activeOffer ? { ...state.market.activeOffer } : null
      }
    : null;
  let phase: GamePhase = state.phase;
  let turn = state.turn;
  let round = state.round;
  let activePlayerIndex = state.activePlayerIndex;
  let activePlayerId = state.activePlayerId;
  let comboOutcome: GameOutcome | undefined;

  const activePlayer = players[state.activePlayerIndex]!;

  const deriveEclipseProvenance = (
    override?: EclipseProvenance
  ): EclipseProvenance => {
    if (override) return override;
    switch (command.type) {
      case 'DiscardCenter':
        return {
          triggerKind: 'discard_center_replacement',
          commandType: command.type,
          label: 'Triggered while drawing your Reject & Redraw replacement card'
        };
      case 'UseElementalEffect':
        return {
          triggerKind: 'elemental_action',
          commandType: command.type,
          label: 'Triggered by your Elemental action'
        };
      case 'UseReaderBonus':
        return {
          triggerKind: 'elemental_action',
          commandType: command.type,
          label: 'Triggered by your Free Reader Bonus action'
        };
      case 'CommitEarthReorder':
        return {
          triggerKind: 'earth_reorder',
          commandType: command.type,
          label: 'Triggered by your Earth reorder'
        };
      case 'ResolveEvent':
      case 'PursueCenter':
        return {
          triggerKind: 'post_claim_refill',
          commandType: command.type,
          label: 'Triggered while refilling the Board after your claim'
        };
      case 'ClaimAbandonedCard':
        return {
          triggerKind: 'claim_abandoned_refill',
          commandType: command.type,
          label: 'Triggered while refilling the Board after claiming an abandoned card'
        };
      case 'AbandonCenter':
        return {
          triggerKind: 'post_abandon_refill',
          commandType: command.type,
          label: 'Triggered while refilling the Board after abandoning Center'
        };
      case 'ResolveReaderEventReward':
        return {
          triggerKind: 'post_reader_reward_refill',
          commandType: command.type,
          label: 'Triggered while refilling Event after Reader Reward'
        };
      case 'ChooseMajorExit':
        return {
          triggerKind: 'major_contention_resolution',
          commandType: command.type,
          label: 'Triggered after resolving Major Contention'
        };
      case 'EndTurn':
      case 'CloseMarket':
      case 'DeclineAbandonedCard':
      case 'AdvanceToReading':
        return {
          triggerKind: 'turn_board_setup',
          commandType: command.type,
          label: 'Triggered while setting up the Board'
        };
      default:
        return {
          triggerKind: 'board_arrival',
          commandType: command.type,
          label: 'Triggered on Board Court arrival'
        };
    }
  };

  const makeMajorBoardCtx = (provenanceOverride?: EclipseProvenance): MajorMutableBoard => ({
    cards: state.cards,
    ruleset: state.ruleset,
    turn,
    round,
    phase,
    activePlayerIndex,
    players,
    days,
    veil,
    boardEvent,
    boardCenter,
    boardParallel,
    eventRevealed,
    centerRevealed,
    centerAbandoned,
    abandonedByPlayerId,
    majorPending,
    rngState,
    nexusCycleCount,
    nexusOpenerPlayerId,
    nexusOpenedThisStep: false,
    provenance: deriveEclipseProvenance(provenanceOverride),
    newEvents,
    nextSeq
  });

  const syncFromMajorBoardCtx = (ctx: MajorMutableBoard): void => {
    days = ctx.days;
    veil = ctx.veil;
    boardEvent = ctx.boardEvent;
    boardCenter = ctx.boardCenter;
    boardParallel = ctx.boardParallel;
    eventRevealed = ctx.eventRevealed;
    centerRevealed = ctx.centerRevealed;
    centerAbandoned = ctx.centerAbandoned;
    abandonedByPlayerId = ctx.abandonedByPlayerId;
    majorPending = ctx.majorPending;
    if (ctx.rngState !== undefined) rngState = ctx.rngState;
    if (ctx.nexusCycleCount !== undefined) nexusCycleCount = ctx.nexusCycleCount;
    if (ctx.nexusOpenerPlayerId !== undefined) nexusOpenerPlayerId = ctx.nexusOpenerPlayerId;
  };

  const applyNexusOpenedIfAny = (ctx: MajorMutableBoard): boolean => {
    if (!ctx.nexusOpenedThisStep) return false;
    currentReading = null;
    pendingReaderEventReward = null;
    deferredReaderEventReward = null;
    pendingMajorChainLock = null;
    pendingMajorContention = null;
    const currentActive = players[activePlayerIndex]!;
    phase =
      currentActive.hand.length > state.ruleset.maxHandSize
        ? 'AWAITING_HAND_DISCARD'
        : 'READY_TO_END_TURN';
    return true;
  };

  const enterMajorChainLock = (
    source: string,
    resumeContext: MajorContentionResumeContext | 'return_to_phase',
    returnPhase: GamePhase,
    opts: {
      prevEventId?: string | null;
      prevCenterId?: string | null;
      deferReadingForPreElemental?: boolean;
    } = {}
  ): void => {
    pendingMajorChainLock = {
      playerId: players[activePlayerIndex]!.id,
      source,
      resumeContext,
      returnPhase,
      ...(opts.prevEventId !== undefined ? { prevEventId: opts.prevEventId } : {}),
      ...(opts.prevCenterId !== undefined ? { prevCenterId: opts.prevCenterId } : {}),
      ...(opts.deferReadingForPreElemental !== undefined
        ? { deferReadingForPreElemental: opts.deferReadingForPreElemental }
        : {})
    };
    phase = 'AWAITING_MAJOR_CHAIN_LOCK';
  };

  const applyComboOutcomeIfAny = (found: GameOutcome | undefined, source: string): boolean => {
    if (!found) return false;
    comboOutcome = found;
    phase = 'GAME_OVER';
    currentReading = null;
    pendingMajorChainLock = null;
    pendingMajorContention = null;
    newEvents.push(
      makeEvent(nextSeq(), turn, round, 'GAME_OVER', state.ruleset.version, {
        actor: 'system',
        type: 'GameCompleted',
        affectedCardIds: [],
        source,
        reason: found.reason,
        visibility: 'public',
        summary: found.summary,
        payload: { ...found }
      })
    );
    return true;
  };

  const runComboCheck = (
    source: string,
    deferCtx?: {
      returnPhase: GamePhase;
      prevEventId?: string | null;
      prevCenterId?: string | null;
    }
  ): boolean => {
    if (!state.ruleset.features.eclipse && !state.ruleset.features.triangulation) return false;
    const mctx = makeMajorBoardCtx();
    if (state.ruleset.deferMajorResolutionUntilLock) {
      // If we are ALREADY inside AWAITING_MAJOR_CHAIN_LOCK (e.g., player staged a 3rd Major via Earth/Water),
      // keep pendingMajorChainLock intact until the player explicitly dispatches LockMajorChain!
      if (pendingMajorChainLock) {
        phase = 'AWAITING_MAJOR_CHAIN_LOCK';
        return true;
      }
      const work = hasPendingMajorChainWork(mctx);
      if (work.shouldStageLock) {
        const stagedIds = [
          ...boardParallel,
          ...boardEvent,
          ...boardCenter
        ].filter((id) => isMajorCard(state.cards[id]));
        newEvents.push(
          makeEvent(nextSeq(), turn, round, 'AWAITING_MAJOR_CHAIN_LOCK', state.ruleset.version, {
            actor: players[activePlayerIndex]!.id,
            type: 'MajorChainStaged',
            affectedCardIds: stagedIds,
            source,
            reason: work.hasTriangulation
              ? 'triangulation-ready-for-lock'
              : work.hasEclipsePair
                ? 'eclipse-pair-deferred-for-lock'
                : 'parallel-overflow-deferred-for-lock',
            visibility: 'public',
            summary: `Major Chain staged (${stagedIds.map((id) => state.cards[id]!.shortLabel).join(' · ')}): ${players[activePlayerIndex]!.name} may stage a legal follow-up elemental action or Lock Major Chain (Triangulation checked first).`,
            payload: {
              stagedMajorIds: stagedIds,
              hasTriangulation: work.hasTriangulation,
              hasEclipsePair: work.hasEclipsePair,
              hasParallelOverflow: work.hasParallelOverflow
            }
          })
        );
        enterMajorChainLock(
          source,
          'return_to_phase',
          deferCtx?.returnPhase ?? state.phase,
          {
            prevEventId: deferCtx?.prevEventId,
            prevCenterId: deferCtx?.prevCenterId
          }
        );
        return true;
      }
      return false;
    }
    const res = evaluateCombos(mctx);
    syncFromMajorBoardCtx(mctx);
    if (applyNexusOpenedIfAny(mctx)) return true;
    return applyComboOutcomeIfAny(res, source);
  };

  const populateEventSlotFromDays = (
    source: string,
    resumeContext: MajorContentionResumeContext = 'populate_event'
  ): boolean => {
    if (
      !state.ruleset.features.barriersAndTrials ||
      boardEvent.length > 0 ||
      days.length === 0 ||
      state.ruleset.boardOccupancyLimits.event < 1
    ) {
      return false;
    }
    const mctx = makeMajorBoardCtx();
    const drawEv = drawNextMinorRoutingMajors(mctx, 'event', source, resumeContext);
    syncFromMajorBoardCtx(mctx);
    if (applyComboOutcomeIfAny(drawEv.outcome, source)) {
      return true;
    }
    if (applyNexusOpenedIfAny(mctx)) {
      return true;
    }
    if (drawEv.pendingChainLock) {
      enterMajorChainLock(source, resumeContext, phase);
      return true;
    }
    if (drawEv.pendingContention) {
      pendingMajorContention = drawEv.pendingContention;
      phase = 'AWAITING_MAJOR_CONTENTION';
      return true;
    }
    if (drawEv.minorCardId) {
      const nextEventId = drawEv.minorCardId;
      const nextEventCard = state.cards[nextEventId]!;
      boardEvent.push(nextEventId);
      eventRevealed = false;
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: 'system',
          type: 'CardMoved',
          affectedCardIds: [],
          source,
          reason: 'populate-event-concealed',
          visibility: 'public',
          summary: `Turn ${turn} Event card placed face-down in Left slot (${nextEventCard.backGroup} back).`,
          payload: { from: 'days', to: 'event', concealed: true }
        })
      );
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: 'system',
          type: 'CardMoved',
          affectedCardIds: [nextEventId],
          source,
          reason: 'populate-event-admin-detail',
          visibility: 'admin_only',
          summary: `[Admin] Turn ${turn} concealed Left Event is ${nextEventCard.label} (${eventCardToReality(nextEventCard)}, ${nextEventCard.vp} VP).`,
          payload: { from: 'days', to: 'event', cardId: nextEventId }
        })
      );
    }
    return false;
  };

  const populateParallelSlotFromDays = (
    source: string,
    resumeContext: MajorContentionResumeContext = 'populate_parallel'
  ): boolean => {
    if (
      state.ruleset.emptyChamberMode ||
      boardParallel.length > 0 ||
      days.length === 0 ||
      state.ruleset.boardOccupancyLimits.parallel < 1
    ) {
      return false;
    }
    const rightId = days.shift()!;
    const rightCard = state.cards[rightId]!;
    if (state.ruleset.features.majors && isMajorCard(rightCard)) {
      const mctx = makeMajorBoardCtx();
      const arrival = resolveMajorArrival(mctx, rightId, source, resumeContext);
      syncFromMajorBoardCtx(mctx);
      if (arrival.status === 'game_over') {
        return applyComboOutcomeIfAny(arrival.outcome, source);
      }
      if (applyNexusOpenedIfAny(mctx)) {
        return true;
      }
      if (arrival.status === 'awaiting_chain_lock') {
        enterMajorChainLock(source, resumeContext, phase);
        return true;
      }
      if (arrival.status === 'awaiting_choice' && arrival.pendingContention) {
        pendingMajorContention = arrival.pendingContention;
        phase = 'AWAITING_MAJOR_CONTENTION';
        return true;
      }
      return false;
    }
    boardParallel.push(rightId);
    newEvents.push(
      makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
        actor: 'system',
        type: 'CardMoved',
        affectedCardIds: [],
        source,
        reason: 'populate-parallel-concealed',
        visibility: 'public',
        summary: `Turn ${turn} Right chamber populated face-down (${rightCard.backGroup} back).`,
        payload: { from: 'days', to: 'parallel', concealed: true, backGroup: rightCard.backGroup }
      })
    );
    newEvents.push(
      makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
        actor: 'system',
        type: 'CardMoved',
        affectedCardIds: [rightId],
        source,
        reason: 'populate-parallel-admin-detail',
        visibility: 'admin_only',
        summary: `[Admin] Turn ${turn} concealed Right chamber card is ${rightCard.label}.`,
        payload: { from: 'days', to: 'parallel', cardId: rightId }
      })
    );
    return false;
  };

  const resolvePostEncounterPhase = (): GamePhase => {
    const currentActive = players[state.activePlayerIndex]!;
    if (currentActive.hand.length > state.ruleset.maxHandSize) {
      return 'AWAITING_HAND_DISCARD';
    }
    if (
      state.ruleset.features.elementalEffects &&
      state.ruleset.elementalTiming === 'after_encounter'
    ) {
      const hasAvailableBonus =
        getAvailableReaderBonusesForTurn(currentActive, turn, state.ruleset).length > 0;
      const canAct =
        !currentActive.effectUsedThisTurn ||
        (!state.ruleset.readerBonusConsumesTurnAction && hasAvailableBonus);
      if (canAct) {
        return 'AWAITING_ELEMENTAL_ACTION';
      }
    }
    return 'READY_TO_END_TURN';
  };

  const claimCenterAndEvolve = (sourceName: string): Card => {
    const claimedId = boardCenter.shift()!;
    const claimedCard = state.cards[claimedId]!;
    centerRevealed = true;
    centerAbandoned = false;
    abandonedByPlayerId = null;

    const updatedActive: PlayerState = {
      ...players[state.activePlayerIndex]!,
      hand: [...players[state.activePlayerIndex]!.hand, claimedId]
    };
    players[state.activePlayerIndex] = updatedActive;

    const evo = applyEvolutionWithEvents(updatedActive, state.cards, state.ruleset, {
      turn,
      round,
      phase,
      source: sourceName,
      nextSeq
    });
    players[state.activePlayerIndex] = evo.player;
    newEvents.push(...evo.events);

    return claimedCard;
  };

  const moveResolvedEventToVeil = (reason: string, summaryPrefix = 'Resolved Left Event'): void => {
    if (boardEvent.length === 0) return;
    const evId = boardEvent[0]!;
    // Classic Court (Major) standing in Left Event remains on the Board for Eclipse/Triangulation!
    if (isMajorCard(state.cards[evId])) return;
    boardEvent.shift();
    eventRevealed = false;
    veil.push(evId);
    newEvents.push(
      makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
        actor: 'system',
        type: 'CardMoved',
        affectedCardIds: [evId],
        source: 'event-cleanup',
        reason,
        visibility: 'public',
        summary: `${summaryPrefix} (${state.cards[evId]!.label}) moved to the Veil.`,
        payload: { from: 'event', to: 'veil' }
      })
    );
  };

  /**
   * Event-Card Reader Reward settlement (experimental ruleset policy):
   * Redirects the resolved Minor Event card (which would otherwise move to the Veil) to the Reader
   * when eligible: free Take when Reader holds < freeThreshold (0–2), or optional 1-for-1 Exchange
   * when holding >= freeThreshold (3–5) under `event_card_exchange`. Major Courts in Event are excluded.
   */
  const offerEventCardRewardOrDiscard = (
    rewardInfo: {
      readonly readerId: string;
      readonly trigger: 'good_claimed' | 'bad_discarded' | 'good_abandoned';
      readonly reason: string;
    } | null,
    fallbackVeilReason: string,
    fallbackVeilSummary = 'Resolved Left Event'
  ): boolean => {
    deferredReaderEventReward = null;
    if (
      !rewardInfo ||
      !isEventCardRewardPolicy(state.ruleset.readerBonusPolicy) ||
      boardEvent.length === 0
    ) {
      moveResolvedEventToVeil(fallbackVeilReason, fallbackVeilSummary);
      return false;
    }

    const evId = boardEvent[0]!;
    const evCard = state.cards[evId]!;
    // Major Courts anchored in Event are strictly excluded from ordinary Minor Event rewards!
    if (isMajorCard(evCard)) {
      return false;
    }

    const reader = players.find((p) => p.id === rewardInfo.readerId);
    if (!reader) {
      moveResolvedEventToVeil(fallbackVeilReason, fallbackVeilSummary);
      return false;
    }

    const freeThreshold = state.ruleset.readerEventFreeThreshold ?? 3;
    if (reader.hand.length < freeThreshold) {
      eventRevealed = true;
      pendingReaderEventReward = {
        readerId: reader.id,
        eventCardId: evId,
        trigger: rewardInfo.trigger,
        reason: rewardInfo.reason,
        mode: 'take',
        freeThreshold
      };
      phase = 'AWAITING_READER_EVENT_REWARD';
      return true;
    }

    if (state.ruleset.readerBonusPolicy === 'event_card_threshold_only') {
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: reader.id,
          type: 'ReaderEventRewardDeclined',
          affectedCardIds: [evId],
          source: 'event-reward-threshold',
          reason: 'reader_hand_at_or_above_threshold',
          visibility: 'public',
          summary: `${reader.name} already holds ${reader.hand.length} cards (threshold ${freeThreshold}); ${evCard.label} moves to the Veil.`,
          payload: { readerHandCount: reader.hand.length, freeThreshold }
        })
      );
      moveResolvedEventToVeil(fallbackVeilReason, fallbackVeilSummary);
      return false;
    }

    // Preferred refinement (`event_card_exchange`): Reader with >= threshold cards may exchange 1 hand card for Event!
    eventRevealed = true;
    pendingReaderEventReward = {
      readerId: reader.id,
      eventCardId: evId,
      trigger: rewardInfo.trigger,
      reason: rewardInfo.reason,
      mode: 'exchange',
      freeThreshold
    };
    phase = 'AWAITING_READER_EVENT_REWARD';
    return true;
  };

  const canOpenTargetSelection = (): boolean =>
    Boolean(state.ruleset.selectableReadingTarget) &&
    state.ruleset.features.readings &&
    !eventRevealed &&
    !centerRevealed &&
    !centerAbandoned &&
    boardEvent.length > 0 &&
    boardCenter.length > 0 &&
    !isMajorCard(state.cards[boardEvent[0]!]) &&
    !isMajorCard(state.cards[boardCenter[0]!]);

  const openReadingOrTargetSelection = (centerCardForReading: Card): void => {
    if (canOpenTargetSelection()) {
      currentReading = null;
      phase = 'AWAITING_TARGET_SELECTION';
      return;
    }
    currentReading = createReadingForTurn(
      players,
      activePlayerIndex,
      centerCardForReading,
      turn,
      round,
      state.ruleset
    );
    phase = 'AWAITING_READING';
  };

  const dealFreshConcealedCenterForReading = (
    sourceName: string,
    deferReadingForPreElemental = false
  ): boolean => {
    if (days.length === 0 || state.ruleset.boardOccupancyLimits.center < 1) {
      phase = 'READY_TO_END_TURN';
      return false;
    }
    const mctx = makeMajorBoardCtx();
    const drawCtr = drawNextMinorRoutingMajors(
      mctx,
      'center',
      sourceName,
      deferReadingForPreElemental ? 'populate_center_pre_elemental' : 'populate_center_reading',
      { deferReadingForPreElemental }
    );
    syncFromMajorBoardCtx(mctx);
    if (applyComboOutcomeIfAny(drawCtr.outcome, sourceName)) {
      return true;
    }
    if (applyNexusOpenedIfAny(mctx)) {
      return true;
    }
    if (drawCtr.pendingChainLock) {
      enterMajorChainLock(
        sourceName,
        deferReadingForPreElemental ? 'populate_center_pre_elemental' : 'populate_center_reading',
        phase,
        { deferReadingForPreElemental }
      );
      return true;
    }
    if (drawCtr.pendingContention) {
      pendingMajorContention = drawCtr.pendingContention;
      phase = 'AWAITING_MAJOR_CONTENTION';
      return true;
    }
    if (!drawCtr.minorCardId) {
      phase = 'READY_TO_END_TURN';
      return false;
    }
    const nextCenterId = drawCtr.minorCardId;
    const nextCenterCard = state.cards[nextCenterId]!;
    boardCenter.push(nextCenterId);
    centerRevealed = false;
    const reader = players[(activePlayerIndex + 1) % players.length]!;
    if (deferReadingForPreElemental) {
      currentReading = null;
      phase = 'AWAITING_ELEMENTAL_ACTION';
    } else {
      openReadingOrTargetSelection(nextCenterCard);
    }

    newEvents.push(
      makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
        actor: 'system',
        type: 'CardMoved',
        affectedCardIds: [],
        source: sourceName,
        reason: 'populate-center-concealed',
        visibility: 'public',
        summary: deferReadingForPreElemental
          ? `Turn ${turn} concealed card placed in Center (${nextCenterCard.backGroup} back). Optional Elemental Prep open before Reading.`
          : phase === 'AWAITING_TARGET_SELECTION'
            ? `Turn ${turn} concealed card placed in Center (${nextCenterCard.backGroup} back). Choose Left or Center for ${reader.name}'s reading.`
            : `Turn ${turn} concealed card placed in Center (${nextCenterCard.backGroup} back). Waiting for ${reader.name}'s reading.`,
        payload: { from: 'days', to: 'center', concealed: true, backGroup: nextCenterCard.backGroup }
      })
    );
    newEvents.push(
      makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
        actor: 'system',
        type: 'CardMoved',
        affectedCardIds: [nextCenterId],
        source: sourceName,
        reason: 'populate-center-admin-detail',
        visibility: 'admin_only',
        summary: `[Admin] Turn ${turn} concealed Center card is ${nextCenterCard.label}.`,
        payload: { from: 'days', to: 'center', cardId: nextCenterId }
      })
    );
    return false;
  };

  const enterReadingOrAbandonedPhase = (sourceName: string): void => {
    if (populateEventSlotFromDays(sourceName)) return;
    if (centerAbandoned && boardCenter.length > 0) {
      phase = 'AWAITING_ABANDONED_CHOICE';
      currentReading = null;
      return;
    }
    if (boardCenter.length > 0) {
      const existingCenterId = boardCenter[0]!;
      const existingCenterCard = state.cards[existingCenterId]!;
      if (state.ruleset.features.readings) {
        centerRevealed = false;
        openReadingOrTargetSelection(existingCenterCard);
      } else {
        centerRevealed = true;
        currentReading = null;
        phase = 'AWAITING_CENTER_DECISION';
      }
      return;
    }
    if (days.length > 0) {
      if (state.ruleset.features.readings) {
        dealFreshConcealedCenterForReading(sourceName, false);
      } else {
        const nextCenterId = days.shift()!;
        boardCenter.push(nextCenterId);
        centerRevealed = true;
        currentReading = null;
        phase = 'AWAITING_CENTER_DECISION';
      }
      return;
    }
    phase = 'READY_TO_END_TURN';
  };

  const makeElementalContext = (): ElementalMutableContext => ({
    cards: state.cards,
    ruleset: state.ruleset,
    turn,
    round,
    phase,
    activePlayerIndex: state.activePlayerIndex,
    players,
    days,
    veil,
    boardEvent,
    boardCenter,
    boardParallel,
    majorPending,
    eventRevealed,
    centerRevealed,
    centerAbandoned,
    abandonedByPlayerId,
    rngState,
    newEvents,
    nextSeq
  });

  const syncFromElementalContext = (ctx: ElementalMutableContext): void => {
    days = ctx.days;
    veil = ctx.veil;
    boardEvent = ctx.boardEvent;
    boardCenter = ctx.boardCenter;
    boardParallel = ctx.boardParallel;
    majorPending = ctx.majorPending;
    eventRevealed = ctx.eventRevealed;
    centerRevealed = ctx.centerRevealed;
    centerAbandoned = ctx.centerAbandoned;
    abandonedByPlayerId = ctx.abandonedByPlayerId;
    rngState = ctx.rngState;
  };

  /**
   * Immediate Slide/Refill on Claim/Clear:
   * Immediately fills any vacated Center/Event/Parallel space face-down on the active player's
   * turn so the Board never sits with empty holes — and any Court drawn during refill routes to
   * Parallel and CAN immediately trigger an Eclipse (or Rank 7-9 Contention) for the active player!
   */
  const refillVacatedBoardSlots = (source: string): boolean => {
    if (!state.ruleset.immediateBoardRefillOnClaim) return false;

    // 1. Vacated Left Event -> refill concealed Event from Days first (matches setup/turn-refill order; untouched if paused for Reader Event Reward)
    if (boardEvent.length === 0 && days.length > 0) {
      const mctx = makeMajorBoardCtx();
      const drawEv = drawNextMinorRoutingMajors(
        mctx,
        'event',
        `${source}-refill-event`,
        'post_encounter_refill'
      );
      syncFromMajorBoardCtx(mctx);
      if (applyComboOutcomeIfAny(drawEv.outcome, `${source}-refill-event`)) {
        return true;
      }
      if (applyNexusOpenedIfAny(mctx)) {
        return true;
      }
      if (drawEv.pendingChainLock) {
        enterMajorChainLock(`${source}-refill-event`, 'post_encounter_refill', phase);
        return true;
      }
      if (drawEv.pendingContention) {
        pendingMajorContention = drawEv.pendingContention;
        phase = 'AWAITING_MAJOR_CONTENTION';
        return true;
      }
      if (drawEv.minorCardId) {
        const nextEvId = drawEv.minorCardId;
        const nextEvCard = state.cards[nextEvId]!;
        boardEvent.push(nextEvId);
        eventRevealed = false;
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: 'system',
            type: 'CardMoved',
            affectedCardIds: [],
            source,
            reason: 'refill-event-after-clear',
            visibility: 'public',
            summary: `New Event card slid face-down into Left slot (${nextEvCard.backGroup} back).`,
            payload: { from: 'days', to: 'event', concealed: true, backGroup: nextEvCard.backGroup }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: 'system',
            type: 'CardMoved',
            affectedCardIds: [nextEvId],
            source,
            reason: 'refill-event-after-clear-admin',
            visibility: 'admin_only',
            summary: `[Admin] Refilled Left Event with concealed ${nextEvCard.label} (${eventCardToReality(nextEvCard)}, ${nextEvCard.vp} VP).`,
            payload: { from: 'days', to: 'event', cardId: nextEvId }
          })
        );
      }
    }

    // 2. Vacated Center -> slide concealed Minor from Parallel -> Center, OR draw concealed Minor from Days
    if (boardCenter.length === 0) {
      if (
        !state.ruleset.emptyChamberMode &&
        boardParallel.length > 0 &&
        !isMajorCard(state.cards[boardParallel[0]!])
      ) {
        const slidId = boardParallel.shift()!;
        const slidCard = state.cards[slidId]!;
        boardCenter.push(slidId);
        centerRevealed = false;
        centerAbandoned = false;
        abandonedByPlayerId = null;
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: 'system',
            type: 'CardMoved',
            affectedCardIds: [],
            source,
            reason: 'slide-parallel-to-center-after-take',
            visibility: 'public',
            summary: `Right chamber card slid face-down into Center (${slidCard.backGroup} back).`,
            payload: { from: 'parallel', to: 'center', concealed: true }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: 'system',
            type: 'CardMoved',
            affectedCardIds: [slidId],
            source,
            reason: 'slide-parallel-to-center-after-take-admin',
            visibility: 'admin_only',
            summary: `[Admin] Slid ${slidCard.label} from Right chamber into Center.`,
            payload: { from: 'parallel', to: 'center', cardId: slidId }
          })
        );
      } else if (days.length > 0) {
        const mctx = makeMajorBoardCtx();
        const drawCtr = drawNextMinorRoutingMajors(
          mctx,
          'center',
          `${source}-refill-center`,
          'post_encounter_refill'
        );
        syncFromMajorBoardCtx(mctx);
        if (applyComboOutcomeIfAny(drawCtr.outcome, `${source}-refill-center`)) {
          return true;
        }
        if (applyNexusOpenedIfAny(mctx)) {
          return true;
        }
        if (drawCtr.pendingChainLock) {
          enterMajorChainLock(`${source}-refill-center`, 'post_encounter_refill', phase);
          return true;
        }
        if (drawCtr.pendingContention) {
          pendingMajorContention = drawCtr.pendingContention;
          phase = 'AWAITING_MAJOR_CONTENTION';
          return true;
        }
        if (drawCtr.minorCardId) {
          const nextCtrId = drawCtr.minorCardId;
          const nextCtrCard = state.cards[nextCtrId]!;
          boardCenter.push(nextCtrId);
          centerRevealed = false;
          centerAbandoned = false;
          abandonedByPlayerId = null;
          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: 'system',
              type: 'CardMoved',
              affectedCardIds: [],
              source,
              reason: 'refill-center-after-take',
              visibility: 'public',
              summary: `New card slid face-down into Center from Deck of Days (${nextCtrCard.backGroup} back).`,
              payload: {
                from: 'days',
                to: 'center',
                concealed: true,
                backGroup: nextCtrCard.backGroup
              }
            })
          );
          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: 'system',
              type: 'CardMoved',
              affectedCardIds: [nextCtrId],
              source,
              reason: 'refill-center-after-take-admin',
              visibility: 'admin_only',
              summary: `[Admin] Refilled Center with concealed ${nextCtrCard.label}.`,
              payload: { from: 'days', to: 'center', cardId: nextCtrId }
            })
          );
        }
      }
    }

    // 3. Vacated Parallel (e.g. concealed Minor slid into Center) -> refill Parallel from Days
    if (
      !state.ruleset.emptyChamberMode &&
      boardParallel.length === 0 &&
      days.length > 0 &&
      state.ruleset.boardOccupancyLimits.parallel >= 1
    ) {
      const rightId = days.shift()!;
      const rightCard = state.cards[rightId]!;
      if (state.ruleset.features.majors && isMajorCard(rightCard)) {
        const mctx = makeMajorBoardCtx();
        const arrival = resolveMajorArrival(
          mctx,
          rightId,
          `${source}-refill-parallel`,
          'post_encounter_refill'
        );
        syncFromMajorBoardCtx(mctx);
        if (arrival.status === 'game_over') {
          return applyComboOutcomeIfAny(arrival.outcome, `${source}-refill-parallel`);
        }
        if (applyNexusOpenedIfAny(mctx)) {
          return true;
        }
        if (arrival.status === 'awaiting_chain_lock') {
          enterMajorChainLock(`${source}-refill-parallel`, 'post_encounter_refill', phase);
          return true;
        }
        if (arrival.status === 'awaiting_choice' && arrival.pendingContention) {
          pendingMajorContention = arrival.pendingContention;
          phase = 'AWAITING_MAJOR_CONTENTION';
          return true;
        }
      } else {
        boardParallel.push(rightId);
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: 'system',
            type: 'CardMoved',
            affectedCardIds: [],
            source,
            reason: 'refill-parallel-after-slide',
            visibility: 'public',
            summary: `Right chamber refilled face-down (${rightCard.backGroup} back).`,
            payload: { from: 'days', to: 'parallel', concealed: true, backGroup: rightCard.backGroup }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: 'system',
            type: 'CardMoved',
            affectedCardIds: [rightId],
            source,
            reason: 'refill-parallel-after-slide-admin',
            visibility: 'admin_only',
            summary: `[Admin] Refilled Right chamber with concealed ${rightCard.label}.`,
            payload: { from: 'days', to: 'parallel', cardId: rightId }
          })
        );
      }
    }

    return false;
  };

  /**
   * RD-16 Option B: Auto-claim zero-decision Treasures (Left Event 7-9) when enabled on the ruleset.
   * Keeps Barriers & Trials strictly manual so strategic abandonment is always preserved.
   */
  const tryAutoClaimTreasure = (source: string): boolean => {
    if (!state.ruleset.autoClaimTreasures || boardEvent.length === 0 || boardCenter.length === 0) {
      return false;
    }
    const evCard = state.cards[boardEvent[0]!]!;
    const ctrCard = state.cards[boardCenter[0]!]!;
    if (eventCardToReality(evCard) !== 'treasure') {
      return false;
    }

    const activeCourtAuraVP = getActiveCourtAuraVP({
      player: players[state.activePlayerIndex]!,
      board: { event: boardEvent, center: boardCenter, parallel: boardParallel },
      majorPending,
      cards: state.cards
    });
    const breakdown = evaluateReconciliation({
      player: players[state.activePlayerIndex]!,
      eventCard: evCard,
      centerCard: ctrCard,
      sacrificeCardIds: [],
      cards: state.cards,
      ruleset: state.ruleset,
      activeCourtAuraVP
    });

    newEvents.push(
      makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
        actor: activePlayer.id,
        type: 'TreasureClaimed',
        affectedCardIds: [ctrCard.id],
        source,
        reason: 'treasure-auto-claim',
        visibility: 'public',
        summary: `Treasure (${evCard.shortLabel})! ${activePlayer.name} automatically claimed ${ctrCard.label}.`,
        payload: { breakdown, autoClaimed: true }
      })
    );

    claimCenterAndEvolve(source);

    let eligibleEventReward: {
      readonly readerId: string;
      readonly trigger: 'good_claimed' | 'bad_discarded' | 'good_abandoned';
      readonly reason: string;
    } | null = deferredReaderEventReward;

    if (currentReading) {
      const resReward = finalizeReadingReward({
        reading: currentReading,
        resolution: 'claimed',
        sourceCard: ctrCard,
        activePlayerId: activePlayer.id,
        players,
        readingHistory,
        newEvents,
        turn,
        round,
        phase,
        ruleset: state.ruleset,
        nextSeq
      });
      if (resReward.granted && resReward.trigger) {
        eligibleEventReward = {
          readerId: resReward.readerId,
          trigger: resReward.trigger,
          reason: resReward.reason
        };
      }
      currentReading = null;
    }

    const pausedForReward = offerEventCardRewardOrDiscard(
      eligibleEventReward,
      'event-treasure-resolved'
    );
    if (!refillVacatedBoardSlots(source)) {
      if (!pausedForReward) {
        phase = resolvePostEncounterPhase();
      }
    }
    return true;
  };

  const reconcilePostTargetSelectionMutation = (sourceName: string): void => {
    if (populateEventSlotFromDays(sourceName)) return;
    if (boardCenter.length === 0) {
      if (days.length > 0) {
        if (dealFreshConcealedCenterForReading(sourceName, false)) return;
      }
      if (boardCenter.length === 0) {
        phase = resolvePostEncounterPhase();
        return;
      }
    }
    if (canOpenTargetSelection()) {
      currentReading = null;
      phase = 'AWAITING_TARGET_SELECTION';
      return;
    }
    openReadingOrTargetSelection(state.cards[boardCenter[0]!]!);
  };

  /**
   * RD-21 Reading-First Elemental Play & Strategic Reading Bypass:
   * - If the elemental action only touched Event/Parallel/Days/Veil (Center unchanged):
   *   refill any vacated Event/Parallel face-down and preserve the live Reading cleanly.
   * - If the elemental action removed or replaced Center (Reading Bypass):
   *   cancel the Reading (Reader reward withheld), refill Event/Center if removed, and
   *   immediately flip Center + Left Event into AWAITING_EVENT_RESOLUTION (no second
   *   Reading and no free Reject & Redraw).
   */
  const reconcilePostReadingDecisionMutation = (
    sourceName: string,
    prevCenterId: string | null
  ): void => {
    phase = 'AWAITING_READING_DECISION';

    const centerWasRemoved = boardCenter.length === 0;
    const centerWasChanged =
      centerWasRemoved || (prevCenterId !== null && boardCenter[0] !== prevCenterId);

    if (!centerWasChanged) {
      // Reading remains completely intact; refill any burned/cleared concealed Event
      if (populateEventSlotFromDays(sourceName, 'reading_decision_refill')) return;
      return;
    }

    // Center was removed or swapped -> PAID READING BYPASS!
    if (currentReading) {
      const origCard = prevCenterId ? state.cards[prevCenterId] : undefined;
      if (origCard) {
        finalizeReadingReward({
          reading: currentReading,
          resolution: 'abandoned',
          sourceCard: origCard,
          activePlayerId: activePlayer.id,
          players,
          readingHistory,
          newEvents,
          turn,
          round,
          phase,
          ruleset: state.ruleset,
          nextSeq,
          overrideWithheldReason: centerWasRemoved
            ? 'center_removed_by_elemental'
            : 'center_altered_by_elemental'
        });
      }
      currentReading = null;
    }

    if (populateEventSlotFromDays(sourceName, 'discard_replacement')) return;

    if (boardCenter.length === 0) {
      if (days.length > 0) {
        const mctx = makeMajorBoardCtx();
        const drawRep = drawNextMinorRoutingMajors(
          mctx,
          'center',
          `${sourceName}-bypass-center`,
          'discard_replacement'
        );
        syncFromMajorBoardCtx(mctx);
        if (applyComboOutcomeIfAny(drawRep.outcome, `${sourceName}-bypass-center`)) return;
        if (applyNexusOpenedIfAny(mctx)) return;
        if (drawRep.pendingChainLock) {
          enterMajorChainLock(`${sourceName}-bypass-center`, 'discard_replacement', phase);
          return;
        }
        if (drawRep.pendingContention) {
          pendingMajorContention = drawRep.pendingContention;
          phase = 'AWAITING_MAJOR_CONTENTION';
          return;
        }
        if (drawRep.minorCardId) {
          const repId = drawRep.minorCardId;
          const repCard = state.cards[repId]!;
          boardCenter.push(repId);
          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: activePlayer.id,
              type: 'CardMoved',
              affectedCardIds: [repId],
              source: sourceName,
              reason: 'replacement-after-reading-bypass',
              visibility: 'public',
              summary: `${activePlayer.name} bypassed the Reading — drew and flipped replacement Center card: ${repCard.label} (${repCard.vp} VP).`,
              payload: { from: 'days', to: 'center', replacement: true, readingBypass: true }
            })
          );
        }
      }
      if (boardCenter.length === 0) {
        phase = resolvePostEncounterPhase();
        return;
      }
    }

    // Immediately flip Center + Left Event (no second Reading, no free Reject & Redraw)
    centerRevealed = true;
    const ctrCard = state.cards[boardCenter[0]!]!;
    if (state.ruleset.features.barriersAndTrials && boardEvent.length > 0) {
      const eventId = boardEvent[0]!;
      const eventCard = state.cards[eventId]!;
      eventRevealed = true;
      const reality = eventCardToReality(eventCard);
      phase = 'AWAITING_EVENT_RESOLUTION';
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: 'system',
          type: 'EventRevealed',
          affectedCardIds: [eventId],
          source: sourceName,
          reason: `left-event-${reality}`,
          visibility: 'public',
          summary: `Reading bypassed (${ctrCard.shortLabel} flipped) — Left Event revealed: ${eventCard.label} (${eventCard.vp} VP) → ${reality.toUpperCase()}!`,
          payload: {
            eventCardId: eventId,
            eventVP: eventCard.vp,
            eventElement: eventCard.element ?? null,
            reality,
            readingBypass: true
          }
        })
      );
      tryAutoClaimTreasure(sourceName);
    } else {
      claimCenterAndEvolve(sourceName);
      phase = resolvePostEncounterPhase();
    }
  };

  /**
   * R1.1 Revealed-Board Elemental Intervention reconciliation:
   * - Guarantees replacing/removing a revealed Event ALWAYS produces another valid revealed Event
   *   (never silently turning a failed Trial into a free claim).
   * - Cleanly settles any pending Reading reward as withheld if the read Center card was removed or altered.
   * - If revealed Center is removed, clears any remaining Minor Event to Veil and advances to turn completion.
   */
  const reconcilePostRevealedBoardMutation = (
    sourceName: string,
    prevEventId: string | null,
    prevCenterId: string | null
  ): void => {
    const settleReadingAsAltered = (reason: 'center_removed_by_elemental' | 'center_altered_by_elemental'): void => {
      if (!currentReading) return;
      const origCard = prevCenterId ? state.cards[prevCenterId] : undefined;
      if (origCard) {
        finalizeReadingReward({
          reading: currentReading,
          resolution: 'abandoned',
          sourceCard: origCard,
          activePlayerId: activePlayer.id,
          players,
          readingHistory,
          newEvents,
          turn,
          round,
          phase,
          ruleset: state.ruleset,
          nextSeq,
          overrideWithheldReason: reason
        });
      }
      currentReading = null;
    };

    // Case 1: Revealed Center was removed -> end encounter cleanly (no free abandoned handout)
    if (boardCenter.length === 0) {
      settleReadingAsAltered('center_removed_by_elemental');
      const pausedForReward = offerEventCardRewardOrDiscard(
        deferredReaderEventReward,
        'event-cleared-after-center-removed',
        'Revealed Left Event cleared after Center was removed'
      );
      if (!pausedForReward) {
        phase = resolvePostEncounterPhase();
      }
      return;
    }

    // Case 2: Revealed Center card was swapped/replaced -> keep face-up and settle original reading
    centerRevealed = true;
    if (prevCenterId && boardCenter[0] !== prevCenterId) {
      settleReadingAsAltered('center_altered_by_elemental');
    }

    // Case 3: Revealed Event was removed -> immediately draw & flip a replacement Event from Days!
    if (boardEvent.length === 0) {
      if (days.length > 0) {
        const mctx = makeMajorBoardCtx();
        const drawEv = drawNextMinorRoutingMajors(
          mctx,
          'event',
          `${sourceName}-event-replacement`,
          'revealed_event_replacement'
        );
        syncFromMajorBoardCtx(mctx);
        if (applyComboOutcomeIfAny(drawEv.outcome, `${sourceName}-event-replacement`)) {
          return;
        }
        if (applyNexusOpenedIfAny(mctx)) {
          return;
        }
        if (drawEv.pendingChainLock) {
          enterMajorChainLock(`${sourceName}-event-replacement`, 'revealed_event_replacement', phase);
          return;
        }
        if (drawEv.pendingContention) {
          pendingMajorContention = drawEv.pendingContention;
          phase = 'AWAITING_MAJOR_CONTENTION';
          return;
        }
        if (drawEv.minorCardId) {
          const repId = drawEv.minorCardId;
          const repCard = state.cards[repId]!;
          boardEvent.push(repId);
          eventRevealed = true;
          const reality = eventCardToReality(repCard);
          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: 'system',
              type: 'CardMoved',
              affectedCardIds: [repId],
              source: sourceName,
              reason: 'replacement-event-after-elemental',
              visibility: 'public',
              summary: `Replacement Left Event drawn from Deck of Days: ${repCard.label} (${repCard.vp} VP).`,
              payload: { from: 'days', to: 'event', replacement: true }
            })
          );
          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: 'system',
              type: 'EventRevealed',
              affectedCardIds: [repId],
              source: sourceName,
              reason: `left-event-replaced-${reality}`,
              visibility: 'public',
              summary: `Replacement Left Event revealed: ${repCard.label} (${repCard.vp} VP) → ${reality.toUpperCase()}!`,
              payload: {
                eventCardId: repId,
                eventVP: repCard.vp,
                eventElement: repCard.element ?? null,
                reality
              }
            })
          );
          if (tryAutoClaimTreasure(sourceName)) {
            return;
          }
        } else if (boardEvent.length > 0) {
          const evId = boardEvent[0]!;
          const evCard = state.cards[evId]!;
          eventRevealed = true;
          const reality = eventCardToReality(evCard);
          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: 'system',
              type: 'EventRevealed',
              affectedCardIds: [evId],
              source: sourceName,
              reason: `left-event-replaced-${reality}`,
              visibility: 'public',
              summary: `Replacement Left Event revealed: ${evCard.label} (${evCard.vp} VP) → ${reality.toUpperCase()}!`,
              payload: {
                eventCardId: evId,
                eventVP: evCard.vp,
                eventElement: evCard.element ?? null,
                reality
              }
            })
          );
        }
      }
      phase = boardEvent.length > 0 ? 'AWAITING_EVENT_RESOLUTION' : resolvePostEncounterPhase();
      return;
    }

    // Case 4: Revealed Event was swapped/replaced in place -> keep face-up and emit EventRevealed!
    eventRevealed = true;
    if (prevEventId && boardEvent[0] !== prevEventId) {
      const newEvId = boardEvent[0]!;
      const newEvCard = state.cards[newEvId]!;
      const reality = eventCardToReality(newEvCard);
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: 'system',
          type: 'EventRevealed',
          affectedCardIds: [newEvId],
          source: sourceName,
          reason: `left-event-replaced-${reality}`,
          visibility: 'public',
          summary: `New Left Event revealed after elemental intervention: ${newEvCard.label} (${newEvCard.vp} VP) → ${reality.toUpperCase()}!`,
          payload: {
            eventCardId: newEvId,
            eventVP: newEvCard.vp,
            eventElement: newEvCard.element ?? null,
            reality
          }
        })
      );
    }

    phase = 'AWAITING_EVENT_RESOLUTION';
  };

  switch (command.type) {
    case 'ClaimAbandonedCard': {
      if (state.phase !== 'AWAITING_ABANDONED_CHOICE' || !centerAbandoned || boardCenter.length === 0) {
        return fail(state, command, {
          code: 'NO_ABANDONED_CARD',
          message: 'There is no abandoned Center card available to claim.'
        });
      }

      const claimedId = boardCenter[0]!;
      const claimedCard = state.cards[claimedId]!;
      const skipsPrepToo = state.ruleset.abandonedClaimPolicy === 'free_no_prep';
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'AbandonedCardClaimed',
          affectedCardIds: [claimedId],
          source: 'ClaimAbandonedCard',
          reason: skipsPrepToo
            ? 'free-treasure-skips-reading-and-prep'
            : 'free-treasure-instead-of-reading',
          visibility: 'public',
          summary: skipsPrepToo
            ? `${activePlayer.name} claimed abandoned ${claimedCard.label} as free Treasure (forfeiting this turn's Reading and Elemental Prep).`
            : `${activePlayer.name} claimed abandoned ${claimedCard.label} as free Treasure (forfeiting this turn's reading).`
        })
      );

      claimCenterAndEvolve('ClaimAbandonedCard');
      if (!refillVacatedBoardSlots('ClaimAbandonedCard')) {
        if (skipsPrepToo) {
          const currentActive = players[state.activePlayerIndex]!;
          phase =
            currentActive.hand.length > state.ruleset.maxHandSize
              ? 'AWAITING_HAND_DISCARD'
              : 'READY_TO_END_TURN';
        } else {
          phase = resolvePostEncounterPhase();
        }
      }
      break;
    }

    case 'DeclineAbandonedCard': {
      if (state.phase !== 'AWAITING_ABANDONED_CHOICE' || !centerAbandoned || boardCenter.length === 0) {
        return fail(state, command, {
          code: 'NO_ABANDONED_CARD',
          message: 'There is no abandoned Center card to decline.'
        });
      }

      const declinedId = boardCenter.shift()!;
      const declinedCard = state.cards[declinedId]!;
      centerAbandoned = false;
      abandonedByPlayerId = null;
      veil.push(declinedId);

      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'AbandonedCardDeclined',
          affectedCardIds: [declinedId],
          source: 'DeclineAbandonedCard',
          reason: state.ruleset.declinedAbandonedPolicy,
          visibility: 'public',
          summary: `${activePlayer.name} declined abandoned ${declinedCard.label} → moved to the Veil to take a normal turn.`,
          payload: { policy: state.ruleset.declinedAbandonedPolicy }
        })
      );

      if (state.ruleset.abandonedClaimPolicy === 'free_no_prep') {
        const preReadingRequested =
          state.ruleset.features.elementalEffects &&
          state.ruleset.elementalTiming === 'before_reading';
        const canPrepAfterDecline =
          preReadingRequested &&
          hasAnyLegalElementalAction({
            player: players[state.activePlayerIndex]!,
            cards: state.cards,
            turn,
            ruleset: state.ruleset,
            daysCount: days.length,
            veilCount: veil.length,
            boardOccupiedCount: boardEvent.length + boardParallel.length + 1
          });

        if (
          !state.ruleset.emptyChamberMode &&
          boardParallel.length > 0 &&
          !isMajorCard(state.cards[boardParallel[0]!])
        ) {
          const slidId = boardParallel.shift()!;
          const slidCard = state.cards[slidId]!;
          boardCenter.push(slidId);
          centerRevealed = !state.ruleset.features.readings;
          const reader = players[(activePlayerIndex + 1) % players.length]!;
          if (!state.ruleset.features.readings) {
            currentReading = null;
            phase = 'AWAITING_CENTER_DECISION';
          } else if (canPrepAfterDecline) {
            currentReading = null;
            phase = 'AWAITING_ELEMENTAL_ACTION';
          } else {
            openReadingOrTargetSelection(slidCard);
          }
          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: 'system',
              type: 'CardMoved',
              affectedCardIds: [],
              source: 'DeclineAbandonedCard',
              reason: 'slide-parallel-to-center',
              visibility: 'public',
              summary: canPrepAfterDecline
                ? `Turn ${turn}: Right chamber card slid into Center (${slidCard.backGroup} back). Optional Elemental Prep open before Reading.`
                : phase === 'AWAITING_TARGET_SELECTION'
                  ? `Turn ${turn}: Right chamber card slid into Center (${slidCard.backGroup} back). Choose Left or Center for ${reader.name}'s reading.`
                  : `Turn ${turn}: Right chamber card slid into Center (${slidCard.backGroup} back). Waiting for ${reader.name}'s reading.`,
              payload: { from: 'parallel', to: 'center', concealed: !centerRevealed }
            })
          );
          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: 'system',
              type: 'CardMoved',
              affectedCardIds: [slidId],
              source: 'DeclineAbandonedCard',
              reason: 'slide-parallel-to-center-admin',
              visibility: 'admin_only',
              summary: `[Admin] Turn ${turn} slid ${slidCard.label} from Right chamber to Center after decline.`,
              payload: { from: 'parallel', to: 'center', cardId: slidId }
            })
          );
          populateParallelSlotFromDays('DeclineAbandonedCard');
        } else if (state.ruleset.features.readings) {
          if (!dealFreshConcealedCenterForReading('DeclineAbandonedCard', canPrepAfterDecline)) {
            populateParallelSlotFromDays('DeclineAbandonedCard');
          }
        } else if (days.length > 0) {
          const nextId = days.shift()!;
          boardCenter.push(nextId);
          centerRevealed = true;
          phase = 'AWAITING_CENTER_DECISION';
        } else {
          phase = resolvePostEncounterPhase();
        }
      } else if (state.ruleset.features.readings) {
        dealFreshConcealedCenterForReading('DeclineAbandonedCard');
      } else if (days.length > 0) {
        const nextId = days.shift()!;
        boardCenter.push(nextId);
        centerRevealed = true;
        phase = 'AWAITING_CENTER_DECISION';
      } else {
        phase = resolvePostEncounterPhase();
      }
      break;
    }

    case 'ChooseReadingTarget': {
      if (state.phase !== 'AWAITING_TARGET_SELECTION') {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: `Cannot choose reading target during phase ${state.phase}.`
        });
      }
      if (command.slot !== 'event' && command.slot !== 'center') {
        return fail(state, command, {
          code: 'INVALID_TARGET_SELECTION',
          message: `Reading target must be "event" (Left) or "center" (Center), got "${String(command.slot)}".`
        });
      }
      if (!canOpenTargetSelection()) {
        return fail(state, command, {
          code: 'INVALID_TARGET_SELECTION',
          message: 'Both Left and Center must hold concealed Minor cards to choose a reading target.'
        });
      }

      const swapped = command.slot === 'event';
      if (swapped) {
        const origEventId = boardEvent[0]!;
        const origCenterId = boardCenter[0]!;
        boardEvent = [origCenterId];
        boardCenter = [origEventId];
      }

      const targetCenterId = boardCenter[0]!;
      const targetCenterCard = state.cards[targetCenterId]!;
      const modifierEventId = boardEvent[0]!;
      const modifierEventCard = state.cards[modifierEventId]!;
      const reader = players[(activePlayerIndex + 1) % players.length]!;

      currentReading = createReadingForTurn(
        players,
        activePlayerIndex,
        targetCenterCard,
        turn,
        round,
        state.ruleset
      );
      phase = 'AWAITING_READING';

      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'ReadingTargetSelected',
          affectedCardIds: [],
          source: 'ChooseReadingTarget',
          reason: swapped ? 'chose-left-swapped-to-center' : 'chose-center',
          visibility: 'public',
          summary: swapped
            ? `${activePlayer.name} pointed at Left — Left & Center swapped roles; ${reader.name} will read the chosen card in Center (other becomes Event).`
            : `${activePlayer.name} pointed at Center — ${reader.name} will read Center (Left remains Event).`,
          payload: {
            chosenSlot: command.slot,
            swapped,
            readerId: reader.id
          }
        })
      );
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'ReadingTargetSelected',
          affectedCardIds: [targetCenterId, modifierEventId],
          source: 'ChooseReadingTarget',
          reason: 'reading-target-admin-detail',
          visibility: 'admin_only',
          summary: `[Admin] ${activePlayer.name} chose ${command.slot.toUpperCase()} → Reading target (Center): ${targetCenterCard.label}; Event modifier (Left): ${modifierEventCard.label}.`,
          payload: {
            chosenSlot: command.slot,
            swapped,
            targetCenterId,
            modifierEventId
          }
        })
      );
      break;
    }

    case 'GiveReading': {
      const centerId = boardCenter[0];
      if (!centerId || !currentReading) {
        return fail(state, command, {
          code: 'NO_CENTER_CARD',
          message: 'There is no concealed Center card to read.'
        });
      }
      const centerCard = state.cards[centerId]!;
      const reader = players[actorIndex]!;
      const hints = computeReadingHints(activePlayer, centerCard, state.ruleset);
      const adviceTruthful =
        (command.advice === 'good' && currentReading.objectiveHelpful) ||
        (command.advice === 'bad' && !currentReading.objectiveHelpful);

      currentReading = {
        ...currentReading,
        advice: command.advice,
        hints,
        adviceTruthful
      };
      phase = 'AWAITING_READING_DECISION';

      const hintParts: string[] = [];
      if (hints?.color) hintParts.push(`Color: ${hints.color}`);
      if (hints?.tier) hintParts.push(`Tier: ${hints.tier}`);
      const hintSuffix = hintParts.length > 0 ? ` (Optional hints: ${hintParts.join(', ')})` : '';

      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: reader.id,
          type: 'ReadingGiven',
          affectedCardIds: [],
          source: 'GiveReading',
          reason: 'reader-advice',
          visibility: 'public',
          summary: `${reader.name} advised ${activePlayer.name}: "${command.advice.toUpperCase()}"${hintSuffix}.`,
          payload: { advice: command.advice, hints }
        })
      );
      break;
    }

    case 'PursueCenter': {
      if (state.phase !== 'AWAITING_READING_DECISION' || !currentReading || !currentReading.advice) {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: `Cannot pursue Center during phase ${state.phase}.`
        });
      }
      if (boardCenter.length === 0) {
        return fail(state, command, {
          code: 'NO_CENTER_CARD',
          message: 'There is no Center card to pursue.'
        });
      }

      const centerId = boardCenter[0]!;
      const centerCard = state.cards[centerId]!;
      const adviceFollowed = currentReading.advice === 'good';
      centerRevealed = true;

      currentReading = {
        ...currentReading,
        playerAction: 'pursue',
        adviceFollowed
      };

      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'CenterPursued',
          affectedCardIds: [centerId],
          source: 'PursueCenter',
          reason: adviceFollowed ? 'followed-good-advice' : 'pursued-despite-bad-advice',
          visibility: 'public',
          summary: `${activePlayer.name} chose to PURSUE Center → revealed ${centerCard.label} (advice was "${currentReading.advice?.toUpperCase()}", ${currentReading.adviceTruthful ? 'truthful' : 'deceptive'}).`,
          payload: {
            advice: currentReading.advice,
            playerAction: 'pursue',
            adviceFollowed,
            adviceTruthful: currentReading.adviceTruthful
          }
        })
      );

      if (state.ruleset.features.barriersAndTrials && boardEvent.length > 0) {
        const eventId = boardEvent[0]!;
        const eventCard = state.cards[eventId]!;
        eventRevealed = true;
        const reality = eventCardToReality(eventCard);
        phase = 'AWAITING_EVENT_RESOLUTION';

        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: 'system',
            type: 'EventRevealed',
            affectedCardIds: [eventId],
            source: 'PursueCenter',
            reason: `left-event-${reality}`,
            visibility: 'public',
            summary: `Left Event revealed: ${eventCard.label} (${eventCard.vp} VP) → ${reality.toUpperCase()}!`,
            payload: {
              eventCardId: eventId,
              eventVP: eventCard.vp,
              eventElement: eventCard.element ?? null,
              reality
            }
          })
        );
        tryAutoClaimTreasure('PursueCenter');
      } else {
        claimCenterAndEvolve('PursueCenter');
        finalizeReadingReward({
          reading: currentReading,
          resolution: 'claimed',
          sourceCard: centerCard,
          activePlayerId: activePlayer.id,
          players,
          readingHistory,
          newEvents,
          turn,
          round,
          phase,
          ruleset: state.ruleset,
          nextSeq
        });
        currentReading = null;
        phase = resolvePostEncounterPhase();
      }
      break;
    }

    case 'DiscardCenter': {
      if (state.phase !== 'AWAITING_READING_DECISION' || !currentReading || !currentReading.advice) {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: `Cannot discard Center during phase ${state.phase}.`
        });
      }
      if (boardCenter.length === 0) {
        return fail(state, command, {
          code: 'NO_CENTER_CARD',
          message: 'There is no Center card to discard.'
        });
      }

      const discardedId = boardCenter.shift()!;
      const discardedCard = state.cards[discardedId]!;
      const adviceFollowed = currentReading.advice === 'bad';
      centerRevealed = true;
      discardedCenterThisTurn = !state.ruleset.replaceCenterOnDiscard;
      veil.push(discardedId);

      const updatedReading: ReadingRecord = {
        ...currentReading,
        playerAction: 'discard',
        adviceFollowed
      };

      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'CenterDiscarded',
          affectedCardIds: [discardedId],
          source: 'DiscardCenter',
          reason: adviceFollowed ? 'followed-bad-advice' : 'discarded-despite-good-advice',
          visibility: 'public',
          summary: `${activePlayer.name} rejected Center → ${discardedCard.label} revealed in the Veil (advice was "${updatedReading.advice?.toUpperCase()}", ${updatedReading.adviceTruthful ? 'truthful' : 'deceptive'}).`,
          payload: {
            advice: updatedReading.advice,
            playerAction: 'discard',
            adviceFollowed,
            adviceTruthful: updatedReading.adviceTruthful
          }
        })
      );

      const discardRewardRes = finalizeReadingReward({
        reading: updatedReading,
        resolution: 'discarded',
        sourceCard: discardedCard,
        activePlayerId: activePlayer.id,
        players,
        readingHistory,
        newEvents,
        turn,
        round,
        phase,
        ruleset: state.ruleset,
        nextSeq
      });
      if (
        isEventCardRewardPolicy(state.ruleset.readerBonusPolicy) &&
        discardRewardRes.granted &&
        discardRewardRes.trigger &&
        updatedReading.advice
      ) {
        deferredReaderEventReward = {
          readerId: discardRewardRes.readerId,
          recipientId: activePlayer.id,
          advice: updatedReading.advice,
          trigger: discardRewardRes.trigger,
          reason: discardRewardRes.reason
        };
      }
      currentReading = null;

      // Stage R1 (RD-04 AGREED): Rejecting the read Center card draws & flips a fresh replacement card
      // AND flips Left Event to determine Treasure / Barrier / Trial so the player never loses their turn!
      if (state.ruleset.replaceCenterOnDiscard) {
        let replacementId: string | null = null;
        if (days.length > 0) {
          const mctx = makeMajorBoardCtx();
          const drawRep = drawNextMinorRoutingMajors(
            mctx,
            'center',
            'DiscardCenter-replacement',
            'discard_replacement'
          );
          syncFromMajorBoardCtx(mctx);
          if (applyComboOutcomeIfAny(drawRep.outcome, 'DiscardCenter-replacement')) {
            break;
          }
          if (applyNexusOpenedIfAny(mctx)) {
            break;
          }
          if (drawRep.pendingChainLock) {
            enterMajorChainLock('DiscardCenter-replacement', 'discard_replacement', phase);
            break;
          }
          if (drawRep.pendingContention) {
            pendingMajorContention = drawRep.pendingContention;
            phase = 'AWAITING_MAJOR_CONTENTION';
            break;
          }
          replacementId = drawRep.minorCardId;
        }

        if (replacementId) {
          const replacementCard = state.cards[replacementId]!;
          boardCenter.push(replacementId);
          centerRevealed = true;

          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: activePlayer.id,
              type: 'CardMoved',
              affectedCardIds: [replacementId],
              source: 'DiscardCenter',
              reason: 'replacement-after-reject',
              visibility: 'public',
              summary: `${activePlayer.name} drew and flipped replacement Center card: ${replacementCard.label} (${replacementCard.vp} VP).`,
              payload: { from: 'days', to: 'center', replacement: true }
            })
          );

          if (state.ruleset.features.barriersAndTrials && boardEvent.length > 0) {
            const eventId = boardEvent[0]!;
            const eventCard = state.cards[eventId]!;
            eventRevealed = true;
            const reality = eventCardToReality(eventCard);
            phase = 'AWAITING_EVENT_RESOLUTION';

            newEvents.push(
              makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
                actor: 'system',
                type: 'EventRevealed',
                affectedCardIds: [eventId],
                source: 'DiscardCenter',
                reason: `left-event-${reality}`,
                visibility: 'public',
                summary: `Left Event revealed for replacement card: ${eventCard.label} (${eventCard.vp} VP) → ${reality.toUpperCase()}!`,
                payload: {
                  eventCardId: eventId,
                  eventVP: eventCard.vp,
                  eventElement: eventCard.element ?? null,
                  reality
                }
              })
            );
            tryAutoClaimTreasure('DiscardCenter');
          } else {
            claimCenterAndEvolve('DiscardCenter-replacement');
            phase = resolvePostEncounterPhase();
          }
        } else {
          phase = resolvePostEncounterPhase();
        }
      } else {
        phase = resolvePostEncounterPhase();
      }
      break;
    }

    case 'ResolveEvent': {
      if (state.phase !== 'AWAITING_EVENT_RESOLUTION') {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: `Cannot resolve event during phase ${state.phase}.`
        });
      }
      if (boardCenter.length === 0 || boardEvent.length === 0) {
        return fail(state, command, {
          code: 'NO_CENTER_CARD',
          message: 'Both Center and Event cards are required to resolve an event.'
        });
      }

      const seenSac = new Set<string>();
      for (const sacId of command.sacrificeCardIds) {
        if (seenSac.has(sacId)) {
          return fail(state, command, {
            code: 'DUPLICATE_SACRIFICE',
            message: `Duplicate sacrifice card "${sacId}".`
          });
        }
        seenSac.add(sacId);
        if (!activePlayer.hand.includes(sacId)) {
          return fail(state, command, {
            code: 'CARD_NOT_IN_HAND',
            message: `Sacrifice card "${sacId}" is not in ${activePlayer.id}'s hand.`
          });
        }
      }

      const eventCard = state.cards[boardEvent[0]!]!;
      const centerCard = state.cards[boardCenter[0]!]!;
      const activeCourtAuraVP = getActiveCourtAuraVP({
        player: activePlayer,
        board: { event: boardEvent, center: boardCenter, parallel: boardParallel },
        majorPending,
        cards: state.cards
      });
      const breakdown = evaluateReconciliation({
        player: activePlayer,
        eventCard,
        centerCard,
        sacrificeCardIds: command.sacrificeCardIds,
        cards: state.cards,
        ruleset: state.ruleset,
        activeCourtAuraVP
      });

      if (!breakdown.passes) {
        if (
          (breakdown.reality === 'treasure' || breakdown.reality === 'major_resonance') &&
          command.sacrificeCardIds.length > 0
        ) {
          return fail(state, command, {
            code: 'UNEXPECTED_SACRIFICE',
            message: breakdown.failureReason ?? 'No sacrifice required.',
            details: { breakdown }
          });
        }
        if (
          breakdown.reality === 'trial' &&
          state.ruleset.trialRequireAdvantage &&
          !breakdown.hasElementalAdvantage
        ) {
          return fail(state, command, {
            code: 'ELEMENTAL_ADVANTAGE_REQUIRED',
            message: breakdown.failureReason ?? 'Trial requires elemental advantage.',
            details: { breakdown }
          });
        }
        return fail(state, command, {
          code: 'INSUFFICIENT_VP',
          message: breakdown.failureReason ?? 'Insufficient effective VP to reconcile obstacle.',
          details: { breakdown }
        });
      }

      if (command.sacrificeCardIds.length > 0) {
        const sacSet = new Set(command.sacrificeCardIds);
        players[state.activePlayerIndex] = {
          ...players[state.activePlayerIndex]!,
          hand: players[state.activePlayerIndex]!.hand.filter((id) => !sacSet.has(id))
        };
        for (const sacId of command.sacrificeCardIds) {
          veil.push(sacId);
        }
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'CardMoved',
            affectedCardIds: command.sacrificeCardIds,
            source: 'ResolveEvent',
            reason: 'reconciliation-sacrifice',
            visibility: 'public',
            summary: `${activePlayer.name} sacrificed ${command.sacrificeCardIds.map((id) => state.cards[id]!.label).join(', ')} to the Veil.`,
            payload: { from: 'hand', to: state.ruleset.sacrificeDestination }
          })
        );
      }

      if (breakdown.reality === 'treasure' || breakdown.reality === 'major_resonance') {
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'TreasureClaimed',
            affectedCardIds: [centerCard.id],
            source: 'ResolveEvent',
            reason:
              breakdown.reality === 'major_resonance'
                ? 'major-resonance-claim'
                : 'treasure-free-claim',
            visibility: 'public',
            summary:
              breakdown.reality === 'major_resonance'
                ? `${activePlayer.name} claimed ${centerCard.label} under Major Resonance (${eventCard.label} anchored in Event).`
                : `${activePlayer.name} claimed ${centerCard.label} as a Treasure (Event ${eventCard.label}, 3 VP).`,
            payload: { breakdown }
          })
        );
      } else if (breakdown.reality === 'barrier') {
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'BarrierReconciled',
            affectedCardIds: [centerCard.id, eventCard.id, ...command.sacrificeCardIds],
            source: 'ResolveEvent',
            reason: 'barrier-reconciled',
            visibility: 'public',
            summary: `${activePlayer.name} reconciled ${eventCard.label} Barrier (${eventCard.vp} VP) with ${breakdown.effectiveVP} effective VP (lineage ${breakdown.lineageVP} + sacrifice ${breakdown.sacrificedVP}${breakdown.wasCapped ? `, capped at ${breakdown.capLimit}` : ''}) and claimed ${centerCard.label}.`,
            payload: { breakdown }
          })
        );
      } else {
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'TrialPassed',
            affectedCardIds: [centerCard.id, eventCard.id, ...command.sacrificeCardIds],
            source: 'ResolveEvent',
            reason: 'trial-passed',
            visibility: 'public',
            summary: `${activePlayer.name} passed ${eventCard.label} Trial (> ${eventCard.vp} VP) with ${breakdown.effectiveVP} effective VP (lineage ${breakdown.lineageVP} + sacrifice ${breakdown.sacrificedVP} + advantage ${breakdown.advantageModifierVP}${breakdown.wasCapped ? `, capped at ${breakdown.capLimit}` : ''}) and claimed ${centerCard.label}.`,
            payload: { breakdown }
          })
        );
      }

      claimCenterAndEvolve('ResolveEvent');

      let eligibleEventReward: {
        readonly readerId: string;
        readonly trigger: 'good_claimed' | 'bad_discarded' | 'good_abandoned';
        readonly reason: string;
      } | null = deferredReaderEventReward;

      if (currentReading) {
        const resReward = finalizeReadingReward({
          reading: currentReading,
          resolution: 'claimed',
          sourceCard: centerCard,
          activePlayerId: activePlayer.id,
          players,
          readingHistory,
          newEvents,
          turn,
          round,
          phase,
          ruleset: state.ruleset,
          nextSeq
        });
        if (resReward.granted && resReward.trigger) {
          eligibleEventReward = {
            readerId: resReward.readerId,
            trigger: resReward.trigger,
            reason: resReward.reason
          };
        }
        currentReading = null;
      }

      const pausedForReward = offerEventCardRewardOrDiscard(
        eligibleEventReward,
        `event-${breakdown.reality}-resolved`
      );
      if (!refillVacatedBoardSlots('ResolveEvent')) {
        if (!pausedForReward) {
          phase = resolvePostEncounterPhase();
        }
      }
      break;
    }

    case 'AbandonCenter': {
      if (state.phase !== 'AWAITING_EVENT_RESOLUTION') {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: `Can only abandon a Barrier or Trial during AWAITING_EVENT_RESOLUTION (current: ${state.phase}).`
        });
      }
      if (boardCenter.length === 0 || boardEvent.length === 0) {
        return fail(state, command, {
          code: 'NO_CENTER_CARD',
          message: 'No active Center/Event pair to abandon.'
        });
      }

      const eventCard = state.cards[boardEvent[0]!]!;
      const centerCard = state.cards[boardCenter[0]!]!;
      const reality = eventCardToReality(eventCard);
      if (reality === 'treasure' || reality === 'major_resonance') {
        return fail(state, command, {
          code: 'CANNOT_ABANDON_TREASURE',
          message:
            reality === 'major_resonance'
              ? 'Major Resonance has no Minor obstacle; claim Center cleanly instead of abandoning.'
              : 'Treasure has no obstacle; claim it freely instead of abandoning.'
        });
      }

      centerAbandoned = true;
      centerRevealed = true;
      abandonedByPlayerId = activePlayer.id;

      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'CenterAbandoned',
          affectedCardIds: [centerCard.id, eventCard.id],
          source: 'AbandonCenter',
          reason: `abandoned-${reality}`,
          visibility: 'public',
          summary: `${activePlayer.name} abandoned ${centerCard.label} rather than reconciling ${eventCard.label} (${reality.toUpperCase()}). It stays face-up for the next player to claim freely.`,
          payload: { reality, eventCardId: eventCard.id, centerCardId: centerCard.id }
        })
      );

      let eligibleAbandonReward: {
        readonly readerId: string;
        readonly trigger: 'good_claimed' | 'bad_discarded' | 'good_abandoned';
        readonly reason: string;
      } | null = deferredReaderEventReward;

      if (currentReading) {
        const abReward = finalizeReadingReward({
          reading: currentReading,
          resolution: 'abandoned',
          sourceCard: centerCard,
          activePlayerId: activePlayer.id,
          players,
          readingHistory,
          newEvents,
          turn,
          round,
          phase,
          ruleset: state.ruleset,
          nextSeq
        });
        if (abReward.granted && abReward.trigger) {
          eligibleAbandonReward = {
            readerId: abReward.readerId,
            trigger: abReward.trigger,
            reason: abReward.reason
          };
        }
        currentReading = null;
      }

      const pausedForAbandonReward = offerEventCardRewardOrDiscard(
        eligibleAbandonReward,
        `event-${reality}-abandoned`
      );
      if (!refillVacatedBoardSlots('AbandonCenter')) {
        if (!pausedForAbandonReward) {
          phase = resolvePostEncounterPhase();
        }
      }
      break;
    }

    case 'ResolveReaderEventReward': {
      if (state.phase !== 'AWAITING_READER_EVENT_REWARD' || !pendingReaderEventReward) {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: 'There is no pending Reader Event-card reward to resolve.'
        });
      }
      const reward = pendingReaderEventReward;
      const evId = boardEvent[0];
      if (!evId || evId !== reward.eventCardId) {
        return fail(state, command, {
          code: 'INVALID_CARD',
          message: 'Resolved Event card is no longer present on the Board.'
        });
      }
      const evCard = state.cards[evId]!;
      const readerIdx = players.findIndex((p) => p.id === reward.readerId);
      const reader = readerIdx >= 0 ? players[readerIdx]! : null;
      if (!reader) {
        return fail(state, command, {
          code: 'INVALID_PLAYER',
          message: `Reader "${reward.readerId}" not found.`
        });
      }

      if (command.action === 'decline') {
        boardEvent.shift();
        eventRevealed = false;
        veil.push(evId);
        pendingReaderEventReward = null;
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: reader.id,
            type: 'ReaderEventRewardDeclined',
            affectedCardIds: [evId],
            source: 'ResolveReaderEventReward',
            reason: 'reader-declined-event-reward',
            visibility: 'public',
            summary: `${reader.name} declined Event reward ${evCard.label} → moved to the Veil.`,
            payload: { eventCardId: evId, mode: reward.mode }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: 'system',
            type: 'CardMoved',
            affectedCardIds: [evId],
            source: 'ResolveReaderEventReward',
            reason: 'event-reward-declined-to-veil',
            visibility: 'public',
            summary: `Resolved Left Event (${evCard.label}) moved to the Veil.`,
            payload: { from: 'event', to: 'veil' }
          })
        );
      } else if (command.action === 'take') {
        if (reward.mode !== 'take') {
          return fail(state, command, {
            code: 'INVALID_TARGET_SELECTION',
            message: `${reader.name} holds ${reader.hand.length} cards (threshold ${reward.freeThreshold}); must exchange 1 hand card or decline.`
          });
        }
        boardEvent.shift();
        eventRevealed = false;
        pendingReaderEventReward = null;
        const updatedReader: PlayerState = {
          ...reader,
          hand: [...reader.hand, evId]
        };
        players[readerIdx] = updatedReader;
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: reader.id,
            type: 'ReaderEventRewardClaimed',
            affectedCardIds: [evId],
            source: 'ResolveReaderEventReward',
            reason: 'reader-took-event-card',
            visibility: 'public',
            summary: `${reader.name} (Reader) claimed Left Event ${evCard.label} into hand (hand < ${reward.freeThreshold}).`,
            payload: { eventCardId: evId, action: 'take' }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: reader.id,
            type: 'CardMoved',
            affectedCardIds: [evId],
            source: 'ResolveReaderEventReward',
            reason: 'reader-event-reward-take',
            visibility: 'public',
            summary: `${evCard.label} moved from Left Event to ${reader.name}'s hand.`,
            payload: { from: 'event', to: 'hand', playerId: reader.id }
          })
        );
        const evo = applyEvolutionWithEvents(updatedReader, state.cards, state.ruleset, {
          turn,
          round,
          phase,
          source: 'ResolveReaderEventReward',
          nextSeq
        });
        players[readerIdx] = evo.player;
        newEvents.push(...evo.events);
      } else if (command.action === 'exchange') {
        if (reward.mode !== 'exchange') {
          return fail(state, command, {
            code: 'INVALID_TARGET_SELECTION',
            message: `${reader.name} holds fewer than ${reward.freeThreshold} cards and may take the Event card freely without exchanging.`
          });
        }
        if (!command.exchangeCardId || !reader.hand.includes(command.exchangeCardId)) {
          return fail(state, command, {
            code: 'CARD_NOT_IN_HAND',
            message: 'Select a valid card from your hand to exchange for the Event card.'
          });
        }
        const givenId = command.exchangeCardId;
        const givenCard = state.cards[givenId]!;
        boardEvent.shift();
        eventRevealed = false;
        pendingReaderEventReward = null;
        veil.push(givenId);
        const updatedReader: PlayerState = {
          ...reader,
          hand: [...reader.hand.filter((id) => id !== givenId), evId]
        };
        players[readerIdx] = updatedReader;
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: reader.id,
            type: 'ReaderEventRewardClaimed',
            affectedCardIds: [evId, givenId],
            source: 'ResolveReaderEventReward',
            reason: 'reader-exchanged-hand-for-event',
            visibility: 'public',
            summary: `${reader.name} (Reader) exchanged ${givenCard.label} → Veil to claim Left Event ${evCard.label}!`,
            payload: { eventCardId: evId, exchangeCardId: givenId, action: 'exchange' }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: reader.id,
            type: 'CardMoved',
            affectedCardIds: [givenId],
            source: 'ResolveReaderEventReward',
            reason: 'reader-event-exchange-to-veil',
            visibility: 'public',
            summary: `${reader.name} sent ${givenCard.label} to the Veil in exchange for ${evCard.label}.`,
            payload: { from: 'hand', to: 'veil', playerId: reader.id }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: reader.id,
            type: 'CardMoved',
            affectedCardIds: [evId],
            source: 'ResolveReaderEventReward',
            reason: 'reader-event-reward-exchange',
            visibility: 'public',
            summary: `${evCard.label} moved from Left Event to ${reader.name}'s hand.`,
            payload: { from: 'event', to: 'hand', playerId: reader.id }
          })
        );
        const evo = applyEvolutionWithEvents(updatedReader, state.cards, state.ruleset, {
          turn,
          round,
          phase,
          source: 'ResolveReaderEventReward',
          nextSeq
        });
        players[readerIdx] = evo.player;
        newEvents.push(...evo.events);
      } else {
        return fail(state, command, {
          code: 'INVALID_TARGET_SELECTION',
          message: `Unsupported Reader Event reward action "${String(command.action)}".`
        });
      }

      if (!refillVacatedBoardSlots('ResolveReaderEventReward')) {
        phase = resolvePostEncounterPhase();
      }
      break;
    }

    case 'ClaimCenterCard': {
      if (state.phase !== 'AWAITING_CENTER_DECISION') {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: `Cannot claim Center directly during phase ${state.phase}.`
        });
      }
      if (boardCenter.length === 0) {
        return fail(state, command, {
          code: 'NO_CENTER_CARD',
          message: 'There is no card in the Center slot to claim.'
        });
      }
      const claimedCard = state.cards[boardCenter[0]!]!;
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'CenterClaimed',
          affectedCardIds: [claimedCard.id],
          source: 'ClaimCenterCard',
          reason: 'acquire-center',
          visibility: 'public',
          summary: `${activePlayer.name} claimed ${claimedCard.label} from Center.`
        })
      );
      claimCenterAndEvolve('ClaimCenterCard');
      phase = resolvePostEncounterPhase();
      break;
    }

    case 'DiscardCenterCard': {
      if (state.phase !== 'AWAITING_CENTER_DECISION') {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: `Cannot discard Center directly during phase ${state.phase}.`
        });
      }
      if (boardCenter.length === 0) {
        return fail(state, command, {
          code: 'NO_CENTER_CARD',
          message: 'There is no card in the Center slot to discard.'
        });
      }
      const discardedId = boardCenter.shift()!;
      const discardedCard = state.cards[discardedId]!;
      veil.push(discardedId);
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'CenterDiscarded',
          affectedCardIds: [discardedId],
          source: 'DiscardCenterCard',
          reason: 'pass-center-to-veil',
          visibility: 'public',
          summary: `${activePlayer.name} sent ${discardedCard.label} from Center to the Veil.`
        })
      );
      phase = resolvePostEncounterPhase();
      break;
    }

    case 'DiscardHandCard': {
      if (state.phase !== 'AWAITING_HAND_DISCARD') {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: `Hand discard is only required during AWAITING_HAND_DISCARD (current: ${state.phase}).`
        });
      }
      if (!activePlayer.hand.includes(command.cardId)) {
        return fail(state, command, {
          code: 'CARD_NOT_IN_HAND',
          message: `Card "${command.cardId}" is not in ${activePlayer.id}'s hand.`
        });
      }

      const card = state.cards[command.cardId]!;
      const nextHand = activePlayer.hand.filter((id) => id !== command.cardId);
      players[state.activePlayerIndex] = { ...activePlayer, hand: nextHand };
      veil.push(command.cardId);

      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'HandCardDiscarded',
          affectedCardIds: [command.cardId],
          source: 'DiscardHandCard',
          reason: 'hand-limit-enforced',
          visibility: 'public',
          summary: `${activePlayer.name} discarded ${card.label} to the Veil to meet hand limit (${state.ruleset.maxHandSize}).`
        })
      );

      if (nextHand.length > state.ruleset.maxHandSize) {
        phase = 'AWAITING_HAND_DISCARD';
      } else if (
        boardCenter.length > 0 &&
        !centerRevealed &&
        state.ruleset.features.readings
      ) {
        const preReadingRequested =
          state.ruleset.features.elementalEffects &&
          state.ruleset.elementalTiming === 'before_reading';
        const canPrep =
          preReadingRequested &&
          hasAnyLegalElementalAction({
            player: players[state.activePlayerIndex]!,
            cards: state.cards,
            turn,
            ruleset: state.ruleset,
            daysCount: days.length,
            veilCount: veil.length,
            boardOccupiedCount: boardEvent.length + boardCenter.length + boardParallel.length
          });
        if (canPrep) {
          currentReading = null;
          phase = 'AWAITING_ELEMENTAL_ACTION';
        } else {
          openReadingOrTargetSelection(state.cards[boardCenter[0]!]!);
        }
      } else {
        phase = resolvePostEncounterPhase();
      }
      break;
    }

    case 'AdvanceToReading': {
      if (
        state.phase !== 'AWAITING_ELEMENTAL_ACTION' ||
        state.ruleset.elementalTiming !== 'before_reading'
      ) {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: `AdvanceToReading is only valid during pre-reading AWAITING_ELEMENTAL_ACTION (current: ${state.phase}).`
        });
      }
      enterReadingOrAbandonedPhase('AdvanceToReading');
      break;
    }

    case 'UseElementalEffect': {
      const prevEventId = boardEvent[0] ?? null;
      const prevCenterId = boardCenter[0] ?? null;
      const ctx = makeElementalContext();
      const res = validateAndExecuteElementalEffect(ctx, command);
      if (!res.ok) {
        return fail(state, command, res.error);
      }
      syncFromElementalContext(ctx);
      if (
        !runComboCheck('UseElementalEffect', {
          returnPhase: state.phase,
          prevEventId,
          prevCenterId
        })
      ) {
        // Invariant guard if Death/Rebirth resurfaced a Major onto an already-full Parallel without forming an Eclipse
        while (boardParallel.length > state.ruleset.boardOccupancyLimits.parallel) {
          const overflowId = boardParallel.pop()!;
          majorPending = majorPending.filter((m) => m.cardId !== overflowId);
          veil.push(overflowId);
        }
        if (state.phase === 'AWAITING_EVENT_RESOLUTION') {
          reconcilePostRevealedBoardMutation('UseElementalEffect', prevEventId, prevCenterId);
        } else if (state.phase === 'AWAITING_TARGET_SELECTION') {
          reconcilePostTargetSelectionMutation('UseElementalEffect');
        } else if (state.phase === 'AWAITING_READING_DECISION') {
          reconcilePostReadingDecisionMutation('UseElementalEffect', prevCenterId);
        } else if (state.phase === 'AWAITING_MAJOR_CHAIN_LOCK') {
          phase = 'AWAITING_MAJOR_CHAIN_LOCK';
        } else if (state.ruleset.elementalTiming === 'before_reading') {
          const currentActive = players[state.activePlayerIndex]!;
          const canContinuePrep = hasAnyLegalElementalAction({
            player: currentActive,
            cards: state.cards,
            turn,
            ruleset: state.ruleset,
            daysCount: days.length,
            veilCount: veil.length,
            boardOccupiedCount: boardEvent.length + boardCenter.length + boardParallel.length
          });
          if (!canContinuePrep) {
            enterReadingOrAbandonedPhase('UseElementalEffect');
          }
        } else {
          phase = resolvePostEncounterPhase();
        }
      }
      break;
    }

    case 'UseReaderBonus': {
      const prevEventId = boardEvent[0] ?? null;
      const prevCenterId = boardCenter[0] ?? null;
      const ctx = makeElementalContext();
      const res = validateAndExecuteReaderBonus(ctx, command);
      if (!res.ok) {
        return fail(state, command, res.error);
      }
      syncFromElementalContext(ctx);
      if (
        !runComboCheck('UseReaderBonus', {
          returnPhase: state.phase,
          prevEventId,
          prevCenterId
        })
      ) {
        if (state.phase === 'AWAITING_EVENT_RESOLUTION') {
          reconcilePostRevealedBoardMutation('UseReaderBonus', prevEventId, prevCenterId);
        } else if (state.phase === 'AWAITING_MAJOR_CHAIN_LOCK') {
          phase = 'AWAITING_MAJOR_CHAIN_LOCK';
        } else if (state.phase === 'AWAITING_ELEMENTAL_ACTION') {
          if (state.ruleset.elementalTiming === 'before_reading') {
            const currentActive = players[state.activePlayerIndex]!;
            const canContinuePrep = hasAnyLegalElementalAction({
              player: currentActive,
              cards: state.cards,
              turn,
              ruleset: state.ruleset,
              daysCount: days.length,
              veilCount: veil.length,
              boardOccupiedCount: boardEvent.length + boardCenter.length + boardParallel.length
            });
            if (!canContinuePrep) {
              enterReadingOrAbandonedPhase('UseReaderBonus');
            }
          } else {
            phase = resolvePostEncounterPhase();
          }
        } else if (state.phase === 'AWAITING_TARGET_SELECTION') {
          reconcilePostTargetSelectionMutation('UseReaderBonus');
        } else if (state.phase === 'AWAITING_READING_DECISION') {
          reconcilePostReadingDecisionMutation('UseReaderBonus', prevCenterId);
        } else if (state.phase === 'AWAITING_ABANDONED_CHOICE' && boardCenter.length === 0) {
          enterReadingOrAbandonedPhase('UseReaderBonus');
        }
      }
      break;
    }

    case 'StartEarthPeek': {
      const isBonus = Boolean(command.bonusId);
      if (isBonus) {
        if (!canSpendReaderBonusInPhase(state.phase, state.ruleset)) {
          return fail(state, command, {
            code: 'INVALID_PHASE',
            message: `Cannot use an Earth Reader Bonus during phase ${state.phase}.`
          });
        }
      } else if (!canActivateHandElementalInPhase(state.phase, state.ruleset)) {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: state.ruleset.allowRevealedBoardElemental
            ? `Earth hand card peek is only valid during Pre-Reading Prep or Revealed-Board Encounter (current: ${state.phase}).`
            : `Earth hand card peek is only valid during AWAITING_ELEMENTAL_ACTION (current: ${state.phase}).`
        });
      }

      // Validate source BEFORE checking target bounds or mutating anything!
      let strength = 1;
      let sourceCommand: 'UseElementalEffect' | 'UseReaderBonus' = 'UseElementalEffect';
      let sourceCardId: string | null = null;
      let bonusId: string | null = null;
      let bonusIdx = -1;

      if (isBonus && command.bonusId) {
        if (state.ruleset.readerBonusPolicy === 'record_only') {
          return fail(state, command, {
            code: 'FEATURE_DISABLED',
            message: 'Reader bonus spending is disabled in this ruleset.'
          });
        }
        if (
          state.ruleset.readerBonusConsumesTurnAction &&
          !hasRemainingHandElementalAction(activePlayer, state.ruleset)
        ) {
          return fail(state, command, {
            code: 'EFFECT_ALREADY_USED_THIS_TURN',
            message: `${activePlayer.name} has already used their elemental action this turn.`
          });
        }
        bonusIdx = activePlayer.pendingReaderBonuses.findIndex((b) => b.id === command.bonusId);
        const bonus = bonusIdx >= 0 ? activePlayer.pendingReaderBonuses[bonusIdx] : undefined;
        if (!bonus || bonus.status !== 'available' || bonus.earnedOnTurn >= turn) {
          return fail(state, command, {
            code: 'NO_AVAILABLE_READER_BONUS',
            message: `Reader bonus "${command.bonusId}" is not available.`
          });
        }
        if (bonus.sourceElement !== 'earth') {
          return fail(state, command, {
            code: 'ELEMENT_MISMATCH',
            message: `Reader bonus "${bonus.id}" is ${bonus.sourceElement ?? 'none'}, not earth.`
          });
        }
        sourceCommand = 'UseReaderBonus';
        bonusId = bonus.id;
        strength = 1;
      } else if (command.sourceCardId) {
        if (!hasRemainingHandElementalAction(activePlayer, state.ruleset)) {
          return fail(state, command, {
            code: 'EFFECT_ALREADY_USED_THIS_TURN',
            message: `${activePlayer.name} has already used all elemental actions this turn.`
          });
        }
        if (!activePlayer.hand.includes(command.sourceCardId)) {
          return fail(state, command, {
            code: 'CARD_NOT_IN_HAND',
            message: `Card "${command.sourceCardId}" is not in ${activePlayer.id}'s hand.`
          });
        }
        const sourceCard = state.cards[command.sourceCardId];
        if (!sourceCard || sourceCard.element !== 'earth') {
          return fail(state, command, {
            code: 'ELEMENT_MISMATCH',
            message: `Card "${command.sourceCardId}" is not an Earth card.`
          });
        }
        const computed = computeElementalStrength(activePlayer, sourceCard, state.ruleset);
        strength = computed.strength;
        sourceCardId = sourceCard.id;
      } else {
        return fail(state, command, {
          code: 'INVALID_CARD',
          message: 'StartEarthPeek requires either sourceCardId or bonusId.'
        });
      }

      // Validate requested Board slots + Immediate Future Days count BEFORE consuming source!
      const earthMods = computeActiveMajorModifiers({
        ruleset: state.ruleset,
        board: { event: boardEvent, center: boardCenter, parallel: boardParallel },
        majorPending
      });
      if (earthMods.disableBoardEarthReorder && (command.targetBoardSlots?.length ?? 0) > 0) {
        return fail(state, command, {
          code: 'INVALID_TARGET_ZONE',
          message: 'Garden Gates (MOON-MAJ-05) disables Earth reordering of Board slots while active.'
        });
      }
      if (earthMods.hiddenGardenActive) {
        strength += players[activePlayerIndex]!.lineage.element === 'earth' ? 2 : 1;
      }
      const requestedBoardSlots: BoardTargetSlot[] = [];
      for (const slot of command.targetBoardSlots ?? []) {
        if (slot !== 'event' && slot !== 'center' && slot !== 'parallel') {
          return fail(state, command, {
            code: 'INVALID_TARGET_SELECTION',
            message: `Unsupported board slot "${String(slot)}".`
          });
        }
        if (requestedBoardSlots.includes(slot)) {
          return fail(state, command, {
            code: 'INVALID_TARGET_SELECTION',
            message: `Duplicate board slot "${slot}".`
          });
        }
        const slotArr =
          slot === 'event' ? boardEvent : slot === 'center' ? boardCenter : boardParallel;
        if (slotArr.length === 0) {
          return fail(state, command, {
            code: 'INSUFFICIENT_TARGET_CARDS',
            message: `Board slot "${slot}" is empty.`
          });
        }
        requestedBoardSlots.push(slot);
      }

      const explicitDays = command.daysCount;
      const effectiveDaysCount =
        explicitDays !== undefined
          ? explicitDays
          : requestedBoardSlots.length > 0
            ? 0
            : Math.min(earthMods.daysAccessTopOnly ? 1 : strength, days.length);

      if (earthMods.daysAccessTopOnly && effectiveDaysCount > 1) {
        return fail(state, command, {
          code: 'INVALID_TARGET_SELECTION',
          message: 'Garden Gates (MOON-MAJ-05) restricts Deck of Days access to the top card only.'
        });
      }

      if (effectiveDaysCount < 0 || !Number.isInteger(effectiveDaysCount)) {
        return fail(state, command, {
          code: 'INVALID_TARGET_SELECTION',
          message: `Invalid Earth daysCount "${effectiveDaysCount}".`
        });
      }
      const totalSelected = requestedBoardSlots.length + effectiveDaysCount;
      if (totalSelected === 0 || totalSelected > strength) {
        return fail(state, command, {
          code: 'INVALID_TARGET_SELECTION',
          message: `Earth strength is ${strength}, but ${totalSelected} target(s) were selected.`
        });
      }
      if (days.length < effectiveDaysCount) {
        return fail(state, command, {
          code: 'INSUFFICIENT_TARGET_CARDS',
          message: `Deck of Days only has ${days.length} card(s), fewer than requested ${effectiveDaysCount}.`
        });
      }
      if (requestedBoardSlots.length === 0 && days.length < 2) {
        return fail(state, command, {
          code: 'INSUFFICIENT_TARGET_CARDS',
          message: 'Deck of Days needs at least 2 cards to inspect and reorder the Immediate Future.'
        });
      }
      if (requestedBoardSlots.length > 0 && totalSelected < 2) {
        return fail(state, command, {
          code: 'INVALID_TARGET_SELECTION',
          message: 'Reordering Board slots requires at least 2 targeted cards across Board and/or Deck of Days.'
        });
      }

      // ---- Atomic consumption BEFORE revealing cards (cheat-proof!) ----
      const limit = state.ruleset.maxElementalActionsPerTurn ?? 1;
      if (isBonus && bonusId && bonusIdx >= 0) {
        const bonus = activePlayer.pendingReaderBonuses[bonusIdx]!;
        const updatedBonuses = activePlayer.pendingReaderBonuses.map((b, idx) =>
          idx === bonusIdx ? { ...b, status: 'consumed' as const, consumedOnTurn: turn } : b
        );
        const nextUsed = state.ruleset.readerBonusConsumesTurnAction
          ? getElementalActionsUsedCount(activePlayer) + 1
          : getElementalActionsUsedCount(activePlayer);
        const exhausted = state.ruleset.readerBonusConsumesTurnAction
          ? limit !== 'unlimited' && nextUsed >= limit
          : activePlayer.effectUsedThisTurn;
        players[state.activePlayerIndex] = {
          ...activePlayer,
          pendingReaderBonuses: updatedBonuses,
          elementalActionsUsedThisTurn: nextUsed,
          effectUsedThisTurn: exhausted
        };
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'ReaderBonusConsumed',
            affectedCardIds: [bonus.sourceCardId],
            source: 'StartEarthPeek',
            reason: state.ruleset.readerBonusPolicy,
            visibility: 'public',
            summary: `${activePlayer.name} spent Earth Reader Bonus (Tier 1 · 0 hand cost) to inspect the Immediate Future.`,
            payload: { bonusId: bonus.id, element: 'earth', strength: 1 }
          })
        );
      } else if (sourceCardId) {
        const sourceCard = state.cards[sourceCardId]!;
        const nextUsed = getElementalActionsUsedCount(activePlayer) + 1;
        const exhausted = limit !== 'unlimited' && nextUsed >= limit;
        players[state.activePlayerIndex] = {
          ...activePlayer,
          hand: activePlayer.hand.filter((id) => id !== sourceCard.id),
          elementalActionsUsedThisTurn: nextUsed,
          effectUsedThisTurn: exhausted
        };
        veil.push(sourceCard.id);
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'ElementalEffectActivated',
            affectedCardIds: [sourceCard.id],
            source: 'StartEarthPeek',
            reason: 'activate-earth-peek',
            visibility: 'public',
            summary: `${activePlayer.name} activated Earth (♦) using ${sourceCard.label} (strength ${strength}) to inspect and reorder.`,
            payload: {
              element: 'earth',
              sourceCardId: sourceCard.id,
              strength,
              boardSlots: requestedBoardSlots,
              daysCount: effectiveDaysCount
            }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'CardMoved',
            affectedCardIds: [sourceCard.id],
            source: 'StartEarthPeek',
            reason: 'elemental-activation-cost',
            visibility: 'public',
            summary: `${sourceCard.label} consumed from ${activePlayer.name}'s hand into the Veil.`,
            payload: { from: 'hand', to: 'veil' }
          })
        );
      }

      const boardPeekIds = requestedBoardSlots.map((slot) =>
        slot === 'event' ? boardEvent[0]! : slot === 'center' ? boardCenter[0]! : boardParallel[0]!
      );
      const daysPeekIds = days.slice(0, effectiveDaysCount);
      const peekedCardIds = [...boardPeekIds, ...daysPeekIds];

      pendingEarthReorder = {
        playerId: activePlayer.id,
        sourceCommand,
        sourceCardId,
        bonusId,
        strength,
        boardSlots: requestedBoardSlots,
        daysCount: effectiveDaysCount,
        peekedCardIds,
        returnPhase: state.phase
      };
      phase = 'AWAITING_EARTH_REORDER';

      const scopeDesc =
        requestedBoardSlots.length > 0 && effectiveDaysCount > 0
          ? `${requestedBoardSlots.length} Board slot(s) + top ${effectiveDaysCount} of the Immediate Future`
          : requestedBoardSlots.length > 0
            ? `${requestedBoardSlots.length} Board slot(s)`
            : `top ${effectiveDaysCount} card${effectiveDaysCount === 1 ? '' : 's'} of the Immediate Future`;

      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'EarthPeekStarted',
          affectedCardIds: [],
          source: 'StartEarthPeek',
          reason: 'earth-private-peek',
          visibility: 'public',
          summary: `${activePlayer.name} privately inspected ${scopeDesc}.`,
          payload: { boardSlots: requestedBoardSlots, daysCount: effectiveDaysCount, strength }
        })
      );
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'EarthPeekStarted',
          affectedCardIds: peekedCardIds,
          source: 'StartEarthPeek',
          reason: 'earth-private-peek-admin',
          visibility: 'admin_only',
          summary: `[Admin] ${activePlayer.name} peeked at ${scopeDesc}: ${peekedCardIds.map((id) => state.cards[id]!.label).join(', ')}.`,
          payload: { peekedCardIds, boardSlots: requestedBoardSlots, daysCount: effectiveDaysCount }
        })
      );
      break;
    }

    case 'CommitEarthReorder': {
      if (state.phase !== 'AWAITING_EARTH_REORDER' || !pendingEarthReorder) {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: 'No active Earth reorder session to commit.'
        });
      }
      if (pendingEarthReorder.playerId !== command.playerId) {
        return fail(state, command, {
          code: 'NOT_ACTIVE_PLAYER',
          message: `Only ${pendingEarthReorder.playerId} can commit this Earth reorder.`
        });
      }

      const {
        boardSlots,
        daysCount,
        peekedCardIds,
        strength,
        sourceCommand,
        sourceCardId,
        bonusId,
        returnPhase
      } = pendingEarthReorder;

      const prevEventId = boardEvent[0] ?? null;
      const prevCenterId = boardCenter[0] ?? null;

      if (command.moveTopToBottom && boardSlots.length === 0) {
        const moved = days.shift()!;
        days.push(moved);
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'CardMoved',
            affectedCardIds: [],
            source: 'CommitEarthReorder',
            reason: 'earth-reposition-days-to-bottom',
            visibility: 'public',
            summary: `${activePlayer.name} deliberately moved the Next Upcoming card of Deck of Days to the bottom.`,
            payload: { from: 'days', to: 'days', placement: 'bottom', count: 1 }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'ElementalEffectResolved',
            affectedCardIds: [],
            source: sourceCommand,
            reason: 'earth-days_to_bottom',
            visibility: 'public',
            summary: `${activePlayer.name} resolved Earth (Reorder · strength ${strength}, moved Next Upcoming → bottom).`,
            payload: { element: 'earth', strength, mode: 'days_to_bottom', sourceCardId, bonusId }
          })
        );
      } else {
        const newOrder = command.newOrder ?? peekedCardIds;
        if (
          newOrder.length !== peekedCardIds.length ||
          new Set(newOrder).size !== peekedCardIds.length ||
          !peekedCardIds.every((id) => newOrder.includes(id))
        ) {
          return fail(state, command, {
            code: 'INVALID_REORDER_SPEC',
            message: 'Earth newOrder must be an exact permutation of the inspected cards.'
          });
        }

        const newBoardIds = newOrder.slice(0, boardSlots.length);
        const newDaysTop = newOrder.slice(boardSlots.length);

        // R2-Center-Court-Guard (RD-07): A Major may only be placed into Center via Earth
        // if doing so immediately completes an Eclipse or Triangulation (prevents solo unclaimable Major stalling Reading).
        const centerSlotIdx = boardSlots.indexOf('center');
        if (centerSlotIdx >= 0 && isMajorCard(state.cards[newBoardIds[centerSlotIdx]!])) {
          let simEv = boardEvent[0];
          let simCtr = boardCenter[0];
          const simPar = [...boardParallel];
          boardSlots.forEach((slot, idx) => {
            if (slot === 'event') simEv = newBoardIds[idx]!;
            else if (slot === 'center') simCtr = newBoardIds[idx]!;
            else if (simPar.length > 0) simPar[0] = newBoardIds[idx]!;
            else simPar.push(newBoardIds[idx]!);
          });
          const simEvCard = simEv ? state.cards[simEv] : undefined;
          const simCtrCard = simCtr ? state.cards[simCtr] : undefined;
          const simParMajors = simPar
            .map((id) => state.cards[id])
            .filter((c): c is Card => isMajorCard(c));
          const allSimMajors: Card[] = [
            ...simParMajors,
            ...(isMajorCard(simEvCard) ? [simEvCard!] : []),
            ...(isMajorCard(simCtrCard) ? [simCtrCard!] : [])
          ];
          const formsTriThreeSlots =
            isMajorCard(simEvCard) && isMajorCard(simCtrCard) && simParMajors.length >= 1;
          const formsTriTwoSlot =
            state.ruleset.twoSlotTriangulationMode === 'parallel_plus_board' &&
            simParMajors.length >= 2 &&
            (isMajorCard(simEvCard) || isMajorCard(simCtrCard));
          const formsTriangulation =
            state.ruleset.features.triangulation && (formsTriThreeSlots || formsTriTwoSlot);
          let formsEclipse = false;
          if (state.ruleset.features.eclipse) {
            const pairingPolicy = state.ruleset.majorEclipsePairingPolicy ?? 'paired_number';
            for (let i = 0; i < allSimMajors.length; i++) {
              for (let j = i + 1; j < allSimMajors.length; j++) {
                const a = allSimMajors[i]!;
                const b = allSimMajors[j]!;
                if (areEclipsePair(a, b, pairingPolicy)) {
                  formsEclipse = true;
                }
              }
            }
          }
          if (!formsTriangulation && !formsEclipse) {
            return fail(state, command, {
              code: 'COURT_CANNOT_OCCUPY_CENTER_WITHOUT_COMBO',
              message:
                'A Classic Court can only be placed into Center via Earth when doing so immediately completes an Eclipse or Triangulation.'
            });
          }
        }

        const prevBoardSet = new Set([...boardEvent, ...boardCenter, ...boardParallel]);
        const keepBoardRevealed = returnPhase === 'AWAITING_EVENT_RESOLUTION';
        boardSlots.forEach((slot, idx) => {
          const placedId = newBoardIds[idx]!;
          const placedMajor = isMajorCard(state.cards[placedId]);
          if (slot === 'event') {
            boardEvent = [placedId];
            eventRevealed = keepBoardRevealed || placedMajor;
          } else if (slot === 'parallel') {
            boardParallel = [placedId, ...boardParallel.slice(1)];
          } else {
            boardCenter = [placedId];
            centerRevealed = keepBoardRevealed || placedMajor;
            centerAbandoned = false;
            abandonedByPlayerId = null;
          }
          if (placedMajor && !prevBoardSet.has(placedId)) {
            majorPending.push({ cardId: placedId, dormantUntilTurn: turn + 1 });
          }
        });
        // Keep majorPending strictly synced to cards still physically on the Board
        majorPending = majorPending.filter(
          (m) =>
            boardParallel.includes(m.cardId) ||
            boardEvent.includes(m.cardId) ||
            boardCenter.includes(m.cardId)
        );
        if (daysCount > 0) {
          days = [...newDaysTop, ...days.slice(daysCount)];
        }

        const modeLabel =
          boardSlots.length > 0 && daysCount > 0
            ? 'board_and_days_reorder'
            : boardSlots.length > 0
              ? 'board_reorder'
              : 'days_reorder';

        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'CardMoved',
            affectedCardIds: [],
            source: 'CommitEarthReorder',
            reason: `earth-${modeLabel}`,
            visibility: 'public',
            summary:
              boardSlots.length > 0 && daysCount > 0
                ? `${activePlayer.name} deliberately reordered ${boardSlots.length} Board slot(s) and top ${daysCount} card(s) of the Immediate Future.`
                : boardSlots.length > 0
                  ? `${activePlayer.name} deliberately reordered Board slots (${boardSlots.join(' ↔ ')}).`
                  : `${activePlayer.name} deliberately arranged the top ${daysCount} card${daysCount === 1 ? '' : 's'} of the Immediate Future.`,
            payload: { boardSlots, daysCount }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'CardMoved',
            affectedCardIds: newOrder,
            source: 'CommitEarthReorder',
            reason: `earth-${modeLabel}-admin`,
            visibility: 'admin_only',
            summary: `[Admin] Earth arranged ${modeLabel}: ${newOrder.map((id) => state.cards[id]!.label).join(' → ')}.`,
            payload: { newOrder, boardSlots, daysCount }
          })
        );
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'ElementalEffectResolved',
            affectedCardIds: [],
            source: sourceCommand,
            reason: `earth-${modeLabel}`,
            visibility: 'public',
            summary: `${activePlayer.name} resolved Earth (Reorder · strength ${strength}, ${modeLabel}).`,
            payload: { element: 'earth', strength, mode: modeLabel, sourceCardId, bonusId }
          })
        );
      }

      pendingEarthReorder = null;
      if (
        !runComboCheck('CommitEarthReorder', {
          returnPhase,
          prevEventId,
          prevCenterId
        })
      ) {
        if (returnPhase === 'AWAITING_EVENT_RESOLUTION') {
          reconcilePostRevealedBoardMutation('CommitEarthReorder', prevEventId, prevCenterId);
        } else if (returnPhase === 'AWAITING_TARGET_SELECTION') {
          reconcilePostTargetSelectionMutation('CommitEarthReorder');
        } else if (returnPhase === 'AWAITING_READING_DECISION') {
          reconcilePostReadingDecisionMutation('CommitEarthReorder', prevCenterId);
        } else if (returnPhase === 'AWAITING_ELEMENTAL_ACTION') {
          if (state.ruleset.elementalTiming === 'before_reading') {
            const currentActive = players[state.activePlayerIndex]!;
            const canContinuePrep = hasAnyLegalElementalAction({
              player: currentActive,
              cards: state.cards,
              turn,
              ruleset: state.ruleset,
              daysCount: days.length,
              veilCount: veil.length,
              boardOccupiedCount: boardEvent.length + boardCenter.length + boardParallel.length
            });
            if (!canContinuePrep) {
              enterReadingOrAbandonedPhase('CommitEarthReorder');
            } else {
              phase = 'AWAITING_ELEMENTAL_ACTION';
            }
          } else {
            phase = resolvePostEncounterPhase();
          }
        } else {
          phase = returnPhase;
        }
      }
      break;
    }

    case 'EndTurn': {
      if (state.phase === 'AWAITING_HAND_DISCARD') {
        return fail(state, command, {
          code: 'HAND_LIMIT_EXCEEDED',
          message: `Hand size (${activePlayer.hand.length}) exceeds maxHandSize (${state.ruleset.maxHandSize}); discard first.`
        });
      }
      const canEndFromElemental =
        state.phase === 'AWAITING_ELEMENTAL_ACTION' &&
        state.ruleset.elementalTiming === 'after_encounter';
      if (
        state.phase !== 'READY_TO_END_TURN' &&
        !canEndFromElemental &&
        !(state.phase === 'AWAITING_CENTER_DECISION' && boardCenter.length === 0)
      ) {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: `Resolve the active step before ending the turn (current phase: ${state.phase}).`
        });
      }

      // Expire any unused Reader bonuses earned prior to this turn
      const afterExpiry = expireUnusedReaderBonuses({
        player: players[state.activePlayerIndex]!,
        currentTurn: turn,
        round,
        phase,
        ruleset: state.ruleset,
        newEvents,
        nextSeq
      });

      players[state.activePlayerIndex] = {
        ...afterExpiry,
        turnsTaken: afterExpiry.turnsTaken + 1,
        effectUsedThisTurn: false,
        elementalActionsUsedThisTurn: 0
      };

      // D0 Finding D: Optional provisional rotation of unused Left Event when Center was discarded
      if (
        state.ruleset.rotateEventOnCenterDiscard &&
        discardedCenterThisTurn &&
        boardEvent.length > 0 &&
        !eventRevealed
      ) {
        moveResolvedEventToVeil(
          'rotate-unused-event-on-center-discard',
          'Unused Left Event rotated to Veil after Center discard'
        );
      }
      discardedCenterThisTurn = false;
      deferredReaderEventReward = null;
      pendingReaderEventReward = null;

      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayer.id,
          type: 'TurnFinished',
          affectedCardIds: [],
          source: 'EndTurn',
          reason: 'turn-complete',
          visibility: 'public',
          summary: `${activePlayer.name} finished Turn ${turn}.`
        })
      );

      const immediateOutcome = evaluateCompletion(players, days, boardCenter, state.ruleset);
      if (immediateOutcome) {
        phase = 'GAME_OVER';
        currentReading = null;
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: 'system',
            type: 'GameCompleted',
            affectedCardIds: [],
            source: 'EndTurn',
            reason: immediateOutcome.reason,
            visibility: 'public',
            summary: immediateOutcome.summary,
            payload: { ...immediateOutcome }
          })
        );
      } else {
        turn += 1;
        activePlayerIndex = (activePlayerIndex + 1) % players.length;
        const completedRound = activePlayerIndex === 0 ? round : 0;
        if (activePlayerIndex === 0) {
          round += 1;
        }
        activePlayerId = players[activePlayerIndex]!.id;

        // Classic MVP R3 + Level 2 The Shekhinah (MOON-MAJ-09):
        // Open scheduled round-boundary Market OR every-turn Market while Shekhinah is awakened on Board!
        const shekhinahMarket =
          state.ruleset.features.tradingMarket &&
          computeActiveMajorModifiers({
            ruleset: state.ruleset,
            board: { event: boardEvent, center: boardCenter, parallel: boardParallel },
            majorPending
          }).marketEveryTurn;
        const scheduledMarket =
          completedRound > 0 && shouldOpenMarketAfterRound(completedRound, state.ruleset);
        if ((scheduledMarket || shekhinahMarket) && players.some((p) => p.hand.length > 0)) {
          const marketRoundLabel = completedRound > 0 ? completedRound : round;
          market = createMarketState(marketRoundLabel, players);
          phase = 'AWAITING_MARKET';
          currentReading = null;
          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: 'system',
              type: 'MarketOpened',
              affectedCardIds: [],
              source: 'EndTurn',
              reason: shekhinahMarket && !scheduledMarket ? 'shekhinah-every-turn-market' : 'scheduled-round-boundary',
              visibility: 'public',
              summary:
                shekhinahMarket && !scheduledMarket
                  ? `The Shekhinah opened an early Nexus Point! Trading Market opened before Turn ${turn} begins.`
                  : `Trading Market opened after Round ${completedRound}! Players may propose consensual trades or gifts before Round ${round} begins.`,
              payload: {
                openedAfterRound: marketRoundLabel,
                maxOffersPerPlayer: market.maxOffersPerPlayer,
                triggeredByShekhinah: shekhinahMarket && !scheduledMarket
              }
            })
          );
          break;
        }

        // 1. Turn starts FIRST, then awaken dormant Majors & populate the Board, then open Optional Elemental Prep before Reading!
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayerId,
            type: 'TurnStarted',
            affectedCardIds: [],
            source: 'turn-cycle',
            reason: 'turn-begin',
            visibility: 'public',
            summary: `Round ${round}, Turn ${turn} — ${players[activePlayerIndex]!.name}'s turn.`
          })
        );

        // Awaken any dormant Major Arcana whose dormancy expires on this turn
        if (state.ruleset.features.majors && majorPending.length > 0) {
          const mctx = makeMajorBoardCtx();
          activateReadyDormantMajors(mctx);
          syncFromMajorBoardCtx(mctx);
        }

        const endedByEventDraw = populateEventSlotFromDays('turn-refill');
        const preReadingElementalRequested =
          state.ruleset.features.elementalEffects &&
          state.ruleset.elementalTiming === 'before_reading';

        const computeNextTurnPreElemental = (): boolean =>
          preReadingElementalRequested &&
          hasAnyLegalElementalAction({
            player: players[activePlayerIndex]!,
            cards: state.cards,
            turn,
            ruleset: state.ruleset,
            daysCount: days.length,
            veilCount: veil.length,
            boardOccupiedCount:
              boardEvent.length + boardCenter.length + boardParallel.length + 1
          });

        if (!endedByEventDraw) {
          if (centerAbandoned && boardCenter.length > 0) {
            // Ensure all 3 Board positions are set FIRST before player decision!
            if (!populateParallelSlotFromDays('turn-refill')) {
              if (state.ruleset.abandonedClaimPolicy === 'free_no_prep') {
                // R1.1 AB-1: Abandoned choice runs BEFORE Elemental Prep; claiming skips both Reading & Prep, declining starts a normal turn.
                phase = 'AWAITING_ABANDONED_CHOICE';
                currentReading = null;
              } else {
                const canPrep =
                  preReadingElementalRequested &&
                  hasAnyLegalElementalAction({
                    player: players[activePlayerIndex]!,
                    cards: state.cards,
                    turn,
                    ruleset: state.ruleset,
                    daysCount: days.length,
                    veilCount: veil.length,
                    boardOccupiedCount:
                      boardEvent.length + boardCenter.length + boardParallel.length
                  });
                phase = canPrep ? 'AWAITING_ELEMENTAL_ACTION' : 'AWAITING_ABANDONED_CHOICE';
                currentReading = null;
              }
            }
          } else if (boardCenter.length === 0 && !state.ruleset.emptyChamberMode && boardParallel.length > 0 && !isMajorCard(state.cards[boardParallel[0]!])) {
            // Stage R1 (RD-15): Slide concealed Minor from Right chamber -> Center, then refill Right from Days!
            const slidId = boardParallel.shift()!;
            const slidCard = state.cards[slidId]!;
            boardCenter.push(slidId);
            centerRevealed = !state.ruleset.features.readings;
            const reader = players[(activePlayerIndex + 1) % players.length]!;
            const canPrep = computeNextTurnPreElemental();
            if (!state.ruleset.features.readings) {
              currentReading = null;
              phase = 'AWAITING_CENTER_DECISION';
            } else if (canPrep) {
              currentReading = null;
              phase = 'AWAITING_ELEMENTAL_ACTION';
            } else {
              openReadingOrTargetSelection(slidCard);
            }
            newEvents.push(
              makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
                actor: 'system',
                type: 'CardMoved',
                affectedCardIds: [],
                source: 'turn-refill',
                reason: 'slide-parallel-to-center',
                visibility: 'public',
                summary: canPrep
                  ? `Turn ${turn}: Right chamber card slid into Center (${slidCard.backGroup} back). Optional Elemental Prep open before Reading.`
                  : phase === 'AWAITING_TARGET_SELECTION'
                    ? `Turn ${turn}: Right chamber card slid into Center (${slidCard.backGroup} back). Choose Left or Center for ${reader.name}'s reading.`
                    : `Turn ${turn}: Right chamber card slid into Center (${slidCard.backGroup} back). Waiting for ${reader.name}'s reading.`,
                payload: { from: 'parallel', to: 'center', concealed: !centerRevealed }
              })
            );
            newEvents.push(
              makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
                actor: 'system',
                type: 'CardMoved',
                affectedCardIds: [slidId],
                source: 'turn-refill',
                reason: 'slide-parallel-to-center-admin',
                visibility: 'admin_only',
                summary: `[Admin] Turn ${turn} slid ${slidCard.label} from Right chamber to Center.`,
                payload: { from: 'parallel', to: 'center', cardId: slidId }
              })
            );
            populateParallelSlotFromDays('turn-refill');
          } else if (boardCenter.length === 0 && days.length > 0) {
            if (state.ruleset.features.readings) {
              const canPrep = computeNextTurnPreElemental();
              if (!dealFreshConcealedCenterForReading('turn-refill', canPrep)) {
                populateParallelSlotFromDays('turn-refill');
              }
            } else {
              const nextCenterId = days.shift()!;
              boardCenter.push(nextCenterId);
              centerRevealed = true;
              currentReading = null;
              phase = 'AWAITING_CENTER_DECISION';
              newEvents.push(
                makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
                  actor: 'system',
                  type: 'CardMoved',
                  affectedCardIds: [nextCenterId],
                  source: 'turn-refill',
                  reason: 'populate-center',
                  visibility: 'public',
                  summary: `Turn ${turn} Center revealed: ${state.cards[nextCenterId]!.label}.`,
                  payload: { from: 'days', to: 'center' }
                })
              );
              populateParallelSlotFromDays('turn-refill');
            }
          } else if (boardCenter.length > 0) {
            // Center was already refilled face-down immediately when the prior player took/cleared a card
            if (!populateParallelSlotFromDays('turn-refill')) {
              const existingCenterCard = state.cards[boardCenter[0]!]!;
              const canPrep = computeNextTurnPreElemental();
              if (!state.ruleset.features.readings) {
                centerRevealed = true;
                currentReading = null;
                phase = 'AWAITING_CENTER_DECISION';
              } else if (canPrep) {
                centerRevealed = false;
                currentReading = null;
                phase = 'AWAITING_ELEMENTAL_ACTION';
              } else {
                centerRevealed = false;
                openReadingOrTargetSelection(existingCenterCard);
              }
            }
          } else {
            const postOutcome = evaluateCompletion(players, days, boardCenter, state.ruleset);
            if (postOutcome) {
              phase = 'GAME_OVER';
              currentReading = null;
              newEvents.push(
                makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
                  actor: 'system',
                  type: 'GameCompleted',
                  affectedCardIds: [],
                  source: 'EndTurn',
                  reason: postOutcome.reason,
                  visibility: 'public',
                  summary: postOutcome.summary,
                  payload: { ...postOutcome }
                })
              );
            } else {
              phase = 'READY_TO_END_TURN';
            }
          }
        }
      }
      break;
    }

    case 'LockMajorChain':
    case 'ChooseMajorExit': {
      let resumeContext: MajorContentionResumeContext | 'return_to_phase';
      let returnPhase: GamePhase | undefined;
      let prevEventId: string | null | undefined;
      let prevCenterId: string | null | undefined;
      let deferReadingForPreElemental: boolean | undefined;
      let resumeSource = command.type;

      if (command.type === 'LockMajorChain') {
        if (state.phase !== 'AWAITING_MAJOR_CHAIN_LOCK' || !pendingMajorChainLock) {
          return fail(state, command, {
            code: 'INVALID_PHASE',
            message: 'No staged Major chain waiting to lock.'
          });
        }
        const locked = pendingMajorChainLock;
        resumeContext = locked.resumeContext;
        returnPhase = locked.returnPhase;
        prevEventId = locked.prevEventId;
        prevCenterId = locked.prevCenterId;
        deferReadingForPreElemental = locked.deferReadingForPreElemental;
        pendingMajorChainLock = null;

        const stagedIds = [
          ...boardParallel,
          ...boardEvent,
          ...boardCenter
        ].filter((id) => isMajorCard(state.cards[id]));
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: activePlayer.id,
            type: 'MajorChainLocked',
            affectedCardIds: stagedIds,
            source: 'LockMajorChain',
            reason: 'major-chain-locked',
            visibility: 'public',
            summary: `${activePlayer.name} locked the Major Chain (${stagedIds.map((id) => state.cards[id]!.shortLabel).join(' · ') || 'none'}) — checking Triangulation first, then Eclipse and Parallel capacity.`,
            payload: { stagedMajorIds: stagedIds }
          })
        );

        // 1. Evaluate Triangulation FIRST, then Hybrid Eclipse SECOND
        const mctx = makeMajorBoardCtx();
        const lockOutcome = evaluateCombos(mctx, { triangulationFirst: true });
        syncFromMajorBoardCtx(mctx);
        if (applyNexusOpenedIfAny(mctx)) {
          break;
        }
        if (applyComboOutcomeIfAny(lockOutcome, 'LockMajorChain')) {
          break;
        }

        // 2. Resolve any remaining Parallel capacity overflow (Rank 7-9 pause OR FIFO/LIFO)
        const overflowCtx = makeMajorBoardCtx();
        const overflowRes = resolveParallelOverflowAfterLock(
          overflowCtx,
          'LockMajorChain',
          resumeContext === 'return_to_phase' ? 'post_encounter_refill' : resumeContext,
          {
            returnPhase: resumeContext === 'return_to_phase' ? returnPhase : undefined,
            prevEventId,
            prevCenterId,
            deferReadingForPreElemental
          }
        );
        syncFromMajorBoardCtx(overflowCtx);
        if (overflowRes.status === 'awaiting_choice' && overflowRes.pendingContention) {
          pendingMajorContention = overflowRes.pendingContention;
          phase = 'AWAITING_MAJOR_CONTENTION';
          break;
        }
      } else {
        if (state.phase !== 'AWAITING_MAJOR_CONTENTION' || !pendingMajorContention) {
          return fail(state, command, {
            code: 'INVALID_PHASE',
            message: 'No active Major contention choice to resolve.'
          });
        }
        const pending = pendingMajorContention;
        const legalChoices = [
          ...(pending.incumbentCardIds ?? [pending.incumbentCardId]),
          pending.arrivingCardId
        ];
        if (!legalChoices.includes(command.cardId)) {
          return fail(state, command, {
            code: 'INVALID_MAJOR_CONTENTION_CHOICE',
            message: `Choose one of ${legalChoices.join(', ')} to exit to the Veil.`
          });
        }

        const mctx = makeMajorBoardCtx();
        const contentionWin = resolveRank7MajorChoice(mctx, pending, command.cardId);
        syncFromMajorBoardCtx(mctx);
        pendingMajorContention = null;

        if (applyNexusOpenedIfAny(mctx)) {
          break;
        }
        if (applyComboOutcomeIfAny(contentionWin, 'ChooseMajorExit')) {
          break;
        }

        resumeContext = pending.returnPhase ? 'return_to_phase' : pending.resumeContext;
        returnPhase = pending.returnPhase;
        prevEventId = pending.prevEventId;
        prevCenterId = pending.prevCenterId;
        deferReadingForPreElemental = pending.deferReadingForPreElemental;
      }

      const preReadingElementalRequested =
        state.ruleset.features.elementalEffects &&
        state.ruleset.elementalTiming === 'before_reading';

      // Resume the interrupted phase or Board draw / encounter step seamlessly!
      if (resumeContext === 'return_to_phase' && returnPhase) {
        if (returnPhase === 'AWAITING_EVENT_RESOLUTION') {
          reconcilePostRevealedBoardMutation(
            resumeSource,
            prevEventId ?? null,
            prevCenterId ?? null
          );
        } else if (returnPhase === 'AWAITING_TARGET_SELECTION') {
          reconcilePostTargetSelectionMutation(resumeSource);
        } else if (returnPhase === 'AWAITING_READING_DECISION') {
          reconcilePostReadingDecisionMutation(resumeSource, prevCenterId ?? null);
        } else if (returnPhase === 'AWAITING_ELEMENTAL_ACTION') {
          if (state.ruleset.elementalTiming === 'before_reading') {
            const currentActive = players[state.activePlayerIndex]!;
            const canContinuePrep = hasAnyLegalElementalAction({
              player: currentActive,
              cards: state.cards,
              turn,
              ruleset: state.ruleset,
              daysCount: days.length,
              veilCount: veil.length,
              boardOccupiedCount: boardEvent.length + boardCenter.length + boardParallel.length
            });
            if (!canContinuePrep) {
              enterReadingOrAbandonedPhase(resumeSource);
            } else {
              phase = 'AWAITING_ELEMENTAL_ACTION';
            }
          } else {
            phase = resolvePostEncounterPhase();
          }
        } else if (returnPhase === 'AWAITING_ABANDONED_CHOICE' && boardCenter.length === 0) {
          enterReadingOrAbandonedPhase(resumeSource);
        } else {
          phase = returnPhase;
        }
      } else if (resumeContext === 'post_encounter_refill') {
        if (!refillVacatedBoardSlots(resumeSource)) {
          phase = pendingReaderEventReward
            ? 'AWAITING_READER_EVENT_REWARD'
            : resolvePostEncounterPhase();
        }
      } else if (resumeContext === 'revealed_event_replacement') {
        reconcilePostRevealedBoardMutation(resumeSource, null, boardCenter[0] ?? null);
      } else if (resumeContext === 'reading_decision_refill') {
        reconcilePostReadingDecisionMutation(resumeSource, boardCenter[0] ?? null);
      } else if (resumeContext === 'discard_replacement') {
        let replacementId: string | null = null;
        if (days.length > 0) {
          const m2 = makeMajorBoardCtx();
          const drawRep = drawNextMinorRoutingMajors(
            m2,
            'center',
            'DiscardCenter-replacement',
            'discard_replacement'
          );
          syncFromMajorBoardCtx(m2);
          if (applyNexusOpenedIfAny(m2)) break;
          if (applyComboOutcomeIfAny(drawRep.outcome, 'DiscardCenter-replacement')) break;
          if (drawRep.pendingChainLock) {
            enterMajorChainLock('DiscardCenter-replacement', 'discard_replacement', phase);
            break;
          }
          if (drawRep.pendingContention) {
            pendingMajorContention = drawRep.pendingContention;
            phase = 'AWAITING_MAJOR_CONTENTION';
            break;
          }
          replacementId = drawRep.minorCardId;
        }
        if (replacementId) {
          const repCard = state.cards[replacementId]!;
          boardCenter.push(replacementId);
          centerRevealed = true;
          newEvents.push(
            makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
              actor: activePlayer.id,
              type: 'CardMoved',
              affectedCardIds: [replacementId],
              source: 'DiscardCenter',
              reason: 'replacement-after-reject',
              visibility: 'public',
              summary: `${activePlayer.name} drew and flipped replacement Center card: ${repCard.label} (${repCard.vp} VP).`,
              payload: { from: 'days', to: 'center', replacement: true }
            })
          );
          if (state.ruleset.features.barriersAndTrials && boardEvent.length > 0) {
            const eventId = boardEvent[0]!;
            const eventCard = state.cards[eventId]!;
            eventRevealed = true;
            const reality = eventCardToReality(eventCard);
            phase = 'AWAITING_EVENT_RESOLUTION';
            newEvents.push(
              makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
                actor: 'system',
                type: 'EventRevealed',
                affectedCardIds: [eventId],
                source: 'DiscardCenter',
                reason: `left-event-${reality}`,
                visibility: 'public',
                summary: `Left Event revealed for replacement card: ${eventCard.label} (${eventCard.vp} VP) → ${reality.toUpperCase()}!`,
                payload: {
                  eventCardId: eventId,
                  eventVP: eventCard.vp,
                  eventElement: eventCard.element ?? null,
                  reality
                }
              })
            );
            tryAutoClaimTreasure('DiscardCenter');
          } else {
            claimCenterAndEvolve('DiscardCenter-replacement');
            phase = resolvePostEncounterPhase();
          }
        } else {
          phase = resolvePostEncounterPhase();
        }
      } else {
        // Turn-setup / Board-refill resume (populate_event / populate_center / populate_parallel)
        const stoppedByEvent = populateEventSlotFromDays('turn-refill');
        if (!stoppedByEvent) {
          if (centerAbandoned && boardCenter.length > 0) {
            if (!populateParallelSlotFromDays('turn-refill')) {
              phase =
                state.ruleset.abandonedClaimPolicy === 'free_no_prep'
                  ? 'AWAITING_ABANDONED_CHOICE'
                  : preReadingElementalRequested &&
                      hasAnyLegalElementalAction({
                        player: players[activePlayerIndex]!,
                        cards: state.cards,
                        turn,
                        ruleset: state.ruleset,
                        daysCount: days.length,
                        veilCount: veil.length,
                        boardOccupiedCount:
                          boardEvent.length + boardCenter.length + boardParallel.length
                      })
                    ? 'AWAITING_ELEMENTAL_ACTION'
                    : 'AWAITING_ABANDONED_CHOICE';
              currentReading = null;
            }
          } else if (boardCenter.length === 0 && days.length > 0) {
            const canPrep =
              deferReadingForPreElemental ??
              (preReadingElementalRequested &&
                hasAnyLegalElementalAction({
                  player: players[activePlayerIndex]!,
                  cards: state.cards,
                  turn,
                  ruleset: state.ruleset,
                  daysCount: days.length,
                  veilCount: veil.length,
                  boardOccupiedCount: boardEvent.length + boardParallel.length + 1
                }));
            if (!dealFreshConcealedCenterForReading('turn-refill', canPrep)) {
              populateParallelSlotFromDays('turn-refill');
            }
          } else {
            if (!populateParallelSlotFromDays('turn-refill')) {
              const canPrep =
                preReadingElementalRequested &&
                hasAnyLegalElementalAction({
                  player: players[activePlayerIndex]!,
                  cards: state.cards,
                  turn,
                  ruleset: state.ruleset,
                  daysCount: days.length,
                  veilCount: veil.length,
                  boardOccupiedCount:
                    boardEvent.length + boardCenter.length + boardParallel.length
                });
              if (boardCenter.length > 0 && state.ruleset.features.readings && !canPrep) {
                openReadingOrTargetSelection(state.cards[boardCenter[0]!]!);
              } else if (boardCenter.length > 0 && canPrep) {
                currentReading = null;
                phase = 'AWAITING_ELEMENTAL_ACTION';
              } else {
                phase = 'READY_TO_END_TURN';
              }
            }
          }
        }
      }
      break;
    }

    case 'ProposeTrade': {
      const tctx: TradingMutableContext = {
        cards: state.cards,
        ruleset: state.ruleset,
        turn,
        round,
        phase,
        players,
        market,
        newEvents,
        nextSeq
      };
      const res = validateAndExecuteProposeTrade(tctx, command);
      if (!res.ok) return fail(state, command, res.error);
      market = tctx.market;
      break;
    }

    case 'AcceptTrade': {
      const tctx: TradingMutableContext = {
        cards: state.cards,
        ruleset: state.ruleset,
        turn,
        round,
        phase,
        players,
        market,
        newEvents,
        nextSeq
      };
      const res = validateAndExecuteAcceptTrade(tctx, command);
      if (!res.ok) return fail(state, command, res.error);
      market = tctx.market;
      break;
    }

    case 'RejectTrade': {
      const tctx: TradingMutableContext = {
        cards: state.cards,
        ruleset: state.ruleset,
        turn,
        round,
        phase,
        players,
        market,
        newEvents,
        nextSeq
      };
      const res = validateAndExecuteRejectTrade(tctx, command);
      if (!res.ok) return fail(state, command, res.error);
      market = tctx.market;
      break;
    }

    case 'CloseMarket': {
      if (state.phase !== 'AWAITING_MARKET' || !market) {
        return fail(state, command, {
          code: 'INVALID_PHASE',
          message: 'Trading Market is not currently open.'
        });
      }
      if (market.activeOffer) {
        return fail(state, command, {
          code: 'INVALID_TRADE_OFFER',
          message: 'Accept or reject the pending trade offer before closing the Market.'
        });
      }

      const closedInfo = market;
      market = null;
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: command.playerId,
          type: 'MarketClosed',
          affectedCardIds: [],
          source: 'CloseMarket',
          reason: 'market-window-complete',
          visibility: 'public',
          summary: `Trading Market after Round ${closedInfo.openedAfterRound} closed (${closedInfo.completedTrades} trade${closedInfo.completedTrades === 1 ? '' : 's'} completed). Starting Round ${round}.`,
          payload: {
            openedAfterRound: closedInfo.openedAfterRound,
            completedTrades: closedInfo.completedTrades
          }
        })
      );

      // 1. Turn starts FIRST, then awaken dormant Majors & populate the Board, then open Optional Elemental Prep before Reading!
      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: activePlayerId,
          type: 'TurnStarted',
          affectedCardIds: [],
          source: 'turn-cycle',
          reason: 'turn-begin-after-market',
          visibility: 'public',
          summary: `Round ${round}, Turn ${turn} — ${players[activePlayerIndex]!.name}'s turn.`
        })
      );

      if (state.ruleset.features.majors && majorPending.length > 0) {
        const mctx = makeMajorBoardCtx();
        activateReadyDormantMajors(mctx);
        syncFromMajorBoardCtx(mctx);
      }

      const endedByEvent = populateEventSlotFromDays('turn-refill');
      const preReadingRequested =
        state.ruleset.features.elementalEffects &&
        state.ruleset.elementalTiming === 'before_reading';
      const canPrepNext = (): boolean =>
        preReadingRequested &&
        hasAnyLegalElementalAction({
          player: players[activePlayerIndex]!,
          cards: state.cards,
          turn,
          ruleset: state.ruleset,
          daysCount: days.length,
          veilCount: veil.length,
          boardOccupiedCount: boardEvent.length + boardCenter.length + boardParallel.length + 1
        });

      if (!endedByEvent) {
        if (players[activePlayerIndex]!.hand.length > state.ruleset.maxHandSize) {
          // Ensure Board is set first, then enforce hand limit if trade grew hand past maxHandSize
          if (boardCenter.length === 0 && days.length > 0) {
            if (!dealFreshConcealedCenterForReading('turn-refill', true)) {
              populateParallelSlotFromDays('turn-refill');
            }
          }
          if (
            (phase as GamePhase) !== 'GAME_OVER' &&
            (phase as GamePhase) !== 'AWAITING_MAJOR_CONTENTION' &&
            (phase as GamePhase) !== 'AWAITING_MAJOR_CHAIN_LOCK'
          ) {
            phase = 'AWAITING_HAND_DISCARD';
          }
        } else if (centerAbandoned && boardCenter.length > 0) {
          if (!populateParallelSlotFromDays('turn-refill')) {
            phase =
              state.ruleset.abandonedClaimPolicy === 'free_no_prep'
                ? 'AWAITING_ABANDONED_CHOICE'
                : canPrepNext()
                  ? 'AWAITING_ELEMENTAL_ACTION'
                  : 'AWAITING_ABANDONED_CHOICE';
            currentReading = null;
          }
        } else if (
          boardCenter.length === 0 &&
          !state.ruleset.emptyChamberMode &&
          boardParallel.length > 0 &&
          !isMajorCard(state.cards[boardParallel[0]!])
        ) {
          const slidId = boardParallel.shift()!;
          const slidCard = state.cards[slidId]!;
          boardCenter.push(slidId);
          centerRevealed = !state.ruleset.features.readings;
          const canPrep = canPrepNext();
          if (!state.ruleset.features.readings) {
            currentReading = null;
            phase = 'AWAITING_CENTER_DECISION';
          } else if (canPrep) {
            currentReading = null;
            phase = 'AWAITING_ELEMENTAL_ACTION';
          } else {
            openReadingOrTargetSelection(slidCard);
          }
          populateParallelSlotFromDays('turn-refill');
        } else if (boardCenter.length === 0 && days.length > 0) {
          const canPrep = canPrepNext();
          if (!dealFreshConcealedCenterForReading('turn-refill', canPrep)) {
            populateParallelSlotFromDays('turn-refill');
          }
        } else if (boardCenter.length > 0) {
          if (!populateParallelSlotFromDays('turn-refill')) {
            const existingCenterCard = state.cards[boardCenter[0]!]!;
            const canPrep = canPrepNext();
            if (!state.ruleset.features.readings) {
              centerRevealed = true;
              currentReading = null;
              phase = 'AWAITING_CENTER_DECISION';
            } else if (canPrep) {
              centerRevealed = false;
              currentReading = null;
              phase = 'AWAITING_ELEMENTAL_ACTION';
            } else {
              centerRevealed = false;
              openReadingOrTargetSelection(existingCenterCard);
            }
          }
        } else {
          const postOutcome = evaluateCompletion(players, days, boardCenter, state.ruleset);
          if (postOutcome) {
            phase = 'GAME_OVER';
            currentReading = null;
            comboOutcome = postOutcome;
            newEvents.push(
              makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
                actor: 'system',
                type: 'GameCompleted',
                affectedCardIds: [],
                source: 'CloseMarket',
                reason: postOutcome.reason,
                visibility: 'public',
                summary: postOutcome.summary,
                payload: { ...postOutcome }
              })
            );
          } else {
            phase = 'READY_TO_END_TURN';
          }
        }
      }
      break;
    }

    default: {
      return fail(state, command, {
        code: 'FEATURE_DISABLED',
        message: `Command "${command.type}" is not active in this ruleset.`
      });
    }
  }

  // Experimental Catalyst Pacing Tweak (default 'off'):
  // Removes N cards from the bottom of Deck of Days once when triggered (preserving Immediate Future #1-#3),
  // routing them to Veil, Exile (Reserve), or Minors-only -> Veil per configurable Ruleset settings.
  const catalystTrigger = state.ruleset.catalystTrigger ?? 'off';
  if (phase !== 'GAME_OVER' && !catalystTriggered && catalystTrigger !== 'off') {
    const totalEclipses = players.reduce((acc, p) => acc + p.eclipseCount, 0);
    const hitFirstEclipse =
      (catalystTrigger === 'first_eclipse' || catalystTrigger === 'first_eclipse_or_round_3') &&
      totalEclipses >= 1;
    const hitRoundTrigger =
      (catalystTrigger === 'round_2_start' && round >= 2) ||
      ((catalystTrigger === 'round_3_start' || catalystTrigger === 'first_eclipse_or_round_3') &&
        round >= 3);

    if (hitFirstEclipse || hitRoundTrigger) {
      const requestedCount = Math.max(0, Math.floor(state.ruleset.catalystCardCount ?? 9));
      const destination = state.ruleset.catalystDestination ?? 'veil';
      const protectedImmediateCount = Math.min(3, days.length);
      const removedIds: string[] = [];

      if (destination === 'veil_minors_only') {
        for (let i = days.length - 1; i >= protectedImmediateCount && removedIds.length < requestedCount; i--) {
          const cid = days[i]!;
          if (!isMajorCard(state.cards[cid])) {
            days.splice(i, 1);
            removedIds.push(cid);
          }
        }
        veil.push(...removedIds);
      } else {
        const eligibleCount = Math.max(0, days.length - protectedImmediateCount);
        const takeCount = Math.min(requestedCount, eligibleCount);
        for (let i = 0; i < takeCount; i++) {
          const cid = days.pop()!;
          removedIds.push(cid);
        }
        if (destination === 'exile') {
          reserve.push(...removedIds);
        } else {
          veil.push(...removedIds);
        }
      }

      catalystTriggered = true;
      const removedMajorCount = removedIds.filter((id) => isMajorCard(state.cards[id])).length;
      const removedMinorCount = removedIds.length - removedMajorCount;
      const triggerCauseLabel = hitFirstEclipse
        ? 'First Eclipse'
        : `Round ${round} start`;
      const destLabel =
        destination === 'exile'
          ? 'removed from play (exiled)'
          : destination === 'veil_minors_only'
            ? 'sent to the Veil (Minors only — Courts preserved in Days)'
            : 'sent face-up to the Veil';

      newEvents.push(
        makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
          actor: 'system',
          type: 'CatalystTriggered',
          affectedCardIds: destination === 'exile' ? [] : removedIds,
          source: command.type,
          reason: hitFirstEclipse ? 'catalyst-first-eclipse' : `catalyst-round-${round}`,
          visibility: 'public',
          summary:
            removedIds.length > 0
              ? `⚡ CATALYST (${triggerCauseLabel}): ${removedIds.length} card${removedIds.length === 1 ? '' : 's'} stripped from the bottom of Deck of Days and ${destLabel} (${days.length} cards remain in Days).`
              : `⚡ CATALYST (${triggerCauseLabel}): 0 cards stripped (top ${protectedImmediateCount} Immediate Future card${protectedImmediateCount === 1 ? '' : 's'} preserved; ${days.length} remain in Days).`,
          payload: {
            trigger: catalystTrigger,
            cause: hitFirstEclipse ? 'first_eclipse' : 'round_start',
            destination,
            requestedCount,
            removedCount: removedIds.length,
            removedMajorCount,
            removedMinorCount,
            protectedImmediateCount,
            remainingDaysCount: days.length
          }
        })
      );
      if (destination === 'exile' && removedIds.length > 0) {
        newEvents.push(
          makeEvent(nextSeq(), turn, round, phase, state.ruleset.version, {
            actor: 'system',
            type: 'CardMoved',
            affectedCardIds: removedIds,
            source: command.type,
            reason: 'catalyst-exile-admin',
            visibility: 'admin_only',
            summary: `[Admin] Catalyst exiled ${removedIds.length} cards (${removedMajorCount} Courts): ${removedIds.map((id) => state.cards[id]!.shortLabel).join(', ')}.`,
            payload: { from: 'days', to: 'reserve', removedIds }
          })
        );
      }
    }
  }

  let outcome: GameOutcome | undefined = comboOutcome ?? state.outcome;
  if (phase !== 'GAME_OVER') {
    const midOutcome = evaluateCompletion(players, days, boardCenter, state.ruleset);
    if (midOutcome && midOutcome.reason === 'target_rank_reached') {
      outcome = midOutcome;
      phase = 'GAME_OVER';
      currentReading = null;
      newEvents.push(
        makeEvent(nextSeq(), turn, round, 'GAME_OVER', state.ruleset.version, {
          actor: 'system',
          type: 'GameCompleted',
          affectedCardIds: [],
          source: command.type,
          reason: midOutcome.reason,
          visibility: 'public',
          summary: midOutcome.summary,
          payload: { ...midOutcome }
        })
      );
    }
  } else {
    outcome = comboOutcome ?? evaluateCompletion(players, days, boardCenter, state.ruleset);
  }

  const allEvents = [...state.events, ...newEvents];
  const draftState: Omit<GameState, 'stateHash'> = {
    ...state,
    rngState,
    phase,
    round,
    turn,
    activePlayerIndex,
    activePlayerId,
    days,
    veil,
    reserve,
    catalystTriggered,
    nexusCycleCount,
    nexusOpenerPlayerId,
    board: {
      event: boardEvent,
      center: boardCenter,
      parallel: boardParallel
    },
    eventRevealed,
    centerRevealed,
    centerAbandoned,
    abandonedByPlayerId,
    discardedCenterThisTurn,
    currentReading,
    readingHistory,
    pendingEarthReorder,
    pendingMajorChainLock,
    pendingMajorContention,
    pendingReaderEventReward,
    deferredReaderEventReward,
    market,
    majorPending,
    players,
    status: outcome ? 'completed' : 'playing',
    outcome,
    events: allEvents,
    commandHistory: state.commandHistory
  };

  const stateHashAfter = computeStateHash(draftState);
  const commandRecord: CommandRecord = {
    index: state.commandHistory.length,
    command,
    stateHashBefore,
    stateHashAfter,
    eventSeqStart,
    eventSeqEnd: allEvents.length
  };

  const nextState: GameState = finalizeState({
    ...draftState,
    commandHistory: [...state.commandHistory, commandRecord]
  });

  return {
    ok: true,
    state: nextState,
    events: newEvents,
    commandRecord
  };
}

export interface ReplayStepSnapshot {
  readonly stepIndex: number;
  readonly command?: Command;
  readonly state: GameState;
  readonly stateHash: string;
}

export interface ReplayResult {
  readonly ok: boolean;
  readonly initialState: GameState;
  readonly finalState: GameState;
  readonly snapshots: readonly ReplayStepSnapshot[];
  readonly error?: ValidationError;
  readonly failedAtCommandIndex?: number;
}

export function replay(
  seed: string,
  ruleset: Ruleset,
  commands: readonly Command[],
  options: CreateGameOptions = {}
): ReplayResult {
  const initialState = createGame(ruleset, seed, options);
  const snapshots: ReplayStepSnapshot[] = [
    {
      stepIndex: 0,
      state: initialState,
      stateHash: initialState.stateHash
    }
  ];

  let current = initialState;
  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i]!;
    const result = dispatch(current, cmd);
    if (!result.ok) {
      return {
        ok: false,
        initialState,
        finalState: current,
        snapshots,
        error: result.error,
        failedAtCommandIndex: i
      };
    }
    current = result.state;
    snapshots.push({
      stepIndex: i + 1,
      command: cmd,
      state: current,
      stateHash: current.stateHash
    });
  }

  return {
    ok: true,
    initialState,
    finalState: current,
    snapshots
  };
}
