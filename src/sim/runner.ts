import { ELEMENTS } from '../engine/cards.js';
import { checkInvariants } from '../engine/invariants.js';
import { createGame, dispatch, replay } from '../engine/reducer.js';
import type { Command, Element, GameState, Ruleset } from '../engine/types.js';
import { chooseNextCommand, type AgentPolicyId } from './agents.js';

export interface SingleRunReport {
  readonly seed: string;
  readonly rulesetId: string;
  readonly rulesetVersion: string;
  readonly policy: AgentPolicyId;
  readonly outcomeReason: string;
  readonly winnerIds: readonly string[];
  readonly highestRank: number;
  readonly turns: number;
  readonly rounds: number;
  readonly daysRemaining: number;
  readonly totalEvolutions: number;
  readonly maxChainLength: number;
  readonly readingsGiven: number;
  readonly readingsOfferedByPlayer: Readonly<Record<string, number>>;
  readonly adviceFollowed: number;
  readonly deceptiveReadings: number;
  readonly readerBonusesGranted: number;
  readonly readerBonusesConsumed: number;
  readonly readerBonusesExpired: number;
  readonly readerBonusesWithheldOnAbandon: number;
  readonly readerEventTaken: number;
  readonly readerEventExchanged: number;
  readonly readerEventDeclined: number;
  readonly avgPlayerHandSize: number;
  readonly treasuresClaimed: number;
  readonly majorResonanceClaims: number;
  readonly maxResonanceClaimsBySinglePlayer: number;
  readonly topResonanceClaimerWon: boolean;
  readonly barriersReconciled: number;
  readonly trialsPassed: number;
  readonly centersAbandoned: number;
  readonly abandonedClaimedFree: number;
  readonly abandonedDeclined: number;
  readonly maxConsecutiveAbandons: number;
  readonly hadConsecutiveAbandon: boolean;
  readonly consecutiveAbandonPlayerWon: boolean;
  readonly revealedBoardElementalActions: number;
  readonly airEffectsUsed: number;
  readonly fireEffectsUsed: number;
  readonly waterEffectsUsed: number;
  readonly earthEffectsUsed: number;
  readonly eclipsesFormed: number;
  readonly standardEclipsesFormed: number;
  readonly grandEclipsesFormed: number;
  readonly turn1Eclipses: number;
  readonly triangulationsCompleted: number;
  readonly turn1Triangulations: number;
  readonly nexusOpenedCount: number;
  readonly majorContentionsResolved: number;
  readonly rank7MajorChoices: number;
  readonly marketWindowsOpened: number;
  readonly tradeOffersProposed: number;
  readonly tradesCompleted: number;
  readonly finalStateHash: string;
  readonly replayVerified: boolean;
  readonly invariantOk: boolean;
  readonly commands: readonly Command[];
  readonly playerFinalRanks: readonly {
    playerId: string;
    primaryElement: Element;
    rank: number;
    evolutions: number;
  }[];
}

export interface ElementSummary {
  readonly element: Element;
  readonly appearances: number;
  readonly avgFinalRank: number;
  readonly winSharePct: number;
}

export interface BatchSimulationSummary {
  readonly rulesetId: string;
  readonly rulesetVersion: string;
  readonly policy: AgentPolicyId;
  readonly runs: number;
  readonly seedPrefix: string;
  readonly durationMs: number;
  readonly targetReachedCount: number;
  readonly targetReachedPct: number;
  readonly daysExhaustedCount: number;
  readonly invariantFailures: number;
  readonly replayFailures: number;
  readonly avgTurns: number;
  readonly medianTurns: number;
  readonly minTurns: number;
  readonly maxTurns: number;
  readonly avgDaysRemaining: number;
  readonly avgHighestRank: number;
  readonly pctReachingRank7Plus: number;
  readonly pctReachingRank9: number;
  readonly avgEvolutionsPerGame: number;
  readonly avgMaxChainLength: number;
  readonly multiStepChainRuns: number;
  readonly totalReadings: number;
  readonly avgReadingsPerPlayer: Readonly<Record<string, number>>;
  readonly readerParityRatio: number;
  readonly adviceFollowPct: number;
  readonly deceptionPct: number;
  readonly avgReaderBonuses: number;
  readonly totalReaderBonusesConsumed: number;
  readonly totalReaderBonusesExpired: number;
  readonly totalReaderEventTaken: number;
  readonly totalReaderEventExchanged: number;
  readonly totalReaderEventDeclined: number;
  readonly avgPlayerHandSize: number;
  readonly totalTreasures: number;
  readonly totalBarriersPassed: number;
  readonly totalTrialsPassed: number;
  readonly totalAbandoned: number;
  readonly totalAbandonedClaimedFree: number;
  readonly totalAbandonedDeclined: number;
  readonly abandonedClaimRatePct: number;
  readonly gamesWithConsecutiveAbandon: number;
  readonly winRateAfterConsecutiveAbandonPct: number;
  readonly totalRevealedBoardElementalActions: number;
  readonly totalWithheldOnAbandon: number;
  readonly totalAirEffects: number;
  readonly totalFireEffects: number;
  readonly totalWaterEffects: number;
  readonly totalEarthEffects: number;
  readonly totalEclipsesFormed: number;
  readonly totalStandardEclipses: number;
  readonly totalGrandEclipses: number;
  readonly eclipseVictories: number;
  readonly totalTriangulationsCompleted: number;
  readonly totalNexusOpens: number;
  readonly triangulationVictories: number;
  readonly stepLimitCount: number;
  readonly totalMajorContentions: number;
  readonly totalRank7MajorChoices: number;
  readonly totalMarketWindows: number;
  readonly totalTradeOffers: number;
  readonly totalTradesCompleted: number;
  readonly byElement: readonly ElementSummary[];
  readonly sampleRuns: readonly SingleRunReport[];
}

export function runSingleSimulation(
  ruleset: Ruleset,
  seed: string,
  policy: AgentPolicyId,
  options: { verifyReplay?: boolean; maxSteps?: number; openingSeedKey?: string } = {}
): SingleRunReport {
  const maxSteps = options.maxSteps ?? 1200;
  const createOpts = options.openingSeedKey ? { openingSeedKey: options.openingSeedKey } : {};
  let state: GameState = createGame(ruleset, seed, createOpts);
  let steps = 0;

  let handSampleSum = 0;
  let handSampleCount = 0;

  while (state.status === 'playing' && steps < maxSteps) {
    if (state.phase === 'READY_TO_END_TURN') {
      for (const p of state.players) {
        handSampleSum += p.hand.length;
        handSampleCount += 1;
      }
    }
    const cmd = chooseNextCommand(state, policy);
    if (!cmd) break;
    const res = dispatch(state, cmd);
    if (!res.ok) {
      throw new Error(
        `Simulation policy produced illegal command on seed "${seed}": ${res.error.message}`
      );
    }
    state = res.state;
    steps += 1;
  }

  const invariantOk = checkInvariants(state).ok;
  const commands = state.commandHistory.map((r) => r.command);

  let replayVerified = true;
  if (options.verifyReplay) {
    const rep = replay(seed, ruleset, commands, createOpts);
    replayVerified = rep.ok && rep.finalState.stateHash === state.stateHash;
  }

  const totalEvolutions = state.players.reduce((sum, p) => sum + p.evolutionsCompleted, 0);
  const maxChainLength = Math.max(0, ...state.players.map((p) => p.maxChainLength));
  const readerBonusesGranted = state.events.filter((e) => e.type === 'ReaderRewardGranted').length;
  const readerBonusesConsumed = state.events.filter((e) => e.type === 'ReaderBonusConsumed').length;
  const readerBonusesExpired = state.events.filter((e) => e.type === 'ReaderBonusExpired').length;
  const readerEventTaken = state.events.filter(
    (e) => e.type === 'ReaderEventRewardClaimed' && e.payload?.action === 'take'
  ).length;
  const readerEventExchanged = state.events.filter(
    (e) => e.type === 'ReaderEventRewardClaimed' && e.payload?.action === 'exchange'
  ).length;
  const readerEventDeclined = state.events.filter(
    (e) => e.type === 'ReaderEventRewardDeclined'
  ).length;
  const avgPlayerHandSize =
    handSampleCount > 0 ? Number((handSampleSum / handSampleCount).toFixed(2)) : 0;
  const readingsGiven = state.readingHistory.length;
  const readingsOfferedByPlayer: Record<string, number> = {};
  for (const p of state.players) readingsOfferedByPlayer[p.id] = 0;
  for (const r of state.readingHistory) {
    readingsOfferedByPlayer[r.readerId] = (readingsOfferedByPlayer[r.readerId] ?? 0) + 1;
  }
  const adviceFollowed = state.readingHistory.filter((r) => r.adviceFollowed === true).length;
  const deceptiveReadings = state.readingHistory.filter((r) => r.adviceTruthful === false).length;
  const readerBonusesWithheldOnAbandon = state.readingHistory.filter(
    (r) => r.readerReward === 'withheld' && r.readerRewardReason === 'abandoned_before_claim'
  ).length;

  const treasuresClaimed = state.events.filter((e) => e.type === 'TreasureClaimed').length;
  const resonanceEvents = state.events.filter(
    (e) => e.type === 'TreasureClaimed' && e.reason === 'major-resonance-claim'
  );
  const majorResonanceClaims = resonanceEvents.length;
  const resonanceByPlayer: Record<string, number> = {};
  for (const ev of resonanceEvents) {
    resonanceByPlayer[ev.actor] = (resonanceByPlayer[ev.actor] ?? 0) + 1;
  }
  const maxResonanceClaimsBySinglePlayer = Math.max(0, ...Object.values(resonanceByPlayer));
  const topResonanceClaimers = Object.entries(resonanceByPlayer)
    .filter(([, count]) => count > 0 && count === maxResonanceClaimsBySinglePlayer)
    .map(([pid]) => pid);
  const topResonanceClaimerWon =
    maxResonanceClaimsBySinglePlayer > 0 &&
    topResonanceClaimers.some((pid) => (state.outcome?.winnerIds ?? []).includes(pid));
  const barriersReconciled = state.events.filter((e) => e.type === 'BarrierReconciled').length;
  const trialsPassed = state.events.filter((e) => e.type === 'TrialPassed').length;
  const centersAbandoned = state.events.filter((e) => e.type === 'CenterAbandoned').length;
  const abandonedClaimedFree = state.events.filter((e) => e.type === 'AbandonedCardClaimed').length;
  const abandonedDeclined = state.events.filter((e) => e.type === 'AbandonedCardDeclined').length;
  const revealedBoardElementalActions = state.events.filter(
    (e) =>
      e.type === 'ElementalEffectActivated' && e.phase === 'AWAITING_EVENT_RESOLUTION'
  ).length;

  // Track consecutive abandon streaks per player across their turns
  const currentAbandonStreak: Record<string, number> = {};
  const maxAbandonStreakByPlayer: Record<string, number> = {};
  const turnHadAbandon: Record<string, boolean> = {};
  for (const p of state.players) {
    currentAbandonStreak[p.id] = 0;
    maxAbandonStreakByPlayer[p.id] = 0;
  }
  for (const ev of state.events) {
    if (ev.type === 'CenterAbandoned') {
      turnHadAbandon[`${ev.turn}:${ev.actor}`] = true;
    } else if (ev.type === 'TurnFinished') {
      const pid = ev.actor;
      if (turnHadAbandon[`${ev.turn}:${pid}`]) {
        currentAbandonStreak[pid] = (currentAbandonStreak[pid] ?? 0) + 1;
        maxAbandonStreakByPlayer[pid] = Math.max(
          maxAbandonStreakByPlayer[pid] ?? 0,
          currentAbandonStreak[pid]!
        );
      } else {
        currentAbandonStreak[pid] = 0;
      }
    }
  }
  const maxConsecutiveAbandons = Math.max(0, ...Object.values(maxAbandonStreakByPlayer));
  const consecutiveAbandonPlayerIds = Object.entries(maxAbandonStreakByPlayer)
    .filter(([, streak]) => streak >= 2)
    .map(([pid]) => pid);
  const hadConsecutiveAbandon = consecutiveAbandonPlayerIds.length > 0;
  const winnerIds = state.outcome?.winnerIds ?? [];
  const consecutiveAbandonPlayerWon = consecutiveAbandonPlayerIds.some((pid) =>
    winnerIds.includes(pid)
  );
  const eclipseEvents = state.events.filter((e) => e.type === 'EclipseFormed');
  const eclipsesFormed = eclipseEvents.length;
  const standardEclipsesFormed = eclipseEvents.filter(
    (e) => e.payload?.eclipseKind === 'standard'
  ).length;
  const grandEclipsesFormed = eclipseEvents.filter(
    (e) => e.payload?.eclipseKind === 'grand_mirror'
  ).length;
  const turn1Eclipses = eclipseEvents.filter((e) => e.turn === 1).length;
  const triEvents = state.events.filter((e) => e.type === 'TriangulationCompleted');
  const triangulationsCompleted = triEvents.length;
  const turn1Triangulations = triEvents.filter((e) => e.turn === 1).length;
  const nexusOpenedCount = state.events.filter((e) => e.type === 'NexusOpened').length;
  const majorContentionsResolved = state.events.filter((e) => e.type === 'MajorContentionResolved').length;
  const rank7MajorChoices = state.events.filter(
    (e) => e.type === 'MajorContentionResolved' && e.payload?.policy === 'rank7_choice'
  ).length;
  const marketWindowsOpened = state.events.filter((e) => e.type === 'MarketOpened').length;
  const tradeOffersProposed = state.events.filter((e) => e.type === 'TradeProposed').length;
  const tradesCompleted = state.events.filter((e) => e.type === 'TradeAccepted').length;

  let airEffectsUsed = 0;
  let fireEffectsUsed = 0;
  let waterEffectsUsed = 0;
  let earthEffectsUsed = 0;
  for (const ev of state.events) {
    if (ev.type === 'ElementalEffectResolved') {
      const el = ev.payload?.element;
      if (el === 'air') airEffectsUsed += 1;
      else if (el === 'fire') fireEffectsUsed += 1;
      else if (el === 'water') waterEffectsUsed += 1;
      else if (el === 'earth') earthEffectsUsed += 1;
    }
  }

  return {
    seed,
    rulesetId: ruleset.id,
    rulesetVersion: ruleset.version,
    policy,
    outcomeReason: state.outcome?.reason ?? 'step_limit',
    winnerIds: state.outcome?.winnerIds ?? [],
    highestRank:
      state.outcome?.highestRank ?? Math.max(...state.players.map((p) => p.lineage.rank)),
    turns: state.turn,
    rounds: state.round,
    daysRemaining: state.days.length,
    totalEvolutions,
    maxChainLength,
    readingsGiven,
    readingsOfferedByPlayer,
    adviceFollowed,
    deceptiveReadings,
    readerBonusesGranted,
    readerBonusesConsumed,
    readerBonusesExpired,
    readerBonusesWithheldOnAbandon,
    readerEventTaken,
    readerEventExchanged,
    readerEventDeclined,
    avgPlayerHandSize,
    treasuresClaimed,
    majorResonanceClaims,
    maxResonanceClaimsBySinglePlayer,
    topResonanceClaimerWon,
    barriersReconciled,
    trialsPassed,
    centersAbandoned,
    abandonedClaimedFree,
    abandonedDeclined,
    maxConsecutiveAbandons,
    hadConsecutiveAbandon,
    consecutiveAbandonPlayerWon,
    revealedBoardElementalActions,
    airEffectsUsed,
    fireEffectsUsed,
    waterEffectsUsed,
    earthEffectsUsed,
    eclipsesFormed,
    standardEclipsesFormed,
    grandEclipsesFormed,
    turn1Eclipses,
    triangulationsCompleted,
    turn1Triangulations,
    nexusOpenedCount,
    majorContentionsResolved,
    rank7MajorChoices,
    marketWindowsOpened,
    tradeOffersProposed,
    tradesCompleted,
    finalStateHash: state.stateHash,
    replayVerified,
    invariantOk,
    commands,
    playerFinalRanks: state.players.map((p) => ({
      playerId: p.id,
      primaryElement: p.primaryElement,
      rank: p.lineage.rank,
      evolutions: p.evolutionsCompleted
    }))
  };
}

export function runSimulationBatch(params: {
  ruleset: Ruleset;
  runs: number;
  seedPrefix: string;
  policy: AgentPolicyId;
  verifyReplaySample?: number;
  maxSampleRuns?: number;
  useSharedOpeningSeedKey?: boolean;
}): BatchSimulationSummary {
  const start = Date.now();
  const { ruleset, runs, seedPrefix, policy } = params;
  const verifyReplaySample = params.verifyReplaySample ?? Math.min(runs, 20);
  const maxSampleRuns = params.maxSampleRuns ?? 25;

  let targetReachedCount = 0;
  let daysExhaustedCount = 0;
  let invariantFailures = 0;
  let replayFailures = 0;
  let totalTurns = 0;
  let minTurns = Infinity;
  let maxTurns = 0;
  let totalDaysRemaining = 0;
  let totalHighestRank = 0;
  let reachedRank7Plus = 0;
  let reachedRank9 = 0;
  let totalEvolutions = 0;
  let totalMaxChain = 0;
  let multiStepChainRuns = 0;
  let totalReadings = 0;
  let totalAdviceFollowed = 0;
  let totalDeceptive = 0;
  let totalReaderBonuses = 0;
  let totalReaderBonusesConsumed = 0;
  let totalReaderBonusesExpired = 0;
  let totalReaderEventTaken = 0;
  let totalReaderEventExchanged = 0;
  let totalReaderEventDeclined = 0;
  let sumAvgPlayerHandSize = 0;
  let totalTreasures = 0;
  let totalBarriersPassed = 0;
  let totalTrialsPassed = 0;
  let totalAbandoned = 0;
  let totalAbandonedClaimedFree = 0;
  let totalAbandonedDeclined = 0;
  let gamesWithConsecutiveAbandon = 0;
  let winsAfterConsecutiveAbandon = 0;
  let totalRevealedBoardElementalActions = 0;
  let totalWithheldOnAbandon = 0;
  const readingsByPlayerTotals: Record<string, number> = {};
  let totalAirEffects = 0;
  let totalFireEffects = 0;
  let totalWaterEffects = 0;
  let totalEarthEffects = 0;
  let totalEclipsesFormed = 0;
  let totalStandardEclipses = 0;
  let totalGrandEclipses = 0;
  let eclipseVictories = 0;
  let totalTriangulationsCompleted = 0;
  let totalNexusOpens = 0;
  let triangulationVictories = 0;
  let stepLimitCount = 0;
  let totalMajorContentions = 0;
  let totalRank7MajorChoices = 0;
  let totalMarketWindows = 0;
  let totalTradeOffers = 0;
  let totalTradesCompleted = 0;
  const turnSamples: number[] = [];

  const elementStats: Record<Element, { appearances: number; rankSum: number; wins: number }> = {
    air: { appearances: 0, rankSum: 0, wins: 0 },
    fire: { appearances: 0, rankSum: 0, wins: 0 },
    water: { appearances: 0, rankSum: 0, wins: 0 },
    earth: { appearances: 0, rankSum: 0, wins: 0 }
  };

  const sampleRuns: SingleRunReport[] = [];

  for (let i = 0; i < runs; i++) {
    const seed = `${seedPrefix}-${String(i + 1).padStart(4, '0')}`;
    const report = runSingleSimulation(ruleset, seed, policy, {
      verifyReplay: i < verifyReplaySample,
      ...(params.useSharedOpeningSeedKey ? { openingSeedKey: seed } : {})
    });

    if (report.outcomeReason === 'target_rank_reached') targetReachedCount += 1;
    if (report.outcomeReason === 'days_exhausted') daysExhaustedCount += 1;
    if (report.outcomeReason === 'eclipse_victory') eclipseVictories += 1;
    if (report.outcomeReason === 'triangulation_victory') triangulationVictories += 1;
    if (report.outcomeReason === 'step_limit') stepLimitCount += 1;
    if (!report.invariantOk) invariantFailures += 1;
    if (!report.replayVerified) replayFailures += 1;

    totalTurns += report.turns;
    turnSamples.push(report.turns);
    minTurns = Math.min(minTurns, report.turns);
    maxTurns = Math.max(maxTurns, report.turns);
    totalDaysRemaining += report.daysRemaining;
    totalHighestRank += report.highestRank;
    if (report.highestRank >= 7) reachedRank7Plus += 1;
    if (report.highestRank >= 9) reachedRank9 += 1;
    totalEvolutions += report.totalEvolutions;
    totalMaxChain += report.maxChainLength;
    if (report.maxChainLength >= 2) multiStepChainRuns += 1;
    totalReadings += report.readingsGiven;
    totalAdviceFollowed += report.adviceFollowed;
    totalDeceptive += report.deceptiveReadings;
    totalReaderBonuses += report.readerBonusesGranted;
    totalReaderBonusesConsumed += report.readerBonusesConsumed;
    totalReaderBonusesExpired += report.readerBonusesExpired;
    totalReaderEventTaken += report.readerEventTaken;
    totalReaderEventExchanged += report.readerEventExchanged;
    totalReaderEventDeclined += report.readerEventDeclined;
    sumAvgPlayerHandSize += report.avgPlayerHandSize;
    totalTreasures += report.treasuresClaimed;
    totalBarriersPassed += report.barriersReconciled;
    totalTrialsPassed += report.trialsPassed;
    totalAbandoned += report.centersAbandoned;
    totalAbandonedClaimedFree += report.abandonedClaimedFree;
    totalAbandonedDeclined += report.abandonedDeclined;
    if (report.hadConsecutiveAbandon) {
      gamesWithConsecutiveAbandon += 1;
      if (report.consecutiveAbandonPlayerWon) winsAfterConsecutiveAbandon += 1;
    }
    totalRevealedBoardElementalActions += report.revealedBoardElementalActions;
    for (const [pid, count] of Object.entries(report.readingsOfferedByPlayer)) {
      readingsByPlayerTotals[pid] = (readingsByPlayerTotals[pid] ?? 0) + count;
    }
    totalWithheldOnAbandon += report.readerBonusesWithheldOnAbandon;
    totalAirEffects += report.airEffectsUsed;
    totalFireEffects += report.fireEffectsUsed;
    totalWaterEffects += report.waterEffectsUsed;
    totalEarthEffects += report.earthEffectsUsed;
    totalEclipsesFormed += report.eclipsesFormed;
    totalStandardEclipses += report.standardEclipsesFormed;
    totalGrandEclipses += report.grandEclipsesFormed;
    totalTriangulationsCompleted += report.triangulationsCompleted;
    totalNexusOpens += report.nexusOpenedCount;
    totalMajorContentions += report.majorContentionsResolved;
    totalRank7MajorChoices += report.rank7MajorChoices;
    totalMarketWindows += report.marketWindowsOpened;
    totalTradeOffers += report.tradeOffersProposed;
    totalTradesCompleted += report.tradesCompleted;

    for (const pr of report.playerFinalRanks) {
      const bucket = elementStats[pr.primaryElement];
      bucket.appearances += 1;
      bucket.rankSum += pr.rank;
      if (report.winnerIds.includes(pr.playerId)) {
        bucket.wins += 1;
      }
    }

    if (sampleRuns.length < maxSampleRuns) {
      sampleRuns.push(report);
    }
  }

  const safeRuns = Math.max(1, runs);
  const safeReadings = Math.max(1, totalReadings);
  const byElement: ElementSummary[] = ELEMENTS.map((el) => {
    const s = elementStats[el];
    return {
      element: el,
      appearances: s.appearances,
      avgFinalRank: s.appearances > 0 ? Number((s.rankSum / s.appearances).toFixed(2)) : 0,
      winSharePct: s.appearances > 0 ? Number(((s.wins / s.appearances) * 100).toFixed(1)) : 0
    };
  });

  const avgReadingsPerPlayer: Record<string, number> = {};
  const playerReadingValues = Object.values(readingsByPlayerTotals);
  for (const [pid, tot] of Object.entries(readingsByPlayerTotals)) {
    avgReadingsPerPlayer[pid] = Number((tot / safeRuns).toFixed(2));
  }
  const minPlayerReadings = playerReadingValues.length > 0 ? Math.min(...playerReadingValues) : 0;
  const maxPlayerReadings = playerReadingValues.length > 0 ? Math.max(...playerReadingValues) : 0;
  const readerParityRatio =
    maxPlayerReadings > 0 ? Number((minPlayerReadings / maxPlayerReadings).toFixed(3)) : 1;

  turnSamples.sort((a, b) => a - b);
  const medianTurns =
    turnSamples.length === 0
      ? 0
      : turnSamples.length % 2 === 1
        ? turnSamples[Math.floor(turnSamples.length / 2)]!
        : Number(
            ((turnSamples[turnSamples.length / 2 - 1]! + turnSamples[turnSamples.length / 2]!) / 2).toFixed(1)
          );

  return {
    rulesetId: ruleset.id,
    rulesetVersion: ruleset.version,
    policy,
    runs,
    seedPrefix,
    durationMs: Date.now() - start,
    targetReachedCount,
    targetReachedPct: Number(((targetReachedCount / safeRuns) * 100).toFixed(1)),
    daysExhaustedCount,
    invariantFailures,
    replayFailures,
    avgTurns: Number((totalTurns / safeRuns).toFixed(2)),
    medianTurns,
    minTurns: runs > 0 ? minTurns : 0,
    maxTurns,
    avgDaysRemaining: Number((totalDaysRemaining / safeRuns).toFixed(2)),
    avgHighestRank: Number((totalHighestRank / safeRuns).toFixed(2)),
    pctReachingRank7Plus: Number(((reachedRank7Plus / safeRuns) * 100).toFixed(1)),
    pctReachingRank9: Number(((reachedRank9 / safeRuns) * 100).toFixed(1)),
    avgEvolutionsPerGame: Number((totalEvolutions / safeRuns).toFixed(2)),
    avgMaxChainLength: Number((totalMaxChain / safeRuns).toFixed(2)),
    multiStepChainRuns,
    totalReadings,
    avgReadingsPerPlayer,
    readerParityRatio,
    adviceFollowPct: totalReadings > 0 ? Number(((totalAdviceFollowed / safeReadings) * 100).toFixed(1)) : 0,
    deceptionPct: totalReadings > 0 ? Number(((totalDeceptive / safeReadings) * 100).toFixed(1)) : 0,
    avgReaderBonuses: Number((totalReaderBonuses / safeRuns).toFixed(2)),
    totalReaderBonusesConsumed,
    totalReaderBonusesExpired,
    totalReaderEventTaken,
    totalReaderEventExchanged,
    totalReaderEventDeclined,
    avgPlayerHandSize: Number((sumAvgPlayerHandSize / safeRuns).toFixed(2)),
    totalTreasures,
    totalBarriersPassed,
    totalTrialsPassed,
    totalAbandoned,
    totalAbandonedClaimedFree,
    totalAbandonedDeclined,
    abandonedClaimRatePct:
      totalAbandoned > 0 ? Number(((totalAbandonedClaimedFree / totalAbandoned) * 100).toFixed(1)) : 0,
    gamesWithConsecutiveAbandon,
    winRateAfterConsecutiveAbandonPct:
      gamesWithConsecutiveAbandon > 0
        ? Number(((winsAfterConsecutiveAbandon / gamesWithConsecutiveAbandon) * 100).toFixed(1))
        : 0,
    totalRevealedBoardElementalActions,
    totalWithheldOnAbandon,
    totalAirEffects,
    totalFireEffects,
    totalWaterEffects,
    totalEarthEffects,
    totalEclipsesFormed,
    totalStandardEclipses,
    totalGrandEclipses,
    eclipseVictories,
    totalTriangulationsCompleted,
    totalNexusOpens,
    triangulationVictories,
    stepLimitCount,
    totalMajorContentions,
    totalRank7MajorChoices,
    totalMarketWindows,
    totalTradeOffers,
    totalTradesCompleted,
    byElement,
    sampleRuns
  };
}
