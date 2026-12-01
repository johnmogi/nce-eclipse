import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildExportBundle,
  checkInvariants,
  cloneRulesetWithOverrides,
  createGame,
  dispatch,
  evaluateReconciliation,
  formatEventsAsText,
  projectView,
  replay,
  RULESET_PRESETS,
  type BoardTargetSlot,
  type Card,
  type Command,
  type ExportBundle,
  type GameState,
  type PlayerState,
  type Ruleset,
  type Viewer
} from '../engine/index.js';
import type { AgentPolicyId } from '../sim/agents.js';
import {
  advanceAutomatedStepsUntilHumanTurn,
  chooseFairBotMarketOffer,
  getAutomatedActorId,
  runOneAutomatedStep,
  type HumanVsBotConfig,
  type PlayControlMode
} from '../sim/botController.js';
import { runSimulationBatch, type BatchSimulationSummary } from '../sim/runner.js';
import { DeckView } from './components/DeckView.js';
import { InspectorDrawer } from './components/InspectorDrawer.js';
import { MainMenu } from './components/MainMenu.js';
import { RulesView, type RulesDraftState } from './components/RulesView.js';
import { SavedGamesPanel } from './components/SavedGamesPanel.js';
import { SimulationLabView } from './components/SimulationLabView.js';
import { SplashScreen } from './components/SplashScreen.js';
import {
  TutorialAdvisorBar,
  type AdvisorHighlightZone
} from './components/TutorialAdvisorBar.js';
import { PlayTable } from './table/PlayTable.js';
import {
  getElementalTargetContext,
  INITIAL_ELEMENTAL_SELECTION,
  selectBonusForElemental,
  selectHandCardForElemental,
  toggleBoardSlotSelection,
  toggleDaysZoneSelection,
  toggleVeilTargetSelection,
  type ElementalSelectionState
} from './elementalTargeting.js';
import {
  buildEclipsePresentationQueue,
  type EclipsePresentationSequenceItem
} from './presentationSequence.js';
import {
  createSessionId,
  deleteSavedSession,
  listSavedSessions,
  saveSessionRecord,
  type PersistedSession
} from './storage.js';

type ActiveTab = 'play' | 'deck' | 'rules' | 'lab';

const DEFAULT_PRESET_ID = 'nexus-92-sun-moon';
const DEFAULT_SEED = 'eclipse-me-001';
const HUMAN_PLAYER_ID = 'p1';

function generateFreshSeed(): string {
  const token = Math.random().toString(36).slice(2, 7);
  return `eclipse-${token}`;
}

function rulesetToDraft(r: Ruleset): RulesDraftState {
  return {
    colors: r.allowedEvolutionColors,
    jump: r.maxEvolutionJump,
    tieBreak: r.evolutionTieBreak,
    startingAceSelection: r.startingAceSelection ?? 'fixed',
    catalystTrigger: r.catalystTrigger ?? 'off',
    catalystCardCount: r.catalystCardCount ?? 9,
    catalystDestination: r.catalystDestination ?? 'veil',
    selectableReadingTarget: Boolean(r.selectableReadingTarget),
    startHand: r.startingHandSize,
    maxHand: r.maxHandSize,
    preventSetupEvolution: Boolean(r.preventSetupEvolution),
    replaceCenterOnDiscard: Boolean(r.replaceCenterOnDiscard),
    emptyChamberMode: Boolean(r.emptyChamberMode),
    readerBonusAnytimeOnTurn: Boolean(r.readerBonusAnytimeOnTurn),
    readerBonusOnAbandon: r.readerBonusOnAbandon,
    readerBonusPolicy: r.readerBonusPolicy,
    readerBonusConsumesTurnAction: r.readerBonusConsumesTurnAction,
    rotateEventOnCenterDiscard: r.rotateEventOnCenterDiscard,
    elementalTiming: r.elementalTiming,
    maxElementalActionsPerTurn: r.maxElementalActionsPerTurn ?? 1,
    waterResurfaceDestination: r.waterResurfaceDestination,
    elementalNativePrimaryBonusVP: r.elementalNativePrimaryBonusVP,
    trialTarget: r.trialTargetElement,
    trialBonusVP: r.trialAdvantageBonusVP,
    hintsEnabled: r.readingTierHintsEnabled
  };
}

function createInitialPlayState(
  ruleset: Ruleset,
  seed: string,
  config: HumanVsBotConfig
): { state: GameState; initialBotNote: string | null } {
  const fresh = createGame(ruleset, seed);
  if (config.mode !== 'human-vs-bot') {
    return { state: fresh, initialBotNote: null };
  }
  // In Human vs Bot, Bot (p2) automatically delivers Turn 1's opening reading so Player 1 can play immediately!
  const advanced = advanceAutomatedStepsUntilHumanTurn(fresh, config, 8);
  const lastEvent = advanced.state.events[advanced.state.events.length - 1];
  return {
    state: advanced.state,
    initialBotNote: advanced.executed.length > 0 && lastEvent ? lastEvent.summary : null
  };
}

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [tab, setTab] = useState<ActiveTab>('play');
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);

  // D1.2 Default: Human (p1) vs Autonomous Bot (p2)
  const [controlMode, setControlMode] = useState<PlayControlMode>('human-vs-bot');
  const [fastTestAutoHumanReading, setFastTestAutoHumanReading] = useState<boolean>(false);
  const [botPolicy, setBotPolicy] = useState<AgentPolicyId>('bluffing-rival');
  const [autoPlayMs, setAutoPlayMs] = useState<number>(600);
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false);

  const [ruleset, setRuleset] = useState<Ruleset>(RULESET_PRESETS[DEFAULT_PRESET_ID]!);
  const [seed, setSeed] = useState<string>(DEFAULT_SEED);

  const initialBoot = useMemo(
    () =>
      createInitialPlayState(RULESET_PRESETS[DEFAULT_PRESET_ID]!, DEFAULT_SEED, {
        mode: 'human-vs-bot',
        humanPlayerId: HUMAN_PLAYER_ID,
        botPolicy: 'bluffing-rival',
        fastTestAutoHumanReading: false
      }),
    []
  );

  const [liveState, setLiveState] = useState<GameState>(initialBoot.state);
  const [bootCommandCount, setBootCommandCount] = useState<number>(
    initialBoot.state.commandHistory.length
  );
  const [lastBotSummary, setLastBotSummary] = useState<string | null>(initialBoot.initialBotNote);
  const [viewer, setViewer] = useState<Viewer>({ role: 'player', playerId: HUMAN_PLAYER_ID });
  const [timelineStep, setTimelineStep] = useState<number | null>(null);
  const [presentation, setPresentation] = useState<{
    readonly queue: readonly EclipsePresentationSequenceItem[];
    readonly itemIndex: number;
    readonly beatIndex: number;
  } | null>(null);

  // Direct card-to-zone interaction state
  const [selectedSacrificeIds, setSelectedSacrificeIds] = useState<string[]>([]);
  const [elementalSelection, setElementalSelection] = useState<ElementalSelectionState>(
    INITIAL_ELEMENTAL_SELECTION
  );
  const [daysBrowserOpen, setDaysBrowserOpen] = useState<boolean>(false);
  const [veilTrayOpen, setVeilTrayOpen] = useState<boolean>(false);
  const [savesOpen, setSavesOpen] = useState<boolean>(false);
  const [toolsOpen, setToolsOpen] = useState<boolean>(false);
  const [botMarketMessage, setBotMarketMessage] = useState<string | null>(null);
  const [currentSessionId, setCurrentSessionId] = useState<string>(() => createSessionId('auto'));
  const [savedSessions, setSavedSessions] = useState<PersistedSession[]>([]);
  const [resumeBannerDismissed, setResumeBannerDismissed] = useState<boolean>(false);

  const [storageKind, setStorageKind] = useState<string>('local');
  const [notice, setNotice] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  // Entry experience: Short Splash -> Pre-Game Main Menu -> Tabletop (bypassed cleanly via ?table=1)
  const [entryScreen, setEntryScreen] = useState<'splash' | 'menu' | 'app'>(() => {
    if (typeof window === 'undefined') return 'app';
    const params = new URLSearchParams(window.location.search);
    if (params.get('table') === '1' || params.get('direct') === '1') return 'app';
    if (params.get('menu') === '1') return 'menu';
    try {
      if (window.sessionStorage.getItem('nce.splashSeen') === '1') return 'menu';
    } catch {
      // ignore storage errors
    }
    return 'splash';
  });
  const [advisorVisible, setAdvisorVisible] = useState<boolean>(false);
  const [advisorHighlightZone, setAdvisorHighlightZone] = useState<AdvisorHighlightZone>(null);
  const [crtMode, setCrtMode] = useState<boolean>(false);

  const [rulesDraft, setRulesDraft] = useState<RulesDraftState>(() =>
    rulesetToDraft(RULESET_PRESETS[DEFAULT_PRESET_ID]!)
  );
  const [draftSeedInput, setDraftSeedInput] = useState<string>(DEFAULT_SEED);

  // Batch simulation lab state
  const [simRuns, setSimRuns] = useState<number>(500);
  const [simPolicy, setSimPolicy] = useState<AgentPolicyId>('bluffing-rival');
  const [simSeedPrefix, setSimSeedPrefix] = useState<string>('lab-md1');
  const [simSummary, setSimSummary] = useState<BatchSimulationSummary | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hydratedRef = useRef(false);

  const hvbConfig: HumanVsBotConfig = useMemo(
    () => ({
      mode: controlMode,
      humanPlayerId: HUMAN_PLAYER_ID,
      botPolicy,
      fastTestAutoHumanReading
    }),
    [controlMode, botPolicy, fastTestAutoHumanReading]
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.crt = crtMode ? 'on' : 'off';
  }, [crtMode]);

  useEffect(() => {
    if (!advisorVisible || tab !== 'play') {
      setAdvisorHighlightZone(null);
    }
  }, [advisorVisible, tab]);

  useEffect(() => {
    let cancelled = false;
    void listSavedSessions().then((all) => {
      if (cancelled) return;
      hydratedRef.current = true;
      const valid = all.filter((saved) => {
        const expectedVersion = RULESET_PRESETS[saved.ruleset.id]?.version;
        if (
          expectedVersion &&
          saved.ruleset.version !== expectedVersion &&
          saved.ruleset.version !== '1.6.0'
        ) {
          return false;
        }
        const rep = replay(saved.seed, saved.ruleset, saved.commands);
        return rep.ok;
      });
      setSavedSessions(valid);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-save ONLY under this game's own unique sessionId AND ONLY once at least 1 post-boot move is played.
  // Clicking New Game or loading Turn 1 NEVER overwrites any existing saved session!
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (liveState.commandHistory.length <= bootCommandCount) return;
    const record: PersistedSession = {
      id: currentSessionId,
      label: `${liveState.seed} · R${liveState.round} T${liveState.turn}`,
      kind: 'auto',
      seed: liveState.seed,
      ruleset: liveState.ruleset,
      commands: liveState.commandHistory.map((r) => r.command),
      round: liveState.round,
      turn: liveState.turn,
      phase: liveState.phase,
      stateHash: liveState.stateHash,
      updatedAt: new Date().toISOString()
    };
    void saveSessionRecord(record).then((kind) => {
      setStorageKind(kind);
      setSavedSessions((prev) => {
        const others = prev.filter((s) => s.id !== record.id);
        return [record, ...others].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      });
    });
  }, [liveState, currentSessionId]);

  useEffect(() => {
    setSelectedSacrificeIds([]);
    setElementalSelection(INITIAL_ELEMENTAL_SELECTION);
    setBotMarketMessage(null);
  }, [liveState.phase, liveState.turn, liveState.activePlayerId, liveState.market?.activeOffer?.id]);

  const timelineSnapshots = useMemo(() => {
    const cmds = liveState.commandHistory.map((r) => r.command);
    return replay(liveState.seed, liveState.ruleset, cmds).snapshots;
  }, [liveState]);

  const isViewingHistory =
    timelineStep !== null && timelineStep < timelineSnapshots.length - 1;

  // Replay playback timer (strictly separate from Bot player automation!)
  useEffect(() => {
    if (!replayPlaying) return;
    const timer = window.setInterval(() => {
      setTimelineStep((prev) => {
        const next = (prev ?? 0) + 1;
        if (next >= timelineSnapshots.length - 1) {
          setReplayPlaying(false);
          return null;
        }
        return next;
      });
    }, autoPlayMs);
    return () => window.clearInterval(timer);
  }, [replayPlaying, autoPlayMs, timelineSnapshots.length]);

  const activePresentationItem =
    presentation && !isViewingHistory && controlMode !== 'auto-sim'
      ? presentation.queue[presentation.itemIndex] ?? null
      : null;
  const activePresentationBeat = activePresentationItem
    ? activePresentationItem.beats[presentation!.beatIndex] ?? null
    : null;
  const isPresentingEclipse = Boolean(activePresentationItem && activePresentationBeat);

  function advancePresentationBeat() {
    setPresentation((prev) => {
      if (!prev) return null;
      const item = prev.queue[prev.itemIndex];
      if (!item) return null;
      if (prev.beatIndex + 1 < item.beats.length) {
        return { ...prev, beatIndex: prev.beatIndex + 1 };
      }
      if (prev.itemIndex + 1 < prev.queue.length) {
        return { queue: prev.queue, itemIndex: prev.itemIndex + 1, beatIndex: 0 };
      }
      return null;
    });
  }

  function skipCurrentPresentationStage() {
    setPresentation((prev) => {
      if (!prev) return null;
      const item = prev.queue[prev.itemIndex];
      if (!item) return null;
      const beat = item.beats[prev.beatIndex];
      if (!beat) return null;
      // On pre-eclipse beats (trigger / arrival), jump straight to the paused Eclipse Spotlight.
      if (beat.kind === 'trigger' || beat.kind === 'arrival') {
        const eclipseIdx = item.beats.findIndex((b) => b.kind === 'eclipse');
        if (eclipseIdx >= 0) {
          return { ...prev, beatIndex: eclipseIdx };
        }
      }
      // On veil_transfer (or fallback), finish this item immediately and advance or reveal final Board.
      if (prev.itemIndex + 1 < prev.queue.length) {
        return { queue: prev.queue, itemIndex: prev.itemIndex + 1, beatIndex: 0 };
      }
      return null;
    });
  }

  function acknowledgeEclipseOverlay() {
    advancePresentationBeat();
  }

  function skipAllPresentation() {
    setPresentation(null);
  }

  // Auto-advance timed beats (`trigger`, `arrival`, `veil_transfer`); pause indefinitely on `eclipse` (`autoAdvanceMs === null`).
  useEffect(() => {
    if (!activePresentationBeat || activePresentationBeat.autoAdvanceMs === null) return;
    const timer = window.setTimeout(() => {
      advancePresentationBeat();
    }, activePresentationBeat.autoAdvanceMs);
    return () => window.clearTimeout(timer);
  }, [activePresentationItem?.id, activePresentationBeat?.kind, activePresentationBeat?.autoAdvanceMs]);

  // Clear presentation whenever user switches into Auto-Sim or History scrubbing
  useEffect(() => {
    if (controlMode === 'auto-sim' || isViewingHistory) {
      setPresentation(null);
    }
  }, [controlMode, isViewingHistory]);

  function commitLiveTransition(prevState: GameState, nextState: GameState) {
    setLiveState(nextState);
    if (controlMode === 'auto-sim' || isViewingHistory) return;
    const prevView = projectView(prevState, viewer);
    const nextView = projectView(nextState, viewer);
    const queue = buildEclipsePresentationQueue(prevView, nextView);
    if (queue.length > 0) {
      setPresentation({ queue, itemIndex: 0, beatIndex: 0 });
    }
  }

  // Autonomous Fair Bot Loop (in `human-vs-bot` ONLY controls Bot — NEVER Human's turn!)
  // Pauses cleanly while a sequential Eclipse presentation is active so Bot never races ahead.
  const pendingAutoActorId = useMemo(() => {
    if (isViewingHistory || replayPlaying || isPresentingEclipse || tab !== 'play') return null;
    return getAutomatedActorId(liveState, hvbConfig);
  }, [liveState, hvbConfig, isViewingHistory, replayPlaying, isPresentingEclipse, tab]);

  useEffect(() => {
    if (!pendingAutoActorId) return;
    const delayMs =
      controlMode === 'auto-sim'
        ? Math.min(autoPlayMs, 420)
        : fastTestAutoHumanReading
          ? 180
          : 520;

    const timer = window.setTimeout(() => {
      const prev = liveState;
      const step = runOneAutomatedStep(prev, hvbConfig);
      if (!step) return;
      const latestPublic = [...step.state.events]
        .reverse()
        .find((e) => e.visibility === 'public' && e.type !== 'TurnStarted');
      if (latestPublic) {
        setLastBotSummary(latestPublic.summary);
      }
      commitLiveTransition(prev, step.state);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    pendingAutoActorId,
    hvbConfig,
    controlMode,
    fastTestAutoHumanReading,
    autoPlayMs,
    liveState,
    viewer,
    isViewingHistory
  ]);

  const inspectedState: GameState = useMemo(() => {
    if (timelineStep === null) return liveState;
    const clamped = Math.max(0, Math.min(timelineStep, timelineSnapshots.length - 1));
    return timelineSnapshots[clamped]?.state ?? liveState;
  }, [liveState, timelineSnapshots, timelineStep]);

  const view = useMemo(() => projectView(inspectedState, viewer), [inspectedState, viewer]);
  const displayedView = activePresentationBeat ? activePresentationBeat.stagedView : view;
  const invariantReport = useMemo(() => checkInvariants(inspectedState), [inspectedState]);
  const activePlayer = view.players.find((p) => p.id === view.activePlayerId)!;
  const displayedActivePlayer =
    displayedView.players.find((p) => p.id === displayedView.activePlayerId) ?? activePlayer;

  const isBotActing = Boolean(pendingAutoActorId);

  const canActAsActivePlayer =
    !isViewingHistory &&
    !isBotActing &&
    view.status === 'playing' &&
    (viewer.role === 'admin' || viewer.playerId === view.activePlayerId) &&
    (controlMode !== 'human-vs-bot' || view.activePlayerId === HUMAN_PLAYER_ID);

  const canActAsReader =
    !isViewingHistory &&
    !isBotActing &&
    view.status === 'playing' &&
    view.phase === 'AWAITING_READING' &&
    view.currentReading !== null &&
    (viewer.role === 'admin' || viewer.playerId === view.currentReading.readerId) &&
    (controlMode !== 'human-vs-bot' || view.currentReading.readerId === HUMAN_PLAYER_ID);

  const elementalCtx = useMemo(
    () => getElementalTargetContext(view, activePlayer, elementalSelection),
    [view, activePlayer, elementalSelection]
  );

  // Live Barrier/Trial reconciliation calculator (visibility-safe)
  const liveReconciliation = useMemo(() => {
    if (view.phase !== 'AWAITING_EVENT_RESOLUTION') return null;
    const evItem = view.board.event[0];
    const centerItem = view.board.center[0];
    if (!evItem || evItem.hidden || !centerItem || centerItem.hidden) return null;

    const catalogSubset: Record<string, Card> = {
      [evItem.card.id]: evItem.card,
      [centerItem.card.id]: centerItem.card,
      [activePlayer.lineage.topCard.id]: activePlayer.lineage.topCard
    };
    if (activePlayer.hand) {
      for (const c of activePlayer.hand) catalogSubset[c.id] = c;
    }

    const simPlayer: PlayerState = {
      id: activePlayer.id,
      name: activePlayer.name,
      primaryElement: activePlayer.primaryElement,
      lineage: {
        rank: activePlayer.lineage.rank,
        element: activePlayer.lineage.element,
        color: activePlayer.lineage.color,
        cardIds: activePlayer.lineage.cardIds
      },
      hand: activePlayer.hand ? activePlayer.hand.map((c) => c.id) : [],
      eclipseCount: activePlayer.eclipseCount,
      eclipseBonusVP: activePlayer.eclipseBonusVP,
      effectUsedThisTurn: activePlayer.effectUsedThisTurn,
      pendingReaderBonuses: activePlayer.pendingReaderBonuses,
      evolutionsCompleted: activePlayer.evolutionsCompleted,
      maxChainLength: activePlayer.maxChainLength,
      turnsTaken: activePlayer.turnsTaken
    };

    const validSacIds = selectedSacrificeIds.filter((id) => simPlayer.hand.includes(id));

    return evaluateReconciliation({
      player: simPlayer,
      eventCard: evItem.card,
      centerCard: centerItem.card,
      sacrificeCardIds: validSacIds,
      cards: catalogSubset,
      ruleset: view.ruleset,
      activeCourtAuraVP: activePlayer.activeCourtAuraVP
    });
  }, [view, activePlayer, selectedSacrificeIds]);

  function flashCopy(label: string) {
    setCopyFeedback(label);
    window.setTimeout(() => setCopyFeedback(null), 1800);
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      flashCopy(label);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      flashCopy(label);
    }
  }

  function startNewGame(
    nextRuleset: Ruleset,
    nextSeed: string,
    initialCommands: readonly Command[] = [],
    options: {
      startAtStepZero?: boolean;
      autoPlayReplay?: boolean;
      nextMode?: PlayControlMode;
      resumeSessionId?: string;
    } = {}
  ) {
    const modeToUse = options.nextMode ?? controlMode;
    setReplayPlaying(false);
    setPresentation(null);
    setResumeBannerDismissed(true);
    setCurrentSessionId(options.resumeSessionId ?? createSessionId('auto'));
    setSelectedSacrificeIds([]);
    setElementalSelection(INITIAL_ELEMENTAL_SELECTION);
    setDaysBrowserOpen(false);
    setVeilTrayOpen(false);

    if (initialCommands.length > 0) {
      const rep = replay(nextSeed, nextRuleset, initialCommands);
      if (!rep.ok) {
        setNotice(`Failed to initialize seed "${nextSeed}": ${rep.error?.message ?? 'unknown error'}`);
        return;
      }
      setRuleset(nextRuleset);
      setSeed(nextSeed);
      setDraftSeedInput(nextSeed);
      setRulesDraft(rulesetToDraft(nextRuleset));
      setLiveState(rep.finalState);
      setBootCommandCount(0);
      setLastBotSummary(null);
      if (options.startAtStepZero) {
        setTimelineStep(0);
        setInspectorOpen(true);
        if (options.autoPlayReplay) setReplayPlaying(true);
      } else {
        setTimelineStep(null);
      }
      setNotice(null);
      return;
    }

    const boot = createInitialPlayState(nextRuleset, nextSeed, {
      mode: modeToUse,
      humanPlayerId: HUMAN_PLAYER_ID,
      botPolicy,
      fastTestAutoHumanReading
    });
    setRuleset(nextRuleset);
    setSeed(nextSeed);
    setDraftSeedInput(nextSeed);
    setRulesDraft(rulesetToDraft(nextRuleset));
    setLiveState(boot.state);
    setBootCommandCount(boot.state.commandHistory.length);
    setLastBotSummary(boot.initialBotNote);
    if (modeToUse === 'human-vs-bot') {
      setViewer({ role: 'player', playerId: HUMAN_PLAYER_ID });
    }
    setTimelineStep(null);
    setNotice(null);
  }

  function handleManualSaveCurrent() {
    const saveId = createSessionId('save');
    const record: PersistedSession = {
      id: saveId,
      label: `Save · ${liveState.seed} · R${liveState.round} T${liveState.turn}`,
      kind: 'manual',
      seed: liveState.seed,
      ruleset: liveState.ruleset,
      commands: liveState.commandHistory.map((r) => r.command),
      round: liveState.round,
      turn: liveState.turn,
      phase: liveState.phase,
      stateHash: liveState.stateHash,
      updatedAt: new Date().toISOString()
    };
    void saveSessionRecord(record).then((kind) => {
      setStorageKind(kind);
      setSavedSessions((prev) => [record, ...prev.filter((s) => s.id !== record.id)]);
      flashCopy(`Saved "${record.label}" (${record.commands.length} moves).`);
    });
  }

  function handleResumeSavedSession(session: PersistedSession) {
    setSavesOpen(false);
    startNewGame(session.ruleset, session.seed, session.commands, {
      resumeSessionId: session.id
    });
    setStorageKind('restored');
    flashCopy(`Resumed "${session.label}" (${session.commands.length} moves).`);
  }

  function handleDeleteSavedSession(sessionId: string) {
    void deleteSavedSession(sessionId).then(() => {
      setSavedSessions((prev) => prev.filter((s) => s.id !== sessionId));
    });
  }

  function sendCommand(command: Command) {
    setReplayPlaying(false);
    if (isViewingHistory) {
      setNotice('Timeline is paused on a historical step. Click “Return to Live” to play.');
      return;
    }
    const prevState = liveState;
    const res = dispatch(prevState, command);
    if (!res.ok) {
      setLiveState(res.state);
      setNotice(`Rejected (${res.error.code}): ${res.error.message}`);
    } else {
      commitLiveTransition(prevState, res.state);
      setNotice(null);
      if (command.type === 'UseElementalEffect' || command.type === 'UseReaderBonus') {
        setElementalSelection(INITIAL_ELEMENTAL_SELECTION);
      }
    }
  }

  function handleSelectHandCardForElemental(cardId: string) {
    if (
      elementalSelection.sourceKind === 'hand' &&
      elementalSelection.sourceCardId === cardId
    ) {
      setElementalSelection(INITIAL_ELEMENTAL_SELECTION);
      return;
    }
    const next = selectHandCardForElemental(cardId, view, activePlayer);
    setElementalSelection(next);
    const picked = activePlayer.hand?.find((c) => c.id === cardId);
    if (picked?.element === 'water') {
      setVeilTrayOpen(true);
    }
  }

  function handleSelectBonusForElemental(bonusId: string) {
    if (
      elementalSelection.sourceKind === 'bonus' &&
      elementalSelection.bonusId === bonusId
    ) {
      setElementalSelection(INITIAL_ELEMENTAL_SELECTION);
      return;
    }
    const next = selectBonusForElemental(bonusId, view);
    setElementalSelection(next);
    const bonus = activePlayer.pendingReaderBonuses.find((b) => b.id === bonusId);
    if (bonus?.sourceElement === 'water') {
      setVeilTrayOpen(true);
    }
  }

  function handleClickDaysZone() {
    setElementalSelection((prev) => toggleDaysZoneSelection(prev, elementalCtx, view.daysCount));
  }

  function handleClickBoardSlot(slot: BoardTargetSlot) {
    setElementalSelection((prev) => toggleBoardSlotSelection(prev, slot, elementalCtx));
  }

  function handleToggleVeilCard(cardId: string) {
    setElementalSelection((prev) => toggleVeilTargetSelection(prev, cardId, elementalCtx));
  }

  function toggleSacrifice(cardId: string) {
    setSelectedSacrificeIds((prev) =>
      prev.includes(cardId) ? prev.filter((id) => id !== cardId) : [...prev, cardId]
    );
  }

  function downloadBlob(filename: string, content: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportJson(exportViewer: Viewer) {
    const bundle = buildExportBundle(inspectedState, exportViewer);
    const suffix = exportViewer.role === 'admin' ? 'admin-replay' : `player-${exportViewer.playerId}`;
    const safeSeed = bundle.seed ?? 'player-safe';
    downloadBlob(
      `nce-${safeSeed}-${suffix}.json`,
      JSON.stringify(bundle, null, 2),
      'application/json'
    );
  }

  function handleExportTxt() {
    const text = formatEventsAsText(view);
    const suffix = viewer.role === 'admin' ? 'admin-log' : `player-${viewer.playerId}-log`;
    const safeSeed = view.seed ?? 'player-safe';
    downloadBlob(`nce-${safeSeed}-${suffix}.txt`, text, 'text/plain');
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    void file.text().then((text) => {
      try {
        const parsed = JSON.parse(text) as ExportBundle;
        if (!parsed.seed || !parsed.ruleset || !Array.isArray(parsed.commands)) {
          setNotice('Import requires an Admin export JSON bundle containing seed, ruleset, and commands.');
          return;
        }
        const rep = replay(parsed.seed, parsed.ruleset, parsed.commands);
        if (!rep.ok) {
          setNotice(`Replay failed at command #${rep.failedAtCommandIndex}: ${rep.error?.message}`);
          return;
        }
        const hashMatches = rep.finalState.stateHash === parsed.finalStateHash;
        setRuleset(parsed.ruleset);
        setSeed(parsed.seed);
        setDraftSeedInput(parsed.seed);
        setRulesDraft(rulesetToDraft(parsed.ruleset));
        setLiveState(rep.finalState);
        setPresentation(null);
        setTimelineStep(0);
        setInspectorOpen(true);
        setReplayPlaying(false);
        setNotice(
          hashMatches
            ? `Imported & verified replay (${parsed.commands.length} commands · hash ${rep.finalState.stateHash} exact match).`
            : `Imported replay (${parsed.commands.length} commands) — warning: state hash differed.`
        );
      } catch (err) {
        setNotice(`Invalid JSON file: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
    e.target.value = '';
  }

  function applyCustomRuleset() {
    const updated = cloneRulesetWithOverrides(ruleset, {
      id: `${ruleset.id}-custom`,
      allowedEvolutionColors: rulesDraft.colors,
      maxEvolutionJump: rulesDraft.jump,
      evolutionTieBreak: rulesDraft.tieBreak,
      startingAceSelection: rulesDraft.startingAceSelection,
      catalystTrigger: rulesDraft.catalystTrigger,
      catalystCardCount: rulesDraft.catalystCardCount,
      catalystDestination: rulesDraft.catalystDestination,
      selectableReadingTarget: rulesDraft.selectableReadingTarget,
      startingHandSize: rulesDraft.startHand,
      maxHandSize: rulesDraft.maxHand,
      preventSetupEvolution: rulesDraft.preventSetupEvolution,
      replaceCenterOnDiscard: rulesDraft.replaceCenterOnDiscard,
      emptyChamberMode: rulesDraft.emptyChamberMode,
      readerBonusAnytimeOnTurn: rulesDraft.readerBonusAnytimeOnTurn,
      readerBonusOnAbandon: rulesDraft.readerBonusOnAbandon,
      readerBonusPolicy: rulesDraft.readerBonusPolicy,
      readerBonusConsumesTurnAction: rulesDraft.readerBonusConsumesTurnAction,
      rotateEventOnCenterDiscard: rulesDraft.rotateEventOnCenterDiscard,
      elementalTiming: rulesDraft.elementalTiming,
      maxElementalActionsPerTurn: rulesDraft.maxElementalActionsPerTurn,
      waterResurfaceDestination: rulesDraft.waterResurfaceDestination,
      elementalNativePrimaryBonusVP: rulesDraft.elementalNativePrimaryBonusVP,
      trialTargetElement: rulesDraft.trialTarget,
      trialAdvantageBonusVP: rulesDraft.trialBonusVP,
      readingTierHintsEnabled: rulesDraft.hintsEnabled
    });
    startNewGame(updated, draftSeedInput.trim() || 'custom-seed');
    setTab('play');
  }

  function handleAskBotForOffer() {
    if (controlMode !== 'human-vs-bot' || liveState.phase !== 'AWAITING_MARKET' || !liveState.market) {
      return;
    }
    const bot = liveState.players.find((p) => p.id !== HUMAN_PLAYER_ID);
    if (!bot) return;
    const maskedBotView = projectView(liveState, { role: 'player', playerId: bot.id });
    const cmd = chooseFairBotMarketOffer(maskedBotView, bot.id);
    if (cmd) {
      setBotMarketMessage(null);
      sendCommand(cmd);
    } else {
      setBotMarketMessage(`${bot.name} has no trade to offer right now.`);
    }
  }

  function runLabBatch(count: number) {
    setSimRuns(count);
    const summary = runSimulationBatch({
      ruleset,
      runs: count,
      seedPrefix: simSeedPrefix.trim() || 'lab-md1',
      policy: simPolicy,
      verifyReplaySample: Math.min(count, 25),
      maxSampleRuns: 30
    });
    setSimSummary(summary);
  }

  const currentStepIndex = timelineStep ?? timelineSnapshots.length - 1;
  const maxStepIndex = Math.max(0, timelineSnapshots.length - 1);
  const prototypePresets = Object.values(RULESET_PRESETS).filter((r) => r.category === 'prototype');
  const tutorialPresets = Object.values(RULESET_PRESETS).filter((r) => r.category === 'tutorial');

  if (entryScreen === 'splash') {
    return (
      <SplashScreen
        onDone={() => {
          try {
            window.sessionStorage.setItem('nce.splashSeen', '1');
          } catch {
            // ignore
          }
          setEntryScreen('menu');
        }}
      />
    );
  }

  if (entryScreen === 'menu') {
    return (
      <MainMenu
        savedSessions={savedSessions}
        onStartSunMoon={({ controlMode: mode, seed: custom }) => {
          setControlMode(mode);
          setAdvisorVisible(false);
          const preset = RULESET_PRESETS['nexus-92-sun-moon']!;
          startNewGame(preset, custom || DEFAULT_SEED);
          setTab('play');
          setEntryScreen('app');
        }}
        onStartTutorial={() => {
          setControlMode('human-vs-bot');
          setAdvisorVisible(true);
          const preset = RULESET_PRESETS['nexus-92-sun-moon']!;
          startNewGame(preset, 'nexus-tutorial-01');
          setTab('play');
          setEntryScreen('app');
        }}
        onStartClassic={({ controlMode: mode }) => {
          setControlMode(mode);
          setAdvisorVisible(false);
          const preset = RULESET_PRESETS['poker-proto-e']!;
          startNewGame(preset, DEFAULT_SEED);
          setTab('play');
          setEntryScreen('app');
        }}
        onOpenGallery={() => {
          setTab('deck');
          setEntryScreen('app');
        }}
        onResumeSession={(session) => {
          handleResumeSavedSession(session);
          setTab('play');
          setEntryScreen('app');
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      {/* Sleek 1-Row Play Header */}
      <header className="topbar topbar-compact">
        <div className="toolbar-group">
          <button
            type="button"
            className="btn btn-sm"
            data-testid="open-main-menu-btn"
            title="Return to Main Menu"
            onClick={() => setEntryScreen('menu')}
          >
            ⌂ Menu
          </button>
          {tab !== 'play' && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                setTab('play');
                setToolsOpen(false);
              }}
            >
              ← Back to Table
            </button>
          )}

          <select
            className="select select-compact topbar-preset-select"
            aria-label="Select game mode or tutorial"
            value={ruleset.id}
            onChange={(e) => {
              const found = RULESET_PRESETS[e.target.value];
              if (found) startNewGame(found, draftSeedInput.trim() || DEFAULT_SEED);
            }}
          >
            <optgroup label="Integrated Game (Poker Prototype)">
              {prototypePresets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Isolated Instructional Tutorials">
              {tutorialPresets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          </select>

          <input
            className="input mono input-compact"
            style={{ width: 112 }}
            value={draftSeedInput}
            onChange={(e) => setDraftSeedInput(e.target.value)}
            placeholder="custom seed"
            title="Current game seed — edit to load a specific seed, or click New Game for a fresh shuffle"
          />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            title="Start a brand-new game (uses your edited custom seed if changed, otherwise generates a fresh random seed)"
            onClick={() => {
              const trimmed = draftSeedInput.trim();
              const nextSeed =
                trimmed.length > 0 && trimmed !== seed ? trimmed : generateFreshSeed();
              startNewGame(ruleset, nextSeed);
            }}
          >
            New Game
          </button>
        </div>

        <div className="toolbar-group">
          {controlMode === 'hotseat' &&
            view.players.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`btn btn-sm ${
                  viewer.role === 'player' && viewer.playerId === p.id ? 'btn-active' : ''
                }`}
                onClick={() => setViewer({ role: 'player', playerId: p.id })}
              >
                {p.name}
              </button>
            ))}

          {viewer.role === 'admin' && (
            <button
              type="button"
              className="btn btn-sm btn-active"
              onClick={() => setViewer({ role: 'player', playerId: HUMAN_PLAYER_ID })}
            >
              Exit Admin
            </button>
          )}

          {tab === 'play' && (
            <button
              type="button"
              className={`btn btn-sm ${advisorVisible ? 'btn-active' : ''}`}
              data-testid="toggle-advisor-btn"
              title="Toggle interactive step-by-step Tutorial Advisor with board spotlights"
              onClick={() => setAdvisorVisible((v) => !v)}
            >
              🧭 Advisor
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${crtMode ? 'btn-active' : ''}`}
            data-testid="toggle-crt-btn"
            title="Toggle subtle retro CRT terminal frame (keeps card artwork razor-sharp)"
            onClick={() => setCrtMode((v) => !v)}
          >
            📺 CRT
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'deck' ? 'btn-active' : ''}`}
            data-testid="open-deck-gallery-btn"
            title="Inspect all 92 Sun & Moon cards, Card Backs, and the live match tracker"
            onClick={() => {
              setTab((cur) => (cur === 'deck' ? 'play' : 'deck'));
              setToolsOpen(false);
            }}
          >
            🃏 Gallery (92)
          </button>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="save-game-topbar-btn"
            title="Save an independent snapshot of this game (never overwritten by New Game)"
            onClick={handleManualSaveCurrent}
          >
            Save
          </button>
          <button
            type="button"
            className={`btn btn-sm ${savesOpen ? 'btn-active' : ''}`}
            data-testid="saves-drawer-btn"
            title="View, resume, or delete independently saved games"
            onClick={() => setSavesOpen((o) => !o)}
          >
            Saves ({savedSessions.length})
          </button>
          {tab === 'play' && (
            <button
              type="button"
              className={`btn btn-sm ${inspectorOpen ? 'btn-active' : ''}`}
              onClick={() => setInspectorOpen((o) => !o)}
            >
              {inspectorOpen ? 'Hide Log' : `Log (${view.events.length})`}
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${toolsOpen ? 'btn-active' : ''}`}
            data-testid="tools-menu-btn"
            title="Open views, play modes, Replay Seed, Admin Inspector, and theme"
            onClick={() => setToolsOpen((o) => !o)}
          >
            ⚙ Tools {toolsOpen ? '▴' : '▾'}
          </button>
        </div>
      </header>

      {toolsOpen && (
        <div className="tools-drawer" data-testid="tools-drawer">
          <div className="tools-drawer-group">
            <span className="tools-drawer-label">Views</span>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'play' ? 'btn-active' : ''}`}
              onClick={() => {
                setTab('play');
                setToolsOpen(false);
              }}
            >
              Play Table
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'deck' ? 'btn-active' : ''}`}
              onClick={() => {
                setTab('deck');
                setToolsOpen(false);
              }}
            >
              Card Catalogue ({view.deckComponents.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'rules' ? 'btn-active' : ''}`}
              onClick={() => {
                setTab('rules');
                setToolsOpen(false);
              }}
            >
              Rules
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'lab' ? 'btn-active' : ''}`}
              onClick={() => {
                setTab('lab');
                setToolsOpen(false);
              }}
            >
              Simulation Lab
            </button>
          </div>

          <div className="tools-drawer-group">
            <span className="tools-drawer-label">Mode</span>
            <button
              type="button"
              className={`btn btn-sm ${controlMode === 'human-vs-bot' ? 'btn-active' : ''}`}
              onClick={() => {
                setControlMode('human-vs-bot');
                setViewer({ role: 'player', playerId: HUMAN_PLAYER_ID });
                setToolsOpen(false);
              }}
            >
              Human vs Bot
            </button>
            <button
              type="button"
              className={`btn btn-sm ${controlMode === 'hotseat' ? 'btn-active' : ''}`}
              onClick={() => {
                setControlMode('hotseat');
                setToolsOpen(false);
              }}
            >
              Hotseat
            </button>
            <button
              type="button"
              className={`btn btn-sm ${controlMode === 'auto-sim' ? 'btn-active' : ''}`}
              onClick={() => {
                setControlMode('auto-sim');
                setToolsOpen(false);
              }}
            >
              Auto-Sim
            </button>
            {controlMode === 'human-vs-bot' && (
              <button
                type="button"
                className={`btn btn-sm ${fastTestAutoHumanReading ? 'btn-active' : ''}`}
                title="Auto-delivers your Reader advice for Bot while keeping all your own turn decisions manual."
                onClick={() => setFastTestAutoHumanReading((v) => !v)}
              >
                {fastTestAutoHumanReading ? 'Fast Test: On' : 'Fast Test'}
              </button>
            )}
          </div>

          <div className="tools-drawer-group">
            <span className="tools-drawer-label">Utilities</span>
            <button
              type="button"
              className="btn btn-sm"
              data-testid="replay-seed-btn"
              title="Restart the exact current seed from Turn 1"
              onClick={() => {
                startNewGame(ruleset, draftSeedInput.trim() || seed);
                setToolsOpen(false);
              }}
            >
              ↺ Replay Seed
            </button>
            <button
              type="button"
              className={`btn btn-sm ${viewer.role === 'admin' ? 'btn-active' : ''}`}
              title="Toggle Admin God Mode Inspector (does not change player ownership)"
              onClick={() => {
                setViewer((v) =>
                  v.role === 'admin' ? { role: 'player', playerId: HUMAN_PLAYER_ID } : { role: 'admin' }
                );
                setToolsOpen(false);
              }}
            >
              {viewer.role === 'admin' ? 'Exit Admin' : 'Admin Inspector'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              title={`Storage: ${storageKind}`}
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            >
              {theme === 'dark' ? 'Light Theme' : 'Dark Theme'}
            </button>
          </div>
        </div>
      )}

      {!resumeBannerDismissed &&
        liveState.commandHistory.length <= bootCommandCount &&
        savedSessions.length > 0 && (
          <div
            className="banner-ok"
            data-testid="resume-banner"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap'
            }}
          >
            <span>
              {savedSessions.length} saved game{savedSessions.length === 1 ? '' : 's'} available
              (latest: <code className="mono">{savedSessions[0]!.seed}</code> · R
              {savedSessions[0]!.round} T{savedSessions[0]!.turn} ·{' '}
              {savedSessions[0]!.commands.length} move
              {savedSessions[0]!.commands.length === 1 ? '' : 's'}). Fresh Turn 1 is loaded below.
            </span>
            <div className="toolbar-group">
              <button
                className="btn btn-sm btn-primary"
                data-testid="resume-latest-btn"
                onClick={() => handleResumeSavedSession(savedSessions[0]!)}
              >
                Resume Latest
              </button>
              <button
                className="btn btn-sm"
                onClick={() => {
                  setSavesOpen(true);
                  setResumeBannerDismissed(true);
                }}
              >
                Choose Save ({savedSessions.length})
              </button>
              <button
                className="btn btn-sm"
                onClick={() => setResumeBannerDismissed(true)}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      {savesOpen && (
        <SavedGamesPanel
          sessions={savedSessions}
          activeSessionId={currentSessionId}
          onSaveCurrent={handleManualSaveCurrent}
          onResume={handleResumeSavedSession}
          onDelete={handleDeleteSavedSession}
          onClose={() => setSavesOpen(false)}
        />
      )}
      {notice && <div className="banner-warn">{notice}</div>}
      {copyFeedback && <div className="banner-ok">{copyFeedback}</div>}
      {tab === 'play' && advisorVisible && (
        <TutorialAdvisorBar
          view={displayedView}
          humanPlayerId={HUMAN_PLAYER_ID}
          onHighlightZoneChange={setAdvisorHighlightZone}
          onDismiss={() => setAdvisorVisible(false)}
        />
      )}

      {tab === 'play' && (
        <div className={inspectorOpen ? 'stage-with-drawer' : 'stage-single'}>
          <PlayTable
            view={displayedView}
            viewer={viewer}
            controlMode={controlMode}
            humanPlayerId={HUMAN_PLAYER_ID}
            isBotActing={isBotActing}
            lastBotSummary={lastBotSummary}
            activePlayer={displayedActivePlayer}
            canActAsActivePlayer={canActAsActivePlayer}
            canActAsReader={canActAsReader}
            isViewingHistory={isViewingHistory}
            currentStepIndex={currentStepIndex}
            maxStepIndex={maxStepIndex}
            liveReconciliation={isPresentingEclipse ? null : liveReconciliation}
            selectedSacrificeIds={selectedSacrificeIds}
            elementalSelection={elementalSelection}
            elementalCtx={elementalCtx}
            daysBrowserOpen={daysBrowserOpen}
            veilTrayOpen={veilTrayOpen}
            advisorHighlightZone={advisorVisible ? advisorHighlightZone : null}
            onToggleDaysBrowser={() => setDaysBrowserOpen((open) => !open)}
            onOpenDaysBrowser={() => setDaysBrowserOpen(true)}
            onToggleVeilTray={() => setVeilTrayOpen((open) => !open)}
            onReturnToLive={() => {
              setReplayPlaying(false);
              setTimelineStep(null);
            }}
            onSwitchViewer={setViewer}
            onToggleSacrifice={toggleSacrifice}
            onClearSacrifices={() => setSelectedSacrificeIds([])}
            onSelectHandCardForElemental={handleSelectHandCardForElemental}
            onSelectBonusForElemental={handleSelectBonusForElemental}
            onCancelElemental={() => setElementalSelection(INITIAL_ELEMENTAL_SELECTION)}
            onClickDaysZone={handleClickDaysZone}
            onClickBoardSlot={handleClickBoardSlot}
            onToggleVeilCard={handleToggleVeilCard}
            onUpdateElementalSelection={(patch) =>
              setElementalSelection((prev) => ({ ...prev, ...patch }))
            }
            onSendCommand={sendCommand}
            onAskBotForOffer={controlMode === 'human-vs-bot' ? handleAskBotForOffer : undefined}
            botMarketMessage={botMarketMessage}
            activePresentationItem={activePresentationItem}
            activePresentationBeat={activePresentationBeat}
            onAcknowledgeEclipse={acknowledgeEclipseOverlay}
            onSkipPresentationStage={skipCurrentPresentationStage}
            onSkipAllPresentation={skipAllPresentation}
            onPlayAnotherSeed={() => startNewGame(ruleset, `${seed}-next`)}
            onWatchFullReplay={() => {
              setInspectorOpen(true);
              setTimelineStep(0);
              setReplayPlaying(true);
            }}
          />

          {inspectorOpen && (
            <InspectorDrawer
              view={view}
              viewer={viewer}
              invariantReport={invariantReport}
              currentStepIndex={currentStepIndex}
              maxStepIndex={maxStepIndex}
              isViewingHistory={isViewingHistory}
              timelineStep={timelineStep}
              readerBotPolicy={botPolicy}
              autoPlayMs={autoPlayMs}
              fileInputRef={fileInputRef}
              onSetTimelineStep={setTimelineStep}
              onStopAutoPlay={() => setReplayPlaying(false)}
              onSetReaderBotPolicy={setBotPolicy}
              onSetAutoPlayMs={setAutoPlayMs}
              onCopyText={(text, label) => void copyText(text, label)}
              onExportTxt={handleExportTxt}
              onExportJson={handleExportJson}
              onImportFile={handleImportFile}
            />
          )}
        </div>
      )}

      {tab === 'deck' && <DeckView view={view} viewer={viewer} />}

      {tab === 'rules' && (
        <RulesView
          ruleset={ruleset}
          draft={rulesDraft}
          inspectedState={inspectedState}
          invariantReport={invariantReport}
          onChangeDraft={(patch) => setRulesDraft((prev) => ({ ...prev, ...patch }))}
          onApply={applyCustomRuleset}
        />
      )}

      {tab === 'lab' && (
        <SimulationLabView
          ruleset={ruleset}
          simRuns={simRuns}
          simPolicy={simPolicy}
          simSeedPrefix={simSeedPrefix}
          simSummary={simSummary}
          onSetSimPolicy={setSimPolicy}
          onSetSimSeedPrefix={setSimSeedPrefix}
          onRunBatch={runLabBatch}
          onCopyText={(text, label) => void copyText(text, label)}
          onDownloadBlob={downloadBlob}
          onInspectRun={(runSeed, commands, watchTurnByTurn) => {
            startNewGame(ruleset, runSeed, commands, {
              startAtStepZero: watchTurnByTurn,
              autoPlayReplay: watchTurnByTurn
            });
            setTab('play');
          }}
        />
      )}
    </div>
  );
}
