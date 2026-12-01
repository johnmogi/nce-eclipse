# Nexus Eclipse — Big-Card UI & 92-Card Sun & Moon Graphics Plan

> [!IMPORTANT]
> **Readiness Verdict Before Writing Any UI Code:**  
> The **48-Card Classic engine is stable and ready for the Big-Card UI overhaul** (`113/113` Vitest passing, `22,000+` strategic simulation games with `0` invariant/replay failures).  
> However, **two critical gaps must be handled intentionally BEFORE trying to drop all 92 Sun & Moon cards into gameplay:**
> 1. **Engine Ruleset Gap:** The 92-card Sun & Moon deck (`72` Minors across 2 realms + `20` Sun/Moon paired Majors) is a **new gameplay ruleset (Milestone F)**, not just a visual skin on the 48-card Classic deck. Decouple **Visual UI & Card Art** from **92-Card Rules Mechanics** so you can play with large, gorgeous illustrated cards immediately while designing/balancing the 92-card ruleset cleanly.
> 2. **Asset Inventory & Web Payload Gap:** On disk in `C:\P6\finals\`, you have **20/20 Majors** (`MASTER_DECK`, 100% ready) and **~49/72 Champion Minors** (with `~23` Minors still missing Champion art, concentrated in `vines`, `crystals`, `earth`, `water`, `vessels`), plus **no finalized Card Back PNGs yet** — and each raw master PNG is **3.4–4.3 MB** (`~350 MB` raw for 92 cards!). We need a fast automated **WebP asset pipeline** (`~4 MB` total for all 92 cards) + graceful framed fallback art for incomplete Minors.

---

## 1. Stabilization Prerequisites (Lock Before UI Coding Starts)

Do these **3 quick gates first** so we never rebuild polished UI twice:

1. **Lock Core Classic Rules Decisions (5-minute call from your playtest):**
   - **Branch merge:** Keep `feature/selectable-reading-target` (merge into `re-scaffold`), keep it as an optional toggle, or discard it?
   - **Default Reader Reward:** Keep `Delayed Tier-1 Elemental Bonus` (richer elemental play) or switch to `Event-Card Reward` (stronger evolution)?
   - **Default Catalyst:** Keep `OFF` (recommended by the 10,000-game study) and set the Rules panel's default experimental count to `3` instead of `9`?
2. **Run Playwright E2E Gate on the Locked Branch:** Confirm all end-to-end browser tests pass green before touching table CSS/layout so every interactive flow is regression-protected.
3. **Freeze the Table Interaction Contract:** Keep all `data-testid` attributes and `ProjectedGameView` bindings intact while replacing compact dev tiles with large illustrated tarot cards.

---

## 2. Actual 92-Card Asset Inventory (Audited on Disk in `C:\P6`)

Source of truth: [NEXUS_92_MASTER.json](file:///C:/P6/NEXUS_92_MASTER.json) (`92` cards = `20` Majors + `72` Minors across 8 lineages).

| Category | Expected Cards | Ready on Disk (`C:\P6\finals\`) | Status & Gap |
| :--- | :---: | :---: | :--- |
| **Sun & Moon Majors (`00–09`)** | **20** (10 Sun + 10 Moon) | **20 / 20** in `finals/majors/MASTER_DECK/` | **100% Art Ready** (`3.0–4.3 MB` PNG each — needs WebP resize) |
| **Sunlight Minors — Air (`Roses`)** | 9 (Ace–9) | `11` files in `minors/CHAMPIONS/roses/` | Full coverage (verify exact 1–9 mapping) |
| **Sunlight Minors — Fire (`Vines`)** | 9 (Ace–9) | `3` files in `minors/CHAMPIONS/vines/` | **~6 ranks missing Champion art** |
| **Sunlight Minors — Water (`Vessels`)** | 9 (Ace–9) | `7` files in `minors/CHAMPIONS/vessels/` | **~2 ranks missing Champion art** |
| **Sunlight Minors — Earth (`Crystals`)** | 9 (Ace–9) | `2` files in `minors/CHAMPIONS/crystals/` | **~7 ranks missing Champion art** |
| **Moonlight Minors — Air** | 9 (Ace–9) | `10` files in `minors/CHAMPIONS/air/` | Full coverage (verify exact 1–9 mapping) |
| **Moonlight Minors — Fire** | 9 (Ace–9) | `9` files in `minors/CHAMPIONS/fire/` | Full coverage (verify exact 1–9 mapping) |
| **Moonlight Minors — Water** | 9 (Ace–9) | `5` files in `minors/CHAMPIONS/water/` | **~4 ranks missing Champion art** |
| **Moonlight Minors — Earth** | 9 (Ace–9) | `2` files in `minors/CHAMPIONS/earth/` | **~7 ranks missing Champion art** |
| **Card Backs** | **3–4 Backs** | **0 finalized back PNGs** (currently procedural CSS in `CardBack.tsx`) | **Needs graphic design/generation:** Minor Back (or Sun Minor + Moon Minor), Sun Major Back, Moon Major Back |

---

## 3. Big-Card Tabletop UI Blueprint

The current dev console squeezes cards into tiny `~80×115px` tiles surrounded by developer telemetry bars. The real game UI flips the visual hierarchy: **the cards ARE the table.**

### 3A. Exact Card Proportions & Sizing (Tarot Ratio `1 : 1.67`)

| Table Zone | Current Dev Size | New Big-Card Size (Desktop `1440×900+`) | Behavior & Affordance |
| :--- | :---: | :---: | :--- |
| **Shared Board (`Event`, `Center`, `Parallel`)** | ~86 × 120 px | **176 × 294 px** *(~2.2× larger!)* | Hero centerpiece of the viewport. Crisp illustrated art, glowing rim highlights when targetable (`Earth`, `Fire`, `Left/Center Pick`), animated Eclipse resonance aura. |
| **Player Hand (Active Fan / Row)** | ~96 × 132 px | **150 × 250 px** *(lifts to `168 × 280 px` on hover!)* | Overlapping curved fan or spaced 5-card tray pinned at bottom; selected sacrifice/elemental card lifts `+18px` with clear badge (`Sacrifice +2 VP` / `Play Fire Tier 2`). |
| **Deck of Days & Veil Stacks** | ~84 × 116 px | **148 × 246 px** | 3D stacked card depth (`box-shadow` layers reflecting remaining deck height), crisp count pill (`24 left`), clicking opens clean drawer/fan for Immediate Future `#1–#3` or Veil history. |
| **Lineage Anchor (Player HUD)** | text pill only | **68 × 114 px** mini card + Rank track `1→9` | Shows your actual current Lineage artwork beside your name + Eclipse Trophy pips (`☀ +2`, `☀ +3`) without eating vertical table space! |
| **Card Lightbox / Hover Zoom** | none | **360 × 600 px** (full high-res WebP) | Right-click or hold/hover `🔍` on ANY visible card (Board, Hand, Veil, Lineage, Deck Gallery) to inspect full artwork, lore title, element dominance, VP, and effect text! |

### 3B. Reclaiming Vertical Space So Big Cards Fit Without Scrolling
1. **Collapse Dev Chrome into Top-Right Drawer (`⚙ Tools`):** Move Seed input, Preset selector, Rules editor, Simulation Lab, and Admin Inspector strictly behind the top bar so `90%+` of the viewport is pure dark velvet/obsidian tabletop.
2. **Compact Single-Row Opponent + Player Strip:** Replace the tall 2-card identity boxes with sleek horizontal HUD strips (`56px` tall) showing Primary Ace, Lineage mini-card + Rank, Hand count pips, Eclipse trophies, and clickable Free Reader Bonus pills.
3. **Contextual Floating Action Bar (Below Shared Board):** Keep the active decision (`Point Left/Center`, `Follow GOOD / Ignore`, `Reconcile`, `End Turn`) as a tight, high-contrast 1-line strip directly between the Shared Board and your Hand — zero eye travel!
4. **Sequential Eclipse & Reveal Choreography:** With `176 × 294 px` illustrated cards on the Board, the existing 4-beat sequential Eclipse presentation (`trigger → arrival → paused spotlight → veil transfer`) becomes genuinely cinematic — showing the two full-art Sun/Moon Courts side-by-side in the spotlight before moving them to the Veil!

---

## 4. Card Graphics, Frame Grammar & Card Back Spec

### 4A. Unified Card Overlay System (Full-Bleed Art + Crisp Gameplay Indices)
Even when printed artwork already has decorative borders, gameplay at `150–176px` wide requires **instant glance readability** (especially in a 5-card hand!). Design a clean, non-intrusive **Gameplay Frame Overlay** (toggleable to "Pure Art" on Zoom):
- **Top-Left Corner Index:** Bold Rank numeral (`A, 2–9` or `0–IX` / `J, Q, K`) + high-contrast Element emblem (`♠ Air`, `♣ Fire`, `♥ Water`, `♦ Earth`) + Color ring (`Obsidian/Silver` for Black, `Crimson/Gold` for Red — or `Solar Gold` for Sunlight vs `Lunar Indigo` for Moonlight).
- **Top-Right VP Pip Badge (Minors) / Aura Badge (Majors):** `1 VP / 2 VP / 3 VP` diamond pip (color-coded: `1–3 Trial`, `4–6 Barrier`, `7–9 Treasure` subtle rim when revealed in Event!) or `+1 / +2 / +3 Aura` crest on Courts/Majors.
- **Bottom Plate:** Crisp card title (`THE SUN`, `FIVE OF AIR`, `ACE OF ROSES`) on a dark translucent scrim (`rgba(10,12,18,0.78)`) so text never clashes with artwork.
- **Graceful Fallback for Missing Minor Art:** Any of the ~23 Minors without finished Champion artwork renders a bespoke **ornate geometric Tarot vector frame** with its canonical title (`NEXUS_92_MASTER.json`), element sigil, Sunlight/Moonlight palette, and `"Artwork Pending"` tag in the Gallery — so all **92 cards render cleanly from Day 1**!

### 4B. Card Back Design System (Strictly Visibility-Safe!)
Card backs carry **gameplay information** in Nexus Eclipse (players MUST distinguish Minor backs vs. Major backs on the Deck of Days and Immediate Future `#1–#3`, without ever leaking card identity!):
1. **Classic 48-Card Mode (2 Backs):**
   - **Minor Back:** Deep nocturnal indigo/obsidian filigree with subtle crescent & compass lattice.
   - **Major / Court Back:** Burnished solar-gold & celestial eclipse ring — instantly recognizable at `#1–#3` of Immediate Future!
2. **Full 92-Card Sun & Moon Mode (3 or 4 Backs — Design Choice to Lock!):**
   - **Option 1 (3 Backs — Recommended for Gameplay Clarity):** Shared **Minor Back** (keeps Sunlight/Moonlight Minor realm hidden until revealed) + **Sunlight Major Back** (radiant gold solar sigil) + **Moonlight Major Back** (silver lunar crescent sigil) — letting players spot *which half* of an Eclipse pair is approaching in `#1–#3`!
   - **Option 2 (4 Backs):** Separate `Sun Minor`, `Moon Minor`, `Sun Major`, `Moon Major` backs — increases open information on Deck of Days (must be balance-tested!).

### 4C. Automated Web Asset Pipeline (Critical Before Committing Art)
- **Script (`scripts/build-card-assets.mjs` using `sharp`):**
  1. Reads a single deterministic `card-art-manifest.json` mapping each of the 92 card IDs (`SUN-MAJ-00`..`MOON-MIN-EARTH-09`) + `4` card backs to its approved source PNG in `C:\P6\finals\`.
  2. Outputs optimized WebP assets into `public/cards/`:
     - `public/cards/sm/<id>.webp` (`360 × 600 px`, quality `82`, ~40 KB each → **~3.7 MB total** for all 92 cards!)
     - `public/cards/lg/<id>.webp` (`720 × 1200 px`, quality `86`, ~140 KB each, lazy-loaded ONLY on zoom/lightbox!)
  3. Never copies raw `4 MB` master PNGs into the git repo or `dist/` bundle!

---

## 5. Decoupled 3-Phase Implementation Roadmap

| Phase | Scope | Deliverable | Risk |
| :--- | :--- | :--- | :---: |
| **Phase 0 — Lock & Stabilize** *(Next)* | Lock Classic default rules (merge/drop `feature/selectable-reading-target`, finalize Reader Reward & Catalyst OFF), run Playwright E2E gate. | Clean green `re-scaffold` baseline. | Low |
| **Phase 1 — Big-Card Tabletop UI + Art Pipeline** | Build `card-art-manifest.json` + WebP optimizer, generate/integrate Card Backs, redesign `SharedBoard` / `PlayTable` / `CardTile` to `150–176px` tarot cards + `360×600px` Hover Zoom, wire all **20/20 Majors + ~49/72 Minors** into a **92-Card Deck Gallery** AND an optional **Illustrated Sun & Moon Skin** for the playable 48-card Classic table! | Playable, gorgeous Big-Card UI immediately — zero engine risk! | Low |
| **Phase 2 — 92-Card Sun & Moon Ruleset (Milestone F)** | Implement `sun-moon-92` ruleset in `src/engine/` (72 Minors + 20 paired Majors), run 1,000-game `strategic-tactician` balance validation, then wire Major effects incrementally. | Full 92-card Sun & Moon gameplay verified with the same scientific rigor as 48-card Classic. | Medium (requires locking 5 rules below) |

### Five Questions to Lock Before Phase 2 (92-Card Gameplay)
*(You do NOT need to answer these to start Phase 1 Big-Card UI — only before coding the 92-card engine ruleset!)*
1. **Card Backs in 92-Card Mode:** `3` backs (`Shared Minor`, `Sun Major`, `Moon Major`) or `4` backs (`Sun Minor`, `Moon Minor`, `Sun Major`, `Moon Major`)?
2. **Evolution Across Realms (72 Minors):** Does Sunlight Air (`Roses`) evolve with Moonlight Air (`Air`), or do Sunlight (4 suits) and Moonlight (4 suits) act as the two "colors" (like Red vs. Black in Classic)?
3. **Deck Length / Pacing:** With `92` cards (nearly double `48`), do players draw from the full 84-card Deck of Days (longer ~18–22 turn game), or use a curated/split deck or Catalyst?
4. **Eclipse Pairs & Victory Threshold:** With `10` exact numbered Sun–Moon pairs (`00–09`, 1 partner each instead of 2 opposite-color partners in Classic!), should Eclipse Victory remain `3` Eclipses or adjust?
5. **Major Effects Rollout:** Start Milestone F with all 20 Majors using clean Aura + Sun/Moon Eclipse pairing first (to validate 92-card pacing cleanly), then layer unique per-pair `majorEffects` one pair at a time?
