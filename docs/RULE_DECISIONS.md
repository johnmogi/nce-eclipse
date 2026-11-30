# NEXUS ECLIPSE — CREATOR RULE DECISIONS REGISTER

**Status:** Open for Creator Approval (Gate to Exit R0 → Begin R1)  
**Policy:** No `OPEN` or `PROVISIONAL` mechanic may be silently hardened into canon. Every decision below blocks a specific recovery stage (`R1`, `R2`, `R3`, or `R5`). Reply with your chosen option per ID (e.g., `RD-01: B`, `RD-02: A`, etc.) to unlock implementation.

---

## Gate R1 Decisions — First-Turn Reliability & Core Loop

### `RD-01` — Starting Hand vs. Setup Mandatory Evolution `[PROVISIONAL DISTRIBUTION · IMPLEMENTED IN R1]`
- **Current R1 Setup Policy (`preventSetupEvolution: true` on `v1.6.0`):**
  - Both players begin at their distinct Primary Aces (`Rank 1`).
  - Each player is dealt **3 Minor cards**, skipping any Major/Court **and** skipping any Minor that would immediately evolve their starting Ace (reshuffling skipped cards back into Deck of Days).
  - **Empty Veil (`0` cards)** and **3 occupied Board positions** (`Event` concealed Minor, `Center` concealed Minor, `Parallel` 3rd card) are enforced as hard setup invariants.
- **Explicit Statistical Trade-Off Requiring Creator Confirmation `[PROVISIONAL]`:**
  - Filtering out Rank `2–3` same-color cards during the initial deal guarantees 3 playable cards on Turn 1, **but alters the opening-hand probability distribution** (slightly biasing starting hands toward higher ranks and opposite-color cards compared to an unfiltered physical shuffle).
  - **Options for permanent canon:**
    - **Option B (Current R1):** Re-deal setup-evolving Minors into Days → guaranteed Rank 1 + 3 playable cards, slightly altered opening distribution.
    - **Option A:** Deal raw 3 Minors → run setup evolution → draw replacements back up to 3 (raw initial draw, but players can start Turn 1 at asymmetric Ranks 1 vs 4+).
    - **Option D (Physical-friendly alternative):** Deal raw 3 Minors and defer mandatory evolution trigger until the player's **first acquisition** (preserves raw physical shuffle distribution AND 3 starting cards!).
- **Creator Decision:** `PROVISIONAL IN R1 (Option B active; awaiting creator confirmation of altered opening-hand distribution vs Option D)`

### `RD-02` — Maximum Hand Size (`maxHandSize`) `[MEDIUM · BLOCKS R1]`
- **Problem:** Presets currently use `startingHandSize = 3`, `maxHandSize = 5`. Recent playtest feedback requested checking whether the default hand limit should be `3` instead of `5`.
- **Options:**
  - **Option A — `startingHandSize = 3`, `maxHandSize = 5` *(Recommended)*:** Gives room to hold cards claimed from readings for Barrier/Trial sacrifices, elemental actions, and trading without constantly discarding.
  - **Option B — `startingHandSize = 3`, `maxHandSize = 3`:** Tighter hand pressure; claiming any card that doesn't evolve forces immediate discard back to 3.
- **Creator Decision:** **`IMPLEMENTED IN R1 (Option A — startingHandSize: 3, maxHandSize: 5; configurable in Rules tab)`**

### `RD-03` — Elemental Action Window Timing `[MEDIUM · BLOCKS R1]`
- **Problem:** Milestone D1 placed the optional Elemental Action *after* the encounter; Milestone E moved it *before* Reading (`before_reading`) per creator feedback so players can manipulate the Board/Days before committing to a Reading.
- **Options:**
  - **Option A — `before_reading` as Classic Prototype default *(Recommended)*:** Start of turn = optional Elemental Prep (1 hand card or Reader Bonus) → Reading → Encounter → End Turn.
  - **Option B — `after_encounter`:** Reading → Encounter → Elemental Action → End Turn.
  - **Option C — Flexible (either before OR after, still max 1 per turn):** Allows acting before Reading *or* after Encounter, never both. *(Adds one extra click on turns where you don't use an element.)*
- **Creator Decision:** **`IMPLEMENTED IN R1 (Option A — before_reading default; configurable in Rules tab)`**

### `RD-04` — What Happens After Rejecting the Read Card (`DiscardCenter`) `[AGREED · LOCKED 27 NOV 2026]`
- **Creator Ruling (Overrides Executive Blueprint v0.2 §4.4 per §9 Precedence):**
  - **LOCKED — Option B (Reject & Draw Replacement):** When the active player rejects/discards the read Center card, that card moves **face-up to the Veil** (exposing truthfulness/bluff), the player **receives a new card from Deck of Days** flipped face-up in Center (no second reject), AND **Left Event flips face-up** to determine the encounter reality (Treasure / Barrier / Trial).
  - *Implementation flag:* `replaceCenterOnDiscard: true` on active Classic presets (`false` retained strictly on legacy `poker-proto-c` / `poker-proto-d1` historical baselines).
  - *Side-note on pacing:* Each rejection consumes 1 additional Day from Deck of Days — adding real clock pressure while ensuring no player loses their turn before it begins.
- **Creator Decision:** **`AGREED — OPTION B (LOCKED)`**

### `RD-05` — Reader Bonus Exact Mechanics & Activation Window `[HIGH · BLOCKS R1]`
- **Creator Input (`27 Nov 2026`):** Locking the bonus strictly to the next turn's opening prep feels disconnected from earning it. Wants Reader Bonus to feel **usable whenever you hold an elemental bonus**, with **explicit element-specific actions** (e.g., *Air: shuffle 1 Board card or 1 card in the Immediate Future (top 3 of Days)*; *Water: resurface 1 card from Veil*; *Fire: burn 1 card from Board or Immediate Future*; *Earth: reorder 1 card from Board or Immediate Future*).
- **Sub-decisions to lock:**
  1. **When can you activate a Reader Bonus?**
     - **Option A — Anytime during YOUR turn *(Recommended for clean multiplayer/bot flow)*:** Bonus unlocks immediately when earned and stays available across your entire next turn (before Reading, during Reading decision, or before End Turn — never locked out just because you clicked `Proceed to Reading`). Zero opponent-turn interruption.
     - **Option B — Immediate Reaction Window when earned (OR Bank for your turn):** Right after the reading resolves on the other player's turn, Reader gets a quick prompt (`Use Bonus Now` / `Bank for My Turn`). More reactive, but adds a pause during Bot's turn (and future multiplayer handoffs).
  2. **On `BAD` advice + Reject/Replace (`RD-04`), which card grants the Reader Bonus?**
     - **Option A — Discarded Card 1 immediately on Reject *(Recommended — matches "the opinion is about that card")*:** Reader advised `BAD` on Card 1; player followed that opinion and sent Card 1 to Veil → Reader immediately earns Card 1's element bonus regardless of what happens to replacement Card 2.
     - **Option B — Replacement Card 2 only if claimed:** Reader earns Card 2's element only if the active player reconciles and claims Card 2.
  3. **GOOD → PURSUE → ABANDON:** Withhold bonus (`false`, *recommended*) vs. Grant on Pursue (`true`).
  4. **Action Budget:** Does spending a Reader Bonus consume your 1 normal hand-card elemental action (`true`), or is it a **separate free bonus action** (`false`, *recommended*)?
  5. **Expiry:** Expires if unused at the end of your next turn (*recommended*) vs. persists indefinitely until spent (max 1 banked).
- **Creator Decision:** **`IMPLEMENTED IN R1 (Option A anytime on your turn, Card 1 on BAD+Reject, free extra bonus action, expires end of turn)`**

### `RD-09` — Earth Inspection Visibility & Air/Fire/Earth "Immediate Future" Scope `[HIGH · BLOCKS R1]`
- **Creator Input (`27 Nov 2026`):** The top 3 cards (`#1–#3`) of Deck of Days are formally **`The Immediate Future`** (bordered in the Deck browser, `#1` labeled `Next Upcoming`).
- **Sub-decisions to lock:**
  1. **Earth Reordering Visibility:**
     - **Option A — Private temporary peek on Earth activation *(Recommended)*:** Consuming an Earth card (`strength = 1..3`) or Earth Reader Bonus privately reveals the top `strength` cards of the Immediate Future **only to the active player** (`AWAITING_EARTH_REORDER`), lets them arrange exact order, and confirms (zero leakage to opponent).
     - **Option B — Earth targets Board only unless Reflection/top-reveal is active.**
  2. **Air Shuffle Scope on Deck of Days:**
     - **Option A — Shuffle selected Board card(s) and/or top `strength` Immediate Future cards into the full Deck of Days *(current behavior)*.**
     - **Option B — Shuffle strictly within the Immediate Future (top 3 cards) when targeting Days**, leaving cards `#4..#N` untouched.
- **Creator Decision:** **`IMPLEMENTED IN R1 (Earth = Option A cheat-proof private temporary peek; Air = full Deck shuffle)`**

### `RD-15` — Turn-1 3-Card Board & Right-Slot (`Parallel`) Minor Card Lifecycle `[CRITICAL · BLOCKS R1/R2]`
- **Creator Ruling (`27 Nov 2026`, AGREED):** Turn 1 draws **3 cards** across all 3 Board slots (`Event`, `Center`, `Parallel`), NOT 2. Leaving Parallel empty until a Major surfaces becomes an optional setting: `emptyChamberMode` (default `false`).
- **Open Mechanical Question:** When `emptyChamberMode = false` and a **Minor card** sits in the rightmost (`Parallel`) slot, how does it move on subsequent turns?
  - **Option A — 3-Slot Conveyor Slide (`Deck → Right → Center → Left Event → Veil`) *(Recommended)*:**
    - Turn 1 deals 3 face-down cards: `Left Event`, `Center` (read this turn), and `Right` (next turn's incoming card — face-down if Minor so it doesn't spoil the next reading, face-up if Major/Court!).
    - At turn refresh, resolved `Left Event` → Veil; **`Right` slides left into `Center` (or `Left Event`)**, and 1 fresh card is drawn from Deck of Days into `Right`!
    - *Note:* If a **Major/Court** lands in `Right` (or slides), specify whether it stays anchored in `Right` while Minors flow into `Event`/`Center`, OR slides with the conveyor (which naturally enables Eclipse & Triangulation!).
  - **Option B — Right holds next turn's Left Event (`Right → Event`), while Center draws fresh from Days:** Right is face-down "next Event", keeping Center readings fresh from Days.
  - **Option C — Right is a live face-up/face-down 3rd Board card targetable by Air/Fire/Earth, cycling to Veil at end of turn:** Faster deck burn; no sliding queue.
- **Creator Decision:** **`IMPLEMENTED IN R1 (Option A — Turn-1 3-card Board with Right->Center slide + optional emptyChamberMode toggle)`**

---

## Gate R2 Decisions — Classic Courts, Eclipse & Intentional Triangulation

### `RD-06` — Classic Court Arrival, Dormancy, Active Buff & Contention Lifecycle `[CRITICAL · BLOCKS R2]`
- **Problem:** Current `majors.ts` overflows drawn Courts automatically across `Parallel → Event → Center`, causing 88% automatic Triangulation wins in ~8 turns, while dormancy has no mechanical effect and Courts grant no active board buff.
- **Options:**
  - **Option A — Dedicated Parallel Slot + 1-Turn Dormancy + LIFO Contention (`Rank 7+` chooses) *(Recommended)*:**
    - Newly drawn Courts ALWAYS route to **Parallel Dimension** (never auto-overflowing into Event or Center!).
    - A newly arrived Court is **dormant for 1 full turn** (no active buff while dormant).
    - While active, a Court grants its Classic bonus (`J +1 / Q +2 / K +3` to matching-element reconciliation/effects, subject to `maxEffectiveVP` cap).
    - **Contention:** When a new Court arrives while Parallel already holds a Court:
      - First check if the arriving Court + existing Board Court form a **Classic Eclipse** (opposite-color same rank, e.g. `K♠ + K♥`) → if so, **Eclipse triggers immediately!** (Active player claims persistent `+1/+2/+3` Eclipse credit, both Courts move to Veil.)
      - Otherwise, **Major Contention** resolves: if active player is **Rank 1–6**, **LIFO** applies (existing Parallel Court exits to Veil, newcomer takes Parallel dormant 1 turn); if active player is **Rank 7–9**, engine pauses in `AWAITING_MAJOR_CONTENTION` (`ChooseMajorExit`) so player chooses which Court stays and which exits to Veil!
    - Optional: Should `Parallel` hold **up to 2 Courts** (1 Active + 1 Dormant) before LIFO contention triggers so Eclipses can form naturally between two consecutive drawn Courts? **Yes — strongly recommended** (without 2 slots or paired check on arrival, opposite-color same-rank pairs would never coexist long enough to Eclipse!).
  - **Option B — Separate Active Altar (up to 2) + Dormant Parallel Queue:** Similar to Option A, visually separating dormant arriving Court from active Board Court(s).
- **Creator Decision:** **`IMPLEMENTED IN CLASSIC MVP (re-scaffold v2.0.0 — Dedicated Parallel, 1-Turn Dormancy gating active buffs, Eclipse checked FIRST on arrival/contention, True LIFO default Rank 1-6, Rank 7-9 ChooseMajorExit pause, both_to_veil + persistent EclipseTrophy beside Ace)`**

### `RD-07` — How Triangulation (3 Majors on Event + Center + Parallel) Becomes Possible in Classic Mode `[CRITICAL · BLOCKS R2]`
- **Problem:** Once Option A above stops automatic overflow into Event and Center, **how** can three Courts legally occupy `Event`, `Center`, and `Parallel` simultaneously to achieve Triangulation? (GDD §16 calls this *"the single most important spatial-rules gap"*.)
- **Options:**
  - **Option A — Intentional Placement via Elemental Action / High-Rank Control *(Recommended for Classic)*:**
    - Natural draws only place Courts into `Parallel` (never auto-filling Event/Center).
    - A player engineers Triangulation deliberately by:
      1. Keeping active Court(s) in `Parallel`, AND
      2. Using **Earth (tier 2–3)** to deliberately reposition a Court from Deck of Days onto Event/Center (Water NEVER resurfaces directly onto the Board — see `RD-19`).
    - Result: Triangulation becomes a deliberate, dramatic late-game win (~5–15% of games) instead of an 88% turn-8 accident.
  - **Option B — Keep Courts in Parallel/Eclipse only for Classic; defer Triangulation to R5 (`Death/Rebirth` + `Merkabah`):** Classic mode wins via Eclipse (`players + 1`) or Days exhaustion; Triangulation unlocks with bespoke Sun/Moon Majors in R5.
- **Creator Decision:** **`PROVISIONAL CLASSIC MVP DEFAULT (re-scaffold v2.0.0 — Option A deliberate Earth placement with R2-Center-Court-Guard; zero accidental overflow Triangulation)`**

### `RD-08` — Classic Court Active Buff Interaction with `maxEffectiveVP = 3` `[MEDIUM · BLOCKS R2]`
- **Problem:** If a King (`+3`) is active on Board and `maxEffectiveVP = 3`, a player at Rank 1 (`1 VP`) + King (`+3`) hits the cap immediately; a player at Rank 7 (`3 VP`) gains `+0` net VP from the King unless Eclipse/Court bonuses either bypass or raise the cap slightly.
- **Options:**
  - **Option A — Strict `maxEffectiveVP = 3` cap on everything:** Keeps introductory math flat (`1–3`); Courts mainly help low-rank players pass Barriers/Trials without sacrificing cards.
  - **Option B — Separate `maxBaseVP = 3` from persistent Eclipse bonus (`+1/+2/+3`):** Minor cards & lineage stay capped at 3, while earned Eclipses give tangible progression advantage.
- **Creator Decision:** **`PROVISIONAL CLASSIC MVP DEFAULT (re-scaffold v2.0.0 — Option B: cappedBaseVP max 3 kept separate from activeCourtAuraVP + persistentEclipseBonusVP)`**

---

## Gate R3 Decisions — Trading Market & Endings

### `RD-10` — Trading Market Cadence & Bot Negotiation Policy `[HIGH · BLOCKS R3]`
- **Options:**
  - **Cadence:** Open after **every 2nd round** (`marketFrequencyRounds = 2`, *recommended* per GDD §15 hypothesis #4) vs. after **every round** (`1`).
  - **Offer types:** Allow 1-for-1, multi-card uneven trades, and 1-way gifts (`[AGREED]`).
  - **Bot negotiation policy:** Fair masked-view evaluator that accepts trades improving its evolution proximity or VP balance (never peeking at hidden Days or Human's unoffered cards).
  - **Max offers per market window:** Cap at `2` proposals per player per market window so markets stay brisk (`[PROVISIONAL]`).
- **Creator Decision:** **`IMPLEMENTED IN CLASSIC MVP (re-scaffold v2.0.0 — marketFrequencyRounds: 2, 1-for-1/uneven/gifts, privacy-safe counterCardIds, immediate post-trade chained evolution, fair masked-view bot negotiation)`**

### `RD-11` — "Winner of the Day" Tie-Break on Deck Exhaustion `[MEDIUM · BLOCKS R3/R4]`
- **Options:**
  - **Option A — Eclipse Count → Lineage Rank → Evolutions Completed → Shared *(Recommended)*:** Rewards pursuing the primary Eclipse objective first, then personal growth.
  - **Option B — Lineage Rank → Eclipse Count → Shared:** Pure personal evolution honor per GDD §9.3 (*"strongest evolved player"*).
- **Creator Decision:** **`PROVISIONAL CLASSIC MVP DEFAULT (re-scaffold v2.0.0 — Option A: Eclipse Count → Lineage Rank → Evolutions Completed → Shared)`**

### `RD-12` — Trial Formula Confirmation `[LOW · ALREADY IMPLEMENTED PROVISIONALLY]`
- Currently: compares against **Left Event element** (`Water > Fire > Earth > Air > Water`), requires at least 1 advantageous card (lineage or sacrifice), grants `+1 VP` once, must strictly exceed Event VP (`> 1`), capped at `maxEffectiveVP = 3`.
- **Decision needed:** Confirm as **`[AGREED]`** for Classic mode, or request adjustment.
- **Creator Decision:** `PROVISIONAL (active in v2.0.0; awaiting final creator confirmation)`

---

### `RD-16` — Zero-Sacrifice Reconciliation Auto-Claim Proposal `[OPEN · DESIGN PROPOSAL ONLY — NOT SILENTLY IMPLEMENTED]`
- **Problem:** When a revealed Left Event is a **Treasure** (free, no decline allowed) or a **Barrier/Trial already cleared by Lineage alone (`0` sacrifices needed)**, clicking a mandatory confirmation button can feel like a redundant "Click Me" step.
- **Strategic Distinction (Why Blanket Auto-Claim Is Dangerous):**
  - **Treasure (`7–9`):** Player cannot abandon a Treasure; if `hand.length < maxHandSize`, there is genuinely **no choice** (though seeing what card you just claimed & evolved before the turn advances still matters for readability!).
  - **Zero-Cost Barrier / Trial:** Player **does** have a strategic choice (`Leave for Next Player`) — declining can avoid taking an off-color card, avoid triggering a mandatory evolution into a different element, or avoid overflowing `maxHandSize` (forcing a discard to Veil).
- **Concrete Proposal (Behind Configurable `autoClaimPolicy` Knob — Default `'manual'` Until Approved):**
  - **Option A — `'manual'` *(Current R1)*:** Always show explicit `Claim Treasure` / `Claim Card (No Sacrifice Needed)` + secondary `Leave for Next Player` on Barriers/Trials.
  - **Option B — `'treasure_only'` *(Recommended compromise)*:** Automatically claim **Treasures** (when `hand.length < maxHandSize`) with a prominent result toast showing the claimed card and any chained evolution, while keeping explicit `Claim / Leave for Next Player` on Barriers & Trials so strategic abandonment is always preserved.
  - **Option C — `'all_zero_cost_below_cap'`:** Auto-claim Treasure, Barrier, and Trial whenever `0` sacrifices are needed AND `hand.length < maxHandSize` (removes strategic refusal on zero-cost obstacles — *not recommended* unless playtesters confirm they never refuse zero-cost cards).
- **Guardrail:** Does **not** add an after-reading elemental action or alter `maxHandSize`.
- **Creator Decision:** `OPT-IN CANDIDATE IMPLEMENTED (autoClaimTreasures: false on poker-proto-e; autoClaimTreasures: true on poker-proto-e-simplified for side-by-side playtesting)`

### `RD-17` — Chained Elemental Hand Actions Per Turn `[OPEN / ON HOLD · EXPERIMENTAL SETTING ONLY]`
- **Creator Note (`28 Nov 2026`):** Interested in exploring chained hand elemental actions for dramatic swings, explicitly kept **on hold / experimental setting only** (`maxElementalActionsPerTurn: 1` remains the canonical default; `2`, `3`, or `'unlimited'` are exposed strictly as experimental toggles in the Rules tab).
- **Turn Sequence Confirmed (`28 Nov 2026`):** **FIRST the Board is set (all 3 positions populated), THEN Elemental Prep from hand is available**, and elemental cards (Air/Fire/Earth) can affect order across **both the Board and the Deck of Days (Immediate Future)**.
- **Creator Decision:** `ON HOLD (default = 1; experimental setting available in Rules)`

### `RD-18` — Revealed-Board Elemental Intervention & AB-1 Abandonment Balance `[AGREED — IMPLEMENTED IN R1.1]`
- **Revealed-Board Elemental Intervention (`allowRevealedBoardElemental: true` on Classic R1):**
  - One ordinary elemental hand action per turn (`maxElementalActionsPerTurn: 1` default) is usable **either** proactively before Reading (`AWAITING_ELEMENTAL_ACTION`) **or** reactively after `Center + Event` flip face-up (`AWAITING_EVENT_RESOLUTION`), before reconciliation.
  - Center remains strictly concealed until the Reading decision (`PursueCenter` / `DiscardCenter`); two ordinary actions are never allowed in one turn under default settings.
  - Replacing/removing a revealed `Event` **always** draws & flips a real replacement Event (never turning a failed Trial into an automatic free claim; Fire on revealed `Event` requires `days.length >= 1`).
  - Removing or altering a revealed `Center` cleanly settles any pending Reading reward as `withheld` (`center_removed_by_elemental` / `center_altered_by_elemental`); removing `Center` clears remaining Minor `Event → Veil` and transitions to `READY_TO_END_TURN`.
- **AB-1 Abandonment Default (`abandonedClaimPolicy: 'free_no_prep'` on Classic R1):**
  - On Turn `T+1` after an abandonment, `AWAITING_ABANDONED_CHOICE` runs **before** Elemental Prep. Claiming the abandoned card remains a free Treasure **but skips both Reading and Elemental Prep**; declining sends it to Veil and begins a normal turn (`Elemental Prep → Reading → Encounter`).
  - Bot `handCount <= 2` automatic abandoned-card grab removed in `src/sim/botController.ts`; bots now evaluate actual card usefulness strictly from player-safe `ProjectedGameView`.
- **Reproducible R2 Defect Recorded (`R2-BUG-01` — Strictly Deferred to R2):**
  - In Classic R1 playtest logs (`[#034]–[#038]`), arriving `K♣` (`0 VP` Classic Court) overflowed into `boardEvent` (`src/engine/majors.ts:260-280`) and was implicitly interpreted as a Treasure Event by `src/engine/reconciliation.ts:18` (`if (eventCard.family === 'classic-court') return 'treasure'`). Courts must **never** acquire Minor Event realities through implicit fallback logic; scheduled for R2 Major circulation fix (`RD-06`/`RD-07`), NOT redesigned in R1.1.
- **Creator Decision:** **`AGREED & IMPLEMENTED IN R1.1 (28 Nov 2026)`**

### `RD-19` — Water Resurfacing Boundary (`Veil → Deck of Days` Only) & Open Veil-to-Days / Turn-Sequence Questions `[BOUNDARY LOCKED · DETAILS OPEN]`
- **Locked Boundary (`29 Nov 2026`):**
  - **Veil resurfacing NEVER places cards directly onto the Board** — resurfaced cards move **only from the Veil into the Deck of Days** (`shuffled` Classic default).
  - Elemental role separation locked: **Water** restores possibilities (`Veil → Days shuffled`), **Earth** creates order (`Days / Board` peek & reorder), **Fire** burns (`Board / Days → Veil`), **Air** disrupts (`Board / Days` shuffle).
  - Free Reader Bonuses and future experimental Elemental Chaining (`RD-17`) cannot bypass element boundaries; earlier `Water → top of Days` default proposal is **withdrawn**.
- **UX Clarity Implemented:** Water resolution now emits an unmistakable on-table Latest Beat message naming the resurfaced card(s) (e.g., *"Q♠ returned to Deck of Days and shuffled. Its new position is unknown."*).
- **Still Open for Creator Sign-Off:**
  1. Full Days shuffle vs. shuffling strictly below Immediate Future (`#4..#N`), and whether experimental `top`/`bottom` overrides remain in the Rules tab.
  2. Deck-exhaustion interaction when a player holds a Water card at `days.length === 0`.
  3. Final confirmation of `poker-proto-e-simplified` (2-Slot Sliding-FIFO Parallel + 4 Eclipses + Event-Card Reward + Opposite-Color Aces + Auto-Claim Treasures) vs. 1-Slot LIFO before promoting any default.
- **Creator Decision:** **`BOUNDARY LOCKED (Veil → Days only); UX Beat Implemented; Full Veil→Days & Candidate Promotion Open for Playtest Sign-Off`**

### `RD-20` — Starting Aces Setup Policy (`startingAceSelection`) `[PROVISIONAL · CONFIGURABLE]`
- **Policy:** Two-player Classic v2.0.0 presets default to `startingAceSelection: 'random_opposite_color'`, which deterministically deals **1 Black Ace (`Air` or `Fire`)** and **1 Red Ace (`Water` or `Earth`)** from the game seed (randomizing seat order as well) so players encounter all four suits while preserving opposite-color trading asymmetry and exact seed reproducibility.
- **Configurability:** Exposed in the Rules tab (`Starting Aces Setup Policy`) and visibly badged on the Play Table header (`Aces: Random Opposite-Color` / `Random Distinct` / `Fixed`). Tutorials, legacy presets, and controlled simulation benchmarks can select `'fixed'` or pass explicit `options.startingElements` to `createGame()`.
- **Creator Decision:** **`PROVISIONAL (configurable in Ruleset & Rules UI; active setup rule displayed on table)`**

### `RD-21` — Reading-First Turn Entry & Elemental Reading Bypass (`after_reading_before_reveal`) `[AGREED — IMPLEMENTED]`
- **Decision (`30 Nov 2026`):** Classic v2.0.0 presets default to `elementalTiming: 'after_reading_before_reveal'`, skipping the mandatory pre-reading `Get Reading →` pass gate so Turn 1 and every normal turn open straight into **Board Set → Reading (`GOOD / BAD`)**.
- **Elemental Play Window:** Players may still use their 1 elemental hand action per turn **after hearing the Reading (before reveal)** OR **after the Board flips (`RD-18`)**.
- **Strategic Reading Bypass Rule:**
  - Playing an Elemental effect on **Event, Parallel, Days, or Veil** leaves the read Center untouched — the Reading remains live (`Keep & Flip` / `Reject & Redraw`, normal Reader reward).
  - Playing Fire, Air, or Earth to **remove or replace Center** after Reading is a paid bypass: the Elemental hand card is consumed to the Veil, the Reading is cancelled (Reader receives no reward), Center is refilled from Days if removed, and **Center + Event flip immediately into `AWAITING_EVENT_RESOLUTION`** (no second Reading and no free `Reject & Redraw`).
- **Configurability:** The earlier `before_reading` pre-reading Prep gate and `after_encounter` D1 baseline remain selectable in the Rules tab (`Elemental Action Timing`).
- **Creator Decision:** **`AGREED & IMPLEMENTED (30 Nov 2026)`**

---

## Gate R5 Decisions — Future Sun/Moon Major Arcana (Deferred Until After R4)

### `RD-13` — Sun/Moon Eclipse Pairing Rule `[OPEN · DEFERRED TO R5]`
- What exact pairs among the 18 numbered Sun/Moon Majors form a Sun/Moon Eclipse (e.g., matching number Sun `N` + Moon `N`, or specific thematic pairs)? Do repeated Eclipses stack Champion bonuses or only increment `eclipseCount`?

### `RD-14` — Moon (0) Entropy Duration & Sun (0) Rescue Condition `[OPEN · DEFERRED TO R5]`
- Exact number of turns/actions during Moon Entropy, legal actions (trading/elemental), exact rescue condition (Eclipse or Triangulation), and Board/Hand disposition on Sun Renewal.
