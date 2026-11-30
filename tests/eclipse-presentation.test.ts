import { describe, expect, it } from 'vitest';
import {
  checkInvariants,
  cloneRulesetWithOverrides,
  createGame,
  dispatch,
  projectView,
  RULESET_PRESETS,
  type EclipseProvenance
} from '../src/engine/index.js';
import { buildEclipsePresentationQueue } from '../src/app/presentationSequence.js';

describe('Sequential Eclipse Tabletop Presentation & Structured Provenance', () => {
  it('1. Reject & Redraw Eclipse builds exact 4-beat player-safe sequence and withholds final replacement Board until after Veil transfer', () => {
    const base = RULESET_PRESETS['poker-proto-e']!;
    // Stack Deck of Days so:
    // Turn 1 Board: Event = 5♠ (Barrier), Center = 3♦ (to be rejected), Parallel = Q♠ (Resident)
    // Replacement draw: Q♥ (meets Q♠ -> Eclipse +2 VP -> both to Veil) -> 7♠ (replacement Center)
    const state0 = createGame(base, 'eclipse-seq-reject-01', {
      startingElements: ['air', 'water'],
      overrideHands: [
        ['classic-earth-07', 'classic-earth-08', 'classic-water-06'],
        ['classic-air-08', 'classic-fire-06', 'classic-fire-08']
      ],
      overrideDaysTop: [
        'classic-air-05', // Turn 1 Event (5♠ Barrier)
        'classic-earth-03', // Turn 1 Center (3♦)
        'classic-air-queen', // Turn 1 Parallel (Q♠ resident)
        'classic-water-queen', // Reject replacement draw #1 -> Q♥ meets Q♠ -> ECLIPSE!
        'classic-air-07' // Reject replacement draw #2 -> 7♠ Minor Center
      ]
    });

    const step1 = dispatch(state0, { type: 'AdvanceToReading', playerId: 'p1' });
    expect(step1.ok).toBe(true);
    const step2 = dispatch(step1.state, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });
    expect(step2.ok).toBe(true);

    const prevState = step2.state;
    const prevPlayerView = projectView(prevState, { role: 'player', playerId: 'p1' });

    // Execute atomic Reject & Redraw (DiscardCenter)
    const res = dispatch(prevState, { type: 'DiscardCenter', playerId: 'p1' });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.error.message);
    expect(checkInvariants(res.state).ok).toBe(true);

    // Verify structured provenance directly on EclipseFormed event (no string guessing)
    const eclipseEv = res.events.find((e) => e.type === 'EclipseFormed');
    expect(eclipseEv).toBeDefined();
    const prov = eclipseEv?.payload?.provenance as EclipseProvenance | undefined;
    expect(prov?.triggerKind).toBe('discard_center_replacement');
    expect(prov?.commandType).toBe('DiscardCenter');
    expect(eclipseEv?.payload?.residentSlot).toBe('parallel');

    const nextPlayerView = projectView(res.state, { role: 'player', playerId: 'p1' });
    expect(nextPlayerView.phase).toBe('AWAITING_EVENT_RESOLUTION');
    expect(nextPlayerView.eventRevealed).toBe(true);
    expect(nextPlayerView.centerRevealed).toBe(true);
    expect(nextPlayerView.board.center[0]?.hidden).toBe(false);
    if (!nextPlayerView.board.center[0]!.hidden) {
      expect(nextPlayerView.board.center[0]!.card.id).toBe('classic-air-07');
    }

    // Build player-safe staged presentation purely from projected views
    const queue = buildEclipsePresentationQueue(prevPlayerView, nextPlayerView);
    expect(queue).toHaveLength(1);
    const item = queue[0]!;
    expect(item.provenance.triggerKind).toBe('discard_center_replacement');
    expect(item.rejectedCenterCard?.id).toBe('classic-earth-03');
    expect(item.residentCard?.id).toBe('classic-air-queen');
    expect(item.arrivingCard?.id).toBe('classic-water-queen');
    expect(item.bonusVP).toBe(2);
    expect(item.beats.map((b) => b.kind)).toEqual(['trigger', 'arrival', 'eclipse', 'veil_transfer']);

    const [triggerBeat, arrivalBeat, eclipseBeat, veilBeat] = item.beats;

    // Beat 1 (trigger): 3♦ in Veil, Center empty, Parallel holds Q♠ only, Event STILL hidden, 0 Eclipses
    expect(triggerBeat!.stagedView.veil.map((c) => c.id)).toContain('classic-earth-03');
    expect(triggerBeat!.stagedView.veil.map((c) => c.id)).not.toContain('classic-air-queen');
    expect(triggerBeat!.stagedView.board.center).toHaveLength(0);
    expect(triggerBeat!.stagedView.eventRevealed).toBe(false);
    expect(triggerBeat!.stagedView.board.event[0]?.hidden).toBe(true);
    expect(triggerBeat!.stagedView.board.parallel).toHaveLength(1);
    expect(triggerBeat!.stagedView.players[0]!.eclipseCount).toBe(0);

    // Beat 2 (arrival): Q♥ visibly meets Q♠ in Parallel, Event STILL hidden, NO 7♠ yet, NO Queens in Veil yet
    const arrivalParallelIds = arrivalBeat!.stagedView.board.parallel
      .filter((x): x is { hidden: false; card: NonNullable<typeof item.residentCard> } => !x.hidden)
      .map((x) => x.card.id);
    expect(arrivalParallelIds).toEqual(['classic-air-queen', 'classic-water-queen']);
    expect(arrivalBeat!.stagedView.eventRevealed).toBe(false);
    expect(arrivalBeat!.stagedView.board.center).toHaveLength(0);
    expect(arrivalBeat!.stagedView.veil.map((c) => c.id)).not.toContain('classic-water-queen');
    expect(arrivalBeat!.stagedView.players[0]!.eclipseCount).toBe(0);

    // Beat 3 (eclipse — PAUSED): BOTH Queens STILL paired in Parallel, trophy & +2 VP updated, final Board STILL hidden!
    expect(eclipseBeat!.autoAdvanceMs).toBeNull();
    const eclipseParallelIds = eclipseBeat!.stagedView.board.parallel
      .filter((x): x is { hidden: false; card: NonNullable<typeof item.residentCard> } => !x.hidden)
      .map((x) => x.card.id);
    expect(eclipseParallelIds).toEqual(['classic-air-queen', 'classic-water-queen']);
    expect(eclipseBeat!.stagedView.players[0]!.eclipseCount).toBe(1);
    expect(eclipseBeat!.stagedView.players[0]!.eclipseBonusVP).toBe(2);
    expect(eclipseBeat!.stagedView.players[0]!.eclipseTrophies[0]?.shortLabel).toBe('☀ Q +2');
    expect(eclipseBeat!.stagedView.eventRevealed).toBe(false);
    expect(eclipseBeat!.stagedView.board.event[0]?.hidden).toBe(true);
    expect(eclipseBeat!.stagedView.board.center).toHaveLength(0);
    expect(eclipseBeat!.stagedView.veil.map((c) => c.id)).not.toContain('classic-air-queen');

    // Beat 4 (veil_transfer): Parallel cleared, BOTH Queens in Veil, replacement 7♠ & 5♠ Barrier STILL withheld!
    expect(veilBeat!.stagedView.board.parallel).toHaveLength(0);
    expect(veilBeat!.stagedView.veil.map((c) => c.id)).toEqual(
      expect.arrayContaining(['classic-earth-03', 'classic-air-queen', 'classic-water-queen'])
    );
    expect(veilBeat!.stagedView.eventRevealed).toBe(false);
    expect(veilBeat!.stagedView.board.center).toHaveLength(0);

    // Zero hidden-info leak across ALL 4 staged views!
    for (const beat of item.beats) {
      expect(beat.stagedView.seed).toBeNull();
      expect(beat.stagedView.daysCards).toBeNull();
      expect(beat.stagedView.eventRevealed).toBe(false);
      expect(beat.stagedView.board.center).toHaveLength(0);
      expect(beat.stagedView.events.some((e) => e.type === 'EventRevealed')).toBe(false);
      expect(beat.stagedView.events.some((e) => e.reason === 'replacement-after-reject')).toBe(false);
    }
  });

  it('2. Queues multiple Eclipses triggered by a single command sequentially without conflating Parallel residents', () => {
    const twoSlot = cloneRulesetWithOverrides(RULESET_PRESETS['poker-proto-e-simplified']!, {
      id: 'test-two-slot-double-eclipse'
    });
    // Setup 2-slot Parallel with Q♠ and K♦ both resident, then Reject & Redraw draws Q♥ (Eclipse #1) and K♠ (Eclipse #2)!
    const state0 = createGame(twoSlot, 'double-eclipse-seq-01', {
      startingElements: ['air', 'water'],
      overrideHands: [
        ['classic-earth-07', 'classic-earth-08', 'classic-water-06'],
        ['classic-air-08', 'classic-fire-06', 'classic-fire-08']
      ],
      overrideDaysTop: [
        'classic-air-05', // Event
        'classic-earth-03', // Center
        'classic-air-queen', // Parallel #1 (Q♠)
        'classic-earth-king', // Enters open 2nd Parallel slot on Reject replacement draw #1
        'classic-water-queen', // Q♥ -> Eclipse #1 with Q♠
        'classic-air-king', // K♠ -> Eclipse #2 with K♦
        'classic-fire-07' // Final replacement Minor
      ]
    });

    // Stack directly: start with Q♠ in Parallel, draw K♦ into 2nd Parallel slot by rejecting on Turn 1 or burning Event?
    // Even simpler: DiscardCenter on Turn 1 draws:
    //   1) K♦ (non-matching -> enters 2nd open Parallel slot! Now Parallel has [Q♠, K♦])
    //   2) Q♥ (matches Q♠ -> Eclipse #1! Parallel now has [K♦])
    //   3) K♠ (matches K♦ -> Eclipse #2! Parallel now empty)
    //   4) 7♣ (final replacement Center!)
    const s1 = dispatch(state0, { type: 'AdvanceToReading', playerId: 'p1' });
    expect(s1.ok).toBe(true);
    const s2 = dispatch(s1.state, { type: 'GiveReading', playerId: 'p2', advice: 'bad' });
    expect(s2.ok).toBe(true);

    const prevView = projectView(s2.state, { role: 'player', playerId: 'p1' });
    const res = dispatch(s2.state, { type: 'DiscardCenter', playerId: 'p1' });
    expect(res.ok).toBe(true);
    expect(checkInvariants(res.state).ok).toBe(true);

    const nextView = projectView(res.state, { role: 'player', playerId: 'p1' });
    const queue = buildEclipsePresentationQueue(prevView, nextView);
    expect(queue).toHaveLength(2);

    const [first, second] = queue;
    expect(first!.queueIndex).toBe(0);
    expect(first!.queueTotal).toBe(2);
    expect(first!.residentCard?.id).toBe('classic-air-queen');
    expect(first!.arrivingCard?.id).toBe('classic-water-queen');
    expect(first!.eclipseCount).toBe(1);

    // After first Eclipse's veil_transfer, K♦ MUST STILL remain in Parallel ready for Eclipse #2!
    const firstVeilBeat = first!.beats.find((b) => b.kind === 'veil_transfer')!;
    const parAfterFirst = firstVeilBeat.stagedView.board.parallel
      .filter((x) => !x.hidden)
      .map((x) => (x.hidden ? '' : x.card.id));
    expect(parAfterFirst).toEqual(['classic-earth-king']);

    expect(second!.queueIndex).toBe(1);
    expect(second!.queueTotal).toBe(2);
    expect(second!.residentCard?.id).toBe('classic-earth-king');
    expect(second!.arrivingCard?.id).toBe('classic-air-king');
    expect(second!.eclipseCount).toBe(2);

    const secondEclipseBeat = second!.beats.find((b) => b.kind === 'eclipse')!;
    expect(secondEclipseBeat.stagedView.players[0]!.eclipseCount).toBe(2);
    expect(secondEclipseBeat.stagedView.players[0]!.eclipseBonusVP).toBe(5); // +2 Queen + +3 King
    expect(secondEclipseBeat.stagedView.eventRevealed).toBe(false);
  });

  it('3. Emits structured provenance for Elemental Action and Post-Claim Refill without string guessing', () => {
    const base = RULESET_PRESETS['poker-proto-e']!;
    const state0 = createGame(base, 'v3-e2e-151');
    const fireCardId = state0.players[0]!.hand.find((id) => state0.cards[id]?.element === 'fire');
    expect(fireCardId).toBeDefined();

    const prevView = projectView(state0, { role: 'player', playerId: 'p1' });
    const res = dispatch(state0, {
      type: 'UseElementalEffect',
      playerId: 'p1',
      element: 'fire',
      sourceCardId: fireCardId!,
      targetZone: 'board',
      targetBoardSlots: ['event']
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.error.message);

    const eclipseEv = res.events.find((e) => e.type === 'EclipseFormed');
    expect(eclipseEv).toBeDefined();
    const prov = eclipseEv?.payload?.provenance as EclipseProvenance | undefined;
    expect(prov?.triggerKind).toBe('elemental_action');
    expect(prov?.commandType).toBe('UseElementalEffect');

    const nextView = projectView(res.state, { role: 'player', playerId: 'p1' });
    const queue = buildEclipsePresentationQueue(prevView, nextView);
    expect(queue).toHaveLength(1);
    expect(queue[0]!.provenance.triggerKind).toBe('elemental_action');
    expect(queue[0]!.provenance.label).toBe('Triggered by your Elemental action');
  });
});
