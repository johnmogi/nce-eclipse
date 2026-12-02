# NEXUS ECLIPSE — Canonical System & UI Rescaffold Blueprint

**Status:** Working Baseline Snapshot + UI Rescaffold Architecture Plan  
**Engine Version:** `0.7.0-classic-mvp` (`nexus-92-sun-moon` v2.1.0 / `poker-proto-e` v2.0.0)  
**Baseline Branch:** `feature/level2-majors-and-menu` (129/129 Vitest · 14/14 Playwright E2E · 92/92 Low-Poly WebP Assets)  
**Design Direction:** **Adam Douglas's CRT Workstation (`PLAY · GUIDE · ADMIN`)**

---

## 1. Golden Rule of the Rescaffold

> **Freeze and preserve `src/engine/` and `src/sim/` verbatim. Rescaffold ONLY `src/app/` (the UI presentation layer).**

The core game engine and simulation suite are already strictly separated from React/CSS, pure, deterministic, replay-verified, and covered by 19 test suites. The UI rescaffold replaces the accumulated monolithic dev console (`App.tsx` ~1,370 lines + `styles.css` ~3,900 lines) with a clean, diegetic 3-channel CRT architecture sitting directly on top of the existing engine contract.

---

## 2. Frozen Engine & Simulation Contract (What Works Today)

### 2.1 Architecture Boundary (`src/engine/` & `src/sim/`)
- **Pure State Transition:** `dispatch(state, command)` → `{ ok, state, events, error }` in `src/engine/reducer.ts`.
- **Deterministic Replay & Hashing:** `createGame(ruleset, seed, options)` + `replay(seed, ruleset, commands)` with FNV-1a `stateHash` verification and full card-conservation `checkInvariants(state)`.
- **Visibility-Safe Projection:** `projectView(state, viewer)` enforces hidden information cleanly (`{ role: 'player', playerId }` vs `{ role: 'admin' }`) and explicitly decouples **visibility** (`zoneVisibility`) from **access permissions** (`zoneAccess`).
- **Simulation & Bot AI (`src/sim/`):**
  - Policies: `strategic-tactician` (visibility-safe tactical planner), `bluffing-rival`, `baseline-truthful`, `random-legal`.
  - Controller: `botController.ts` handles Human vs Bot, 2P Hotseat, and Auto-Sim + fair Market offers.

### 2.2 Verified Deck Profiles & Asset Coverage (`public/cards/`)
| Profile | Cards | Composition | Artwork Status |
|---|---|---|---|
| `nexus-92` (`nexus-92-sun-moon`) | **92** | 36 Sunlight Minors (`Roses`, `Vines`, `Vessels`, `Crystals`) + 36 Moonlight Minors (`Air`, `Fire`, `Water`, `Earth`) + 18 playable Majors (`01–09` × 2) + 2 Gatekeepers (`SUN-MAJ-00`, `MOON-MAJ-00` held in `reserve`) | **92/92** WebP (`sm/` 360w + `lg/` 720w) + **4 painted card backs** (`sun-minor`, `moon-minor`, `sun-major`, `moon-major`), `0` vector fallbacks |
| `classic-48` (`poker-proto-e*`) | **48** | 36 Minors (`Ace–9` × 4 elements) + 12 Classic Court Major proxies (`J/Q/K` × 4) | **48/48** mapped to low-poly illustrated skin (toggleable to Classic Minimal) |

### 2.3 Verified Core Turn Loop (`poker-proto-e` & `nexus-92-sun-moon`)
1. **Turn Start & Dormancy Awakening:** Majors standing on Board whose `dormantUntilTurn <= turn` awaken cleanly.
2. **Board-Set-First:** All 3 Board chambers (`Left / Event`, `Center / Target`, `Right / Parallel`) are populated up front; arriving Majors route strictly to Parallel (never overflowing into Event/Center).
3. **Optional Abandoned Claim (`AWAITING_ABANDONED_CHOICE`):** If previous player abandoned Center, active player may claim it freely or decline → Veil.
4. **Selectable Target Reading (`AWAITING_TARGET_SELECTION`):** When both Left & Center hold concealed Minors, active player chooses which slot the Reader privately inspects; the other slot silently becomes the Event modifier. Optional pre-reading Elemental action (e.g., Earth peek/reorder) allowed before pointing.
5. **Reading & Decision (`AWAITING_READING` → `AWAITING_READING_DECISION`):** Reader advises `GOOD` or `BAD`. Active player chooses **Keep & Flip (`PursueCenter`)** or **Discard & Redraw (`DiscardCenter`)**, or plays an Elemental bypass.
   - Reader reward rules: `GOOD + Claim` or `BAD + Discard` grants the Reader a free Tier-1 Elemental Bonus (`free_tier1_elemental_next_turn`, usable anytime on their next turn without consuming their 1-action limit).
6. **Encounter Resolution (`AWAITING_EVENT_RESOLUTION`):** Left Event determines reality:
   - **7–9 (3 VP) = Treasure:** Free to claim.
   - **4–6 (2 VP) = Barrier:** Requires ≥ 2 effective VP (Lineage VP + Eclipse bonuses + optional sacrificed hand cards).
   - **1–3 (1 VP) = Trial:** Requires > 1 effective VP, with +1 VP Elemental Advantage (`Water > Fire > Earth > Air > Water`, capped by `maxEffectiveVP = 3`).
   - **Revealed-Board Elemental Intervention:** Active player may still spend their 1/turn hand Elemental power after reveal (e.g., Fire to burn a tough Barrier/Trial).
7. **Mandatory Chained Evolution:** Claiming a same-color/realm card ranked `+1` or `+2` above current Lineage Rank evolves automatically and chains through eligible hand cards. Reaching **Rank 9** wins immediately.
8. **Catalyst (Configurable):** On `nexus-92-sun-moon`, `first_eclipse` moves 12 cards from the bottom of Days into the Veil (preserving top-3 Immediate Future near exhaustion).
9. **Trading Market (`AWAITING_MARKET`):** Opens every 2 rounds (or every turn when **The Shekhinah** is active).

### 2.4 Parallel Dimension (`2-Slot Latest-Only Lead + Anchor`)
Configured via `boardOccupancyLimits.parallel = 2` and `parallelActiveRulePolicy = 'latest_only'` on `nexus-92-sun-moon`:
- **★ ACTIVE · LEAD:** Only the **most recently arrived awake Major** in Parallel applies its Level 2 passive rule — eliminating rule contradictions (e.g., *Sun Lighthouse* vs *The Reflection*).
- **⏳ DORMANT · 1T:** On the turn a 2nd Major arrives, it stays dormant for 1 turn while the older awake Major retains the Lead; next turn, the newcomer awakens and assumes the Lead.
- **◇ ANCHOR · ECLIPSE:** The older resident shifts into Anchor status — its passive rule pauses, while it stays physically on Parallel ready to trigger **Eclipse** or **Triangulation** (`parallel_plus_board`).
- **Contention when full (2/2):** Rank 7–9 players choose which Major exits to the Veil (`ChooseMajorExit`); Rank 1–6 follow configured departure policy (`lifo` default).

### 2.5 Level 2 Major Arcana Registry (`src/engine/major-registry.ts`)

| # | Sunlight Major | Status | Moonlight Major | Status | Notes |
|---|---|---|---|---|---|
| `00` | **The Sun** (Gatekeeper) | `agreed` (cycle open) | **The Moon** (Gatekeeper) | `agreed` (cycle open) | Held in `reserve` outside Days; Entropy countdown & rescue trigger pending canon lock |
| `01` | **The Wise** (Earth Champion) | `agreed` | **The Daydreamer** (Air Champion) | `agreed` | Acquired persistently on qualifying Eclipse (`championPatronId`, `+1` element) |
| `02` | **Connection** | `agreed` | **The Reflection** | `agreed` | Reconciled `02/03` numbering; Reflection reveals Days #1 & top Veil while preserving deep Water access |
| `03` | **The Lucid Dreamer** (Water Champion) | `agreed` | **She-Man** (Fire Champion) | `agreed` | Acquired persistently on qualifying Eclipse (`championPatronId`, `+1` element) |
| `04` | **Sun Lighthouse** | `agreed` | **The Split Moon Tower** | `agreed` | Lighthouse reveals all hands / hides Veil; Tower doubles Fire burn up to 6 cards |
| `05` | **The Hidden Garden** | `working` | **Garden Gates** | `agreed` | Hidden Garden expands Earth reorder (+1/+2); Garden Gates restricts Days/Veil access to top-only & blocks Board Earth |
| `06` | **The Rising Star** | `experimental` (OFF) | **The Falling Star** | `experimental` (OFF) | Feature-flagged off by default (`+1` Red / Black elements) |
| `07` | **The Tree of Life** | `agreed` | **Death / Rebirth** | `agreed` | Tree of Life `+1` Water reach; Death/Rebirth allows Water Veil → Board resurfacing |
| `08` | **Pangaea** | `agreed` | **The Merkabah** | `open` (OFF) | Pangaea connects shared resources/evolution; Merkabah disabled until finalized |
| `09` | **Dual Harmony Creator** | `open` (OFF) | **The Shekhinah** | `agreed` | Shekhinah opens Market every turn; Dual Harmony Creator disabled until finalized |

### 2.6 Open Game-Design Decisions (Tracked Outside UI Rescaffold)
1. **Level 2 Eclipse Pairing Policy:** `paired_number` (exact Sun `N` + Moon `N`, 5.9% pair match rate) vs `any_sun_moon_opposite_realm` — needs a 1,000-game paired simulation study.
2. **Gatekeeper Entropy Cycle (`Moon 0` / `Sun 0`):** Lock countdown turn length and exact rescue trigger before enabling `moonSunCycle`.
3. **Experimental Majors (`06`, `08 Moon`, `09 Sun`):** Enable one at a time after core Level 2 balance is measured.
4. **Champion Patronage vs Physical Removal:** Currently persistent patronage (`championPatronId`), preserving 92-card conservation cleanly.

---

## 3. Target UI Rescaffold Architecture: Adam Douglas's CRT Workstation

### 3.1 Conceptual Framing
The entire application is **Adam Douglas's retro-celestial CRT game-design terminal (`AD-OS // NEXUS INDEX`)** — an in-universe workstation built by the protagonist/game designer to test, catalog, and play *Nexus Eclipse*.

A persistent, slim **Hardware CRT Channel Bar** sits along the top bezel (never competing with the tabletop) with three primary channels:

| Channel | Label | Primary Audience & Purpose |
|---|---|---|
| **`CH-00`** | **BOOT / HOME** | Diegetic CRT splash + Workstation Hub: launch `PLAY`, browse `GUIDE`, open `ADMIN`, or resume a saved session. |
| **`CH-01`** | **`PLAY`** | **Pure, clutter-free tabletop game.** Zero preset dropdowns, zero seed textboxes, zero rule-flag badges. Just huge tarot art, tactile turn flow, celestial pacing/hourglass cue, and toggleable **Adam Douglas Advisor** portrait dock. |
| **`CH-02`** | **`GUIDE`** | **Adam Douglas's Living Index.** Searchable, hyperlinked CRT encyclopedia of all 92 cards, Level 2 Major abilities, paired counterparts, interactive rulebook chapters, visual mechanics diagrams (Evolution / Eclipse / Triangulation / Element Cycle), and playable guided tutorial drills. |
| **`CH-03`** | **`ADMIN`** | **Engine & Balance Workbench.** Rules Editor, Batch Simulation Lab, God Mode Inspector, Event Log, Deterministic Timeline Replay, Save Manager, Seed & Preset Controls, JSON Import/Export. |

### 3.2 Visual & Spatial Principles
1. **CRT Chrome Outside, Razor-Sharp Art Inside:** Scanlines, subtle phosphor glow, monospace headers, and hardware channel indicators frame the console chrome — **never blurring or dulling `.tarot-card` or `.card-back-frame` artwork**.
2. **Card Art is Hero (`PLAY` Canvas Budget at `1440×900`):**
   - Desktop board cards: **`192×320`** (or larger when `PLAY` header drops dev clutter!).
   - Desktop hand cards: **`176×294`**.
   - 2-Slot Parallel fan: **`136×226`** with unmistakable **`★ ACTIVE · LEAD`** (golden lift) vs **`◇ ANCHOR`** (recessed slate) vs **`⏳ DORMANT`** states.
   - Effortless inspection: click any idle face-up card, right-click any card, or press `⤢ Zoom`.
3. **Purposeful Pacing Cue (Hourglass / Celestial Dial):**
   - Placed in the `PLAY` header/rail strictly as a **diegetic turn & dormancy indicator** (tracks Round · Turn · Phase step + pulses softly when a Parallel Major is counting down its 1-turn dormancy or when the Bot is thinking) — never floating randomly as empty decoration.
4. **Adam Douglas Advisor (Character-Driven Coaching):**
   - Lives cleanly as a collapsible side/top CRT feed with Adam's portrait, live board-zone spotlighting, proactive hand-aware suggestions, and interactive topic walkthroughs (`Evolution`, `Eclipse`, `Elements`, `Triangulation`, `Readings`).

### 3.3 Proposed Target Folder Structure (`src/ui/`)
```text
src/
├── engine/              # FROZEN — pure rules, reducer, visibility, major-registry
├── sim/                 # FROZEN — bots, strategic agent, batch runner
└── ui/                  # CLEAN RESCAFFOLD replacing monolithic src/app/
    ├── styles/
    │   ├── tokens.css   # Color, typography, spacing, phosphor & realm tokens
    │   ├── crt.css      # Hardware bezel, channel rail, scanline chrome (art-safe)
    │   ├── cards.css    # TarotCard, CardBack, Parallel Lead/Anchor, Zoom modal
    │   ├── play.css     # Clutter-free tabletop & Adam Douglas Advisor dock
    │   ├── guide.css    # Living Index split-pane codex & hyperlinked rulebook
    │   └── admin.css    # Workbench, Rules Lab, Sim Lab, Timeline Replay
    ├── shell/
    │   ├── CrtWorkstation.tsx   # Bezel, channel switcher (HOME | PLAY | GUIDE | ADMIN)
    │   ├── BootSplash.tsx       # Short skippable CRT boot / Sun-Moon crest
    │   └── WorkstationHome.tsx  # CH-00 Hub (Continue, Play, Guide, Admin)
    ├── shared/
    │   ├── TarotCard.tsx
    │   ├── CardBack.tsx
    │   ├── CardZoomModal.tsx
    │   └── CelestialHourglass.tsx
    ├── play/
    │   ├── PlayChannel.tsx      # Owns live match loop (no admin/lab clutter!)
    │   ├── SharedBoard.tsx
    │   ├── PlayerStatusRail.tsx
    │   ├── ActionBar.tsx
    │   └── AdamAdvisorDock.tsx  # Portrait + interactive walkthroughs + zone spotlights
    ├── guide/
    │   ├── GuideChannel.tsx     # Split-pane Living Index (Cards + Rules + Tutorials)
    │   ├── CardCodexView.tsx    # 92 cards + 4 backs + Level 2 abilities + paired links
    │   ├── RulebookIndex.tsx    # Hyperlinked rules chapters + interactive diagrams
    │   └── GuidedDrillsView.tsx # Launch Tutorial 1.1 / 1.2 / 1.3 / Full Guided Match
    └── admin/
        ├── AdminChannel.tsx     # Preset/Seed switcher, God Mode, Saves, Export/Import
        ├── RulesWorkbench.tsx
        ├── SimLabWorkbench.tsx
        └── ReplayInspector.tsx
```

---

## 4. Bespoke Graphic Asset Shopping List (High-ROI Visual Upgrades)

These 4 targeted assets will elevate the rescaffold dramatically beyond what pure CSS can achieve:

1. **Adam Douglas CRT Portrait (3 expressions, `256×256` PNG/WebP):** Neutral / Thinking, Pointing / Explaining, Excited / Eclipse — monochrome phosphor-tinted or low-poly portrait matching the deck's art language.
2. **Custom Suit & Element SVG Pack (12 crisp vector icons):** Sunlight (`Roses`, `Vines`, `Vessels`, `Crystals`), Moonlight (`Air`, `Fire`, `Water`, `Earth`), plus `Sun`, `Moon`, `Eclipse`, and `Hourglass` glyphs to replace raw OS emojis.
3. **Engraved Table Mat Slot Sigils (5 subtle SVG watermarks):** Faint geometric sigils inside empty `Deck of Days`, `Left · Event`, `Center · Target`, `Parallel`, and `The Veil` frames.
4. **Optional CRT Hardware Bezel Accents:** Subtle power LED, embossed `AD-OS // NEXUS` nameplate, and tactile channel switch styling.

---

## 5. Verification Gate for the Rescaffold Branch

When executing the rescaffold on `feature/adam-douglas-crt-ui`:
- [ ] Zero changes required to `src/engine/` or `src/sim/` (all 129 Vitest tests remain 100% green).
- [ ] All existing Playwright E2E acceptance journeys (`classic-mvp`, `r1-acceptance`, `big-card-ui`) pass cleanly (updating selectors only where dev controls intentionally move to `CH-03 ADMIN`).
- [ ] Visual screenshot review at `1440×900` and `1280×800` for `CH-00 HOME`, `CH-01 PLAY`, `CH-02 GUIDE`, and `CH-03 ADMIN`.
