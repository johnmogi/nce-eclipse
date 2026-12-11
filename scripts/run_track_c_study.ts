import { execSync } from 'node:child_process';
import {
  checkInvariants,
  createGame,
  RULESET_PRESETS,
  type Ruleset
} from '../src/engine/index.js';
import { runSingleSimulation, type SingleRunReport } from '../src/sim/runner.js';
import type { AgentPolicyId } from '../src/sim/agents.js';

interface StudyConfig {
  readonly key: string;
  readonly label: string;
  readonly ruleset: Ruleset;
}

interface ConfigStats {
  readonly key: string;
  readonly label: string;
  readonly rulesetId: string;
  readonly rulesetVersion: string;
  readonly parallelSlots: number;
  readonly deferLock: boolean;
  readonly runs: number;
  readonly policy: AgentPolicyId;
  readonly durationMs: number;
  readonly medianTurns: number;
  readonly avgTurns: number;
  readonly minTurns: number;
  readonly maxTurns: number;
  readonly avgDaysRemaining: number;
  readonly eclipseWinPct: number;
  readonly triangulationWinPct: number;
  readonly exhaustionPct: number;
  readonly stepLimitPct: number;
  readonly eclipseWins: number;
  readonly triangulationWins: number;
  readonly exhaustions: number;
  readonly stepLimits: number;
  readonly turn1EclipseGames: number;
  readonly turn1EclipsePct: number;
  readonly turn1TriGames: number;
  readonly turn1TriPct: number;
  readonly turn1WinGames: number;
  readonly turn1WinPct: number;
  readonly avgEclipses: number;
  readonly avgStandardEclipses: number;
  readonly avgGrandEclipses: number;
  readonly avgTriangulations: number;
  readonly nexusOpenPct: number;
  readonly nexusOpens: number;
  readonly avgResonanceClaims: number;
  readonly gamesWithResonancePct: number;
  readonly gamesWithRepeatedResonancePct: number;
  readonly maxResonanceClaimsInGame: number;
  readonly repeatedResonanceExhaustionPct: number;
  readonly topResonanceClaimerWinRatePct: number;
  readonly rank7PlusPct: number;
  readonly rank9Pct: number;
  readonly avgEvolutions: number;
  readonly avgTrades: number;
  readonly avgRevealedElementals: number;
  readonly avgAir: number;
  readonly avgFire: number;
  readonly avgWater: number;
  readonly avgEarth: number;
  readonly avgBonusConsumed: number;
  readonly illegalActions: number;
  readonly invariantFailures: number;
  readonly replayFailures: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : Number(((sorted[mid - 1]! + sorted[mid]!) / 2).toFixed(1));
}

function openingFingerprint(ruleset: Ruleset, seed: string): string {
  const s = createGame(ruleset, seed, { openingSeedKey: seed });
  if (!checkInvariants(s).ok) {
    throw new Error(`Initial invariant failure for ${ruleset.id} on seed ${seed}`);
  }
  return JSON.stringify({
    aces: s.players.map((p) => p.lineage.cardIds),
    hands: s.players.map((p) => p.hand),
    board: s.board,
    days: s.days,
    reserve: s.reserve,
    veil: s.veil
  });
}

function runConfig(
  cfg: StudyConfig,
  seeds: readonly string[],
  policy: AgentPolicyId,
  verifyReplayCount: number
): ConfigStats {
  const start = Date.now();
  const reports: SingleRunReport[] = [];
  let illegalActions = 0;

  for (let i = 0; i < seeds.length; i++) {
    const seed = seeds[i]!;
    try {
      const rep = runSingleSimulation(cfg.ruleset, seed, policy, {
        verifyReplay: i < verifyReplayCount,
        openingSeedKey: seed,
        maxSteps: 1400
      });
      reports.push(rep);
    } catch (err) {
      illegalActions += 1;
      console.error(`[ILLEGAL] ${cfg.key} / ${policy} / ${seed}: ${(err as Error).message}`);
    }
  }

  const n = Math.max(1, reports.length);
  const turns = reports.map((r) => r.turns);
  const eclipseWins = reports.filter((r) => r.outcomeReason === 'eclipse_victory').length;
  const triangulationWins = reports.filter((r) => r.outcomeReason === 'triangulation_victory').length;
  const exhaustions = reports.filter((r) => r.outcomeReason === 'days_exhausted').length;
  const stepLimits = reports.filter((r) => r.outcomeReason === 'step_limit').length;
  const turn1EclipseGames = reports.filter((r) => r.turn1Eclipses > 0).length;
  const turn1TriGames = reports.filter((r) => r.turn1Triangulations > 0).length;
  const turn1WinGames = reports.filter((r) => r.turns === 1).length;
  const nexusOpens = reports.filter((r) => r.nexusOpenedCount > 0).length;
  const gamesWithResonance = reports.filter((r) => r.majorResonanceClaims > 0);
  const gamesWithRepeatedResonance = reports.filter((r) => r.majorResonanceClaims >= 2);
  const maxResonanceClaimsInGame = Math.max(0, ...reports.map((r) => r.majorResonanceClaims));
  const repeatedResonanceExhaustions = gamesWithRepeatedResonance.filter(
    (r) => r.outcomeReason === 'days_exhausted'
  ).length;
  const gamesWithSinglePlayerRepeated = reports.filter(
    (r) => r.maxResonanceClaimsBySinglePlayer >= 2
  );
  const topResonanceWins = gamesWithSinglePlayerRepeated.filter(
    (r) => r.topResonanceClaimerWon
  ).length;

  const rank7Plus = reports.filter((r) => r.highestRank >= 7).length;
  const rank9 = reports.filter((r) => r.highestRank >= 9).length;
  const invariantFailures = reports.filter((r) => !r.invariantOk).length;
  const replayFailures = reports.filter((r) => !r.replayVerified).length;

  const avg = (fn: (r: SingleRunReport) => number): number =>
    Number((reports.reduce((acc, r) => acc + fn(r), 0) / n).toFixed(2));
  const pct = (count: number, denom = n): number =>
    denom > 0 ? Number(((count / denom) * 100).toFixed(1)) : 0;

  return {
    key: cfg.key,
    label: cfg.label,
    rulesetId: cfg.ruleset.id,
    rulesetVersion: cfg.ruleset.version,
    parallelSlots: cfg.ruleset.boardOccupancyLimits.parallel,
    deferLock: Boolean(cfg.ruleset.deferMajorResolutionUntilLock),
    runs: reports.length,
    policy,
    durationMs: Date.now() - start,
    medianTurns: median(turns),
    avgTurns: avg((r) => r.turns),
    minTurns: turns.length ? Math.min(...turns) : 0,
    maxTurns: turns.length ? Math.max(...turns) : 0,
    avgDaysRemaining: avg((r) => r.daysRemaining),
    eclipseWinPct: pct(eclipseWins),
    triangulationWinPct: pct(triangulationWins),
    exhaustionPct: pct(exhaustions),
    stepLimitPct: pct(stepLimits),
    eclipseWins,
    triangulationWins,
    exhaustions,
    stepLimits,
    turn1EclipseGames,
    turn1EclipsePct: pct(turn1EclipseGames),
    turn1TriGames,
    turn1TriPct: pct(turn1TriGames),
    turn1WinGames,
    turn1WinPct: pct(turn1WinGames),
    avgEclipses: avg((r) => r.eclipsesFormed),
    avgStandardEclipses: avg((r) => r.standardEclipsesFormed),
    avgGrandEclipses: avg((r) => r.grandEclipsesFormed),
    avgTriangulations: avg((r) => r.triangulationsCompleted),
    nexusOpenPct: pct(nexusOpens),
    nexusOpens,
    avgResonanceClaims: avg((r) => r.majorResonanceClaims),
    gamesWithResonancePct: pct(gamesWithResonance.length),
    gamesWithRepeatedResonancePct: pct(gamesWithRepeatedResonance.length),
    maxResonanceClaimsInGame,
    repeatedResonanceExhaustionPct: pct(
      repeatedResonanceExhaustions,
      gamesWithRepeatedResonance.length
    ),
    topResonanceClaimerWinRatePct: pct(topResonanceWins, gamesWithSinglePlayerRepeated.length),
    rank7PlusPct: pct(rank7Plus),
    rank9Pct: pct(rank9),
    avgEvolutions: avg((r) => r.totalEvolutions),
    avgTrades: avg((r) => r.tradesCompleted),
    avgRevealedElementals: avg((r) => r.revealedBoardElementalActions),
    avgAir: avg((r) => r.airEffectsUsed),
    avgFire: avg((r) => r.fireEffectsUsed),
    avgWater: avg((r) => r.waterEffectsUsed),
    avgEarth: avg((r) => r.earthEffectsUsed),
    avgBonusConsumed: avg((r) => r.readerBonusesConsumed),
    illegalActions,
    invariantFailures,
    replayFailures
  };
}

function main() {
  const RUNS = 1000;
  const VERIFY_REPLAY_SAMPLE = 50;
  const SEED_PREFIX = 'track-c-matched-v1';
  const seeds = Array.from({ length: RUNS }, (_, i) => `${SEED_PREFIX}-${String(i + 1).padStart(4, '0')}`);

  let headSha = 'uncommitted';
  try {
    headSha = execSync('git -c safe.directory=C:/P6/nexus-eclipse-engine rev-parse HEAD', {
      encoding: 'utf8'
    }).trim();
  } catch {
    // ignore
  }

  const configs: StudyConfig[] = [
    {
      key: '1SLOT_CORE',
      label: '1-Slot Immediate (Core: nexus-92-track-c)',
      ruleset: RULESET_PRESETS['nexus-92-track-c']!
    },
    {
      key: '2SLOT_IMMEDIATE',
      label: '2-Slot Immediate (Lab: nexus-92-lab-2slot-immediate)',
      ruleset: RULESET_PRESETS['nexus-92-lab-2slot-immediate']!
    },
    {
      key: '2SLOT_LOCK',
      label: '2-Slot Prepare & Lock (Lab: nexus-92-lab-2slot-lock)',
      ruleset: RULESET_PRESETS['nexus-92-lab-2slot-lock']!
    },
    {
      key: '1SLOT_NEXUS',
      label: '1-Slot + 1st Tri Opens Nexus (nexus-92-track-c-nexus)',
      ruleset: RULESET_PRESETS['nexus-92-track-c-nexus']!
    },
    {
      key: 'CONTROL',
      label: 'Control (nexus-92-sun-moon, efaa94a)',
      ruleset: RULESET_PRESETS['nexus-92-sun-moon']!
    }
  ];

  // Verify 100% matched opening deals across ALL 1,000 seeds and ALL 5 configs
  let verifiedMatches = 0;
  for (const seed of seeds) {
    const baseFp = openingFingerprint(configs[0]!.ruleset, seed);
    for (let c = 1; c < configs.length; c++) {
      const otherFp = openingFingerprint(configs[c]!.ruleset, seed);
      if (otherFp !== baseFp) {
        throw new Error(
          `Opening mismatch on seed "${seed}" between ${configs[0]!.key} and ${configs[c]!.key}!`
        );
      }
    }
    verifiedMatches += 1;
  }
  console.log(
    `HEAD=${headSha} | VERIFIED MATCHED OPENINGS: ${verifiedMatches}/${RUNS} identical across all ${configs.length} 92-card configurations.`
  );

  const policies: AgentPolicyId[] = ['strategic-tactician', 'bluffing-rival'];
  const allResults: ConfigStats[] = [];

  for (const policy of policies) {
    console.log(`\n=== POLICY: ${policy} (1,000 MATCHED OPENINGS EACH) ===`);
    for (const cfg of configs) {
      const stats = runConfig(cfg, seeds, policy, policy === 'strategic-tactician' ? VERIFY_REPLAY_SAMPLE : 25);
      allResults.push(stats);
      console.log(
        `${cfg.ruleset.id} [${policy}]: med=${stats.medianTurns}t (avg=${stats.avgTurns}t) | Ecl=${stats.eclipseWinPct}% Tri=${stats.triangulationWinPct}% Exh=${stats.exhaustionPct}% | T1-Ecl=${stats.turn1EclipsePct}% T1-Tri=${stats.turn1TriPct}% T1-Win=${stats.turn1WinPct}% | ResClaims=${stats.avgResonanceClaims}/g (>=2:${stats.gamesWithRepeatedResonancePct}%, max=${stats.maxResonanceClaimsInGame}, win%=${stats.topResonanceClaimerWinRatePct}%) | R7+=${stats.rank7PlusPct}% | Ill=${stats.illegalActions} Inv=${stats.invariantFailures} Rep=${stats.replayFailures} (${stats.durationMs}ms)`
      );
    }
  }

  console.log('\n=== FULL JSON SUMMARY ===');
  console.log(JSON.stringify({ headSha, verifiedMatches, allResults }, null, 2));
}

main();
