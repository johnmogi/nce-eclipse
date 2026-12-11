# NEXUS ECLIPSE V2 — Architecture & Refactor Interview
### Pre-Blueprint Alignment for the Clean Next.js + TypeScript + Prisma + Vercel Rebuild

> **Why this interview exists:** V1 proved the game works (138 passing tests, 10,000+ zero-failure simulations, working 1·1·1 core board), **but** it grew brick-by-brick into a 4,490-line monolithic `reducer.ts` carrying 14 overlapping legacy presets and a developer-only Vite SPA.  
> Answering the decisions below lets us lock a **single, complete V2 Architecture Blueprint** before writing V2 code — eliminating the "400-patch drift" loop permanently.

For each question you will see:
- **V1 Lesson Learned** (why this decision actually matters in practice)
- **Neon's Objective Recommendation** (strong opinion, no sugarcoating)
- **Decision Prompt** (pick A / B / C or write your call in the Quick Answer Sheet at the end)

---

## ACT I · Repository Topology & Coexistence with V1

### Q1. Repo & Workspace Structure (Keep V1 Runnable Alongside V2)
- **V1 Lesson Learned:** Mixing engine code, simulation CLI, Back Office UI, and public player routes inside one flat `src/` folder makes every UI change risk engine regressions and forces Next.js bundling concerns into pure simulation code.
- **Neon's Objective Recommendation:** **Option A — pnpm / npm Workspace Monorepo** in a clean V2 repo (or isolated top-level workspace) while keeping the V1 repo (`nce-eclipse`) untouched and runnable as the live reference/Lab:
  ```text
  sunlight-house/                (Next.js + TypeScript + Prisma V2 monorepo)
  ├── packages/
  │   ├── engine/                # 100% pure TypeScript rules engine, catalog, invariants, replay, fixtures (ZERO React/Next/Prisma imports!)
  │   ├── bots/                  # Visibility-safe AI policies (strategic-tactician, bluffing-rival) + batch simulator CLI
  │   └── db/                    # Prisma schema, migrations, typed repositories (Match, Command, User, Consent, Lesson)
  └── apps/
      └── web/                   # Next.js App Router (Sunlight House, Adam's computer prologue, Learn, Play, Deck Gallery, Admin/Lab)
  ```
- **Decision:**
  - **A.** New clean V2 monorepo (`packages/engine`, `packages/bots`, `packages/db`, `apps/web`) — V1 stays frozen & runnable in `nce-eclipse` *(Strongly Recommended)*
  - **B.** Single Next.js repo with strict `src/engine/`, `src/server/`, `src/app/` folders (simpler tooling, slightly weaker import boundaries)
  - **C.** Build V2 inside the existing `nce-eclipse` repo on a V2 branch (riskier migration, mixes Vite + Next.js history)

---

### Q2. Engine Architecture Cleanup (Replacing V1's 4,490-Line `reducer.ts`)
- **V1 Lesson Learned:** V1's `reducer.ts` grew to 4,490 lines because every milestone (`l1-1`, `milestone-c`, `d1`, `poker-proto-e`, `nexus-92`, `track-c`) stacked `if/else` flags inside one giant `switch`. That is the #1 cause of edge-case bugs and slow iterations.
- **Neon's Objective Recommendation:** In `packages/engine` V2, split cleanly by domain into small, pure modules (`setup.ts`, `turns.ts`, `readings.ts`, `encounters.ts`, `elementals.ts`, `majors.ts`, `market.ts`, `nexus.ts`, `projection.ts`, `invariants.ts`, `replay.ts`) driven by a **strict, versioned `RulesetConfig` schema** (validated with Zod) — dropping dead V1 tutorial/prototype code paths (`l1-1`, `milestone-c`, `milestone-d1`, `poker-proto-c/d1`) while keeping **L0 Bicycle (48)**, **L1 Sun & Moon (92)**, **Lab Overrides**, and **Scripted Lesson Fixtures** first-class.
- **Decision:**
  - **A.** Clean-sheet modular V2 engine supporting **L0 Bicycle**, **L1 Sun & Moon**, **Lab settings**, and **Scripted Lessons** — drop obsolete V1 prototype branches *(Strongly Recommended)*
  - **B.** Port every V1 legacy preset (`l1-1` through `poker-proto-e`) verbatim into V2

---

## ACT II · Next.js App Router, Vercel Hosting & Database

### Q3. Postgres Host for Prisma on Vercel
- **V1 Lesson Learned:** Local JSON/browser state cannot protect hidden cards against DevTools inspection, cannot resume matches across devices, and cannot support verified email accounts or invite-only 2P matches.
- **Neon's Objective Recommendation:** **Neon Postgres** (native Vercel Marketplace integration, database branching per Vercel Preview PR so staging & preview deploys never touch production data, connection pooling out of the box for Vercel Serverless + Prisma).
- **Decision:**
  - **A.** **Neon Postgres** via Vercel integration *(Recommended)*
  - **B.** **Supabase Postgres** (also great if you want Supabase Storage/Auth later, though Prisma + Resend keeps auth simpler)
  - **C.** **Prisma Postgres** (managed Accelerate/Postgres directly from Prisma)

---

### Q4. API Boundary & Concurrency Model (Server-Authoritative Moves)
- **V1 Lesson Learned:** Any browser that receives raw `GameState` can inspect `days` and opponent hands in DevTools. Every command must be validated and applied server-side, returning **only** the caller's seat-masked `ProjectedGameView`.
- **Neon's Objective Recommendation:**
  - **Next.js Route Handlers (`/api/matches/[id]/commands`, `/api/lessons/...`, `/api/auth/...`)** with Zod request validation, optimistic concurrency lock (`WHERE id = ? AND revision = ?`), and atomic Prisma transactions.
  - **Why Route Handlers over Server Actions for game commands?** Clean JSON contracts, trivial to test with Vitest/Playwright/curl, clean HTTP status codes (`409 Conflict` on stale revision, `403 Forbidden` on wrong seat, `422 Unprocessable` on illegal move), and ready if a mobile app or external client ever talks to the API later.
  - **Transport for V2 Beta:** Pure request/response for Play vs. Bot and async Invite-Only 2P (simple 3–5s polling or refresh while waiting for opponent's turn; zero WebSocket/Vercel Serverless headaches). Add lightweight SSE/Pusher/Ably only when live 2P demands sub-second push.
- **Decision:**
  - **A.** Typed JSON Route Handlers + atomic `revision` locking + request/response first *(Strongly Recommended)*
  - **B.** Next.js Server Actions for all gameplay mutations
  - **C.** Add live WebSocket/Pusher/Ably real-time push in Closed Beta

---

### Q5. Persistence Model — Event-Sourced Command Log + Materialized Snapshot
- **V1 Lesson Learned:** Replaying from `seed + rulesetVersion + commands[]` makes every bug 100% reproducible and makes ruleset-version pinning effortless (old matches stay pinned to their exact ruleset snapshot even after you deploy a balance tweak).
- **Neon's Objective Recommendation:** Store **BOTH**:
  1. `Match` row: `id`, `mode` (`'bot' | 'invite_2p' | 'lesson'`), `status`, `seed`, `engineVersion`, `rulesetId`, `rulesetVersion`, `rulesetSnapshotJson`, `revision`, `latestStateJson`, `stateHash`, `winnerSeatIds`, timestamps.
  2. `MatchSeat` row: `matchId`, `seatIndex`, `playerId`, `userId` (nullable for bot/guest), `isBot`, `botPolicy`.
  3. `MatchCommand` append-only table: `(matchId, seqIndex)` unique, `actorPlayerId`, `commandJson`, `stateHashAfter`, `createdAt`.
  - Reads are O(1) from `latestStateJson` (projected via `projectView(state, { role: 'player', playerId })` before leaving the server!), while every match remains 100% replay-auditable from `MatchCommand`!
  - **Private Preview / Guest Lesson:** Keep the anonymous Turn-3 Lesson instant and auth-free via local pure `@eclipse/engine`, syncing lesson completion once signed in.
- **Decision:**
  - **A.** Snapshot + append-only `MatchCommand` log for full matches; anonymous Lesson runs locally via pure `@eclipse/engine` (and syncs completion once signed in) *(Strongly Recommended)*
  - **B.** Persist every Lesson step in Postgres too (adds DB writes for anonymous visitors)

---

## ACT III · Passwordless Auth, Email & GDPR / Spain LSSI Compliance

### Q6. Transactional Email Provider & Passwordless Auth Flow
- **Requirements Already Locked in Brief:** Passwordless email verification with a **6-digit code** (works across devices when mail is opened on phone!), explicit sign-in / sign-out, expired code + resend + change-email flows, **separate unchecked mailing-list opt-in**, consent audit trail, independent unsubscribe, and full account deletion (GDPR Art. 7 + Spain LSSI Art. 21).
- **Neon's Objective Recommendation:**
  - **Email Provider:** **Resend** (first-class Next.js/Vercel DX, clean React Email templates, separate transactional API vs. marketing Audience/Contacts sync — or **Brevo** if you already use Brevo for your mailing list!).
  - **Auth Mechanism:** Custom minimal passwordless auth in `packages/db` (`User`, `EmailCode` hashed with SHA-256 + 10-min TTL + max 5 attempts + resend cooldown, `Session` with HTTP-only `Secure` `SameSite=Lax` cookie) — **no bloated OAuth/Auth.js magic-link pitfalls**, 100% control over cross-device 6-digit codes and GDPR account deletion!
- **Decision:**
  - **A.** Custom minimal 6-digit code auth + Prisma `Session` + **Resend** *(Recommended)*
  - **B.** Custom minimal 6-digit code auth + Prisma `Session` + **Brevo** (or another provider you already use — please name it!)
  - **C.** Auth.js / NextAuth or Clerk/Supabase Auth

---

### Q7. Account & Unfinished Match Lifecycle
- **Decision needed before writing Prisma schema:**
  1. **How many concurrent active matches per signed-in player?** (Recommend: **1 active Bot match** + up to **3 active Invite 2P matches**; starting a new Bot match prompts *"Resume or Abandon current match?"*.)
  2. **Account deletion policy:** When a player deletes their account, hard-delete their `User`, `Session`, `EmailCode`, and `NewsletterConsent` PII, and anonymize their `MatchSeat.userId = null` (preserving any completed 2P opponent match history without PII). Confirm?
  3. **Newsletter platform:** Do you already have an existing mailing list tool (Substack, Mailchimp, ConvertKit/Kit, Brevo, Buttondown, Resend Audiences) that opted-in contacts should sync to, or start directly inside Postgres + Resend/Brevo?

---

## ACT IV · Assets, Media Pipeline & Domain Architecture

### Q8. Card Art & Painted Scene Hosting on Vercel
- **V1 Lesson Learned:** 92 cards × multiple sizes (thumbnail + detail WebP) + painted Sunlight House landscapes + Adam's computer prologue still/video can easily exceed git repo comfort (~50–150 MB) if high-res print/gouache exports are committed blindly.
- **Neon's Objective Recommendation:**
  - **Strict asset manifest keyed by engine Card ID (`SUN-MAJ-04`, `MOON-CRYSTALS-05`, etc.)** in `packages/engine` / `apps/web` — completely decoupled from print frame titles, with clean fallback tiers (`approved_gouache` → `lowpoly_candidate` → `procedural_svg_card`).
  - Store **optimized game-sized WebP** (e.g., `sm` ~320px + `lg` ~720px, total ~8–15 MB) in `apps/web/public/cards/` (instant Vercel Edge CDN, zero extra S3/R2 config), and put any **future prologue video** or ultra-high-res gallery originals on **Vercel Blob** or **Cloudflare R2**!
- **Decision:**
  - **A.** Optimized WebP game cards in `public/` + Vercel Blob / Cloudflare R2 for future video & high-res gallery zooms *(Recommended)*
  - **B.** Serve ALL card & scene art from Cloudflare R2 / Vercel Blob from Day 1
  - **C.** Keep everything inside `public/` for now

---

### Q9. Domain, Routing & Existing Site Audit
- **Requirements in Brief:** Sunlight House is the public home; `JohnMogi.com` stays the creator/portfolio site; reuse content from `sunlight.johnmogi.com` and `johnmogi.com/en/blog/sunlight-tarot-coming-update`; preserve links/redirects.
- **Decision needed for Next.js `app/` route tree:**
  1. **Target production domain for Sunlight House:** e.g., `sunlighthouse.com`, `sunlight.johnmogi.com`, `eclipse.johnmogi.com`, or TBD?
  2. **Exact top-level route structure** (confirm or edit):
     - `/` — Sunlight House (painted public threshold, plain intro, primary CTA `Open Adam's Computer`, secondary `Explore the Cards`)
     - `/computer` (or `/prologue`) — Adam's computer skippable prologue
     - `/learn` — Engine-driven Turn-3 Triangulation lesson (and future progressive lessons)
     - `/play` — Authenticated Play vs. Bot (+ future `/play/[matchId]` for invite-only 2P)
     - `/deck` & `/deck/[cardId]` — Public card archive (no login!) + optional mailing-list opt-in
     - `/world` — Cosmology & world overview
     - `/notes` — Field Notes / development journal
     - `/support` — Quiet public Support page
     - `/lab` (gated to admin/dev) — Simulation & Ruleset Lab (replaces V1 Back Office; keeps 2-Slot Parallel & Prepare & Lock experiments isolated!)
     - `/account` & `/privacy` — Sign-in/out, mailing consent toggle, independent unsubscribe, account deletion.
  3. **Preview URL host for Private Slice Ticket 1:** Deploy directly to a **Vercel Preview URL** (with Vercel Deployment Protection / password or unlisted preview URL)?

---

## ACT V · V2 Ruleset Canon & Backlog Locks (Killing the 400-Patch Loop)

Every item below is a **named V2 ruleset setting** — we will **NOT** hardcode guesses. Confirm your V2 starting defaults vs. Lab toggles:

### Q10. Reader Reward & Difficulty Settings (V2 Backlog — Preserved Untouched in Milestone 1)
- **Context:** Automatic Reader rewards on `BAD` advice / discard belong as an **explicit difficulty / ruleset setting** rather than hardcoded core automation.
- **Proposed V2 Settings (explicit on `RulesetConfig`):**
  1. `readerBadAdviceRewardPolicy`:
     - `'none'` — No automatic reward on `BAD` discard
     - `'on_replacement_claim_only'` — Blueprint §2.6: reward only if the recipient claims the replacement card (using the replacement card's element)
     - `'immediate_on_discard'` — Easier-difficulty / V1 legacy behavior (grants immediately on discard)
  2. `readerBonusPolicy`:
     - `'none'` (no automated free elemental bonus) | `'free_tier1_start_of_turn'` (Blueprint §2.6: offered once at start of next turn) | `'free_tier1_anytime'` (V1 behavior) | `'event_card_exchange'` (Take `<3` / Swap `≥3`)
  3. `selectableReadingTarget`: `false` (fixed Center default for simplicity) vs. `true` (optional digital setting).
- **Your V2 Default Call:** Which combination should be **V2 Core Default** vs. **Optional Difficulty / Lab Setting**?

---

### Q11. Full-Match Balance Knobs to Settle Before Closed Beta Freeze (NOT Blocking Milestone 1!)
Based on our verified 10,000-game 1-Slot vs. 2-Slot study (`eda83a4`):
- **1-Slot Core (`Event · Center · Parallel = 1·1·1`)** with `triangulationBeforeEclipse: true` is locked for Core; 2-Slot Parallel & Prepare & Lock overflow stay strictly in `/lab`.
- **Four concrete balance questions to resolve before freezing Closed Beta full-match rules:**
  1. **Eclipse Victory Threshold:** Under Hybrid Sun+Moon pairing in an 18-Major deck, `eclipseVictoryCount: 3` produced **85.1% Eclipse wins** (and **98.6%** if 1st Triangulation opens the Nexus) with **0% exhaustion**. Should Closed Beta test **4–5 Eclipses** or **5 Eclipse VP** (making Grand Mirror `+2 VP` twice as valuable as Standard `+1 VP`)?
  2. **14 vs. 18 Circulating Majors:** V1 uses 18 circulating Majors (`01–09` Sun & Moon); the voice blueprint discussed reserving the 4 Champions (`01`/`03` Sun & Moon) so **14 Majors circulate**. Should we run a labeled 1,000-game A/B comparing 14 vs. 18 before Closed Beta?
  3. **Anchored Event Major Resonance Tail:** Average is `1.13` free Resonance claims/game, but extreme games hit up to **21 free claims** when an Event Major sat undisturbed. Should an anchored Event Major stay unlimited (as now), OR expire/rotate after N turns or after 1 free Resonance claim?
  4. **Six Disputed L1 Major Effects & Moon 0 / Sun 0 Entropy:** Keep current V1 implementations during Closed Beta, or lock the voice-review versions (`01-Rules-Blueprint.md` §4, deferring full Split Moon Tower reversal) for V2 Engine Clean-Sheet?

---

## ACT VI · Team Workflow, Testing & Release Gates

### Q12. Testing & CI Discipline from Day 1
- **Neon's Objective Recommendation:** Enforce 4 automated CI gates on every PR in V2:
  1. `engine:test` — Vitest unit, dual-seat privacy, invariant, deterministic replay, and fixture regression tests.
  2. `db:test` — Prisma schema & repository integration tests (concurrency lock, auth code expiry/attempts, GDPR deletion, seat isolation).
  3. `sim:smoke` — Fast 50-seed smoke across both `strategic-tactician` and `bluffing-rival` (0 illegal commands, 0 invariant/replay failures).
  4. `web:e2e` — Playwright desktop (`1280×800`) + mobile (`390×844`) end-to-end tests covering Sunlight House → skip prologue → Turn-3 lesson (win + wrong-choice retry + dual-seat privacy) → and later auth + full bot match.
- **Decision:** Confirm these 4 CI gates, and confirm whether Neon owns `packages/engine`, `packages/bots`, `packages/db`, and `/api/*` while Codex UI owns `apps/web` routes & visual presentation (with Jarvis owning acceptance review & art manifest).

---

## Copy-Paste Quick Answer Sheet

Reply with your calls (even shorthand like `Q1: A, Q2: A...`) and I will turn this directly into the complete **V2 Technical & Database Blueprint**:

```text
Q1  (Monorepo vs single Next.js repo):
Q2  (Clean modular V2 engine — drop legacy V1 tutorials?):
Q3  (Postgres host — Neon / Supabase / Prisma Postgres):
Q4  (API — JSON Route Handlers + req/res first?):
Q5  (Persistence — Snapshot + Command log; anonymous local Lesson?):
Q6  (Email provider & Auth — Resend / Brevo / other):
Q7  (Match limits, account deletion, mailing list platform):
Q8  (Asset hosting — WebP in public/ + Blob/R2 for video?):
Q9  (Domain, route tree, Vercel Preview for Ticket 1?):
Q10 (Reader reward & Selectable Target — V2 Core defaults vs Difficulty settings):
Q11 (Closed Beta balance tests — Eclipse threshold, 14 vs 18 Majors, Resonance cap, L1 Major effects):
Q12 (CI gates & Neon / Codex UI / Jarvis ownership boundaries):
```
