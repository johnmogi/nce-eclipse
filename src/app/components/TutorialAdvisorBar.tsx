import { useEffect, useMemo, useState } from 'react';
import {
  ELEMENT_META,
  isMajorCard,
  type ProjectedGameView,
  type ProjectedPlayerView
} from '../../engine/index.js';

export type AdvisorHighlightZone =
  | 'lineage'
  | 'board-targets'
  | 'parallel'
  | 'hand'
  | 'days'
  | 'veil'
  | 'action-dock'
  | null;

export type AdvisorTopicId =
  | 'live'
  | 'evolution'
  | 'eclipse'
  | 'elements'
  | 'triangulation'
  | 'reading';

interface AdvisorStepContent {
  readonly stepLabel: string;
  readonly headline: string;
  readonly guidance: string;
  readonly extraTip?: string;
  readonly highlightZone: AdvisorHighlightZone;
}

interface ProactiveOffer {
  readonly topic: AdvisorTopicId;
  readonly prompt: string;
  readonly ctaLabel: string;
}

const TOPIC_TABS: readonly { id: AdvisorTopicId; label: string }[] = [
  { id: 'live', label: '✦ Live Step' },
  { id: 'evolution', label: '🧬 Evolution' },
  { id: 'eclipse', label: '☀ Eclipse' },
  { id: 'elements', label: '⚡ Elements' },
  { id: 'triangulation', label: '🔺 Triangulation' },
  { id: 'reading', label: '🎭 Readings' }
];

function formatRealmLabel(me: ProjectedPlayerView, isLevel2: boolean): string {
  if (isLevel2) {
    return me.lineage.color === 'red'
      ? 'Sunlight (Roses, Vines, Vessels, Crystals)'
      : 'Moonlight (Air, Fire, Water, Earth)';
  }
  return me.lineage.color === 'red' ? 'Red suits (Water ♥ / Earth ♦)' : 'Black suits (Air ♠ / Fire ♣)';
}

function getPhaseAdvisorStep(view: ProjectedGameView, me: ProjectedPlayerView): AdvisorStepContent {
  const isMyTurn = view.activePlayerId === me.id;
  const isLevel2 = view.ruleset.deckProfile === 'nexus-92';
  const realmDesc = formatRealmLabel(me, isLevel2);
  const nextMin = Math.min(9, me.lineage.rank + 1);
  const nextMax = Math.min(9, me.lineage.rank + view.ruleset.maxEvolutionJump);

  if (view.status === 'completed') {
    return {
      stepLabel: 'Match Complete',
      headline: 'Review your journey or start a fresh match',
      guidance:
        'Victory comes from reaching Rank 9 Evolution, completing 3 Eclipses, aligning 3 Majors (Triangulation), or holding the highest Rank when Deck of Days empties.',
      highlightZone: 'lineage'
    };
  }

  if (view.phase === 'AWAITING_TARGET_SELECTION' && isMyTurn) {
    const hasEarth = Boolean(me.hand?.some((c) => c.element === 'earth'));
    return {
      stepLabel: 'Step 1 · Point at Your Reading Target',
      headline: 'Click Left or Center below for your rival to inspect',
      guidance:
        'Pick either concealed Board card. Your rival privately peeks at the card you point to and advises "GOOD" or "BAD" — the OTHER card becomes your Event obstacle (Treasure 7–9, Barrier 4–6, or Trial 1–3).',
      extraTip: hasEarth
        ? 'You hold an Earth/Crystals card in hand! Click it first if you want to peek & reorder both concealed Board slots before pointing.'
        : 'Tip: You can click any topic tab above (Evolution, Eclipse, Elements) for an interactive walkthrough at any time.',
      highlightZone: 'board-targets'
    };
  }

  if (view.phase === 'AWAITING_READING' && view.currentReading?.readerId === me.id) {
    return {
      stepLabel: 'Reader Duty · Truth or Bluff',
      headline: 'Inspect the highlighted card and advise "GOOD" or "BAD"',
      guidance:
        'Only you can see the target card right now. Advise truthfully — or bluff! You earn a free Tier-1 Reader Bonus if they claim after "GOOD" OR discard after "BAD".',
      highlightZone: 'board-targets'
    };
  }

  if (view.phase === 'AWAITING_READING_DECISION' && isMyTurn) {
    const advice = view.currentReading?.advice?.toUpperCase() ?? 'GOOD';
    return {
      stepLabel: 'Step 2 · Act on the Reading',
      headline: `Your rival advised "${advice}" — trust, reject, or cast an Element`,
      guidance:
        advice === 'GOOD'
          ? 'Keep & Flip reveals both the target card and Event obstacle. Reject & Redraw sends the target to the Veil and flips a blind replacement.'
          : 'Accepting "BAD" (Discard & Redraw) grants your rival a free Reader Bonus next turn, while ignoring them flips the card anyway.',
      extraTip: `Evolution target right now: any ${realmDesc} card ranked ${nextMin}–${nextMax} automatically evolves your Rank ${me.lineage.rank} lineage!`,
      highlightZone: 'action-dock'
    };
  }

  if (view.phase === 'AWAITING_EVENT_RESOLUTION' && isMyTurn) {
    const reality = view.eventReality ?? 'treasure';
    const guideByReality: Record<string, string> = {
      treasure:
        'Treasure (Rank 7–9) is FREE! Click Claim Treasure in the Action Dock to take the target card (and trigger automatic Evolution if eligible).',
      barrier:
        'Barrier (Rank 4–6) requires 2 VP total (Lineage VP + Eclipse bonuses + optional sacrificed hand cards). You can also switch to Elemental mode to burn the Barrier with Fire!',
      trial:
        'Trial (Rank 1–3) rewards Elemental Advantage (Water > Fire > Earth > Air > Water) with +1 VP. Click hand cards to cover any VP gap, or Abandon if it is not worth spending cards.',
      major_resonance: 'Major Resonance activates — claim cleanly!'
    };
    return {
      stepLabel: 'Step 3 · Encounter Resolution',
      headline: `Resolve the ${reality.toUpperCase()} encounter`,
      guidance: guideByReality[reality] ?? guideByReality.treasure!,
      extraTip:
        reality === 'treasure'
          ? 'Need to see full artwork or lore? Click any non-active face-up card or right-click any card to zoom.'
          : `Element Cycle: ${ELEMENT_META.water.suitSymbol} Water > ${ELEMENT_META.fire.suitSymbol} Fire > ${ELEMENT_META.earth.suitSymbol} Earth > ${ELEMENT_META.air.suitSymbol} Air.`,
      highlightZone: reality === 'treasure' ? 'action-dock' : 'hand'
    };
  }

  if (view.phase === 'AWAITING_MARKET') {
    return {
      stepLabel: 'Trading Market',
      headline: 'Propose a swap or ask the Bot for an offer',
      guidance:
        'Trade off-realm cards (which cannot evolve you) for cards in your own realm ranked +1 or +2 above your current lineage. Click Close Market when finished.',
      highlightZone: 'action-dock'
    };
  }

  if (view.phase === 'READY_TO_END_TURN' && isMyTurn) {
    return {
      stepLabel: 'Step 4 · End Turn',
      headline: 'Review Parallel Majors & finish your turn',
      guidance:
        'Check if you have a free Reader Bonus ready beside your Lineage, inspect any Major standing in Parallel (click the card to zoom its Level 2 ability), then click Finish Turn.',
      highlightZone: 'action-dock'
    };
  }

  return {
    stepLabel: isMyTurn ? 'Your Turn' : "Bot's Turn",
    headline: isMyTurn
      ? 'Follow the highlighted controls below'
      : 'Watch your rival act — prepare to serve as Reader',
    guidance:
      view.activeMajorEffects.length > 0
        ? `Active Lead Major: ${view.activeMajorEffects.map((m) => `${m.title} (${m.abilitySummary})`).join(' · ')}`
        : 'Use the walkthrough tabs above whenever you want a spotlighted guide to Evolution, Eclipses, Elements, or Triangulation.',
    highlightZone: view.board.parallel.length > 0 ? 'parallel' : 'board-targets'
  };
}

function buildTopicSteps(
  topic: Exclude<AdvisorTopicId, 'live'>,
  view: ProjectedGameView,
  me: ProjectedPlayerView
): readonly AdvisorStepContent[] {
  const isLevel2 = view.ruleset.deckProfile === 'nexus-92';
  const realmDesc = formatRealmLabel(me, isLevel2);
  const rank = me.lineage.rank;
  const nextMin = Math.min(9, rank + 1);
  const nextMax = Math.min(9, rank + view.ruleset.maxEvolutionJump);

  const visibleHand = me.hand ?? [];
  const sameRealmInHand = visibleHand.filter((c) => c.color === me.lineage.color && c.rank > rank);
  const nearEvolutionCards = sameRealmInHand.filter((c) => c.rank <= rank + view.ruleset.maxEvolutionJump + 2);
  const offRealmInHand = visibleHand.filter((c) => c.color !== me.lineage.color);

  const parallelMajors = view.board.parallel.filter(
    (item): item is Extract<typeof item, { hidden: false }> => !item.hidden && isMajorCard(item.card)
  );
  const leadMajor = view.activeMajorEffects[0] ?? null;

  switch (topic) {
    case 'evolution':
      return [
        {
          stepLabel: 'Evolution Guide · 1 of 3',
          headline: `Your Lineage is Rank ${rank} (${ELEMENT_META[me.lineage.element].label})`,
          guidance: `Look at your highlighted Player card above. You evolve automatically whenever you gain a ${realmDesc} card ranked ${nextMin} or ${nextMax} (up to +${view.ruleset.maxEvolutionJump} above Rank ${rank}). Reaching Rank 9 wins immediately!`,
          extraTip:
            'Your Lineage VP also grows as you evolve: Ranks 1–3 = 1 VP, Ranks 4–6 = 2 VP, Ranks 7–9 = 3 VP — making Barriers and Trials much easier.',
          highlightZone: 'lineage'
        },
        {
          stepLabel: 'Evolution Guide · 2 of 3',
          headline: 'Check your Hand for Evolution setups & Chain fuel',
          guidance:
            nearEvolutionCards.length > 0
              ? `Look at your highlighted Hand: you already hold ${nearEvolutionCards.map((c) => `${c.label} (${c.shortLabel})`).join(', ')}. Once you claim a bridging rank, your hand cards will chain-evolve automatically!`
              : sameRealmInHand.length > 0
                ? `In your highlighted Hand, ${sameRealmInHand.map((c) => c.label).join(', ')} match your realm (${me.lineage.color === 'red' ? 'Sunlight' : 'Moonlight'}) — keep them safe until your Rank gets within ${view.ruleset.maxEvolutionJump} steps!`
                : `Right now your hand holds ${offRealmInHand.length > 0 ? 'off-realm cards' : 'no higher same-realm cards'} — spend off-realm cards for Elemental powers or swap them in the Trading Market!`,
          extraTip:
            'Reminder: cards evolve AUTOMATICALLY when acquired — you never need a separate "Evolve" button.',
          highlightZone: 'hand'
        },
        {
          stepLabel: 'Evolution Guide · 3 of 3',
          headline: 'Now try hunting your next Rank on the Board!',
          guidance: `Look at Left & Center on the Shared Board. Claiming a ${realmDesc} card ranked ${nextMin}–${nextMax} from Center immediately evolves you — and chains into any higher matching cards waiting in your hand. Go ahead and play your move!`,
          extraTip: 'Tip: You can press "Return to Live Play" anytime or just click directly on the tabletop.',
          highlightZone: 'board-targets'
        }
      ];

    case 'eclipse':
      return [
        {
          stepLabel: 'Eclipse Guide · 1 of 3',
          headline: 'How the 2-Slot Parallel Dimension Works',
          guidance:
            parallelMajors.length > 0
              ? `Look at the highlighted Parallel slot (${parallelMajors.length}/2 occupied). ${leadMajor ? `The newest awake Major (${leadMajor.title}) is the ★ ACTIVE LEAD governing table rules` : 'A newly arrived Major stays Dormant for 1 turn before awakening'}. Any older Major shifts to ◇ ANCHOR — its rule pauses, but it stays on Parallel ready to trigger an Eclipse!`
              : 'Look at the highlighted Parallel slot (holds up to 2 Majors). Whenever a Major Arcana is drawn, it moves here. Only the NEWEST awake Major is the ★ ACTIVE LEAD (shaping table rules); an older Major stays behind as a ◇ ANCHOR ready to spark an Eclipse!',
          extraTip: 'Click any face-up Major in Parallel to zoom in and read its full Level 2 ability.',
          highlightZone: 'parallel'
        },
        {
          stepLabel: 'Eclipse Guide · 2 of 3',
          headline: 'Align Opposite-Realm Majors → Permanent VP & Champion',
          guidance: `When a matching Sun Major and Moon Major stand on the Board together, they ignite an ECLIPSE! You earn a permanent +VP trophy beside your Ace, unlock your persistent 👑 ${ELEMENT_META[me.primaryElement].label} Champion (+1 elemental power), and move closer to Eclipse Victory (3 Eclipses).`,
          extraTip:
            view.ruleset.majorEclipsePairingPolicy === 'any_sun_moon_opposite_realm'
              ? 'Current ruleset pairs ANY Sun Major with ANY Moon Major.'
              : 'Current ruleset pairs matching Sun + Moon Major numbers (e.g., 04 Sun Lighthouse + 04 Split Moon Tower).',
          highlightZone: 'lineage'
        },
        {
          stepLabel: 'Eclipse Guide · 3 of 3',
          headline: 'Hunt Eclipses Deliberately with Water, Fire & Earth',
          guidance:
            'Do not just wait on luck! Check The Veil (highlighted right): if a matching partner Major was discarded earlier, cast 💧 Water to resurface it back into Days (or straight onto the Board when Death / Rebirth is active) — or use 🔥 Fire to burn toward the next Major in Days!',
          extraTip: 'Ready to play? Make your next move on the board whenever you like.',
          highlightZone: 'veil'
        }
      ];

    case 'elements':
      return [
        {
          stepLabel: 'Elemental Guide · 1 of 3',
          headline: 'Play any Hand card for its Elemental Power',
          guidance:
            'Look at your highlighted Hand. During an Elemental window, clicking a hand card sends it to the Veil to unleash its element: 💨 Air shuffles Days or Board · 🔥 Fire burns top Days/Board cards to the Veil · 💧 Water resurfaces Veil cards · 🪨 Earth peeks & reorders cards.',
          extraTip:
            'Card Rank sets power: Ranks 1–3 = Tier 1 (1 card), Ranks 4–6 = Tier 2 (2 cards), Ranks 7–9 = Tier 3 (3 cards).',
          highlightZone: 'hand'
        },
        {
          stepLabel: 'Elemental Guide · 2 of 3',
          headline: 'Use Earth & Days to See Your Future',
          guidance:
            'Look at Deck of Days (highlighted left). Click it anytime to view the #1–#3 Immediate Future slots. With 🪨 Earth (Crystals / Earth), you can peek at concealed Board slots OR top Days cards and reorder them before the Reading!',
          extraTip:
            'Combo: Peek Left & Center with Earth, then point at the exact card you want your rival to read!',
          highlightZone: 'days'
        },
        {
          stepLabel: 'Elemental Guide · 3 of 3',
          headline: 'Two Timing Windows + Free Reader Bonuses',
          guidance:
            'You get 1 hand Elemental action per turn — usable BEFORE reveal (during Target Selection / Reading Decision) OR AFTER reveal (switch to "Play Effect" in the Action Dock to burn a tough Barrier or Trial!). Earned Reader Bonuses are extra free Tier-1 actions!',
          highlightZone: 'action-dock'
        }
      ];

    case 'triangulation':
      return [
        {
          stepLabel: 'Triangulation Guide · 1 of 2',
          headline: 'Align 3 Majors Simultaneously = Instant Victory!',
          guidance:
            'Look at Parallel Dimension (highlighted right). With 2 Majors already standing in Parallel, bringing a 3rd Major onto Left (Event) or Center — or placing 1 Major in each of the 3 Board slots — triggers TRIANGULATION and wins the match immediately!',
          highlightZone: 'parallel'
        },
        {
          stepLabel: 'Triangulation Guide · 2 of 2',
          headline: 'How to Build a Deliberate Triangulation',
          guidance:
            'Watch Deck of Days & The Veil for Major backs (gold Sun Major / silver Moon Major). Use 🪨 Earth to reorder a Major onto a Board slot, or 💧 Water under Death / Rebirth to pull a Major straight out of the Veil onto the Board!',
          highlightZone: 'board-targets'
        }
      ];

    case 'reading':
      return [
        {
          stepLabel: 'Readings & Bluffs · 1 of 2',
          headline: 'You Choose Which Concealed Card Gets Read',
          guidance:
            'Look at Left & Center on the Shared Board. Whenever both hold concealed Minors, YOU point at the one you want your rival to peek at. The OTHER card silently becomes your Event obstacle (7–9 Treasure, 4–6 Barrier, 1–3 Trial).',
          highlightZone: 'board-targets'
        },
        {
          stepLabel: 'Readings & Bluffs · 2 of 2',
          headline: 'Truth vs. Bluff & Reader Bonuses',
          guidance:
            'Your rival only says "GOOD" or "BAD". If they say "GOOD" and you claim it — OR they say "BAD" and you discard it — they earn a free Tier-1 Reader Bonus for next turn! Watch for bluffs when they want you to discard a card that evolves you.',
          highlightZone: 'action-dock'
        }
      ];
  }
}

function getProactiveOffer(
  view: ProjectedGameView,
  me: ProjectedPlayerView,
  activeTopic: AdvisorTopicId
): ProactiveOffer | null {
  if (activeTopic !== 'live' || view.status !== 'playing') return null;

  const hasParallelMajor = view.board.parallel.some((item) => !item.hidden && isMajorCard(item.card));
  if (hasParallelMajor) {
    return {
      topic: 'eclipse',
      prompt: 'A Major Arcana is standing in Parallel — want guided tips on forming an Eclipse?',
      ctaLabel: 'Show Eclipse Guide'
    };
  }

  if (
    view.phase === 'AWAITING_EVENT_RESOLUTION' &&
    (view.eventReality === 'barrier' || view.eventReality === 'trial')
  ) {
    return {
      topic: 'elements',
      prompt: `Facing a ${view.eventReality.toUpperCase()} — want a walkthrough on Elemental powers?`,
      ctaLabel: 'Show Elemental Guide'
    };
  }

  if (me.lineage.rank <= 2) {
    return {
      topic: 'evolution',
      prompt: `You're at Rank ${me.lineage.rank} — want me to show you how Evolution works with your hand?`,
      ctaLabel: 'Yes, show me Evolution'
    };
  }

  return {
    topic: 'reading',
    prompt: 'Want a quick walkthrough of Target Selection & Reading bluffs?',
    ctaLabel: 'Show Reading Tips'
  };
}

export function TutorialAdvisorBar({
  view,
  humanPlayerId,
  onHighlightZoneChange,
  onDismiss
}: {
  view: ProjectedGameView;
  humanPlayerId: string;
  onHighlightZoneChange?: (zone: AdvisorHighlightZone) => void;
  onDismiss: () => void;
}) {
  const [topic, setTopic] = useState<AdvisorTopicId>('live');
  const [stepIdx, setStepIdx] = useState<number>(0);

  const me = view.players.find((p) => p.id === humanPlayerId) ?? view.players[0]!;

  const topicSteps = useMemo(() => {
    if (topic === 'live') return null;
    return buildTopicSteps(topic, view, me);
  }, [topic, view, me]);

  const currentTip: AdvisorStepContent = useMemo(() => {
    if (topic === 'live' || !topicSteps) {
      return getPhaseAdvisorStep(view, me);
    }
    const safeIdx = Math.min(stepIdx, topicSteps.length - 1);
    return topicSteps[safeIdx]!;
  }, [topic, topicSteps, stepIdx, view, me]);

  const proactiveOffer = useMemo(() => getProactiveOffer(view, me, topic), [view, me, topic]);

  useEffect(() => {
    onHighlightZoneChange?.(currentTip.highlightZone);
  }, [currentTip.highlightZone, onHighlightZoneChange]);

  useEffect(() => {
    return () => {
      onHighlightZoneChange?.(null);
    };
  }, [onHighlightZoneChange]);

  const openTopic = (nextTopic: AdvisorTopicId) => {
    setTopic(nextTopic);
    setStepIdx(0);
  };

  return (
    <div
      className="tutorial-advisor-bar"
      data-testid="tutorial-advisor-bar"
      role="region"
      aria-label="Interactive Tutorial Advisor"
    >
      <div className="tutorial-advisor-top">
        <div className="tutorial-advisor-topics" role="tablist" aria-label="Advisor walkthrough topics">
          <span className="badge badge-warn">🧭 ADVISOR</span>
          {TOPIC_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={topic === t.id}
              data-testid={`advisor-topic-${t.id}`}
              className={`advisor-topic-chip ${topic === t.id ? 'advisor-topic-active' : ''}`}
              onClick={() => openTopic(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-sm"
          data-testid="dismiss-advisor-btn"
          onClick={onDismiss}
          title="Hide the live Advisor (you can toggle it back anytime from the top bar)"
        >
          Hide Advisor
        </button>
      </div>

      <div className="tutorial-advisor-main">
        <div className="tutorial-advisor-header">
          <span className="advisor-step-pill">{currentTip.stepLabel}</span>
          <strong>{currentTip.headline}</strong>
          {currentTip.highlightZone && (
            <span className="advisor-focus-indicator" data-testid="advisor-focus-indicator">
              ✦ Highlighting:{' '}
              {currentTip.highlightZone === 'board-targets'
                ? 'Left & Center Board'
                : currentTip.highlightZone === 'action-dock'
                  ? 'Action Dock'
                  : currentTip.highlightZone === 'lineage'
                    ? 'Your Lineage Card'
                    : currentTip.highlightZone === 'parallel'
                      ? 'Parallel Dimension'
                      : currentTip.highlightZone === 'hand'
                        ? 'Your Hand'
                        : currentTip.highlightZone === 'days'
                          ? 'Deck of Days'
                          : 'The Veil'}
            </span>
          )}
        </div>
        <div className="tutorial-advisor-body">{currentTip.guidance}</div>
        {currentTip.extraTip && <div className="tutorial-advisor-extra">{currentTip.extraTip}</div>}

        {/* Interactive Walkthrough Stepper Controls */}
        {topic !== 'live' && topicSteps && (
          <div className="advisor-walkthrough-controls" data-testid="advisor-walkthrough-controls">
            <button
              type="button"
              className="btn btn-sm"
              disabled={stepIdx <= 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            >
              ← Back
            </button>
            <span className="advisor-step-dots">
              Step {stepIdx + 1} / {topicSteps.length}
            </span>
            {stepIdx < topicSteps.length - 1 ? (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                data-testid="advisor-next-step-btn"
                onClick={() => setStepIdx((i) => Math.min(topicSteps.length - 1, i + 1))}
              >
                Next Tip →
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                data-testid="advisor-return-live-btn"
                onClick={() => openTopic('live')}
              >
                Got it · Back to Live Step ✓
              </button>
            )}
            {stepIdx < topicSteps.length - 1 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => openTopic('live')}
              >
                Back to Live Step
              </button>
            )}
          </div>
        )}

        {/* Proactive Contextual Suggestion Offer */}
        {proactiveOffer && (
          <div className="advisor-offer-strip" data-testid="advisor-offer-strip">
            <span>💡 {proactiveOffer.prompt}</span>
            <button
              type="button"
              className="btn btn-sm btn-warn"
              data-testid="advisor-accept-offer-btn"
              onClick={() => openTopic(proactiveOffer.topic)}
            >
              {proactiveOffer.ctaLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
