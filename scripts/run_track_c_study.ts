import {
  checkInvariants,
  cloneRulesetWithOverrides,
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
  readonly avgEclipses: number;
  readonly avgStandardEclipses: number;
  readonly avgGrandEclipses: number;
  readonly avgTriangulations: number;
  readonly nexusOpenPct: number;
  readonly nexusOpens: number;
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
  readonly avgEventTaken: number;
  readonly avgEventExchanged: number;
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
  const nexusOpens = reports.filter((r) => r.nexusOpenedCount > 0).length;
  const rank7Plus = reports.filter((r) => r.highestRank >= 7).length;
  const rank9 = reports.filter((r) => r.highestRank >= 9).length;
  const invariantFailures = reports.filter((r) => !r.invariantOk).length;
  const replayFailures = reports.filter((r) => !r.replayVerified).length;

  const avg = (fn: (r: SingleRunReport) => number): number =>
    Number((reports.reduce((acc, r) => acc + fn(r), 0) / n).toFixed(2));
  const pct = (count: number): number => Number(((count / n) * 100).toFixed(1));

  return {
    key: cfg.key,
    label: cfg.label,
    rulesetId: cfg.ruleset.id,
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
    avgEclipses: avg((r) => r.eclipsesFormed),
    avgStandardEclipses: avg((r) => r.standardEclipsesFormed),
    avgGrandEclipses: avg((r) => r.grandEclipsesFormed),
    avgTriangulations: avg((r) => r.triangulationsCompleted),
    nexusOpenPct: pct(nexusOpens),
    nexusOpens,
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
    avgEventTaken: avg((r) => r.readerEventTaken),
    avgEventExchanged: avg((r) => r.readerEventExchanged),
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

  const trackCImmediate = cloneRulesetWithOverrides(RULESET_PRESETS['nexus-92-track-c']!, {
    id: 'nexus-92-track-c-immediate',
    name: 'Track C without Prepare & Lock (Immediate Resolution)',
    deferMajorResolutionUntilLock: false
  });

  const configs: StudyConfig[] = [
    {
      key: 'A_CONTROL',
      label: 'A. Control (nexus-92-sun-moon, efaa94a)',
      ruleset: RULESET_PRESETS['nexus-92-sun-moon']!
    },
    {
      key: 'B_TRACK_C_NO_LOCK',
      label: 'B. Track C — Immediate (no Lock defer)',
      ruleset: trackCImmediate
    },
    {
      key: 'C_TRACK_C_LOCK',
      label: 'C. Track C — Prepare & Lock (Delayed Bonus)',
      ruleset: RULESET_PRESETS['nexus-92-track-c']!
    },
    {
      key: 'D_TRACK_C_NEXUS',
      label: 'D. Track C + 1st Triangulation Opens Nexus',
      ruleset: RULESET_PRESETS['nexus-92-track-c-nexus']!
    },
    {
      key: 'E_TRACK_C_EVENT_REWARD',
      label: 'E. Track C + Immediate Event-Card Reward',
      ruleset: RULESET_PRESETS['nexus-92-track-c-event-reward']!
    }
  ];

  // 1. Verify 100% matched opening deals across ALL 1,000 seeds and ALL 5 configs!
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
  console.log(`VERIFIED MATCHED OPENINGS: ${verifiedMatches}/${RUNS} identical across all ${configs.length} 92-card configurations.`);

  // 2. Run strategic-tactician across all 5 matched configurations (5,000 games)
  console.log('\n=== STRATEGIC-TACTICIAN (1,000 MATCHED OPENINGS EACH) ===');
  const strategicResults: ConfigStats[] = [];
  for (const cfg of configs) {
    const stats = runConfig(cfg, seeds, 'strategic-tactician', VERIFY_REPLAY_SAMPLE);
    strategicResults.push(stats);
    console.log(
      `${cfg.label}: med=${stats.medianTurns}t (avg=${stats.avgTurns}t) | Ecl=${stats.eclipseWinPct}% (${stats.eclipseWins}) | Tri=${stats.triangulationWinPct}% (${stats.triangulationWins}) | Exh=${stats.exhaustionPct}% (${stats.exhaustions}) | NexusOpen=${stats.nexusOpenPct}% | R7+=${stats.rank7PlusPct}% | Std/Grd=${stats.avgStandardEclipses}/${stats.avgGrandEclipses} | Ill=${stats.illegalActions} Inv=${stats.invariantFailures} Rep=${stats.replayFailures} (${stats.durationMs}ms)`
    );
  }

  // 3. Secondary baseline check: bluffing-rival on Control vs Track C vs Track C Nexus (1,000 matched openings each)
  console.log('\n=== BLUFFING-RIVAL BASELINE (1,000 MATCHED OPENINGS EACH) ===');
  const bluffResults: ConfigStats[] = [];
  for (const cfg of [configs[0]!, configs[2]!, configs[3]!, configs[4]!]) {
    const stats = runConfig(cfg, seeds, 'bluffing-rival', 25);
    bluffResults.push(stats);
    console.log(
      `${cfg.label}: med=${stats.medianTurns}t (avg=${stats.avgTurns}t) | Ecl=${stats.eclipseWinPct}% (${stats.eclipseWins}) | Tri=${stats.triangulationWinPct}% (${stats.triangulationWins}) | Exh=${stats.exhaustionPct}% (${stats.exhaustions}) | NexusOpen=${stats.nexusOpenPct}% | R7+=${stats.rank7PlusPct}% | Ill=${stats.illegalActions} Inv=${stats.invariantFailures} Rep=${stats.replayFailures} (${stats.durationMs}ms)`
    );
  }

  console.log('\n=== FULL JSON SUMMARY ===');
  console.log(JSON.stringify({ verifiedMatches, strategicResults, bluffResults }, null, 2));
}

main();
