# 01 · Developer Handoff & System Architecture Guide

**Project:** Nexus Eclipse — Nexus Central Engine (NCE)  
**Repository:** `C:\P6\nexus-eclipse-engine` (`https://github.com/johnmogi/nce-eclipse`)  
**Current Baseline Branch:** `feature/level2-majors-and-menu`  
**Engine Version:** `0.7.0-classic-mvp` (`nexus-92-sun-moon` v2.1.0 · `poker-proto-e` v2.0.0)  
**Verified Status:** `tsc --noEmit` 0 errors · **19/19 Vitest suites (129/129 tests)** · **14/14 Playwright E2E** · **92/92 WebP card assets**

---

## 1. Mission for the Incoming Developer

The product is splitting cleanly into **two presentation layers sharing one frozen, battle-tested engine**:

1. **Back Office (`src/app/` — KEEP INTACT & CONTINUING):**
   - Everything built so far (playable dev console, Rules Lab, Batch Simulation Lab, God Mode Visibility Inspector, Timeline Scrubber/Replay, Save Manager, Export/Import, Advisor prototype, 92-Card Gallery).
   - **Rule #1:** Do **NOT** delete, rewrite, or break `src/app/`, `src/engine/`, `src/sim/`, or any existing Vitest/Playwright tests.
2. **New Public Game Front End (`src/frontend/` — NEW PRESENTATION LAYER):**
   - An entirely new visual presentation layer for players (illustrated sunlit/nocturnal tabletop, Adam Douglas's Austin CRT workstation lore bridge, guided Learn mode, Living Guide, New Match setup, optional marketing/email capture).
   - Consumes the **exact same frozen engine API** (`src/engine/` + `src/sim/`) and reuses proven pure UI helpers (`elementalTargeting.ts`, `presentationSequence.ts`, `storage.ts`, `nexus92Manifest.ts`).

---

## 2. Quickstart & Verification Commands

Run inside `C:\P6\nexus-eclipse-engine`:

```bash
npm install
npm run dev          # Local Vite dev server
npm run typecheck    # Strict TypeScript check (must stay 0 errors)
npm test             # All 19 Vitest suites / 129 deterministic tests (~16s)
npm run build        # tsc --noEmit && vite build -> dist/
npm run preview -- --port 4174   # Serve built dist/ locally
npm run test:e2e     # Full 14-test Playwright real-browser acceptance suite
npm run sim -- --runs 1000 --preset nexus-92-sun-moon --policy strategic-tactician
npm run verify       # Full gate: typecheck + vitest + 500-run sim + build
```

---

## 3. Repository & Branch Map

### Active & Recoverable Branches
| Branch | Purpose | Rule |
|---|---|---|
| `main` / `re-scaffold` | Stable Classic 48-card MVP baseline | Do not overwrite |
| `feature/selectable-reading-target` | Selectable Left vs. Center reading target | Archived milestone |
| `feature/big-card-ui-and-art` | Phase 1 Big-Card UI + rulebook + graphics plan | Archived milestone |
| `feature/sun-moon-lowpoly-92` | Complete 92/92 low-poly WebP deck + 4 painted backs | Clean art checkpoint |
| `feature/level2-majors-and-menu` | **Latest HEAD** — Level 2 Major registry & agreed powers, 2-slot Parallel `latest_only` Lead/Anchor, Splash/Menu/Interactive Advisor/CRT, Blueprint & Handoff docs | **Branch new work off this!** |

**Recommended new branch for the Front End rescaffold:**
```bash
git checkout -b feature/public-game-frontend feature/level2-majors-and-menu
```

### Folder Architecture
```text
C:\P6\nexus-eclipse-engine\
├── src/
│   ├── engine/               # FROZEN — Pure deterministic rules engine (0 React/DOM deps)
│   │   ├── index.ts          # Public barrel export (import everything from here)
│   │   ├── types.ts          # All types: GameState, Command, GameEvent, ProjectedGameView, Ruleset
│   │   ├── rulesets.ts       # RULESET_PRESETS + cloneRulesetWithOverrides()
│   │   ├── cards.ts          # 48-card Classic & 92-card Sun/Moon catalogs, areEclipsePair()
│   │   ├── major-registry.ts # All 20 Level 2 Major Arcana specs, flags, computeActiveMajorModifiers()
│   │   ├── setup.ts          # createGame(ruleset, seed, options)
│   │   ├── reducer.ts        # dispatch(state, command), replay(seed, ruleset, commands)
│   │   ├── visibility.ts     # projectView(state, viewer), getLegalActionsForState(), buildExportBundle()
│   │   ├── actions.ts        # buildActionDescriptors(state, viewer)
│   │   ├── evolution.ts      # Mandatory chained evolution rules
│   │   ├── reconciliation.ts # evaluateReconciliation(), eventCardToReality()
│   │   ├── elemental-effects.ts # Air/Fire/Water/Earth rules, Level 2 modifiers, Garden Gates
│   │   ├── majors.ts         # Parallel routing, dormancy, Eclipse, Triangulation, Rank 7-9 contention
│   │   ├── readings.ts       # Reading advice & Reader reward rules
│   │   ├── trading.ts        # Trading Market offers & acceptance
│   │   ├── invariants.ts     # checkInvariants(state) (card conservation, hand limits, visibility safety)
│   │   ├── rng.ts            # Deterministic seeded PRNG
│   │   ├── hash.ts           # Deterministic FNV-1a stateHash
│   │   └── formatters.ts     # Text log export formatters
│   │
│   ├── sim/                  # FROZEN — Visibility-safe bots & batch simulator
│   │   ├── botController.ts  # Human-vs-Bot / Hotseat / Auto-Sim step runner (STRICTLY MASKED!)
│   │   ├── strategicAgent.ts # strategic-tactician (Eclipse, Triangulation, Revealed-Board aware)
│   │   ├── agents.ts         # bluffing-rival, baseline-truthful, always-claim, random-legal
│   │   ├── runner.ts         # runSimulationBatch()
│   │   └── cli.ts            # CLI simulation runner (`npm run sim`)
│   │
│   ├── app/                  # BACK OFFICE (KEEP INTACT!) + Reusable Pure Helpers
│   │   ├── main.tsx          # Entry mount point (ideal seam to route `/` vs `/?backoffice=1`)
│   │   ├── App.tsx           # Back Office Dev Console root
│   │   ├── elementalTargeting.ts   # REUSE IN FRONTEND! Pure targeting state machine
│   │   ├── presentationSequence.ts # REUSE IN FRONTEND! Pure staged Eclipse animation queue
│   │   ├── storage.ts              # REUSE IN FRONTEND! IndexedDB + localStorage save manager
│   │   ├── generated/nexus92Manifest.ts # REUSE IN FRONTEND! 92-card metadata & URL resolver
│   │   ├── components/       # Back Office views (RulesView, SimulationLabView, DeckView, etc.)
│   │   └── table/            # Back Office tabletop components
│   │
│   └── frontend/             # <-- CREATE THIS FOR THE NEW PUBLIC GAME UI!
│       └── ...               # Cleanly isolated CSS & components consuming src/engine + src/sim
│
├── public/cards/             # Compiled production card assets (served at /cards/...)
│   ├── sm/                   # 92 WebP tabletop faces (360px wide, ~57 KB avg)
│   ├── lg/                   # 92 WebP high-res lightbox faces (720px wide, ~193 KB avg)
│   └── backs/                # 4 painted WebP card backs (sun/moon × minor/major)
│
├── scripts/
│   └── build_card_assets.py  # Deterministic WebP compiler & nexus92Manifest.ts generator
│
├── docs/
│   ├── handoff/              # <-- THIS HANDOFF PACKAGE (01, 02, 03)
│   ├── NEXUS_ECLIPSE_SYSTEM_BLUEPRINT.md
│   ├── PLAYER_RULEBOOK.md
│   ├── GAMEPLAY_CONTRACT.md
│   ├── RULE_DECISIONS.md
│   └── UI_AND_92CARD_GRAPHICS_PLAN.md
│
└── tests/                    # 19 Vitest unit/sim suites + 3 Playwright E2E suites
```

---

## 4. Clean Entry-Point Seam: Keeping the Back Office 100% Intact

Currently `src/app/main.tsx` mounts `<App />` directly and imports `./styles.css` globally.

**To prevent the 3,900-line legacy `src/app/styles.css` from leaking into the new Front End while keeping EVERY existing Playwright E2E test passing untouched:**

1. Notice how existing Playwright E2E tests enter the Back Office:
   - `tests/e2e/classic-mvp.spec.ts` navigates to `/?table=1`
   - `tests/e2e/r1-acceptance.spec.ts` navigates to `/?table=1`
   - `tests/e2e/big-card-ui.spec.ts` navigates to `/` (testing Splash → Menu → Tutorial → Gallery)
2. Recommended root switcher in `src/app/main.tsx` using lazy dynamic imports (`React.lazy` + `Suspense`):
   ```tsx
   const params = new URLSearchParams(window.location.search);
   const isBackOffice =
     params.get('backoffice') === '1' ||
     params.get('table') === '1' ||
     params.get('direct') === '1' ||
     window.location.pathname.startsWith('/backoffice');

   // Lazy-load ONLY the requested shell so CSS files NEVER collide!
   // - BackOfficeApp imports './App.js' + './styles.css'
   // - PublicFrontendApp imports '../frontend/FrontendApp.js' + '../frontend/styles/index.css'
   ```
3. **Why dynamic import matters:** Vite code-splits the CSS of each lazy chunk! That guarantees **zero CSS cascade pollution** between the Back Office (`src/app/styles.css`) and the new illustrated Front End (`src/frontend/styles/`).
4. **Authorized Back Office link:** Place an unobtrusive link (`/?backoffice=1`) in Preferences or via keyboard shortcut (`Ctrl+Shift+B`) so developers & playtesters can jump into the Back Office anytime without confusing public players.

---

## 5. Card Asset Pipeline (92/92 Cards + 4 Painted Backs)

- **Raw Source PNGs:** `C:\P6\lowpoly\`
  - `01-majors\` (20 Sun & Moon Majors, reconciled `02 = Connection / Reflection`, `03 = Lucid Dreamer / She-Man`)
  - `02-minors-sun\` (36 Sunlight Minors: `Roses`, `Vines`, `Vessels`, `Crystals`)
  - `03-minors-moon\` (36 Moonlight Minors: `Air`, `Fire`, `Water`, `Earth`)
  - `04-card-backs-and-frames\` (4 painted card backs)
- **Master Metadata:** `C:\P6\NEXUS_92_MASTER.json`
- **Recompile Command (if source art changes):**
  ```bash
  python C:\P6\nexus-eclipse-engine\scripts\build_card_assets.py
  ```
- **Runtime Lookup in TypeScript:**
  ```ts
  import { getVisualCardArt, CARD_BACK_ART_URLS, NEXUS_92_MASTER } from '../app/generated/nexus92Manifest.js';

  const art = getVisualCardArt(card.id);
  // art.smUrl -> "/cards/sm/sun-maj-04.webp" (360w, crisp for tabletop cards)
  // art.lgUrl -> "/cards/lg/sun-maj-04.webp" (720w, crisp for zoom/guide detail)
  // art.printedTitle, art.coreMeaning, art.pairedCard, art.lineage, art.deck, art.arcana

  const backUrl = CARD_BACK_ART_URLS[backGroup];
  // backGroup: 'sun-minor' | 'moon-minor' | 'sun-major' | 'moon-major' | 'minor' | 'major'
  ```

---

## 6. Non-Negotiable Engine Invariants (NEVER Violate in UI Code)

1. **Strict Visibility Boundary:** Player UI components MUST receive ONLY `ProjectedGameView` from `projectView(state, { role: 'player', playerId })` — **NEVER pass raw `GameState` into player-facing components!**
2. **Fair Bot Guarantee:** Always call `runOneAutomatedStep(state, config)` or pass a **player-masked `ProjectedGameView`** into `chooseFairBotCommand()`. Passing an Admin view throws a `Bot fairness violation` error by design.
3. **Never Mutate `GameState`:** Every state change goes strictly through `dispatch(state, command)`. If `res.ok === false`, display `res.error.message` and keep `state` unchanged.
4. **Card Conservation (Invariant):** Every card in `state.deckCardIds` must exist in **exactly one** zone (`days`, `veil`, `reserve`, `board.event`, `board.center`, `board.parallel`, `players[i].hand`, `players[i].lineage.cardIds`, or `eclipseTrophies.keptCardIds`). Never invent UI-only card copies that drift from engine state.
5. **Determinism & Replay:** Never use `Math.random()` inside rules logic. Saving a match stores ONLY `{ seed, ruleset, commands }` (see `storage.ts`) and reconstructs exact state via `replay(seed, ruleset, commands)`.
6. **Do Not Touch `.github/workflows/*.yml`:** Workflow files stay untouched unless explicitly authorized.
