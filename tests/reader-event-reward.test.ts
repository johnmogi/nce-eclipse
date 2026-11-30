import { describe, expect, it } from 'vitest';
import {
  checkInvariants,
  cloneRulesetWithOverrides,
  createGame,
  dispatch,
  projectView,
  replay,
  RULESET_PRESETS,
  type Command,
  type GameState
} from '../src/engine/index.js';
import { chooseFairBotMarketOffer } from '../src/sim/botController.js';
import { runSimulationBatch } from '../src/sim/runner.js';

const eventRewardRuleset = RULESET_PRESETS['poker-proto-e-event-reward']!;

function mustDispatch(state: GameState, command: Command): GameState {
  const res = dispatch(state, command);
  if (!res.ok) {
    throw new Error(`Command ${command.type} failed: ${res.error.code} — ${res.error.message}`);
  }
  return res.state;
}

describe('Experimental Ruleset — Reader Event-Card Reward (Take <3 / Exchange ≥3)', () => {
  it('1. GOOD + Claim when Reader holds < 3 cards: Reader takes resolved Minor Event freely, triggers mandatory evolution, and creates 0 delayed elemental bonuses', () => {
    let s = createGame(eventRewardRuleset, 'evt-rew-take-free', {
      startingElements: ['air', 'water'],
      overrideHands: [
        ['classic-earth-05', 'classic-fire-06', 'classic-water-08'],
        ['classic-fire-04', 'classic-earth-09'] // P2 (Water Red) holds 2 cards (< threshold 3)
      ],
      overrideDaysTop: [
        'classic-water-02', // T1 Event: 2♥ Trial (Air A♠ beats Water ♥ -> 0 sacrifices; 2♥ evolves Red Water P2 A♥->2♥!)
        'classic-earth-06', // T1 Center
        'classic-air-05'    // T1 Parallel
      ]
    });

    s = mustDispatch(s, { type: 'AdvanceToReading', playerId: 'p1' });
    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'good' });
    s = mustDispatch(s, { type: 'PursueCenter', playerId: 'p1' });
    s = mustDispatch(s, { type: 'ResolveEvent', playerId: 'p1', sacrificeCardIds: [] });

    // Paused for Reader (P2) to claim 2♥ freely (hand < 3) — NO delayed elemental bonus stacked!
    expect(s.phase).toBe('AWAITING_READER_EVENT_REWARD');
    expect(s.pendingReaderEventReward?.readerId).toBe('p2');
    expect(s.pendingReaderEventReward?.mode).toBe('take');
    expect(s.pendingReaderEventReward?.eventCardId).toBe('classic-water-02');
    expect(s.players[1]!.pendingReaderBonuses.length).toBe(0);
    expect(checkInvariants(s).ok).toBe(true);

    // P2 takes 2♥ -> immediately evolves A♥ -> 2♥ AND vacated Event slot immediately refills with a fresh concealed card!
    s = mustDispatch(s, { type: 'ResolveReaderEventReward', playerId: 'p2', action: 'take' });
    expect(s.phase).toBe('READY_TO_END_TURN');
    expect(s.board.event.length).toBe(1);
    expect(s.board.event[0]).not.toBe('classic-water-02');
    expect(s.eventRevealed).toBe(false);
    expect(s.players[1]!.lineage.rank).toBe(2);
    expect(s.players[1]!.evolutionsCompleted).toBe(1);
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('2. GOOD + Claim when Reader holds ≥ 3 cards: must exchange 1 hand card → Veil or decline (cannot free-take)', () => {
    let s = createGame(eventRewardRuleset, 'evt-rew-exchange', {
      startingElements: ['air', 'fire'],
      overrideHands: [
        ['classic-earth-05', 'classic-fire-06', 'classic-water-08'],
        ['classic-water-04', 'classic-earth-07', 'classic-water-09'] // P2 (Fire Black) holds 3 cards (>= threshold 3)
      ],
      overrideDaysTop: [
        'classic-air-08',   // T1 Event: 8♠ Treasure
        'classic-earth-06', // T1 Center
        'classic-water-05'  // T1 Parallel
      ]
    });

    s = mustDispatch(s, { type: 'AdvanceToReading', playerId: 'p1' });
    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'good' });
    s = mustDispatch(s, { type: 'PursueCenter', playerId: 'p1' });
    s = mustDispatch(s, { type: 'ResolveEvent', playerId: 'p1', sacrificeCardIds: [] });

    expect(s.phase).toBe('AWAITING_READER_EVENT_REWARD');
    expect(s.pendingReaderEventReward?.mode).toBe('exchange');

    // Free 'take' is rejected when hand >= 3
    const illegalTake = dispatch(s, {
      type: 'ResolveReaderEventReward',
      playerId: 'p2',
      action: 'take'
    });
    expect(illegalTake.ok).toBe(false);

    // Exchange 4♥ -> Veil to acquire 8♠ into P2's hand (hand size stays 3)
    s = mustDispatch(s, {
      type: 'ResolveReaderEventReward',
      playerId: 'p2',
      action: 'exchange',
      exchangeCardId: 'classic-water-04'
    });
    expect(s.phase).toBe('READY_TO_END_TURN');
    expect(s.veil).toContain('classic-water-04');
    expect(s.players[1]!.hand).toContain('classic-air-08');
    expect(s.players[1]!.hand.length).toBe(3);
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('3. BAD + Reject (Replace): reward defers until replacement encounter finishes and uses the FINAL resolved Minor Event card', () => {
    let s = createGame(eventRewardRuleset, 'evt-rew-bad-deferred', {
      startingElements: ['air', 'fire'],
      overrideHands: [
        ['classic-earth-05', 'classic-fire-06', 'classic-water-08'],
        ['classic-water-04', 'classic-earth-09'] // P2 holds 2 cards (<3)
      ],
      overrideDaysTop: [
        'classic-earth-07', // T1 Event: 7♦ Treasure
        'classic-water-03', // T1 Center (rejected to Veil!)
        'classic-air-05',   // T1 Parallel
        'classic-earth-04'  // Replacement Center drawn on DiscardCenter
      ]
    });

    s = mustDispatch(s, { type: 'AdvanceToReading', playerId: 'p1' });
    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });
    s = mustDispatch(s, { type: 'DiscardCenter', playerId: 'p1' });

    // NOT awarded mid-encounter! Still in AWAITING_EVENT_RESOLUTION with deferred reward recorded.
    expect(s.phase).toBe('AWAITING_EVENT_RESOLUTION');
    expect(s.deferredReaderEventReward?.readerId).toBe('p2');
    expect(s.deferredReaderEventReward?.trigger).toBe('bad_discarded');

    // Active player claims replacement Center -> NOW Reader (P2) is offered the final resolved Event (7♦)!
    s = mustDispatch(s, { type: 'ResolveEvent', playerId: 'p1', sacrificeCardIds: [] });
    expect(s.phase).toBe('AWAITING_READER_EVENT_REWARD');
    expect(s.pendingReaderEventReward?.eventCardId).toBe('classic-earth-07');
    expect(s.pendingReaderEventReward?.mode).toBe('take');

    // Reader declines -> 7♦ moves normally to the Veil
    s = mustDispatch(s, { type: 'ResolveReaderEventReward', playerId: 'p2', action: 'decline' });
    expect(s.phase).toBe('READY_TO_END_TURN');
    expect(s.veil).toContain('classic-earth-07');
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('4. Major Court anchored in Event is strictly excluded from Reader Event reward', () => {
    let s = createGame(eventRewardRuleset, 'evt-rew-no-major', {
      startingElements: ['air', 'fire'],
      overrideHands: [
        ['classic-earth-08', 'classic-fire-06', 'classic-water-08'], // P1 holds 8♦ Earth (3 VP)
        ['classic-water-04', 'classic-earth-09']
      ],
      overrideDaysTop: [
        'classic-earth-07',   // T1 Event
        'classic-water-05',   // T1 Center
        'classic-air-06',     // T1 Parallel
        'classic-air-king'    // Days #1: K♠ (Classic Court)
      ]
    });

    // Use Earth 8♦ to deliberately place K♠ into Event slot!
    s = mustDispatch(s, {
      type: 'StartEarthPeek',
      playerId: 'p1',
      sourceCardId: 'classic-earth-08',
      targetBoardSlots: ['event'],
      daysCount: 1
    });
    s = mustDispatch(s, {
      type: 'CommitEarthReorder',
      playerId: 'p1',
      newOrder: ['classic-air-king', 'classic-earth-07']
    });
    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'good' });
    s = mustDispatch(s, { type: 'PursueCenter', playerId: 'p1' });
    s = mustDispatch(s, { type: 'ResolveEvent', playerId: 'p1', sacrificeCardIds: [] });

    // Major Court K♠ stays anchored in Event; NEVER offered to Reader!
    expect(s.phase).toBe('READY_TO_END_TURN');
    expect(s.board.event).toEqual(['classic-air-king']);
    expect(s.pendingReaderEventReward).toBeNull();
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('5. Threshold-only variant (`event_card_threshold_only`) sends Event straight to Veil when Reader holds ≥ 3 cards', () => {
    const thresholdOnly = cloneRulesetWithOverrides(eventRewardRuleset, {
      readerBonusPolicy: 'event_card_threshold_only',
      readerEventFreeThreshold: 3
    });
    let s = createGame(thresholdOnly, 'evt-rew-thresh-only', {
      overrideHands: [
        ['classic-earth-05', 'classic-fire-06', 'classic-water-08'],
        ['classic-water-04', 'classic-earth-09', 'classic-water-06'] // 3 cards >= threshold
      ],
      overrideDaysTop: ['classic-air-08', 'classic-earth-06', 'classic-water-05']
    });

    s = mustDispatch(s, { type: 'AdvanceToReading', playerId: 'p1' });
    s = mustDispatch(s, { type: 'GiveReading', playerId: 'p2', advice: 'good' });
    s = mustDispatch(s, { type: 'PursueCenter', playerId: 'p1' });
    s = mustDispatch(s, { type: 'ResolveEvent', playerId: 'p1', sacrificeCardIds: [] });

    expect(s.phase).toBe('READY_TO_END_TURN');
    expect(s.veil).toContain('classic-air-08');
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('6. 100-run simulation & deterministic replay verification under poker-proto-e-event-reward has 0 invariant/replay failures and exercises take + exchange', () => {
    const batch = runSimulationBatch({
      ruleset: eventRewardRuleset,
      runs: 100,
      seedPrefix: 'evt-rew-sim-100',
      policy: 'bluffing-rival',
      verifyReplaySample: 20
    });
    expect(batch.invariantFailures).toBe(0);
    expect(batch.replayFailures).toBe(0);
    expect(batch.totalReaderBonusesConsumed).toBe(0);
    expect(batch.totalReaderBonusesExpired).toBe(0);
    expect(batch.totalReaderEventTaken).toBeGreaterThan(20);
    expect(batch.totalReaderEventExchanged).toBeGreaterThan(20);

    const sample = batch.sampleRuns[0]!;
    const rep = replay(sample.seed, eventRewardRuleset, sample.commands);
    expect(rep.ok).toBe(true);
    expect(rep.finalState.stateHash).toBe(sample.finalStateHash);

    // Verify projected view masks opponent hand during AWAITING_READER_EVENT_REWARD
    const snap = rep.snapshots.find((sn) => sn.state.phase === 'AWAITING_READER_EVENT_REWARD');
    if (snap) {
      const p1View = projectView(snap.state, { role: 'player', playerId: 'p1' });
      expect(p1View.pendingReaderEventReward).not.toBeNull();
      expect(p1View.players[1]!.hand).toBeNull();
    }
  });

  it('7. Randomized opposite-color 2P Aces across all 4 suits (replay-deterministic) and masked-view chooseFairBotMarketOffer', () => {
    const seenP1 = new Set<string>();
    const seenP2 = new Set<string>();
    for (let i = 1; i <= 30; i++) {
      const s = createGame(eventRewardRuleset, `opp-color-check-${i}`);
      expect(s.players[0]!.lineage.color).not.toBe(s.players[1]!.lineage.color);
      seenP1.add(s.players[0]!.primaryElement);
      seenP2.add(s.players[1]!.primaryElement);
    }
    // All 4 elements appear as starting Aces across seeds (no longer locked to Air vs Fire!)
    expect(seenP1.size).toBe(4);
    expect(seenP2.size).toBe(4);

    // Same seed reproduces identical Aces deterministically
    const stdA = createGame(RULESET_PRESETS['poker-proto-e']!, 'opp-color-check-1');
    const stdB = createGame(RULESET_PRESETS['poker-proto-e']!, 'opp-color-check-1');
    expect(stdA.players[0]!.primaryElement).toBe(stdB.players[0]!.primaryElement);
    expect(stdA.players[1]!.primaryElement).toBe(stdB.players[1]!.primaryElement);
    expect(stdA.players[0]!.lineage.color).not.toBe(stdA.players[1]!.lineage.color);

    // Build a Market state where Bot (p2, Red Water) holds an off-color Black card (classic-air-05) useful to Human (p1, Black Air)
    const expState = createGame(eventRewardRuleset, 'opp-color-market', {
      startingElements: ['air', 'water']
    });
    const baseMarketState = {
      ...expState,
      phase: 'AWAITING_MARKET' as const,
      market: {
        openedAfterRound: 2,
        completedTrades: 0,
        offersMadeByPlayer: { p1: 0, p2: 0 },
        maxOffersPerPlayer: 2,
        passedPlayerIds: [],
        activeOffer: null
      },
      players: [
        { ...expState.players[0]!, hand: ['classic-water-04', 'classic-earth-06'] },
        { ...expState.players[1]!, hand: ['classic-air-05', 'classic-water-07'] }
      ]
    };
    const maskedBotView = projectView(baseMarketState, { role: 'player', playerId: 'p2' });
    expect(maskedBotView.players[0]!.hand).toBeNull(); // strictly masked
    const offerCmd = chooseFairBotMarketOffer(maskedBotView, 'p2');
    expect(offerCmd).not.toBeNull();
    expect(offerCmd?.type).toBe('ProposeTrade');
    if (offerCmd?.type === 'ProposeTrade') {
      expect(offerCmd.offerCardIds).toEqual(['classic-air-05']);
      expect(offerCmd.targetPlayerId).toBe('p1');
      expect(offerCmd.requestedCount).toBe(1);
    }
  });
});
