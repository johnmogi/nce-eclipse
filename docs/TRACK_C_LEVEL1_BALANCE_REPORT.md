# Nexus Eclipse — Level 1 Track C Core (1·1·1 Board) vs. Lab 2-Slot Study

- **Branch:** `feature/level1-track-c-rebuild` (`main` and all legacy presets untouched)
- **Measured Engine Commit SHA:** `eda83a442c8a27780ebd2b8c3a815649f1da3fe1`
- **Reproducible Study Script:** `npx tsx scripts/run_track_c_study.ts`
- **Card Pool:** Identical 92-card Sun & Moon pool across all 5 configurations (72 Minors + 18 circulating Majors + 2 Gatekeepers `SUN-MAJ-00`/`MOON-MAJ-00` in reserve)
- **Matched Opening Verification:** **1,000 / 1,000** byte-for-byte identical initial Aces, hands, Board slots, reserve, Veil, and Days order via `openingSeedKey` (`track-c-matched-v1-0001` .. `track-c-matched-v1-1000`).

---

## 1. Core vs. Lab Architecture Split

- **Core (`nexus-92-track-c` v3.1.0):** Strictly **1 card each** in `Event · Center · Parallel` (`boardOccupancyLimits: { event: 1, center: 1, parallel: 1 }`), even during resolution — **no 4th Board card, no Lead/Anchor, no overflow Lock staging**. Atomic `triangulationBeforeEclipse: true` resolves **3-slot Triangulation (`Event · Center · Parallel`) BEFORE Hybrid Eclipse**. Other Track C knobs unchanged: 1–3 VP thresholds, Selectable Target Reading, Hybrid Eclipse (Standard `+1 VP` / Grand Mirror `+2 VP`), FIFO Parallel contention, Water → top of Days, `first_eclipse_or_round_3` Catalyst (`12 → Veil`), persistent Champion patronage, Market every 2 rounds, 6 disputed Majors as checked in on `efaa94a`.
- **Core Comparators:** `nexus-92-track-c-nexus` (1-Slot + *1st Triangulation opens Nexus; 2nd wins*) and `nexus-92-track-c-event-reward` (1-Slot + *Immediate Event-Card Reader Reward*).
- **Lab-Only Presets (excluded from core match & tutorial):**
  - `nexus-92-lab-2slot-immediate` (v3.1.0): 2-Slot Parallel (`1·1·2`, `parallel_plus_board`, immediate resolution) — isolates the slot count 1:1 against `nexus-92-track-c`.
  - `nexus-92-lab-2slot-lock` (v3.1.0): 2-Slot Parallel + Prepare & Lock overflow staging (`deferMajorResolutionUntilLock: true`) — Lab benchmark.
- **Control (unchanged from `efaa94a`):** `nexus-92-sun-moon` (v2.1.0).

---

## 2. Exported Dual-Seat Verified 1-Slot (`1·1·1`) Tutorial Fixtures

Exported directly from `src/engine/trackCFixtures.ts` (re-exported via `src/engine/index.ts`) and verified for **both seats (`p1` and `p2`) at every step** in `tests/track-c-level1.test.ts` (strictly `≤ 1` card per slot, `≤ 3` cards total, zero `AWAITING_MAJOR_CHAIN_LOCK`, strict Reader/Earth privacy, deterministic replay):

1. **`TRACK_C_STANDARD_ECLIPSE_FIXTURE`** (`nexus-92-track-c`, seed `'track-c-1slot-standard-eclipse-v1'`): 1 Major in Parallel (`SUN-MAJ-04`) + Earth places opposite-realm `MOON-MAJ-02` into Event → atomic **Standard Eclipse (`+1 VP`)**, Champion `SUN-MAJ-01` awakened, Catalyst (`12 → Veil`).
2. **`TRACK_C_GRAND_MIRROR_ECLIPSE_FIXTURE`** (`nexus-92-track-c`, seed `'track-c-1slot-grand-mirror-eclipse-v1'`): 1 Major in Parallel (`SUN-MAJ-04`) + Earth places exact mirror `MOON-MAJ-04` into Event → atomic **Grand Mirror Eclipse (`+2 VP`)**.
3. **`TRACK_C_THREE_SLOT_TRIANGULATION_FIXTURE`** (`nexus-92-track-c` & `nexus-92-track-c-nexus`, seed `'track-c-1slot-triangulation-v1'`):
   - **Turn 1 (P1):** Anchors same-realm `SUN-MAJ-07` in Event alongside `SUN-MAJ-04` in Parallel (no Eclipse, strictly 3 Board cards), claims Center via Major Resonance, ends Turn 1.
   - **Turn 2 (P2):** Same-realm `Event + Parallel` setup **survives P2's entire turn intact** (both Majors awake; P1 acts as Reader for P2's concealed Center).
   - **Turn 3 (P1):** Earth places **opposite-realm exact mirror `MOON-MAJ-04`** into Center → resolves **atomically as 3-Slot Triangulation (`SUN-MAJ-07 · MOON-MAJ-04 · SUN-MAJ-04`) FIRST, before Eclipse, with zero 4th Board card** (`eclipseCount === 0`). Verified for both instant win (`nexus-92-track-c`) and Nexus Cycle 1 open (`nexus-92-track-c-nexus`).

---

## 3. 1,000 Matched-Opening Comparison (Commit `eda83a442c8a27780ebd2b8c3a815649f1da3fe1`)

### A. Policy: `strategic-tactician` (1,000 Verified Identical Openings × 5 Presets = 5,000 Games)

| Preset ID | Role | Med Turns (Avg, Min–Max) | Eclipse Win % | Triangulation Win % | Exhaustion % | T1 Eclipse / T1 Tri / T1 Win | Std / Grand Ecl/g | Resonance Claims/g (`≥2` %, max, top win %) | Rank 7+ % (Rank 9 %) | Trades/g | Illegal / Inv / Replay |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`nexus-92-track-c`** | **Core 1-Slot Immediate** | **9** (8.78, 2–22) | **85.1%** (851) | **14.9%** (149) | 0.0% | 15.8% / **0.0%** / **0.0%** | 3.15 / 0.41 | 1.13 (25.7%, max 21, 61.2%) | **33.6%** (16.3%) | **1.00** | **0 / 0 / 0** |
| **`nexus-92-lab-2slot-immediate`** | **Lab 2-Slot Immediate** | **7** (7.55, 1–20) | 64.4% (644) | 35.6% (356) | 0.0% | 15.7% / 0.3% / 0.3% | 2.49 / 0.40 | 0.74 (18.3%, max 13, 71.9%) | 24.9% (10.8%) | 0.85 | **0 / 0 / 0** |
| **`nexus-92-lab-2slot-lock`** | **Lab 2-Slot Prepare & Lock** | **7** (7.01, 1–18) | 48.1% (481) | 51.9% (519) | 0.0% | 15.0% / 1.0% / 1.0% | 2.02 / 0.32 | 0.58 (15.4%, max 12, 79.3%) | 22.2% (9.4%) | 0.77 | **0 / 0 / 0** |
| **`nexus-92-track-c-nexus`** | Core 1-Slot + Nexus Open | **9** (9.78, 2–22) | 98.6% (986) | 1.4% (14) | 0.0% | 15.8% / 0.0% / 0.0% | 3.59 / 0.46 | 1.25 (27.2%, max 21, 64.4%) | 38.8% (20.0%) | 1.10 | **0 / 0 / 0** |
| **`nexus-92-sun-moon`** | Control (`efaa94a`) | **7** (7.81, 1–23) | 11.1% (111) | 85.4% (854) | 3.5% | 2.7% / 0.7% / 0.7% | 0.00 / 0.84 | 1.28 (29.9%, max 16, 71.4%) | 28.2% (17.3%) | 0.85 | **0 / 0 / 0** |

### B. Policy: `bluffing-rival` (1,000 Verified Identical Openings × 5 Presets = 5,000 Games)

| Preset ID | Role | Med Turns (Avg, Min–Max) | Eclipse Win % | Triangulation Win % | Exhaustion % | T1 Eclipse / T1 Tri / T1 Win | Std / Grand Ecl/g | Resonance Claims/g | Rank 7+ % (Rank 9 %) | Trades/g | Illegal / Inv / Replay |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`nexus-92-track-c`** | **Core 1-Slot Immediate** | **18** (17.71, 3–37) | **73.8%** (738) | 0.0% | **26.2%** (262) | 15.2% / 0.0% / 0.0% | 3.33 / 0.41 | 0.00 | **46.7%** (36.9%) | **1.38** | **0 / 0 / 0** |
| **`nexus-92-lab-2slot-immediate`** | **Lab 2-Slot Immediate** | **15** (15.85, 3–37) | 91.6% (916) | 0.0% | 8.4% (84) | 15.2% / 0.0% / 0.0% | 3.32 / 0.67 | 0.00 | 41.9% (30.9%) | 1.30 | **0 / 0 / 0** |
| **`nexus-92-lab-2slot-lock`** | **Lab 2-Slot Prepare & Lock** | **15** (15.85, 3–37) | 91.6% (916) | 0.0% | 8.4% (84) | 15.2% / 0.0% / 0.0% | 3.32 / 0.67 | 0.00 | 41.9% (30.9%) | 1.30 | **0 / 0 / 0** |
| **`nexus-92-track-c-nexus`** | Core 1-Slot + Nexus Open | **18** (17.71, 3–37) | 73.8% (738) | 0.0% | 26.2% (262) | 15.2% / 0.0% / 0.0% | 3.33 / 0.41 | 0.00 | 46.7% (36.9%) | 1.38 | **0 / 0 / 0** |
| **`nexus-92-sun-moon`** | Control (`efaa94a`) | **23** (22.70, 6–39) | 14.5% (145) | 0.0% | 85.5% (855) | 2.1% / 0.0% / 0.0% | 0.00 / 2.12 | 0.00 | 71.3% (57.9%) | 1.85 | **0 / 0 / 0** |

---

## 4. Objective Findings

1. **1-Slot Immediate (`nexus-92-track-c`) vs. 2-Slot Immediate (`nexus-92-lab-2slot-immediate`):**
   - Cutting Parallel from 2 → 1 lengthens matches (**med 7t → 9t** strategic; **med 15t → 18t** bluffing-rival), **eliminates Turn-1 instant wins (0.3% → 0.0%)**, boosts **Rank 7+ (24.9% → 33.6%)**, **Rank 9 (10.8% → 16.3%)**, and **Trades (0.85 → 1.00/g)**, and brings real exhaustion pressure back for non-combo players (**8.4% → 26.2%** under `bluffing-rival`).
   - Trade-off: 1-Slot shifts strategic wins from **64.4% Eclipse / 35.6% Triangulation** to **85.1% Eclipse / 14.9% Triangulation** because 3-slot Triangulation takes deliberate multi-turn setup while 3 Hybrid Eclipses remains easy.
2. **Anchored-Event Major Resonance Check:**
   - Leaving a Major anchored in `Event` does **not** turn games into an exhaustion/Resonance grind (`0.0%` of repeated-Resonance games end by exhaustion, and the top Resonance claimer wins **61.2%** vs. **71.9%–79.3%** in 2-Slot where Event anchoring simply precedes Triangulation). Both seats share free claims symmetrically.
   - **Watch item:** Average is **1.13 Resonance claims/game**, with **25.7%** of games seeing ≥2 claims and a worst-case outlier of **21 claims** in one match. If long matches later feel light on Barriers/Trials while a Major lingers in Event, adding a clean expiry/decay or making `Major Resonance` costless only once per anchor is easy to test later — it does not block the tutorial or visual slice.
3. **Future Balance Lever (when ready — does not block UI slice):**
   - Under 1-Slot Core, **15.8%** of games score a Turn-1 Standard Eclipse and **85.1%** (`98.6%` in `-nexus`) end by Eclipse because `eclipseVictoryCount: 3` is too low for Hybrid pairing in an 18-Major deck. Testing `eclipseVictoryCount: 4–5` (or `5 Eclipse VP` so Grand Mirrors `+2` matter over Standard `+1`) and `14 vs 18` circulating Majors is the clear post-slice balance pass.
