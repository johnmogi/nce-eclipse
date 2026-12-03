# 03 · New Public Front End Rescaffold Spec, Visual Critique & Integration Blueprint

This document bridges the **new illustrated game concept screens**, `eclipse-designer-blueprints.html`, and the **frozen Nexus Central Engine** so the incoming developer can execute the UI rescaffold cleanly without missing gameplay rules or introducing visual regressions.

---

## 1. Visual Concept Assessment: What to Keep vs. Critical Pitfalls to Fix

### Strengths to Preserve (from the 10 Concept Screens)
1. **Adam Douglas's Austin Bedroom Portal (`Adam Douglas` screen with beige CRT overflowing into the sunlit river):** This solves the CRT-vs-Tarot tension brilliantly — Adam's CRT workstation is the framing portal, and playing the game steps through the screen into the sunlit/nocturnal world.
2. **Intimate First-Person Reading Theatre (`Good.` screen):** Rival seated across a deep indigo-blue felt table, one calm eclipse-lit face-down card in focus, crisp `Follow GOOD` / `Discard & redraw` buttons below. Zero noise.
3. **Visual Teaching Over Text Walls:**
   - Adam Douglas portrait + handwritten notepad sketch (`Center ← Good / Rival`) is vastly more approachable than a SaaS banner.
   - `Anchor` vs. `Active Lead` curved flow rings visually explain the 2-slot Parallel rule at a glance.
   - `Sun Lighthouse` linked by a luminous thread to `Split Moon Tower` inside pointed vesica portals makes Eclipse pairings instantly intuitive in the Living Guide.

### 5 Engineering & UX Traps to Resolve Before Implementing
Every incoming developer MUST address these 5 gaps between the AI concept art and the real playable engine:

| # | Gap in Concept Mockups | Why It Breaks Real Play | Required Solution in Rescaffold |
|---|---|---|---|
| **1** | **Busy painted rivers behind active Play cards** | Your real 92 low-poly cards (`public/cards/sm/`) are richly detailed, high-saturation illustrations. Placing them directly over an equally busy painted landscape destroys figure-ground contrast. | Keep panoramic painted art for **Home / New Match / Adam's Room / Guide margins**, and use a **deep, low-contrast indigo/velvet table surface** (like the `Good.` screen) behind active Play cards so the card art pops. |
| **2** | **Gouache storybook UI vs. faceted low-poly card art** | Concept cards are painted gouache; the real 92-card production deck is crisp low-poly digital art. | Composite 5 real WebP cards from `public/cards/sm/` onto your dark-gold UI frame FIRST to tune border sheen, corner radius, and background contrast before finalizing all screen backgrounds. |
| **3** | **Missing mandatory gameplay HUD on Play mockups** | Play mockups omit: **Lineage Rank/VP (`Ace → Rank X / 9`)**, **Eclipse Trophy count (`0/3`)**, **Persistent Champion badge**, **Barrier/Trial VP reconciliation math**, **Elemental intervention toggle**, and **card corner indices (`9♣`, `3 VP`)**. | Include a compact, always-readable **Player Lineage & Eclipse Rail** (top & bottom edge) + crisp **Card Corner Index overlays** + inline **Barrier/Trial cost pill** when `eventReality === 'barrier' \| 'trial'`. |
| **4** | **Event+Target and Parallel shown on separate screens** | One mockup shows `Event + Target` (no Parallel); another shows `Anchor + Active Lead` (no Event/Center). In the real engine, **all 3 board slots (`Event`, `Center`, `Parallel [1–2]`) exist simultaneously!** | Keep a persistent 5-zone tabletop (`Days` · `Event` · `Center` · `Parallel [2]` · `Veil`), and use **focus-dimming / gentle scale emphasis** during a Reading or Parallel arrival rather than hiding active zones. |
| **5** | **AI-invented deck labels & face-down Veil** | Concept art shows `"Eclipse Deck"`, `"Convergence Deck"`, `"Dusk"`, and a face-down Moon back on `"Veil"`. | Follow engine canon: **one 92-card double deck (`Sunlight` + `Moonlight`)** with **4 painted backs** (`sun-minor`, `moon-minor`, `sun-major`, `moon-major`). **The Veil is FACE-UP by default** (showing `view.veil[view.veil.length - 1]`), flipping face-down ONLY when `view.zoneVisibility.veil === 'hidden'` (*Sun Lighthouse*). |

---

## 2. Screen-to-Engine Mapping (Public Front End Destinations)

| Destination | Purpose | Engine Data & Commands Used |
|---|---|---|
| **1. Adam's Room / Landing Home** | Entry portal (`Play Eclipse`, `Learn the game`, `Resume`, `The Decks / Guide`, email signup, unobtrusive `Back Office` dev link) | `listSavedSessions()` (show Resume only when saves exist); `CARD_BACK_ART_URLS` + `getVisualCardArt('SUN-MAJ-00')` / `'MOON-MAJ-00'` |
| **2. New Match Setup** | Clean flavor picker (`Classic 48` · `Sun & Moon 92` · `Quick Eclipse`), seat mode (`Solo vs Bot` · `2P Hotseat`), collapsible `Advanced` seed override | `RULESET_PRESETS['poker-proto-e']`, `RULESET_PRESETS['nexus-92-sun-moon']`, `RULESET_PRESETS['poker-proto-e-quick']`, `createGame()` |
| **3. Play Tabletop** | Full game loop across all 14 phases with zero dev chrome | `projectView()`, `dispatch()`, `runOneAutomatedStep()`, `evaluateReconciliation()`, `elementalTargeting.ts`, `buildEclipsePresentationQueue()` |
| **4. Learn (Guided Opening)** | Exact same Play table layout + deterministic opening fixture + Adam Douglas portrait & sketchbook callouts that advance on real player moves | Same engine loop with deterministic `CreateGameOptions` fixture (see `02_ENGINE_API...md §7`) |
| **5. Living Guide (`Cards · Rules · Examples`)** | Searchable 92-card Codex (with vesica Eclipse counterpart link & Level 2 ability block), rule chapters, Adam's footnotes, `"Practice on table"` / `"Back to match"` | `NEXUS_92_MASTER`, `LEVEL2_MAJOR_BY_ID`, `getVisualCardArt()`, `docs/PLAYER_RULEBOOK.md` content |
| **6. Overlays (4)** | `Match Menu` (Resume/Save/Preferences/Home), `Saved Matches`, `Preferences` (CRT frame toggle, Motion, Hints, Audio, Back Office link), `Card Detail Zoom` (`lgUrl` 720w + ability + counterpart) | `saveSessionRecord()`, `listSavedSessions()`, `deleteSavedSession()`, `getMajorSpec()` |
| **7. Hotseat Privacy Handoff** | Full-table curtain shown in `2P Hotseat` whenever active viewer switches before showing private Hand or private Reader peek (`AWAITING_READING`) | Triggered in UI whenever `controlMode === 'hotseat'` and required actor (`currentReading.readerId` or `activePlayerId`) changes |

---

## 3. Recommended Minimal Session Hook Pattern (`src/frontend/hooks/useNexusGame.ts`)

Use this clean, proven loop so the new Front End never drifts from engine guarantees:

```ts
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createGame,
  dispatch,
  evaluateReconciliation,
  projectView,
  replay,
  type Command,
  type CreateGameOptions,
  type GameState,
  type Ruleset,
  type Viewer
} from '../../engine/index.js';
import {
  advanceAutomatedStepsUntilHumanTurn,
  getAutomatedActorId,
  runOneAutomatedStep,
  type HumanVsBotConfig
} from '../../sim/botController.js';
import { buildEclipsePresentationQueue } from '../../app/presentationSequence.js';
import { createSessionId, saveSessionRecord } from '../../app/storage.js';

export function useNexusGame(initialRuleset: Ruleset, initialSeed: string, config: HumanVsBotConfig) {
  const [liveState, setLiveState] = useState<GameState>(() => {
    const fresh = createGame(initialRuleset, initialSeed);
    return config.mode === 'human-vs-bot'
      ? advanceAutomatedStepsUntilHumanTurn(fresh, config, 8).state
      : fresh;
  });
  const [sessionId, setSessionId] = useState(() => createSessionId('auto'));
  const [bootCommands, setBootCommands] = useState(() => liveState.commandHistory.length);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [eclipseQueue, setEclipseQueue] = useState(() => [] as ReturnType<typeof buildEclipsePresentationQueue>);

  const viewer: Viewer = useMemo(() => {
    if (config.mode === 'human-vs-bot') {
      return { role: 'player', playerId: config.humanPlayerId };
    }
    const actor =
      liveState.phase === 'AWAITING_READING' && liveState.currentReading
        ? liveState.currentReading.readerId
        : liveState.activePlayerId;
    return { role: 'player', playerId: actor };
  }, [config.mode, config.humanPlayerId, liveState.phase, liveState.currentReading, liveState.activePlayerId]);

  const view = useMemo(() => projectView(liveState, viewer), [liveState, viewer]);

  // Send a human command & detect staged Eclipse presentation beats cleanly
  const sendCommand = useCallback(
    (cmd: Command) => {
      const prevView = projectView(liveState, viewer);
      const res = dispatch(liveState, cmd);
      if (!res.ok) {
        setErrorMessage(res.error.message);
        return false;
      }
      setErrorMessage(null);
      const nextView = projectView(res.state, viewer);
      const queued = buildEclipsePresentationQueue(prevView, nextView);
      if (queued.length > 0) setEclipseQueue(queued);
      setLiveState(res.state);
      return true;
    },
    [liveState, viewer]
  );

  // Drive Bot automatically one beat at a time while no Eclipse spotlight is open
  useEffect(() => {
    if (eclipseQueue.length > 0) return;
    const botId = getAutomatedActorId(liveState, config);
    if (!botId) return;
    const timer = window.setTimeout(() => {
      const prevView = projectView(liveState, viewer);
      const stepped = runOneAutomatedStep(liveState, config);
      if (!stepped) return;
      const nextView = projectView(stepped.state, viewer);
      const queued = buildEclipsePresentationQueue(prevView, nextView);
      if (queued.length > 0) setEclipseQueue(queued);
      setLiveState(stepped.state);
    }, 550);
    return () => window.clearTimeout(timer);
  }, [liveState, config, viewer, eclipseQueue.length]);

  // Auto-save strictly after >= 1 post-boot move
  useEffect(() => {
    if (liveState.commandHistory.length <= bootCommands) return;
    void saveSessionRecord({
      id: sessionId,
      label: `${liveState.seed} · R${liveState.round} T${liveState.turn}`,
      kind: 'auto',
      seed: liveState.seed,
      ruleset: liveState.ruleset,
      commands: liveState.commandHistory.map((r) => r.command),
      round: liveState.round,
      turn: liveState.turn,
      phase: liveState.phase,
      stateHash: liveState.stateHash,
      updatedAt: new Date().toISOString()
    });
  }, [liveState, sessionId, bootCommands]);

  const startNewMatch = useCallback(
    (ruleset: Ruleset, seed: string, options?: CreateGameOptions) => {
      const fresh = createGame(ruleset, seed, options);
      const ready =
        config.mode === 'human-vs-bot'
          ? advanceAutomatedStepsUntilHumanTurn(fresh, config, 8).state
          : fresh;
      setSessionId(createSessionId('auto'));
      setBootCommands(ready.commandHistory.length);
      setEclipseQueue([]);
      setErrorMessage(null);
      setLiveState(ready);
    },
    [config]
  );

  return { view, liveState, sendCommand, startNewMatch, errorMessage, eclipseQueue, setEclipseQueue };
}
```

---

## 4. Known Engine Scope Boundaries (Do Not Surprise the Incoming Developer)

1. **2-Player Live Today (`playerCount: 2`):** Both `Solo vs Bot` and `2P Hotseat` are 100% engine-supported. **3–4 Players (1 vs 3 bots)** is a future engine milestone requiring rule locks on Reader rotation order, advice visibility, Market pairing, and Eclipse count scaling — design the Front End cleanly for 2P now with room to add West/East seats later.
2. **Open Level 2 Balance Items (Configurable in `Ruleset`, Owned by Back Office):**
   - `majorEclipsePairingPolicy`: currently `'paired_number'`; `'any_sun_moon_opposite_realm'` is implemented and ready for a 1,000-game comparative sim.
   - Experimental Majors (`SUN-MAJ-06`, `MOON-MAJ-06`, `MOON-MAJ-08`, `SUN-MAJ-09`) remain disabled via `ruleset.features.majorEffects` flags.
   - Gatekeeper Entropy Cycle (`SUN-MAJ-00` / `MOON-MAJ-00` in `reserve`) awaits final countdown turns + rescue trigger rules.
3. **Mailing List / Storefront:** Pure presentation-layer addition on Home & End-of-Match; no backend exists in this local-first Vite repository yet (wire to Formspree / Beehiiv / Mailchimp webhook or custom endpoint when ready).

---

## 5. Acceptance Checklist for the Next Developer's Rescaffold PR

- [ ] `src/engine/` and `src/sim/` remain **unchanged** (`npm test` passes 19/19 suites, 129/129 tests).
- [ ] Existing Back Office stays fully functional at `/?backoffice=1` and `/?table=1` (`npm run test:e2e` passes all existing Back Office acceptance tests).
- [ ] New Front End renders cleanly at `/` with zero CSS bleed from `src/app/styles.css`.
- [ ] All 92/92 real low-poly WebP cards + 4 painted backs display crisply with readable corner indices (`rank`, `suit`, `VP`) over darkened play-table felt.
- [ ] All 14 engine phases (including Selectable Target, Revealed-Board Elemental Intervention, Earth Peek Reorder, 2-Slot Parallel Lead/Anchor, Rank 7–9 Major Contention, Trading Market, and Staged Eclipse Spotlight) are playable end-to-end without soft-locking.
- [ ] 2P Hotseat displays a privacy handoff curtain before revealing private hands or private Reader peeks.
- [ ] `npm run typecheck && npm test && npm run build && npm run test:e2e` all pass green.
