# 02 · Engine API, State Machine & Function Operation Reference

This is the complete, source-verified operational reference for `src/engine/`, `src/sim/`, and the reusable headless helpers in `src/app/`. Import all engine APIs from `src/engine/index.ts`.

---

## 1. Core Lifecycle Functions (`src/engine/`)

### `createGame(ruleset, seed, options?) -> GameState`
- **Source:** `src/engine/setup.ts`
- **Purpose:** Deterministically initializes a brand-new match, deals starting Primary Aces (according to `ruleset.startingAceSelection`), deals starting hands (preventing setup evolution if `preventSetupEvolution: true`), holds Gatekeepers (`SUN-MAJ-00`, `MOON-MAJ-00`) + unused Aces in `reserve`, populates the opening 3-slot Board (`Left/Event`, `Center/Target`, `Right/Parallel`), and enters Turn 1.
- **Options (`CreateGameOptions`):**
  ```ts
  {
    playerNames?: readonly string[];
    startingElements?: readonly Element[];        // e.g. ['water', 'air']
    overrideHands?: readonly (readonly string[])[]; // Exact card IDs per player (great for Learn fixtures!)
    overrideDaysTop?: readonly string[];          // Index 0 drawn first (exact card IDs!)
    overrideVeil?: readonly string[];             // Pre-populated Veil card IDs
  }
  ```

### `dispatch(state, command) -> DispatchResult`
- **Source:** `src/engine/reducer.ts`
- **Purpose:** Pure atomic reducer. Validates player ownership, phase legality, card existence, VP/advantage rules, and runs `checkInvariants(nextState)` before returning.
- **Returns:**
  - `{ ok: true, state: GameState, events: GameEvent[], commandRecord: CommandRecord }`
  - `{ ok: false, state: GameState, error: ValidationError }` (original state preserved unchanged)

### `projectView(state, viewer) -> ProjectedGameView`
- **Source:** `src/engine/visibility.ts`
- **Viewers:** `{ role: 'player', playerId: 'p1' }` (strictly masked) or `{ role: 'admin' }` (Back Office God Mode).
- **What `projectView` guarantees for player viewers:**
  - `seed` is masked to `null`.
  - `daysCards` and `reserveCards` are masked to `null`.
  - Opponent `hand` is `null` (ONLY `handCount` visible) — **unless** active Lead Major `SUN-MAJ-04` (*Sun Lighthouse*) is awake (`revealAllHands = true`).
  - Concealed Board slots return `{ hidden: true, backGroup, label }` — **except** when viewer is the designated Reader during `AWAITING_READING`, in which case Center returns `{ hidden: false, card, privateToReader: true }`.
  - Decouples `zoneVisibility` (`days` / `veil`: `'full' | 'top_only' | 'hidden'`) from `zoneAccess` (`canInspectDays`, `canManipulateDays`, `canInspectVeil`, `canResurfaceFromVeil`, `veilAccessTopOnly`, `disableBoardEarthReorder`).
  - Populates `activeMajorEffects` (respecting `parallelActiveRulePolicy: 'latest_only'`), `dormantMajorCardIds`, `legalActions`, `actionDescriptors`, and `events` (filtered by `EventVisibility`).

### `replay(seed, ruleset, commands, options?) -> ReplayResult`
- **Source:** `src/engine/reducer.ts`
- **Purpose:** Re-executes `commands` from scratch, returning `{ ok, finalState, snapshots, error? }`. Used by Saved Match resume (`storage.ts`) and Back Office Timeline Replay.

### `evaluateReconciliation(params) -> ReconciliationBreakdown`
- **Source:** `src/engine/reconciliation.ts`
- **Purpose:** Pure live preview calculator for `AWAITING_EVENT_RESOLUTION`! Call this in the UI whenever the player toggles hand cards to sacrifice so you can display exact real-time VP math (`lineageVP + advantageModifierVP + activeCourtAuraVP + persistentEclipseBonusVP + sacrificedVP` vs. `requiredCondition`, plus `passes: boolean` and `failureReason`).

### `checkInvariants(state) -> InvariantReport`
- **Source:** `src/engine/invariants.ts`
- **Purpose:** Verifies card conservation across all zones, non-duplicate card IDs, valid phases, hand-size rules, and hash integrity.

---

## 2. Ruleset Presets (`RULESET_PRESETS` in `src/engine/rulesets.ts`)

| Preset ID | Deck | Public Candidate? | Key Rules |
|---|---|---|---|
| `nexus-92-sun-moon` | **92 cards** (`nexus-92`) | **Yes (Featured Level 2)** | 20 Majors (18 playable + 2 Gatekeepers in `reserve`), 8 Minor suits, agreed Level 2 Major powers, persistent Champions, Selectable Target Reading (L/C), 2-Slot Parallel (`latest_only` Lead + Anchor), Catalyst (`first_eclipse`, -12 cards), Market every 2 rounds |
| `poker-proto-e` | **48 cards** (`classic-48`) | **Yes (Classic 48)** | 36 Minors + 12 Classic Court proxies, 1-slot LIFO Parallel, Reading-first + Revealed-board elemental intervention, Market every 2 rounds, 3 Eclipses win |
| `poker-proto-e-quick` | **48 cards** (`classic-48`) | **Yes (Quick Match)** | Same as `poker-proto-e` with `eclipseVictoryCount: 1` (first Eclipse or Triangulation wins) |
| `poker-proto-e-target-choice` | **48 cards** (`classic-48`) | Optional / Back Office | Classic 48 with `selectableReadingTarget: true` |
| `poker-proto-e-simplified` | **48 cards** (`classic-48`) | Back Office Experiment | 2-slot FIFO Parallel, 4 Eclipses, Auto-claim Treasures, immediate Reader Event-card reward |
| `poker-proto-e-event-reward` | **48 cards** (`classic-48`) | Back Office Experiment | Immediate Event-card Reader reward (Take <3 / Swap ≥3) |
| `l1-1-basic`, `l1-2-reading-basic`, `l1-3-events-tutorial` | 24–36 cards | Isolated Learn Drills | Step-by-step isolated rule lessons (Evolution only → Readings → Events) |

Use `cloneRulesetWithOverrides(base, overrides)` to create custom rule variants cleanly without mutating presets.

---

## 3. Complete 14-Phase State Machine & Command Contract

Every `ProjectedGameView` exposes `view.phase`, `view.activePlayerId`, `view.legalActions`, and `view.actionDescriptors`.

| Phase | Who Acts | UI Responsibility | Legal Command(s) |
|---|---|---|---|
| `AWAITING_ABANDONED_CHOICE` | `activePlayerId` | Previous player abandoned Center face-up. Offer free claim or decline → Veil. | `{ type: 'ClaimAbandonedCard', playerId }` · `{ type: 'DeclineAbandonedCard', playerId }` (+ optional Anytime Reader Bonus) |
| `AWAITING_TARGET_SELECTION` | `activePlayerId` | **Selectable Target Mode:** Both Left & Center hold concealed Minors. Player points at Left or Center for Reader to peek at; the other becomes Event. Also allows optional pre-reading Elemental action / Earth Peek. | `{ type: 'ChooseReadingTarget', playerId, slot: 'event' \| 'center' }` (+ optional `UseElementalEffect`, `StartEarthPeek`, `UseReaderBonus`) |
| `AWAITING_READING` | `currentReading.readerId` | **Reader Duty:** ONLY the Reader sees `board.center[0]` (`privateToReader: true`). Reader advises `"good"` or `"bad"` (truth or bluff). In 2P Hotseat, show a privacy handoff screen BEFORE revealing! | `{ type: 'GiveReading', playerId, advice: 'good' \| 'bad' }` |
| `AWAITING_READING_DECISION` | `activePlayerId` | Reader has spoken (`currentReading.advice`). Active player sees concealed Center back and chooses Keep & Flip vs. Discard & Redraw (or Elemental bypass before reveal). | `{ type: 'PursueCenter', playerId }` · `{ type: 'DiscardCenter', playerId }` (+ optional `UseElementalEffect`, `StartEarthPeek`, `UseReaderBonus`) |
| `AWAITING_EVENT_RESOLUTION` | `activePlayerId` | Both Event & Target are face-up. `view.eventReality` is `'treasure' \| 'barrier' \| 'trial' \| 'major_resonance'`. Show live `evaluateReconciliation()` breakdown, allow selecting sacrifice hand cards, abandoning (non-Treasure), OR toggling to Revealed-Board Elemental intervention if `!activePlayer.effectUsedThisTurn`. | `{ type: 'ResolveEvent', playerId, sacrificeCardIds: string[] }` · `{ type: 'AbandonCenter', playerId }` (+ optional `UseElementalEffect`, `StartEarthPeek`, `UseReaderBonus`) |
| `AWAITING_READER_EVENT_REWARD` | `pendingReaderEventReward.readerId` | Only under `event_card_exchange` rulesets: Reader takes resolved Minor Event free (`mode === 'take'`) or swaps 1 hand card (`mode === 'exchange'`), or declines. | `{ type: 'ResolveReaderEventReward', playerId, action: 'take' \| 'exchange' \| 'decline', exchangeCardId?: string }` |
| `AWAITING_HAND_DISCARD` | `activePlayerId` | Hand exceeded `ruleset.maxHandSize` (5). Force discard 1 card → Veil. | `{ type: 'DiscardHandCard', playerId, cardId }` |
| `AWAITING_ELEMENTAL_ACTION` | `activePlayerId` | Only under `before_reading` / `after_encounter` legacy timing presets. | `UseElementalEffect` · `StartEarthPeek` · `UseReaderBonus` · `AdvanceToReading` / `EndTurn` |
| `AWAITING_EARTH_REORDER` | `pendingEarthReorder.playerId` | Private Earth Peek active! `pendingEarthReorder.cards` is visible ONLY to caster. Let caster reorder cards (or move top to bottom for strength 1) and commit. | `{ type: 'CommitEarthReorder', playerId, newOrder?: string[], moveTopToBottom?: boolean }` |
| `AWAITING_MAJOR_CONTENTION` | `pendingMajorContention.playerId` | Parallel is full (2/2 or 1/1) AND active player is Rank 7–9. Pause and let player choose which Major exits to the Veil (`incumbentCards` or `arrivingCard`). | `{ type: 'ChooseMajorExit', playerId, cardId }` |
| `AWAITING_MARKET` | Both players (`market.activeOffer?.targetPlayerId` or either to propose/close) | Consensual Trading Market (opens every 2 rounds, or every turn under **The Shekhinah**). Supports privacy-safe blind counter-offers (`requestedCount >= 1` with empty `requestCardIds`). | `ProposeTrade` · `AcceptTrade` (`counterCardIds?`) · `RejectTrade` · `CloseMarket` |
| `READY_TO_END_TURN` | `activePlayerId` | Turn resolved cleanly. Allow spending any unused Anytime Reader Bonus, inspecting cards, then ending turn. | `{ type: 'EndTurn', playerId }` (+ optional `UseReaderBonus`) |
| `AWAITING_CENTER_DECISION` | `activePlayerId` | Isolated Tutorial 1.1 open-center mode only. | `ClaimCenterCard` · `DiscardCenterCard` |
| `GAME_OVER` | None | `view.status === 'completed'`. Display `view.outcome` (`target_rank_reached`, `eclipse_victory`, `triangulation_victory`, or `days_exhausted`). | None (offer Rematch / New Match / Home) |

### Important Note on Selectable Target (`ChooseReadingTarget`)
When the player selects `slot: 'event'` (Left) in `AWAITING_TARGET_SELECTION`, the engine swaps the chosen card into the internal `board.center` Reading Target slot and puts the other card into `board.event` (Event modifier) so the rest of the pipeline (`GiveReading`, `PursueCenter`, `ResolveEvent`) works identically. The `ReadingTargetSelected` event records `chosenSlot: 'event' | 'center'` in its `payload` so the new Front End can optionally preserve the visual Left/Center physical slot position on screen!

---

## 4. Level 2 Major Arcana & 2-Slot Parallel Operation (`src/engine/major-registry.ts`)

- **Registry:** `LEVEL2_MAJOR_REGISTRY` (20 entries), `LEVEL2_MAJOR_BY_ID`, `CHAMPION_MAJOR_BY_ELEMENT`, `getMajorSpec(cardId)`.
- **Active Rule Computation:** `computeActiveMajorModifiers({ ruleset, board, majorPending })`.
- **2-Slot Parallel `latest_only` Policy (Default on `nexus-92-sun-moon`):**
  - `board.parallel` is ordered `[olderId, newerId]`.
  - When `parallelActiveRulePolicy === 'latest_only'`, the engine scans `board.parallel` **newest-to-oldest** and activates ONLY the newest **non-dormant** Major.
  - **UI Role Derivation (from `ProjectedGameView`):**
    - `view.dormantMajorCardIds.includes(card.id)` → **Dormant (`1 Turn`)** — awakens next turn to take Lead.
    - `view.activeMajorEffects.some(m => m.id === card.id)` → **`★ ACTIVE · LEAD`** — its Level 2 rule governs the table right now.
    - Otherwise (when 2 Majors stand in Parallel) → **`◇ ANCHOR`** — passive rule paused, stays on Parallel ready to spark Eclipse or Triangulation!
- **Special UI Wiring for Level 2 Majors:**
  - **Sun Lighthouse (`SUN-MAJ-04`):** `view.players[1].hand` becomes non-null (render opponent's revealed cards!) and `view.zoneVisibility.veil === 'hidden'` (render Veil face-down!).
  - **The Reflection (`MOON-MAJ-02`):** `view.zoneVisibility` is `{ days: 'top_only', veil: 'top_only' }`, **yet `view.zoneAccess.veilAccessTopOnly` is `false`** (Water can still target deep Veil cards!).
  - **Garden Gates (`MOON-MAJ-05`):** `view.zoneAccess.veilAccessTopOnly === true` AND `view.zoneAccess.disableBoardEarthReorder === true`.
  - **Death / Rebirth (`MOON-MAJ-07`):** When active, Water `UseElementalEffect` accepts optional `waterDestination: 'board'` to resurface a Veil card (including Majors!) directly onto the Board.
  - **Persistent Champions:** Check `player.championPatronId` → `getMajorSpec(player.championPatronId)` to display the player's unlocked Elemental Champion badge.

---

## 5. Bot & AI Controller API (`src/sim/botController.ts`)

The Front End does **NOT** need to write any bot logic. Use these 4 functions:

1. `getAutomatedActorId(state, config) -> string | null`
   - Returns `'p2'` (or automated actor ID) whenever a bot should act next, or `null` when control belongs to the human player.
   - Guarantees human turns are **never** hijacked.
2. `runOneAutomatedStep(state, config) -> { state, command, actorId } | null`
   - Internally projects a strictly masked `{ role: 'player', playerId: actorId }` view, picks a fair legal move (`strategic-tactician` or `bluffing-rival`), dispatches it, and returns the next state.
   - **Recommended UI loop:** Run inside a `useEffect` with a `450ms–700ms` timer whenever `getAutomatedActorId(liveState, config) !== null` and no Eclipse presentation animation is playing, so players visually see each bot beat!
3. `advanceAutomatedStepsUntilHumanTurn(initialState, config, maxSteps?)`
   - Used right after `createGame()` on non-selectable presets so Turn 1 opens with Bot's Reading already delivered.
4. `chooseFairBotMarketOffer(maskedBotView, botPlayerId) -> Command | null`
   - Lets the human click "Ask Rival for an Offer" during `AWAITING_MARKET`.

---

## 6. Reusable Pure UI Helpers (Import Directly — Do NOT Rewrite!)

| Helper File | Exported Functions | Why Reuse It |
|---|---|---|
| `src/app/elementalTargeting.ts` | `INITIAL_ELEMENTAL_SELECTION`, `getElementalTargetContext`, `selectHandCardForElemental`, `selectBonusForElemental`, `toggleBoardSlotSelection`, `toggleDaysZoneSelection`, `toggleVeilTargetSelection`, `moveEarthOrderSlot`, `buildElementalCommand` | Encodes all Air/Fire/Water/Earth targeting rules, Water self-resurface prohibition, strength caps, and Garden Gates access restrictions. Already unit-tested in `tests/elemental-ui-targeting.test.ts`! |
| `src/app/presentationSequence.ts` | `buildEclipsePresentationQueue(prevView, nextView)` | Pure, visibility-safe beat sequencer! When a single command atomically triggers 1+ Eclipses + refills, this produces 4 clean visual beats (`trigger` → `arrival` → `eclipse` [paused for spotlight] → `veil_transfer`) while withholding the final Board refill until the player clicks Continue. Already unit-tested in `tests/eclipse-presentation.test.ts`! |
| `src/app/storage.ts` | `createSessionId`, `saveSessionRecord`, `listSavedSessions`, `deleteSavedSession` | IndexedDB with automatic `localStorage` fallback. Stores independent sessions (auto-saved ONLY after 1+ post-boot human move so clicking New Game never clobbers previous saves). |
| `src/app/generated/nexus92Manifest.ts` | `NEXUS_92_MASTER`, `getVisualCardArt`, `CARD_BACK_ART_URLS` | Complete 92-card catalog with verified `/cards/sm/*.webp`, `/cards/lg/*.webp`, and `/cards/backs/*.webp` URLs, titles, lineages, pairings, and lore. |

---

## 7. Deterministic Tutorial Fixture Recipe (`Learn` Mode)

For the guided **Learn** experience (`eclipse-designer-blueprints.html` Beats B–E), you can guarantee a 100% deterministic opening lesson (Turn 1 Reading → Treasure → Automatic Evolution → Turn 2 Human serves as Reader) using `CreateGameOptions`:

```ts
const learnRuleset = RULESET_PRESETS['poker-proto-e']!; // Fixed Center for simplest first lesson, or 'nexus-92-sun-moon'
const learnState = createGame(learnRuleset, 'learn-opening-01', {
  playerNames: ['You', 'Rival'],
  startingElements: ['water', 'air'], // P1 Red (Water ♥), P2 Black (Air ♠)
  overrideHands: [
    ['H4', 'S6', 'C5'], // P1 hand: holds H4 ready to chain-evolve once P1 claims H2/H3!
    ['S5', 'C7', 'D6']
  ],
  overrideDaysTop: [
    'D8', // Left Event = 8♦ (Treasure — FREE claim!)
    'H2', // Center Target = 2♥ (Immediately evolves P1 from Ace -> 2♥ -> chains to 4♥!)
    'S3', // Right Parallel chamber
    'C8', 'S2', 'H7' // Turn 2 Bot's Board (P1 will peek at S2 as Reader!)
  ]
});
```
*(For `nexus-92-sun-moon`, use native IDs like `'SUN-VESSELS-02'`, `'SUN-CRYSTALS-08'`, `'MOON-AIR-05'`, `'SUN-MAJ-04'` — inspect `src/engine/cards.ts` for exact ID formats.)*
