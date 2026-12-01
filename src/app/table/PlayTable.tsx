import { useEffect, useMemo, useState } from 'react';
import {
  canActivateHandElementalInPhase,
  canSpendReaderBonusInPhase,
  type BoardTargetSlot,
  type Command,
  type Element,
  type ElementalTimingPolicy,
  type GamePhase,
  type ProjectedGameView,
  type ProjectedPlayerView,
  type ReconciliationBreakdown,
  type StartingAceSelectionPolicy,
  type Viewer
} from '../../engine/index.js';
import { CardZoomModal } from '../components/CardZoomModal.js';
import type { AdvisorHighlightZone } from '../components/TutorialAdvisorBar.js';
import {
  TarotCard,
  type CardSkinMode,
  type ZoomInspectPayload
} from '../components/TarotCard.js';
import { VeilBrowser } from '../components/VeilBrowser.js';
import type { ElementalSelectionState, ElementalTargetContext } from '../elementalTargeting.js';
import type {
  EclipsePresentationBeat,
  EclipsePresentationSequenceItem
} from '../presentationSequence.js';
import type { PlayControlMode } from '../../sim/botController.js';
import { ActionDock } from './ActionDock.js';
import { EclipseStageBanner, EventPlaybackOverlay } from './EventPlaybackOverlay.js';
import { ImmediateFutureTray } from './ImmediateFutureTray.js';
import { PlayerIdentityBar } from './PlayerIdentityBar.js';
import { SharedBoard } from './SharedBoard.js';

function formatStartingAcePolicyLabel(policy?: StartingAceSelectionPolicy): string {
  switch (policy ?? 'fixed') {
    case 'random_opposite_color':
      return 'Aces: Random Opposite-Color';
    case 'random_distinct':
      return 'Aces: Random Distinct';
    default:
      return 'Aces: Fixed';
  }
}

const ELEMENT_BADGE_LABEL: Record<Element, string> = {
  air: '💨 Air · Shuffle',
  fire: '🔥 Fire · Burn',
  water: '💧 Water · Resurface',
  earth: '🪨 Earth · Reorder'
};

const TURN_STEPS_READING_FIRST = [
  { id: 'turn-start', label: 'Turn Start' },
  { id: 'board-set', label: 'Board Set' },
  { id: 'reading', label: '1. Reading' },
  { id: 'encounter', label: '2. Flip & Resolve' },
  { id: 'end', label: '3. End Turn' }
] as const;

const TURN_STEPS_PRE = [
  { id: 'turn-start', label: 'Turn Start' },
  { id: 'board-set', label: 'Board Set' },
  { id: 'elemental', label: '1. Play Effect' },
  { id: 'reading', label: '2. Reading' },
  { id: 'encounter', label: '3. Flip & Resolve' },
  { id: 'end', label: '4. End Turn' }
] as const;

const TURN_STEPS_POST = [
  { id: 'reading', label: '1. Reading' },
  { id: 'encounter', label: '2. Encounter' },
  { id: 'elemental', label: '3. Elemental Action' },
  { id: 'end', label: '4. End Turn' }
] as const;

function getTurnProgressIndex(phase: GamePhase, timing: ElementalTimingPolicy): number {
  if (timing === 'after_reading_before_reveal') {
    switch (phase) {
      case 'AWAITING_ABANDONED_CHOICE':
      case 'AWAITING_TARGET_SELECTION':
      case 'AWAITING_READING':
      case 'AWAITING_READING_DECISION':
      case 'AWAITING_EARTH_REORDER':
        return 2;
      case 'AWAITING_EVENT_RESOLUTION':
      case 'AWAITING_READER_EVENT_REWARD':
      case 'AWAITING_CENTER_DECISION':
      case 'AWAITING_HAND_DISCARD':
        return 3;
      case 'READY_TO_END_TURN':
      case 'GAME_OVER':
        return 4;
      default:
        return 0;
    }
  }
  if (timing === 'before_reading') {
    switch (phase) {
      case 'AWAITING_ELEMENTAL_ACTION':
      case 'AWAITING_EARTH_REORDER':
        return 2;
      case 'AWAITING_ABANDONED_CHOICE':
      case 'AWAITING_READING':
      case 'AWAITING_READING_DECISION':
        return 3;
      case 'AWAITING_EVENT_RESOLUTION':
      case 'AWAITING_READER_EVENT_REWARD':
      case 'AWAITING_CENTER_DECISION':
      case 'AWAITING_HAND_DISCARD':
        return 4;
      case 'READY_TO_END_TURN':
      case 'GAME_OVER':
        return 5;
      default:
        return 0;
    }
  }
  switch (phase) {
    case 'AWAITING_ABANDONED_CHOICE':
    case 'AWAITING_READING':
    case 'AWAITING_READING_DECISION':
      return 0;
    case 'AWAITING_EVENT_RESOLUTION':
    case 'AWAITING_CENTER_DECISION':
    case 'AWAITING_HAND_DISCARD':
      return 1;
    case 'AWAITING_ELEMENTAL_ACTION':
    case 'AWAITING_EARTH_REORDER':
      return 2;
    case 'READY_TO_END_TURN':
    case 'GAME_OVER':
      return 3;
    default:
      return 0;
  }
}

export function PlayTable({
  view,
  viewer,
  controlMode,
  humanPlayerId,
  isBotActing,
  lastBotSummary,
  activePlayer,
  canActAsActivePlayer,
  canActAsReader,
  isViewingHistory,
  currentStepIndex,
  maxStepIndex,
  liveReconciliation,
  selectedSacrificeIds,
  elementalSelection,
  elementalCtx,
  daysBrowserOpen,
  veilTrayOpen,
  onToggleDaysBrowser,
  onOpenDaysBrowser,
  onToggleVeilTray,
  onReturnToLive,
  onSwitchViewer,
  onToggleSacrifice,
  onClearSacrifices,
  onSelectHandCardForElemental,
  onSelectBonusForElemental,
  onCancelElemental,
  onClickDaysZone,
  onClickBoardSlot,
  onToggleVeilCard,
  onUpdateElementalSelection,
  onSendCommand,
  onAskBotForOffer,
  botMarketMessage,
  activePresentationItem,
  activePresentationBeat,
  onAcknowledgeEclipse,
  onSkipPresentationStage,
  onSkipAllPresentation,
  onPlayAnotherSeed,
  onWatchFullReplay,
  advisorHighlightZone = null
}: {
  view: ProjectedGameView;
  viewer: Viewer;
  controlMode: PlayControlMode;
  humanPlayerId: string;
  isBotActing: boolean;
  lastBotSummary: string | null;
  activePlayer: ProjectedPlayerView;
  canActAsActivePlayer: boolean;
  canActAsReader: boolean;
  isViewingHistory: boolean;
  currentStepIndex: number;
  maxStepIndex: number;
  liveReconciliation: ReconciliationBreakdown | null;
  selectedSacrificeIds: readonly string[];
  elementalSelection: ElementalSelectionState;
  elementalCtx: ElementalTargetContext;
  daysBrowserOpen: boolean;
  veilTrayOpen: boolean;
  onToggleDaysBrowser: () => void;
  onOpenDaysBrowser: () => void;
  onToggleVeilTray: () => void;
  onReturnToLive: () => void;
  onSwitchViewer: (next: Viewer) => void;
  onToggleSacrifice: (cardId: string) => void;
  onClearSacrifices: () => void;
  onSelectHandCardForElemental: (cardId: string) => void;
  onSelectBonusForElemental: (bonusId: string) => void;
  onCancelElemental: () => void;
  onClickDaysZone: () => void;
  onClickBoardSlot: (slot: BoardTargetSlot) => void;
  onToggleVeilCard: (cardId: string) => void;
  onUpdateElementalSelection: (patch: Partial<ElementalSelectionState>) => void;
  onSendCommand: (cmd: Command) => void;
  onAskBotForOffer?: () => void;
  botMarketMessage?: string | null;
  activePresentationItem: EclipsePresentationSequenceItem | null;
  activePresentationBeat: EclipsePresentationBeat | null;
  onAcknowledgeEclipse: () => void;
  onSkipPresentationStage: () => void;
  onSkipAllPresentation: () => void;
  onPlayAnotherSeed: () => void;
  onWatchFullReplay: () => void;
  advisorHighlightZone?: AdvisorHighlightZone;
}) {
  const isPresenting = Boolean(activePresentationItem && activePresentationBeat);
  const isHumanVsBot = controlMode === 'human-vs-bot';
  const isElementalWindow =
    !isPresenting &&
    view.ruleset.features.elementalEffects &&
    (view.phase === 'AWAITING_ELEMENTAL_ACTION' ||
      ((view.phase === 'AWAITING_READING_DECISION' ||
        view.phase === 'AWAITING_TARGET_SELECTION') &&
        canActivateHandElementalInPhase(view.phase, view.ruleset))) &&
    canActAsActivePlayer &&
    !isBotActing;
  const isBonusWindow =
    !isPresenting &&
    canSpendReaderBonusInPhase(view.phase, view.ruleset) &&
    canActAsActivePlayer &&
    !isBotActing;

  const [revealedHandMode, setRevealedHandMode] = useState<'sacrifice' | 'elemental'>('sacrifice');
  const [selectedExchangeCardId, setSelectedExchangeCardId] = useState<string | null>(null);
  const [cardSkin, setCardSkin] = useState<CardSkinMode>('illustrated');
  const [zoomCard, setZoomCard] = useState<ZoomInspectPayload | null>(null);
  useEffect(() => {
    setSelectedExchangeCardId(null);
  }, [view.phase, view.turn, view.pendingReaderEventReward?.eventCard.id]);
  const canUseRevealedBoardHandElemental =
    view.phase === 'AWAITING_EVENT_RESOLUTION' &&
    Boolean(view.ruleset.allowRevealedBoardElemental) &&
    view.ruleset.features.elementalEffects &&
    canActAsActivePlayer &&
    !isBotActing &&
    !activePlayer.effectUsedThisTurn &&
    activePlayer.hand !== null &&
    activePlayer.hand.length > 0;

  useEffect(() => {
    if (!canUseRevealedBoardHandElemental) {
      setRevealedHandMode('sacrifice');
    }
  }, [canUseRevealedBoardHandElemental, view.phase, view.turn]);

  const isRevealedElementalActive =
    canUseRevealedBoardHandElemental && revealedHandMode === 'elemental';

  const canTargetZones =
    !isPresenting &&
    (isElementalWindow ||
      isRevealedElementalActive ||
      (isBonusWindow && elementalSelection.sourceKind === 'bonus'));

  const [earthPeekOrder, setEarthPeekOrder] = useState<string[]>([]);
  const earthPeekKey = view.pendingEarthReorder?.cards?.map((c) => c.id).join(',') ?? '';
  useEffect(() => {
    setEarthPeekOrder(earthPeekKey ? earthPeekKey.split(',') : []);
  }, [earthPeekKey]);

  const movePeekCard = (fromIdx: number, dir: -1 | 1) => {
    const toIdx = fromIdx + dir;
    if (toIdx < 0 || toIdx >= earthPeekOrder.length) return;
    setEarthPeekOrder((prev) => {
      const next = [...prev];
      const tmp = next[fromIdx]!;
      next[fromIdx] = next[toIdx]!;
      next[toIdx] = tmp;
      return next;
    });
  };

  const focusedPlayer =
    viewer.role === 'player'
      ? view.players.find((p) => p.id === viewer.playerId) ?? activePlayer
      : isHumanVsBot
        ? view.players.find((p) => p.id === humanPlayerId) ?? activePlayer
        : activePlayer;

  const focusedHandHasCards = focusedPlayer.hand !== null && focusedPlayer.hand.length > 0;
  const canSelectSacrifice =
    !isPresenting &&
    view.phase === 'AWAITING_EVENT_RESOLUTION' &&
    liveReconciliation?.reality !== 'treasure' &&
    liveReconciliation?.reality !== 'major_resonance' &&
    !isRevealedElementalActive &&
    focusedPlayer.id === view.activePlayerId &&
    canActAsActivePlayer &&
    !isBotActing;

  const needsHandDiscard =
    !isPresenting &&
    view.phase === 'AWAITING_HAND_DISCARD' &&
    focusedPlayer.id === view.activePlayerId &&
    canActAsActivePlayer &&
    !isBotActing;

  const canSelectEventRewardExchange =
    !isPresenting &&
    view.phase === 'AWAITING_READER_EVENT_REWARD' &&
    view.pendingReaderEventReward?.mode === 'exchange' &&
    focusedPlayer.id === view.pendingReaderEventReward.readerId &&
    (!isHumanVsBot || focusedPlayer.id === humanPlayerId) &&
    !isBotActing &&
    focusedHandHasCards;

  const canPickElementalHandCard =
    !isPresenting &&
    (isElementalWindow || isRevealedElementalActive) &&
    focusedPlayer.id === view.activePlayerId &&
    !focusedPlayer.effectUsedThisTurn &&
    focusedHandHasCards;

  const turnSteps =
    view.ruleset.elementalTiming === 'after_reading_before_reveal'
      ? TURN_STEPS_READING_FIRST
      : view.ruleset.elementalTiming === 'before_reading'
        ? TURN_STEPS_PRE
        : TURN_STEPS_POST;
  const progressIndex = getTurnProgressIndex(view.phase, view.ruleset.elementalTiming);
  const activeElement = elementalCtx.activeElement;

  const recentNoticeEvent = useMemo(() => {
    for (let i = view.events.length - 1; i >= Math.max(0, view.events.length - 10); i--) {
      const ev = view.events[i]!;
      if (
        ev.type === 'ElementalEffectResolved' ||
        ev.type === 'CatalystTriggered' ||
        ev.type === 'TreasureClaimed' ||
        ev.type === 'AbandonedCardClaimed' ||
        ev.type === 'AbandonedCardDeclined' ||
        ev.type === 'MajorContentionResolved' ||
        ev.type === 'ReaderEventRewardClaimed' ||
        ev.type === 'ReaderEventRewardDeclined' ||
        ev.type === 'TradeAccepted' ||
        ev.type === 'TradeRejected'
      ) {
        return ev;
      }
    }
    return null;
  }, [view.events]);

  // Compact readable Bot Turn Recap (last 3 meaningful public beats from Bot so players don't need the raw Log)
  const botTurnRecap = useMemo(() => {
    if (!isHumanVsBot) return [] as string[];
    const bot = view.players.find((p) => p.id !== humanPlayerId);
    if (!bot) return [] as string[];
    const beats: string[] = [];
    for (let i = view.events.length - 1; i >= 0 && beats.length < 3; i--) {
      const ev = view.events[i]!;
      if (ev.actor !== bot.id) continue;
      if (
        ev.type === 'ElementalEffectResolved' ||
        ev.type === 'ReadingGiven' ||
        ev.type === 'CenterDiscarded' ||
        ev.type === 'TreasureClaimed' ||
        ev.type === 'BarrierReconciled' ||
        ev.type === 'TrialPassed' ||
        ev.type === 'CenterAbandoned' ||
        ev.type === 'AbandonedCardClaimed' ||
        ev.type === 'EvolutionChainCompleted' ||
        ev.type === 'LineageEvolved' ||
        ev.type === 'EclipseFormed' ||
        ev.type === 'ReaderEventRewardClaimed' ||
        ev.type === 'TradeAccepted'
      ) {
        beats.push(ev.summary);
      }
    }
    return beats.reverse();
  }, [view.events, view.players, isHumanVsBot, humanPlayerId]);

  return (
    <section className="panel table-panel table-panel-big">
      {/* Full-Art High-Res Card Zoom Lightbox */}
      <CardZoomModal card={zoomCard} onClose={() => setZoomCard(null)} />

      {/* Paused Eclipse Resolution Spotlight (shown on `eclipse` beat while paired Courts remain visible on staged Board) */}
      <EventPlaybackOverlay
        item={activePresentationItem}
        beat={activePresentationBeat}
        cardSkin={cardSkin}
        onAcknowledge={onAcknowledgeEclipse}
        onSkipAll={onSkipAllPresentation}
      />

      {/* Compact Table Header */}
      <div className="table-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <strong className="table-brand">NEXUS ECLIPSE</strong>
          <span className="badge badge-ok">
            {controlMode === 'human-vs-bot'
              ? 'Human vs Bot'
              : controlMode === 'hotseat'
                ? 'Hotseat (2P)'
                : 'Auto-Sim'}
          </span>
          <span className="badge">
            Round {view.round} · Turn {view.turn}
          </span>
          <span
            className="badge"
            data-testid="starting-ace-policy-badge"
            title="Active Starting Aces setup policy (configurable in Rules)"
          >
            {formatStartingAcePolicyLabel(view.ruleset.startingAceSelection)}
          </span>
          {view.ruleset.selectableReadingTarget && (
            <span
              className="badge badge-ok"
              data-testid="selectable-target-badge"
              title="Feature branch: choose Left or Center as the Reading target when both hold concealed Minors"
            >
              🎯 Pick Target (L/C)
            </span>
          )}
          {view.ruleset.catalystTrigger && view.ruleset.catalystTrigger !== 'off' && (
            <span
              className={`badge ${view.catalystTriggered ? 'badge-warn' : ''}`}
              data-testid="catalyst-status-badge"
              title="Experimental Catalyst pacing setting (configurable in Rules)"
            >
              {view.catalystTriggered
                ? `⚡ Catalyst Fired (-${view.ruleset.catalystCardCount ?? 9})`
                : `⚡ Catalyst: ${
                    view.ruleset.catalystTrigger === 'first_eclipse'
                      ? '1st Eclipse'
                      : view.ruleset.catalystTrigger === 'round_2_start'
                        ? 'Round 2'
                        : view.ruleset.catalystTrigger === 'round_3_start'
                          ? 'Round 3'
                          : '1st Eclipse / R3'
                  } (-${view.ruleset.catalystCardCount ?? 9})`}
            </span>
          )}
          {viewer.role === 'admin' && (
            <span className="badge badge-warn">Admin God Mode (Inspector)</span>
          )}
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className="btn btn-sm"
            data-testid="card-skin-toggle-btn"
            onClick={() => setCardSkin((s) => (s === 'illustrated' ? 'classic' : 'illustrated'))}
            title="Switch between Illustrated Sun & Moon Tarot cards and Classic Minimal frames"
          >
            {cardSkin === 'illustrated' ? '🎨 Sun & Moon Art' : '♠ Classic Minimal'}
          </button>
          {lastBotSummary && isHumanVsBot && (
            <span className="bot-activity-chip" title={lastBotSummary}>
              🤖 {lastBotSummary}
            </span>
          )}
          <span className="badge">
            {view.ruleset.features.tradingMarket && view.ruleset.marketFrequencyRounds > 0
              ? `Market: Every ${view.ruleset.marketFrequencyRounds} Rounds`
              : 'Market: Off'}
          </span>
        </div>
      </div>

      {isViewingHistory && (
        <div className="banner-warn">
          <strong>Inspecting History (Step {currentStepIndex}/{maxStepIndex}):</strong> Read-only
          view — live state untouched.{' '}
          <button type="button" className="btn btn-sm" onClick={onReturnToLive}>
            Return to Live
          </button>
        </div>
      )}

      {recentNoticeEvent && view.status === 'playing' && (
        <div className="table-recent-beat" data-testid="recent-beat-banner">
          <span className="badge">Latest Beat</span>
          <span>{recentNoticeEvent.summary}</span>
        </div>
      )}

      {isHumanVsBot && botTurnRecap.length > 0 && view.status === 'playing' && (
        <div className="bot-recap-strip" data-testid="bot-recap-strip">
          <span className="badge">🤖 Bot Recap</span>
          <span className="bot-recap-text">{botTurnRecap.join(' · ')}</span>
        </div>
      )}

      {/* PLAYER IDENTITY BAR WITH PERSISTENT ECLIPSE TROPHIES & CLICKABLE READER BONUS */}
      <PlayerIdentityBar
        view={view}
        controlMode={controlMode}
        humanPlayerId={humanPlayerId}
        isBotActing={isBotActing}
        cardSkin={cardSkin}
        advisorHighlightZone={advisorHighlightZone}
        onZoomCard={setZoomCard}
        onQuickActivateBonus={(bonusId) => {
          onSelectBonusForElemental(bonusId);
          onOpenDaysBrowser();
        }}
      />

      {/* ACTIVE LEVEL 2 MAJOR EFFECTS BANNER */}
      {view.activeMajorEffects.length > 0 && (
        <div className="active-majors-strip" data-testid="active-majors-strip">
          <span className="badge badge-warn">
            ★ Active Lead Major{view.board.parallel.length > 1 ? ' (Newest Awake)' : ''}
          </span>
          {view.activeMajorEffects.map((m) => (
            <span key={m.id} className="active-major-item">
              <strong>{m.title}:</strong> {m.abilitySummary}
            </span>
          ))}
        </div>
      )}

      {/* SHARED TABLE ZONES (DECK OF DAYS · EVENT/CENTER/PARALLEL · VEIL) */}
      <SharedBoard
        view={view}
        canTargetZones={canTargetZones}
        canPickReadingTarget={
          !isPresenting &&
          view.phase === 'AWAITING_TARGET_SELECTION' &&
          canActAsActivePlayer &&
          !isBotActing &&
          !elementalCtx.activeElement
        }
        cardSkin={cardSkin}
        elementalSelection={elementalSelection}
        elementalCtx={elementalCtx}
        daysBrowserOpen={daysBrowserOpen}
        veilTrayOpen={veilTrayOpen}
        presentationHighlightZone={activePresentationBeat?.highlightZone ?? null}
        advisorHighlightZone={advisorHighlightZone}
        eclipsePairingActive={
          activePresentationBeat?.kind === 'arrival' ||
          activePresentationBeat?.kind === 'eclipse'
        }
        onToggleDaysBrowser={onToggleDaysBrowser}
        onToggleVeilTray={onToggleVeilTray}
        onClickDaysZone={onClickDaysZone}
        onClickBoardSlot={onClickBoardSlot}
        onZoomCard={setZoomCard}
        onChooseReadingTarget={(slot) =>
          onSendCommand({
            type: 'ChooseReadingTarget',
            playerId: view.activePlayerId,
            slot
          })
        }
      />

      {/* INTERACTIVE IMMEDIATE FUTURE (#1–#3) & DECK OF DAYS BROWSER */}
      {daysBrowserOpen && (
        <ImmediateFutureTray
          view={view}
          viewer={viewer}
          canTargetDays={canTargetZones && elementalCtx.eligibleZones.days}
          elementalSelection={elementalSelection}
          elementalCtx={elementalCtx}
          onSelectDaysCount={(cnt) =>
            onUpdateElementalSelection({
              daysSelected: true,
              daysCount: cnt
            })
          }
          onClose={onToggleDaysBrowser}
        />
      )}

      {/* VEIL BROWSER (AUTO-OPENS FOR WATER) */}
      {(veilTrayOpen || (activeElement === 'water' && canTargetZones)) && (
        <VeilBrowser
          view={view}
          isWaterMode={activeElement === 'water' && canTargetZones}
          elementalSelection={elementalSelection}
          elementalCtx={elementalCtx}
          onToggleVeilCard={onToggleVeilCard}
          onClose={onToggleVeilTray}
        />
      )}

      {/* TURN PROGRESS STEPPER (TURN START -> BOARD SET -> 1. ELEMENTAL PREP -> 2. READING -> 3. ENCOUNTER -> 4. END TURN) */}
      {view.phase !== 'AWAITING_MARKET' && (
        <div className="turn-stepper" aria-label="Turn progress">
        {turnSteps.map((step, idx) => {
          const isCurrent = idx === progressIndex && view.status === 'playing';
          const isDone = idx < progressIndex || view.status === 'completed';
          return (
            <div key={step.id} className="turn-stepper-item">
              <span
                className={`turn-step-pill ${
                  isCurrent ? 'step-current' : isDone ? 'step-done' : ''
                }`}
              >
                {isDone ? '✓ ' : ''}
                {step.label}
              </span>
              {idx < turnSteps.length - 1 && (
                <span className="turn-step-arrow" aria-hidden="true">
                  →
                </span>
              )}
            </div>
          );
        })}

        {view.ruleset.features.elementalEffects && view.status === 'playing' && (
          <span
            className={`badge ${!activePlayer.effectUsedThisTurn ? 'badge-ok' : ''}`}
            style={{ marginLeft: 'auto' }}
          >
            {view.ruleset.maxElementalActionsPerTurn === 'unlimited'
              ? `Elemental chaining ON (${activePlayer.elementalActionsUsedThisTurn} used)`
              : (view.ruleset.maxElementalActionsPerTurn ?? 1) > 1
                ? `${Math.max(
                    0,
                    (view.ruleset.maxElementalActionsPerTurn as number) -
                      activePlayer.elementalActionsUsedThisTurn
                  )}/${view.ruleset.maxElementalActionsPerTurn} elemental actions left`
                : activePlayer.effectUsedThisTurn
                  ? 'Effect Used'
                  : '1 Effect Ready'}
          </span>
        )}
      </div>
      )}

      {/* INTENT-DRIVEN ACTION DOCK (OR STAGED ECLIPSE SEQUENCE BANNER DURING AUTO-TIMED BEATS) */}
      {activePresentationItem && activePresentationBeat && activePresentationBeat.kind !== 'eclipse' ? (
        <EclipseStageBanner
          item={activePresentationItem}
          beat={activePresentationBeat}
          onSkipToNext={onSkipPresentationStage}
          onSkipAll={onSkipAllPresentation}
        />
      ) : (
        <div className={advisorHighlightZone === 'action-dock' ? 'advisor-spotlight advisor-spotlight-wrap' : ''}>
          <ActionDock
            view={view}
            controlMode={controlMode}
            humanPlayerId={humanPlayerId}
            activePlayer={activePlayer}
            focusedPlayer={focusedPlayer}
            canActAsActivePlayer={canActAsActivePlayer && !isPresenting}
            canActAsReader={canActAsReader && !isPresenting}
            isBotActing={isBotActing}
            liveReconciliation={liveReconciliation}
            selectedSacrificeIds={selectedSacrificeIds}
            selectedExchangeCardId={selectedExchangeCardId}
            revealedHandMode={revealedHandMode}
            canUseRevealedBoardHandElemental={canUseRevealedBoardHandElemental && !isPresenting}
            isRevealedElementalActive={isRevealedElementalActive}
            isBonusWindow={isBonusWindow}
            elementalSelection={elementalSelection}
            elementalCtx={elementalCtx}
            earthPeekOrder={earthPeekOrder}
            onMovePeekCard={movePeekCard}
            onSetRevealedHandMode={setRevealedHandMode}
            onClearSacrifices={onClearSacrifices}
            onSelectBonusForElemental={onSelectBonusForElemental}
            onCancelElemental={onCancelElemental}
            onUpdateElementalSelection={onUpdateElementalSelection}
            onOpenDaysBrowser={onOpenDaysBrowser}
            onSwitchViewer={(next) => onSwitchViewer(next)}
            onSendCommand={onSendCommand}
            onAskBotForOffer={onAskBotForOffer}
            botMarketMessage={botMarketMessage}
            onPlayAnotherSeed={onPlayAnotherSeed}
            onWatchFullReplay={onWatchFullReplay}
          />
        </div>
      )}

      {/* HAND AREA (HIDDEN DURING MARKET SINCE MARKET HAS ITS OWN OFFER HAND) */}
      {view.phase !== 'AWAITING_MARKET' && (
        <div
          className={`hand-area ${canPickElementalHandCard ? 'hand-area-elemental' : ''} ${
            advisorHighlightZone === 'hand' ? 'advisor-spotlight' : ''
          }`}
        >
          <div className="hand-area-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong>
                {isHumanVsBot && focusedPlayer.id === humanPlayerId
                  ? `Your hand (${focusedPlayer.handCount}/${view.ruleset.maxHandSize})`
                  : `${focusedPlayer.name}'s hand (${focusedPlayer.handCount}/${view.ruleset.maxHandSize})`}
              </strong>
              {canPickElementalHandCard && (
                <span className="badge badge-ok" data-testid="hand-mode-badge">
                  {isRevealedElementalActive
                    ? 'PLAY EFFECT — Click a Card'
                    : 'PLAY EFFECT — Click a Card'}
                </span>
              )}
              {canSelectSacrifice && (
                <span className="badge badge-warn" data-testid="hand-mode-badge">
                  PAY COST — Click Card(s) to Spend
                </span>
              )}
              {canSelectEventRewardExchange && view.pendingReaderEventReward && (
                <span className="badge badge-warn" data-testid="hand-mode-badge">
                  SWAP — Click 1 Card to Trade for {view.pendingReaderEventReward.eventCard.shortLabel}
                </span>
              )}
            </div>
            <span className="brand-sub">
              {canSelectEventRewardExchange
                ? 'Pick 1 card from your hand to send to the Veil in exchange for the Event card'
                : canSelectSacrifice
                  ? 'Click card(s) to spend toward the obstacle cost'
                  : needsHandDiscard
                    ? 'Click a card to discard to the Veil'
                    : canPickElementalHandCard
                      ? 'Click a card to use its element (goes to Veil)'
                      : ''}
            </span>
          </div>

          {focusedPlayer.hand === null ? (
            <div className="badge">Hidden ({focusedPlayer.handCount} cards)</div>
          ) : focusedPlayer.hand.length === 0 ? (
            <div className="brand-sub">Hand is empty.</div>
          ) : (
            <div className="hand-cards-grid hand-cards-tarot">
              {focusedPlayer.hand.map((card) => {
                const isSelectedForSac = canSelectSacrifice && selectedSacrificeIds.includes(card.id);
                const isSelectedForExchange =
                  canSelectEventRewardExchange && selectedExchangeCardId === card.id;
                const isSelectedForEl =
                  canPickElementalHandCard &&
                  elementalSelection.sourceKind === 'hand' &&
                  elementalSelection.sourceCardId === card.id;
                return (
                  <TarotCard
                    key={card.id}
                    card={card}
                    size="hand"
                    skin={cardSkin}
                    statusTag={
                      canSelectEventRewardExchange
                        ? isSelectedForExchange
                          ? '✓ SWAP → VEIL'
                          : 'CLICK TO SWAP'
                        : canSelectSacrifice
                          ? isSelectedForSac
                            ? '✓ SACRIFICE'
                            : 'CLICK TO SPEND'
                          : needsHandDiscard
                            ? 'CLICK TO DISCARD'
                            : isSelectedForEl
                              ? '✓ EFFECT ACTIVE'
                              : undefined
                    }
                    subtitle={card.element ? ELEMENT_BADGE_LABEL[card.element] : undefined}
                    selected={isSelectedForSac || isSelectedForEl || isSelectedForExchange}
                    highlighted={canPickElementalHandCard || canSelectSacrifice || canSelectEventRewardExchange}
                    onZoom={setZoomCard}
                    onClick={
                      canSelectEventRewardExchange
                        ? () =>
                            setSelectedExchangeCardId((prev) => (prev === card.id ? null : card.id))
                        : canSelectSacrifice
                          ? () => onToggleSacrifice(card.id)
                          : needsHandDiscard
                            ? () =>
                                onSendCommand({
                                  type: 'DiscardHandCard',
                                  playerId: focusedPlayer.id,
                                  cardId: card.id
                                })
                            : canPickElementalHandCard
                              ? () => onSelectHandCardForElemental(card.id)
                              : undefined
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
