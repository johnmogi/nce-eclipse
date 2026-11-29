# NEXUS ECLIPSE — AUTHORITATIVE GAMEPLAY CONTRACT

**Status:** Phase 0 Source-of-Truth Contract (Recovery Stage R0)  
**Repository:** `johnmogi/nce-eclipse`  
**Audit Baseline Commit:** `0f13de4` (`feature/d1-elemental-gameplay`, PR #1; `origin/main` preserved at `f08d169`)  
**Rule Classification Legend:**
- **`[AGREED]`** — Explicitly confirmed by creator or canon across source documents; engine and UI must enforce verbatim.
- **`[PROVISIONAL]`** — Concrete playtest default implemented behind a configurable ruleset flag; editable pending creator sign-off.
- **`[OPEN]`** — Unresolved design rule; must **not** be silently promoted to canon. See [`docs/RULE_DECISIONS.md`](./RULE_DECISIONS.md).

---

## 0. Source-of-Truth Inventory & Precedence

### Verified Source Documents Read
1. **Creator's latest explicit rulings in conversation** *(highest precedence)*:
   - Elemental activation consumes the source hand card → Veil (`D1`, confirmed).
   - Water cannot resurface its own activating card during the same action (`D1`, confirmed).
   - Elemental prep timing requested before Reading (`Milestone E`, confirmed intent — interaction with turn-start refill pending sign-off).
   - Starting experience must provide 3 playable hand cards (`Playtest feedback`, requires setup rule lock in `RD-01`).
   - Classic prototype must be distinguishable from bespoke Sun/Moon Major Arcana.
   - **Deck of Days "Immediate Future" UX (`27 Nov 2026`, confirmed):** Deck browser reads left-to-right; card `#1` is labeled **`Next Upcoming`** (not `Top`), and cards `#1–#3` are visually bordered as **`Immediate Future (Next 3 Cards)`**.
   - **Turn 1 populates all 3 Board slots (`27 Nov 2026`, confirmed):** Turn 1 deals **3 cards** across `Event`, `Center`, and `Parallel` (not 2); keeping Parallel vacant until a Major surfaces is an optional `emptyChamberMode` setting (default `false`).
   - **Reject/Discard draws & flips a replacement card (`27 Nov 2026`, confirmed — overrides Executive Blueprint v0.2 §4.4):** Rejecting the read Center card moves it face-up to the Veil, draws 1 fresh replacement into Center (flipped face-up; cannot reject twice), and flips Left Event face-up to resolve Treasure / Barrier / Trial so the player always has a real encounter on their turn.
   - **Flexible Reader Bonus timing & explicit element actions (`27 Nov 2026`, direction confirmed; exact interrupt window in `RD-05`).**
2. **Executive Blueprint v0.2** (`26 Nov 2026`, Milestone C handoff / rules contract) — **Present & verified.**
3. **Game Design Document (GDD) v0.1** (`26 Nov 2026`, player-facing design & lore) — **Present & verified.**
4. **Developer Specification Blueprint v0.1** (`26 Nov 2026`, domain model & NCE architecture) — **Present & verified.**

### Missing or Non-Canonical Sources (Reported Explicitly)
- **No core source documents are missing.** All three canonical v0.1/v0.2 documents were read directly.
- **Superseded draft warning:** An earlier pre-NCE workspace artifact (`ECLIPSE_L1_MVP_GDD.md`, `25 Nov 2026`) exists in conversation history with conflicting rules (optional evolution button, Altar zone, reject-and-draw replacement, Earth hand-swap). It is **not canonical** and must not be mixed with GDD v0.1 / Blueprint v0.1 / Executive Blueprint v0.2 unless the creator explicitly adopts a specific mechanic via `RULE_DECISIONS.md`.

---

## 1. Deck Composition, Suits, Value Points & Advantage Cycle

- **Suits / Elements / Colors `[AGREED]`:**
  - `♠ Spades` = **Air** (Black)
  - `♣ Clubs` = **Fire** (Black)
  - `♥ Hearts` = **Water** (Red)
  - `♦ Diamonds` = **Earth** (Red)
- **Value Points (VP) `[AGREED]`:**
  - Ranks `Ace (1)–3` = **1 VP**
  - Ranks `4–6` = **2 VP**
  - Ranks `7–9` = **3 VP**
  - VP is a tier distinct from printed rank.
- **Elemental Advantage Cycle `[AGREED]`:**
  - `Water > Fire > Earth > Air > Water`.
  - Non-adjacent / same-element matchups grant **0 extra advantage**.
- **Deck Profiles `[AGREED]`:**
  - **Classic 36-Minor Baseline (`classic-36`):** 36 Minors (`Ace–9` × 4 suits; Tens removed). Used in Milestones C & D1.
  - **Classic 48-Card Prototype (`classic-48`):** 36 Minors + **12 Classic Courts (`J` Prince +1 / `Q` Queen +2 / `K` King +3)** acting strictly as **Major Arcana proxies** for classic balance testing.
  - **Sun/Moon Full Deck (`sun-moon`, Future R5):** 20 bespoke Major Arcana (`Sun 0–9` + `Moon 0–9`, where `Sun 0` and `Moon 0` are outside the ordinary Days draw). **Not implemented yet**; UI must never label Classic Courts as Sun/Moon Major Arcana.
- **Global Effective VP Cap `[PROVISIONAL]`:** `maxEffectiveVP = 3` in introductory presets, tracked separately from physical card-movement multipliers (e.g., future Split Moon Tower).

---

## 2. Initial Setup & Opening Hand

1. **Primary Aces `[AGREED]`:** Each player begins with a distinct elemental Ace (`Rank 1`, `1 VP`) as their permanent primary identity (`primaryElement`, `primaryAceCard`). Unused Aces remain out of play in Reserve (`unusedAcesInDeck = false` `[PROVISIONAL]`).
2. **Deck Shuffle `[AGREED]`:** Remaining cards are shuffled deterministically from `(ruleset.id, ruleset.version, seed)`.
3. **Starting Hand Deal `[PROVISIONAL DISTRIBUTION — RD-01]`:**
   - Current R1 policy (`preventSetupEvolution = true`): Both players start at their Primary Aces (`Rank 1`) with **3 Minor cards**; any Major/Court or Minor that would immediately evolve the starting Ace is returned to Deck of Days and reshuffled.
   - **Important statistical note `[PROVISIONAL]`:** Filtering out Rank `2–3` same-color cards alters the opening-hand probability distribution relative to a raw physical shuffle; awaiting creator confirmation in `RD-01` (Option B vs Option D).
4. **Empty Veil & 3-Slot Turn-1 Board Invariant `[AGREED R1]`:**
   - Normal new games start with **Veil = `0` cards (completely empty)** and **3 occupied Board slots** (`Event` concealed Minor, `Center` concealed Minor, `Parallel` 3rd card; `emptyChamberMode = false` default).
5. **Hand Size Limit `[PROVISIONAL — RD-02]`:**
   - Default `maxHandSize = 5` (`startingHandSize = 3`), configurable in Rules tab.

---

## 3. Primary Ace & Mandatory Chained Evolution

- **Compulsory Growth `[AGREED]`:** Whenever a qualifying card enters a player's hand (via claim, trade, or connected access), it **automatically** advances the player's lineage. Players can never decline an eligible evolution to save a card for hand effects or trading.
- **Progression Rules `[AGREED]`:**
  - **Basic / Standard Mode:** Same **color**, rank `+1` or `+2`.
  - **Hard / Strict Mode:** Same **element**, rank `+1` only.
- **Chaining `[AGREED]`:** Evolution repeats automatically until no eligible card remains in hand.
- **Simultaneous Tie-Breaker `[PROVISIONAL]`:** When multiple cards qualify simultaneously, advance using lowest legal rank first, preferring same element on rank ties (`evolutionTieBreak = 'lowest-rank-same-element'`).
- **Permanent Primary Identity `[AGREED]`:** Even after lineage evolves (e.g. `A♠ → 8♣`), the player's original Primary Ace (`A♠ · Air`) remains permanently visible and governs primary-element identity (and future Champion mapping).

---

## 4. Full Turn Sequence & Exact Phase Transitions

### Agreed Core Non-Negotiables
1. **Reading ≠ Decision ≠ Outcome `[AGREED]`:** Advice (`GOOD`/`BAD`), player decision (`PURSUE`/`DISCARD`), and reality outcome (`claimed`/`discarded`/`abandoned`) are recorded separately.
2. **Left Event sets reality & threshold, never Center `[AGREED]`.**
3. **Max 1 elemental hand action per turn `[AGREED]`.**

### Turn Sequence (Classic MVP `re-scaffold` v2.0.0 — Board-Set-First) `[LOCKED CORE · PROVISIONAL OPTIONS]`
0. **Start of Turn (`TurnStarted` → Board Fill 3/3):**
   - Emit `TurnStarted` first, awaken any dormant Court in Parallel whose 1-turn dormancy completed, then populate all 3 Board slots (`Left Event`, `Center`, `Right Parallel`) from Deck of Days before opening player decisions. Any drawn Classic Court routes exclusively to Parallel (checking Eclipse first, then Contention).
1. **Abandoned Opportunity Check (`AWAITING_ABANDONED_CHOICE`) `[LOCKED — RD-18 AB-1]`:**
   - Runs **before** Elemental Prep when the previous player abandoned Center on a Barrier/Trial.
   - **Take Free Card:** Claim abandoned card as a free Treasure (triggers Mandatory Chained Evolution) and skip both Elemental Prep and Reading.
   - **Decline:** Move abandoned card → Veil, draw a fresh concealed Center from Days, and enter Step 2.
2. **Optional Pre-Reading Elemental Prep (`AWAITING_ELEMENTAL_ACTION`) `[LOCKED — RD-03 / RD-19]`:**
   - Board is filled `3/3` with Event/Center concealed. Active player may spend 1 hand card (`Air` shuffle, `Fire` burn, `Water` resurface **`Veil → Deck of Days` only — never direct to Board**, `Earth` private peek/reorder across Board & Immediate Future), OR spend an eligible delayed Reader Bonus (if enabled), OR skip (`AdvanceToReading`) to preserve their 1-per-turn elemental action for Step 5.
3. **Private Reading (`AWAITING_READING`) `[LOCKED]`:**
   - Designated Reader (clockwise next player; autonomous Bot in Human vs Bot) privately inspects concealed Center and advises **`GOOD`** or **`BAD`** (may bluff).
   - Canonical tier/color hints remain disabled by default (`readingTierHintsEnabled = false` `[PROVISIONAL]`).
4. **Active Player Reading Choice (`AWAITING_READING_DECISION`) `[LOCKED — RD-04]`:**
   - **`PursueCenter` (Accept & Flip):** Reveals Center and Left Event → Step 5.
   - **`DiscardCenter` (Reject & Redraw):** Moves rejected Card 1 **face-up → Veil** (exposing truthfulness/bluff), draws & flips 1 replacement Center card from Days (no second reject), and flips **Left Event** face-up → Step 5.
5. **Encounter & Optional Revealed-Board Intervention (`AWAITING_EVENT_RESOLUTION`) `[LOCKED — RD-18]`:**
   - If the active player did not spend their 1 ordinary elemental action in Step 2, they may play 1 hand card now before reconciling (burning/removing a revealed Event always draws & flips a real replacement Event).
   - **Treasure (Left 7–9 / 3 VP):** Free claim (auto-claimed on `poker-proto-e-simplified` when `autoClaimTreasures = true`; manual confirm on `poker-proto-e`).
   - **Barrier (Left 4–6 / 2 VP):** Reconcile with `effectiveVP >= 2` OR **`AbandonCenter`**.
   - **Trial (Left 1–3 / 1 VP):** Reconcile with `effectiveVP > 1` **AND** elemental leverage OR **`AbandonCenter`**.
   - On Claim: Center enters hand → immediate **Mandatory Chained Evolution**.
   - On Abandon: Center stays face-up on Board for next player (Step 1).
6. **Event Cleanup, Reader Reward & Hand Cap (`AWAITING_READER_EVENT_REWARD` / `AWAITING_HAND_DISCARD` → `READY_TO_END_TURN`):**
   - Under delayed bonuses (`poker-proto-e`): resolved Left Event → Veil; earned bonus unlocks next turn.
   - Under Event-Card Reward (`poker-proto-e-event-reward` / `poker-proto-e-simplified`): when Reading was followed, Reader may **Take** the resolved Minor Event freely (hand `< 3`), **Swap** 1 hand card → Veil (hand `≥ 3`), or **Skip** (Event → Veil).
   - If active player hand exceeds `maxHandSize = 5`, discard excess → Veil.
7. **End Turn (`EndTurn`) & Scheduled Trading Market (`AWAITING_MARKET` every 2 completed rounds) `[LOCKED — RD-10]`:**
   - Expire unused delayed bonuses eligible on this turn, check Deck exhaustion (`Winner of the Day`), open **Trading Market** at round boundaries (`R2, R4, R6…`), and advance cleanly to next turn's Step 0.

---

## 5. Reader Roles, Advice, Bluffing & Elemental Rewards

- **Reward Trigger `[AGREED]`:** Reader earns a bonus when the active player **follows** their advice, **regardless of truthfulness**:
  - `BAD` advice + `DiscardCenter` → **Grants bonus.**
  - `GOOD` advice + `PursueCenter` + **Claim** → **Grants bonus.**
  - Advice not followed (`GOOD` + `Discard`, `BAD` + `Pursue`) → **Withheld.**
- **GOOD → PURSUE → ABANDON Policy `[PROVISIONAL — RD-05]`:** Currently withheld (`readerBonusOnAbandon = false`) per Executive Blueprint v0.2 interim guidance; configurable and awaits creator lock.
- **Bonus Form, Element, Timing & Expiry `[PROVISIONAL — RD-05]`:**
  - Currently implemented as `free_tier1_elemental_next_turn`: a free **Tier 1 (1 VP)** elemental action matching the resolved Center card's element, consuming **0 hand cards**, usable on the Reader's next turn during `AWAITING_ELEMENTAL_ACTION`, consuming the turn's 1-elemental-action slot (`readerBonusConsumesTurnAction = true`), and expiring if unused at end of that turn.
  - Needs explicit creator confirmation on: (a) source element (resolved Center card), (b) strength (Tier 1), (c) whether it consumes the normal 1-per-turn elemental slot, and (d) expiry window.

---

## 6. Event Realities, Reconciliation & Sacrifice

- **Event Reality Mapping `[AGREED]`:** Always derived from Left Event card, never Center (`7–9` Treasure, `4–6` Barrier, `1–3` Trial).
- **Barrier Math `[AGREED]`:** `effectiveVP = min(maxEffectiveVP, lineageVP + sacrificedVP) >= eventVP`.
- **Trial Math `[PROVISIONAL — RD-12]`:**
  - Compares participating cards (`[lineageTopCard, ...sacrificedCards]`) against **Left Event element** (`trialTargetElement = 'event'`).
  - Requires at least one participating card beating Left Event under `Water > Fire > Earth > Air > Water` (`trialRequireAdvantage = true`).
  - Grants `+1 VP` leverage **once** (`trialAdvantageBonusVP = 1`), capped by `maxEffectiveVP = 3`. Must strictly exceed Event VP (`effectiveVP > 1`; equal fails).
- **Sacrifice Destination `[PROVISIONAL]`:** Public Veil (`sacrificeDestination = 'veil'`).

---

## 7. Elemental Hand Effects & Visibility Integrity

- **Activation Cost `[AGREED]`:** Selecting 1 card from hand consumes that card atomically from **Hand → Veil**. Strength = consumed card's original VP (`1–3`, no silent `VP+1` scaling). Counts toward max 1 elemental action per turn.
- **Validation Atomicity `[AGREED]`:** Every target/zone constraint is validated *before* mutating state; invalid commands never consume the card.
- **Four Elemental Verbs `[AGREED core / OPEN Earth inspection & Immediate Future scope RD-09]`:**
  - **Immediate Future `[AGREED terminology]`:** The top 3 cards (`#1–#3`) of Deck of Days are formally named **the Immediate Future**, visually bordered in the Deck browser with `#1` labeled **`Next Upcoming`** and clear left-to-right draw flow.
  - **Air `♠` (Shuffle):** Shuffles up to `strength` cards from Board (`event`/`center`/`parallel`) and/or the **Immediate Future** (top 3 of Deck of Days) unpredictably. *(Exact shuffle scope — into full Deck vs within Immediate Future — locked in `RD-09`.)*
  - **Fire `♣` (Burn):** Sends up to `strength` cards from Board (`event`/`center`/`parallel`) and/or the **Immediate Future** (top of Deck of Days) directly to the Veil.
  - **Water `♥` (Resurface):** Returns `1..strength` cards from Veil → Deck of Days (`shuffled` default `[PROVISIONAL]`; `top`/`bottom` configurable).
    - **Self-resurface prohibition `[AGREED]`:** The consumed Water card is strictly excluded from eligible Veil targets during the same activation (`WATER_SELF_RESURFACE_FORBIDDEN`).
  - **Earth `♦` (Reorder):** Deliberately repositions up to `strength` cards on Board and/or the **Immediate Future** (top of Deck of Days).
    - **CRITICAL OPEN DEFECT (`RD-09`):** Currently, player views mask all Deck of Days cards (`daysCards: null`), so the Earth UI asks players to reorder identical face-down backs (`Orig #1 / Orig #2 / Orig #3`). Without a private temporary peek at the top `strength` cards during Earth activation, Earth cannot provide *deliberate* control distinct from Air's shuffle. Creator must lock `RD-09`.
- **Pre-Reading Board Refill `[PROVISIONAL]`:** If pre-reading Air/Fire/Earth clears Event or Center, `AdvanceToReading` refills the empty slot before Reading begins (triggering combo checks if a Major arrives).

---

## 8. Deck of Days & Veil Visibility vs Access

- **Separation of Visibility and Access `[AGREED]`:**
  - `zoneVisibility`: `'full' | 'top_only' | 'hidden'` (per zone). Baseline: `days = 'hidden'`, `veil = 'full'`.
  - `zoneAccess`: `{ canInspectDays, canManipulateDays, canInspectVeil, canResurfaceFromVeil }`.
  - Hidden does **not** automatically mean inaccessible (e.g., future Moon Reflection hides deep Veil visually without blocking Water retrieval); access-locked does **not** automatically mean face-down (e.g., future Garden Gates locks deep access).
- **Hidden Information Guarantees `[AGREED]`:**
  - Player views and player exports **never** expose deterministic `seed`, opponent hand contents, concealed Center (except to Reader), concealed Left Event, or hidden Days order.
  - Bot controller operates **exclusively** on masked `ProjectedGameView` for its own `playerId` and throws if handed an Admin view.

---

## 9. Major Arcana Arrival, Dormancy, Contention & Departure

### Critical Separation `[AGREED]`
- **Classic Prototype (R2):** Uses **12 Classic Courts (`J/Q/K` across 4 suits)** as Major Arcana proxies.
- **Sun/Moon Expansion (R5):** Uses **20 bespoke Sun/Moon Major Arcana** (18 numbered + `Sun 0` + `Moon 0`). Deferred until R4 passes.

### Established Principles `[AGREED intent / OPEN mechanics RD-06 & RD-07]`
1. Newly encountered Majors have distinguishable backs (`backGroup: 'major'`), route into **Right · Parallel Dimension**, and remain **dormant for 1 turn** before becoming active.
2. While active on the Board, Classic Courts provide elemental bonuses (`J +1 / Q +2 / K +3` `[PROVISIONAL]`).
3. When multiple Majors contend for Parallel Dimension, default departure priority is **LIFO (last-in, first-out)** `[AGREED baseline]`, except a player at **Lineage Rank 7–9** may choose which Major stays or exits (`ChooseMajorExit` `[AGREED intent / OPEN exact flow]`).
4. **CRITICAL CURRENT DEFECT (`RD-06` & `RD-07`):** Current `src/engine/majors.ts` bypasses contention/LIFO entirely and automatically overflows drawn Courts into `Parallel → Event → Center`, causing **87.8% accidental Triangulation wins in ~8.28 turns** and leaving Courts stuck in Left Event while dormancy has zero mechanical effect. Must be redesigned and approved in `RD-06` / `RD-07` before R2 implementation.

---

## 10. Eclipse Formation, Rewards & Victory

- **Classic Eclipse `[AGREED]`:** Opposite-color Classic Courts of the **same rank** (`J/Q/K`) simultaneously present in the active Major space form an **Eclipse**.
- **Classic Reward `[AGREED core / PROVISIONAL stacking]`:** Grants persistent personal acquisition (`J +1 / Q +2 / K +3`) beside the player's Ace, retained after the Courts exit the Board.
- **Victory Threshold `[PROVISIONAL]`:** `players + 1` (3 Eclipses in 2P) in standard mode; `1` Eclipse in quick/training mode.
- **Sun/Moon Eclipse `[OPEN — R5]`:** Grants player's primary-element Champion (`Daydreamer` Air / `She-Man` Fire / `Lucid Dreamer` Water / `Wise` Earth). Exact Sun/Moon pairing rule remains `[OPEN]`.

---

## 11. Triangulation Formation & Victory

- **Definition `[AGREED]`:** Three Major Arcana simultaneously occupying all three Board positions (`Event`, `Center`, `Parallel`).
- **Central Check `[AGREED]`:** `evaluateCombos()` runs after **every** Board mutation (draws, elemental effects, resurfacing), never draws alone.
- **Achievability Requirement `[OPEN — RD-07]`:** Triangulation must be a **rare, intentional, high-agency achievement** (e.g., engineered via Elemental manipulation, deliberate Major placement, or future Death/Rebirth) — **never** an automatic 88% draw accident. Exact legal path for 3 Majors to occupy Left, Center, and Right in Classic mode must be locked in `RD-07`.

---

## 12. Trading Market & Bot Negotiation

- **Core Rules `[AGREED]`:** Freeform, consensual exchange (1-for-1, uneven, or gifts); no automatic enforceable bluff debt; mandatory chained evolution runs immediately on received cards for both participants.
- **Cadence `[PROVISIONAL — RD-10]`:** Opens between rounds (`marketFrequencyRounds = 1` or `2`; currently `0` / disabled). Future `Shekhinah` overrides to every turn.
- **Current Status:** Not implemented (`ProposeTrade` / `AcceptTrade` gated by `tradingMarket: false`). Scheduled for **R3** after `RD-10` is locked.

---

## 13. Game Completion & Deck of Days Exhaustion

- **Classic Mode Endings `[AGREED core / OPEN tie-break RD-11]`:**
  1. **Eclipse Victory:** Player reaches `requiredEclipses`.
  2. **Triangulation Victory:** Active player aligns 3 Majors across all 3 Board slots.
  3. **Deck of Days Exhausted:** Collective time exhaustion; engine also records individual **"Winner of the Day"** (`[OPEN tie-break: RD-11]`: highest lineage rank → Eclipse count → shared).
- **Sun/Moon Mode (`R5`) `[OPEN]`:** Deck exhaustion enters **Moon (0) Entropy / Nexus Point**; successful rescue triggers **Sun (0) Renewal** returning Veil → Days while preserving lineage and Champions.

---

## 14. Phase 1 — Code-to-Contract Compliance Matrix

| # | Rule / Area | Expected Behavior (Contract) | Current Code Behavior | Source File / Function | Severity | Required Correction | Deterministic Acceptance Scenario |
|---|---|---|---|---|---|---|---|
| **C1** | **Starting Hand (`RD-01`)** | New game begins with 3 playable hand cards while preserving mandatory evolution & card conservation. | Deals 3 Minors then immediately runs `applyEvolutionWithEvents()`; on `eclipse-me-001`, all 3 cards auto-evolve (`A♠→3♠→4♠→6♣`), leaving Player 1 with **0 hand cards** before Turn 1. | `src/engine/setup.ts` (`createGame`, lines 159–212) | **Critical** | Implement approved `RD-01` rule (e.g., refill-to-3 with safeguard or post-setup evolution) + hard invariant test across 500 seeds. | `eclipse-me-001` & 500-seed suite: both players start Turn 1 with `hand.length === 3` and exact 48-card conservation. |
| **C2** | **Major Overflow & Triangulation (`RD-06`, `RD-07`, `R2-BUG-01`)** | Majors route to Parallel, sleep 1 turn, contend via LIFO (Rank 7+ chooses); Triangulation is rare & intentional; Courts NEVER acquire Minor Event realities via implicit fallback. | **RESOLVED (`v0.7.0-classic-mvp`, `re-scaffold`):** Dedicated Parallel chamber with no overflow, Eclipse checked FIRST on arrival/contention, LIFO default (Rank 1–6), Rank 7–9 `AWAITING_MAJOR_CONTENTION` (`ChooseMajorExit`), deliberate Earth Triangulation (`R2-Center-Court-Guard`), and explicit `'major_resonance'` Event typing (`R2-BUG-01` eliminated). | `src/engine/majors.ts`, `src/engine/reconciliation.ts`, `src/engine/reducer.ts` | **Resolved (`re-scaffold`)** | Verify across 1,000+ sims & browser E2E (`0` accidental Triangulation wins; avg `13.85` turns). | Verified: 1,000-run `bluffing-rival` (`0` accidental Triangulation, `2,146` Eclipses, `291` Rank 7+ choices) + `classic-mvp-rescaffold.test.ts` Scenarios 1–5. |
| **C3** | **Major Dormancy & Active Court Aura (`RD-06`, `RD-08`)** | Newly arrived Major is dormant 1 turn before its active effect/buff applies; active Courts grant `+1/+2/+3` until exit. | **RESOLVED (`v0.7.0-classic-mvp`, `re-scaffold`):** 1-turn dormancy strictly gates `getActiveCourtAuraVP()`; active Courts add `+1/+2/+3` to matching lineage element separately from `cappedBaseVP (max 3)` (`RD-08` Option B). | `src/engine/majors.ts`, `src/engine/reconciliation.ts` | **Resolved (`re-scaffold`)** | Keep dormancy + aura math verified in unit tests & UI breakdown. | Verified in `classic-mvp-rescaffold.test.ts` Scenarios 1 & 2 (`+0` while Dormant, `+1/+2/+3` once Active, `+0` after exit). |
| **C4** | **Earth Reordering Blind Days Cards (`RD-09`)** | Earth must provide *deliberate* control distinct from Air's blind shuffle. | Player view masks Days (`daysCards: null`); UI shows identical face-down backs (`Orig #1, #2, #3`), forcing players to rearrange unknown cards blindly. | `src/engine/visibility.ts` (`projectView`), `src/app/components/GameTable.tsx` (lines 1134–1186), `src/engine/elemental-effects.ts` | **High** | Implement approved `RD-09` Earth peek/commit flow (e.g., private peek of top `strength` Days cards on activation) with strict privacy tests. | Player activates Earth `2 VP` on Days → sees top 2 cards privately, reorders them deliberately, next draw matches chosen order; opponent/log never leaks cards. |
| **C5** | **Reader Bonus Policy & Action UX (`RD-05`)** | Reader bonus rules locked (trigger, element, strength, action-slot cost, expiry) and unmistakable in browser play. | Functional Tier-1 free action (`UseReaderBonus`) implemented and CTA upgraded in `0f13de4`, but ruleset policy (`free_tier1_elemental_next_turn`, `consumesTurnAction`, expiry) remains provisional and untested in real browser E2E. | `src/engine/readings.ts` (`finalizeReadingReward`), `src/engine/elemental-effects.ts` (`validateAndExecuteReaderBonus`), `src/app/components/GameTable.tsx` | **Medium-High** | Lock `RD-05` parameters; add Playwright E2E verifying GOOD → Bot claims Water → Turn 3 gold CTA → Veil selection → Confirm → card resurfaced. | Browser E2E + unit test on `eclipse-me-001` (with approved setup): earn, activate, resolve, and expire paths verified visually and mechanically. |
| **C6** | **Reject-and-Replace (`RD-04` AGREED) & Max Hand Size (`RD-02`)** | Rejecting the read Center card moves it face-up to Veil, draws & flips 1 replacement Center card, and flips Left Event into `AWAITING_EVENT_RESOLUTION`. | `DiscardCenter` in `reducer.ts` sends Center to Veil and ends the encounter immediately (`READY_TO_END_TURN`) with no replacement card or Event flip. | `src/engine/reducer.ts` (`DiscardCenter`, lines 684–746), `src/engine/rulesets.ts` | **Critical** | Add `replaceCenterOnDiscard: true` in active Classic preset so `DiscardCenter` moves Card 1 to Veil, draws & flips replacement Card 2 (routing any Major cleanly), flips Left Event, and enters `AWAITING_EVENT_RESOLUTION` (while preserving `false` on legacy `poker-proto-c`). Confirm `RD-02` (`maxHandSize`). | Turn 1 scenario + browser E2E: Bot advises `BAD` → Human rejects → Card 1 appears face-up in Veil → Card 2 flips in Center + Left Event flips → Human resolves Treasure/Barrier/Trial. |
| **C7** | **Trading Market (`RD-10`)** | Scheduled consensual market with offers, gifts, bot negotiation, and immediate post-trade mandatory evolution. | **RESOLVED (`v0.7.0-classic-mvp`, `re-scaffold`):** Scheduled every 2 rounds (`AWAITING_MARKET`), 1-for-1 / uneven / multi-card / 1-way gifts, privacy-safe `counterCardIds`, immediate post-trade mandatory chained evolution, fair masked-view Bot negotiation, and `MarketDrawer` UI. | `src/engine/trading.ts`, `src/engine/reducer.ts`, `src/sim/botController.ts`, `src/app/table/MarketDrawer.tsx` | **Resolved (`re-scaffold`)** | Verified in unit tests, 1,000-run sims (`108` completed trades), and Playwright E2E. | Verified in `classic-mvp-rescaffold.test.ts` Scenario 8 & `classic-mvp.spec.ts`. |
| **C8** | **Classic Courts vs Sun/Moon Major Labeling** | UI & logs clearly distinguish 12 Classic Court proxies from the 20 future Sun/Moon Major Arcana. | Events and UI badges say `"Major Arcana arrived"` / `"Major +3"` without clarifying Classic Court proxy status. | `src/engine/majors.ts`, `src/app/components/GameTable.tsx`, `src/app/components/DeckView.tsx` | **Medium** | Label Classic mode explicitly as `"Classic Court (Major Proxy)"` across UI, Deck Catalogue, and events; keep Sun/Moon clearly marked as R5 expansion. | Browser E2E assertion + catalogue check verifying accurate proxy labeling. |
| **C9** | **No Automated Browser E2E & Unactivated CI** | Real browser E2E tests catch broken controls/empty hands before handoff; GitHub Actions CI runs on PRs. | Only Vitest unit/sim tests run (53/53); zero Playwright browser tests; CI file parked at `docs/ci-workflow.yml` pending OAuth `workflow` scope. | `package.json`, `docs/ci-workflow.yml` | **High** | Add Playwright E2E suite in R1 covering Turn 1–3 Human vs Bot, Reader Bonus, Earth peek, and Eclipse; activate `.github/workflows/ci.yml` once user refreshes `gh` scope. | `npm run test:e2e` passes headlessly against built app; GitHub Actions green on every PR. |
| **C10** | **UI Monolith (`GameTable.tsx`) & PR Bloat** | Small, single-objective PRs; maintainable modular components. | **RESOLVED (`v0.7.0-classic-mvp`, `re-scaffold`):** Deleted 1,831-line `src/app/components/GameTable.tsx` and replaced with 8 focused modules under `src/app/table/` powered by engine-derived `LegalActionDescriptor[]` (`src/engine/actions.ts`). | `src/app/table/*`, `src/engine/actions.ts`, branch `re-scaffold` | **Resolved (`re-scaffold`)** | Keep `feature/d1-elemental-gameplay` frozen at `v0.6.1-r1.1` and ship clean `re-scaffold` branch. | Verified across `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`. |
| **C11** | **Turn-1 3-Card Board & Immediate Future Browser (`RD-15`)** | Turn 1 populates all 3 Board slots (`emptyChamberMode = false` default); Deck of Days labels `#1` as `Next Upcoming` and borders `#1–#3` as **Immediate Future**. | `setup.ts` only populates 2 slots (leaving Parallel empty until a Court arrives); `DeckDaysBrowser.tsx` labels `#1` as `Top` with no 3-card Immediate Future border or explicit flow arrow. | `src/engine/setup.ts`, `src/app/components/DeckDaysBrowser.tsx` | **High** | Add `emptyChamberMode` setting (default `false`), implement approved `RD-15` 3-slot flow, and update Deck browser with `Next Upcoming` + bordered **Immediate Future (#1–#3)** framing. | Browser E2E verifies Turn 1 has 3 populated Board slots and Deck browser borders `#1–#3` as Immediate Future with `#1 = Next Upcoming`. |
