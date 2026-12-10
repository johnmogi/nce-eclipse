# Nexus Eclipse — Level 1 Track C Rebuild & 1,000 Matched-Opening Study

- **Branch:** `feature/level1-track-c-rebuild` (branched cleanly off `efaa94a`; `main` and all legacy presets untouched)
- **Script:** `npx tsx scripts/run_track_c_study.ts`
- **Card Pool:** Identical 92-card Sun & Moon pool across all 5 configurations (72 Minors + 18 circulating Majors + 2 Gatekeepers `SUN-MAJ-00`/`MOON-MAJ-00` in reserve)
- **Opening Deal Verification:** **1,000 / 1,000** byte-for-byte identical initial Aces, hands, Board slots, reserve, Veil, and Days order via `CreateGameOptions.openingSeedKey` (`track-c-matched-v1-0001` .. `track-c-matched-v1-1000`).

---

## 1. Bot Regressions Fixed (+ Unit Regression Tests)

1. **Garden Gates (`MOON-MAJ-05`) Violation (`jarvis-rebaseline-dec10-0004`):**
   - Root cause: `chooseRevealedBoardIntervention` Priority 5 in `src/sim/strategicAgent.ts` dispatched `UseElementalEffect`/`UseReaderBonus` Earth targeting `board` (`event -> bottom`) without checking `view.zoneAccess.disableBoardEarthReorder`. In addition, `zoneAccess.daysAccessTopOnly` was not exposed on `ProjectedGameView` or enforced inside `StartEarthPeek`, and `CommitEarthReorder`'s Center-Court guard only inspected `boardParallel[0]` without passing `majorEclipsePairingPolicy`.
   - Fix: Exposed `zoneAccess.daysAccessTopOnly`, enforced it in `StartEarthPeek` and all bot policies (`strategicAgent.ts`, `agents.ts`, `botController.ts`), added `!view.zoneAccess.disableBoardEarthReorder` on Priority 5, and fixed `CommitEarthReorder`'s Center-Court guard for 2-slot Parallel + `majorEclipsePairingPolicy`.
2. **Public Major Back-Group Recognition (`sun-major` & `moon-major`):**
   - Root cause: `strategicAgent.ts` checked `backGroup === 'major'` (Classic 48 only) and missed `'sun-major'` / `'moon-major'` backs (and `'sun-minor'` / `'moon-minor'`) in the 92-card deck.
   - Fix: Added `isMajorBackGroup` / `isMinorBackGroup` using strictly public back metadata (zero hidden-face leakage) and passed `view.ruleset.majorEclipsePairingPolicy` to `areEclipsePair`.
   - **Accuracy Note:** The earlier 0/1,000 Triangulation count came from `bluffing-rival` (which still produces 0/1,000 Triangulations because it never hunts Majors/Earth combos), not from the `strategic-tactician` bug.

---

## 2. Track C Presets & Rules Flow Implemented

Legacy `nexus-92-sun-moon` and all Classic/Tutorial presets remain unchanged. New versioned (`v3.0.0`) presets:
- `nexus-92-track-c`: 1–3 VP thresholds, Selectable Target Reading, 2-slot Sliding FIFO Parallel (`latest_only`), Hybrid Sun/Moon Eclipse (any Sun+Moon = Standard `+1 VP`; exact mirror = Grand Mirror `+2 VP`, mirror prioritized when multiple pairs exist), Water to top of Days, `first_eclipse_or_round_3` Catalyst (`12 → Veil`), persistent Champion patronage, and **Prepare & Lock Major Chain** (`deferMajorResolutionUntilLock: true`, `AWAITING_MAJOR_CHAIN_LOCK` + `LockMajorChain`, checking **Triangulation FIRST** at Lock). Six disputed Level 1 Major effects remain as checked in on `efaa94a` as test defaults; Market every 2 rounds.
- `nexus-92-track-c-nexus`: Identical to `nexus-92-track-c` + `firstTriangulationOpensNexus: true` (1st Triangulation recycles Board + Veil into shuffled Days while preserving Hands, Lineages, Champions, Eclipse trophies, and reserve; 2nd Triangulation wins immediately).
- `nexus-92-track-c-event-reward`: Identical to `nexus-92-track-c` + `readerBonusPolicy: 'event_card_exchange'` (Take `<3` / Swap `≥3`).

---

## 3. Matched-Opening Results (1,000 Verified Identical Openings per Config)

### A. `strategic-tactician` (Visibility-Safe Strategic Policy — 5,000 Games)

| Configuration | Med Turns (Avg, Min–Max) | Avg Days Left | Eclipse Win % | Triangulation Win % | Exhaustion % | Nexus Opens % | Std / Grand Eclipses/g | Rank 7+ % (Rank 9 %) | Trades/g | Revealed Elem/g | Elem Total (A/F/W/E) | Illegal / Inv / Replay |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **A. Control** (`nexus-92-sun-moon`, `efaa94a`) | **7** (7.81, 1–23) | 46.31 | 11.1% (111) | **85.4%** (854) | 3.5% (35) | 0.0% | 0.00 / 0.84 | 28.2% (17.3%) | 0.85 | 0.47 | 6.28 (0.32/1.66/1.53/2.77) | **0 / 0 / 0** |
| **B. Track C — Immediate** (`deferLock: false`) | **8** (8.01, 1–20) | 38.38 | **81.0%** (810) | 19.0% (190) | 0.0% (0) | 0.0% | 2.96 / 0.48 | 28.4% (12.6%) | 0.92 | 0.65 | 6.72 (0.26/1.53/2.25/2.68) | **0 / 0 / 0** |
| **C. Track C — Prepare & Lock** (`nexus-92-track-c`) | **7** (7.01, 1–18) | 43.02 | **48.1%** (481) | **51.9%** (519) | 0.0% (0) | 0.0% | 2.02 / 0.32 | 22.2% (9.4%) | 0.77 | 0.54 | 5.63 (0.21/1.32/1.79/2.31) | **0 / 0 / 0** |
| **D. Track C + 1st Tri Opens Nexus** (`nexus-92-track-c-nexus`) | **9** (9.71, 3–24) | 44.28 | **81.2%** (812) | 18.8% (188) | 0.0% (0) | **51.9%** (519) | 3.02 / 0.46 | **35.5%** (17.7%) | **1.10** | **0.75** | **8.05** (0.30/1.89/2.56/3.30) | **0 / 0 / 0** |
| **E. Track C + Event-Card Reward** (`nexus-92-track-c-event-reward`) | **7** (7.29, 1–20) | 42.79 | 40.4% (404) | **59.6%** (596) | 0.0% (0) | 0.0% | 1.81 / 0.25 | 32.9% (16.7%) | 0.63 | 0.60 | 2.12 (0.01/0.19/0.60/1.32) | **0 / 0 / 0** |

### B. `bluffing-rival` Baseline (Non-Combo-Hunting Policy — 4,000 Games)

| Configuration | Med Turns (Avg) | Avg Days Left | Eclipse Win % | Triangulation Win % | Exhaustion % | Rank 7+ % (Rank 9 %) | Trades/g | Illegal / Inv / Replay |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **A. Control** (`nexus-92-sun-moon`) | **23** (22.70) | 1.84 | 14.5% (145) | 0.0% (0) | **85.5%** (855) | 71.3% (57.9%) | 1.85 | **0 / 0 / 0** |
| **C. Track C — Prepare & Lock** | **15** (15.85) | 18.88 | **91.6%** (916) | 0.0% (0) | 8.4% (84) | 41.9% (30.9%) | 1.30 | **0 / 0 / 0** |
| **D. Track C + Nexus Reset** | **15** (15.85) | 18.88 | **91.6%** (916) | 0.0% (0) | 8.4% (84) | 41.9% (30.9%) | 1.30 | **0 / 0 / 0** |
| **E. Track C + Event-Card Reward** | **15** (15.09) | 20.23 | **92.9%** (929) | 0.0% (0) | 7.1% (71) | 59.3% (48.6%) | 1.00 | **0 / 0 / 0** |

---

## 4. Objective Engineering Findings & Recommendations

1. **Prepare & Lock (`C` vs `B`) works exactly as intended:** Holding staged Major pairs until `LockMajorChain` and checking Triangulation first shifts strategic outcomes from **81.0% Eclipse / 19.0% Triangulation** to **48.1% Eclipse / 51.9% Triangulation**.
2. **Why `nexus-92-sun-moon` Control (`A`) is broken for strategic play:** Once the bot sees `'sun-major'`/`'moon-major'` backs, `paired_number` Eclipses are so rare (0.84/game) that 2 Majors sit idle in 2-slot Parallel and Earth converts **85.4%** of games into Turn-7 Triangulations.
3. **Why Track C still ends too fast (0.0% Exhaustion, ~43 Days left) and why `D` spikes back to 81.2% Eclipse:** Under `hybrid_sun_moon` in an 18-Major deck, **3 Eclipses to win** (`eclipseVictoryCount: 'players-plus-one'`) is too low — any Sun + Moon pairs, so players hit 3 Eclipses by Turn 7–9 before Cycle 2 or Deck exhaustion can matter. **Next balance lever to test:** keep Prepare & Lock + Nexus Reset (`D`), and test raising Eclipse victory to **4–5 Eclipses** (or **5 Eclipse VP** so Grand Mirrors `+2 VP` materially outscore Standard `+1 VP`).
4. **Delayed Tier-1 Bonus (`C`) vs. Immediate Event-Card Reward (`E`):** Immediate Event-Card Reward reliably lifts lineage evolution (**Rank 7+: 22.2% → 32.9%** strategic; **41.9% → 59.3%** bluffing-rival), **at the cost of a 62% drop in elemental plays** (5.63 → 2.12/game, Air/Fire nearly vanish). Keep Delayed Tier-1 Bonus as the Track C baseline if elemental play is the core game identity.

---

## 5. Deterministic Human-Repeatable Prepared Triangulation Fixture (Jarvis Handoff)

- **Preset ID:** `nexus-92-track-c` (instant win) and `nexus-92-track-c-nexus` (1st Triangulation opens Nexus Cycle 2; 2nd wins)
- **Test Fixture Export:** `tests/track-c-level1.test.ts` (`PREPARED_TRIANGULATION_SEED`, `PREPARED_TRIANGULATION_OPTIONS`, `PREPARED_TRIANGULATION_COMMANDS`)
- **Seed:** `'jarvis-tutorial-triangulation-v1'`
- **`CreateGameOptions`:**
  - `startingElements: ['earth', 'air']`
  - `overrideHands: [['MOON-EARTH-05', 'MOON-WATER-04', 'SUN-ROSES-06'], ['MOON-FIRE-06', 'SUN-VESSELS-02', 'SUN-CRYSTALS-03']]`
  - `overrideDaysTop: ['SUN-VESSELS-06', 'MOON-AIR-02', 'SUN-MAJ-04', 'MOON-MAJ-02', 'SUN-MAJ-07', 'SUN-VESSELS-08']`
- **Exact Legal Command Sequence:**
  1. `{ type: 'ChooseReadingTarget', playerId: 'p1', slot: 'center' }`
  2. `{ type: 'GiveReading', playerId: 'p2', advice: 'bad' }`
  3. `{ type: 'DiscardCenter', playerId: 'p1' }` → draws `MOON-MAJ-02` alongside `SUN-MAJ-04` and pauses in `AWAITING_MAJOR_CHAIN_LOCK` (instead of prematurely Eclipsing); `SUN-MAJ-07` (`sun-major` back) is visible at #1 Days.
  4. `{ type: 'StartEarthPeek', playerId: 'p1', sourceCardId: 'MOON-EARTH-05', targetBoardSlots: ['event'], daysCount: 1 }`
  5. `{ type: 'CommitEarthReorder', playerId: 'p1', newOrder: ['SUN-MAJ-07', 'SUN-VESSELS-06'] }` → places 3rd Major (`SUN-MAJ-07`) into Event while `[SUN-MAJ-04, MOON-MAJ-02]` remain staged in Parallel.
  6. `{ type: 'LockMajorChain', playerId: 'p1' }` → checks Triangulation FIRST, beating the `SUN-MAJ-04 + MOON-MAJ-02` Eclipse pair! (`triangulation_victory` under `nexus-92-track-c`; `NexusOpened` Cycle 1 + `SUN-MAJ-01` Champion awakened under `nexus-92-track-c-nexus`).
