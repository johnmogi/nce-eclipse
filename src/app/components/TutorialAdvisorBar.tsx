import { ELEMENT_META, type ProjectedGameView } from '../../engine/index.js';

interface AdvisorTip {
  readonly stepLabel: string;
  readonly headline: string;
  readonly guidance: string;
  readonly extraTip?: string;
}

function getPhaseAdvisorTip(view: ProjectedGameView, humanPlayerId: string): AdvisorTip {
  const me = view.players.find((p) => p.id === humanPlayerId) ?? view.players[0]!;
  const isMyTurn = view.activePlayerId === me.id;
  const isLevel2 = view.ruleset.deckProfile === 'nexus-92';
  const realmDesc = isLevel2
    ? me.lineage.color === 'red'
      ? 'Sunlight cards (Roses, Vines, Vessels, Crystals)'
      : 'Moonlight cards (Air, Fire, Water, Earth)'
    : me.lineage.color === 'red'
      ? 'Red suits (Water ♥ / Earth ♦)'
      : 'Black suits (Air ♠ / Fire ♣)';

  if (view.status === 'completed') {
    return {
      stepLabel: 'Match Complete',
      headline: 'Review your journey or start a fresh match!',
      guidance:
        'You can win by evolving to Rank 9, completing 3 Eclipses, aligning 3 Majors (Triangulation), or holding the highest Rank when Deck of Days empties.'
    };
  }

  if (view.phase === 'AWAITING_TARGET_SELECTION' && isMyTurn) {
    return {
      stepLabel: 'Step 1 · Target Selection',
      headline: 'Point at Left or Center for the Reader to inspect',
      guidance: `Click either concealed Board card below. Your rival will privately peek at the card you pick and advise "GOOD" or "BAD" — the OTHER card automatically becomes your Event obstacle (Treasure / Barrier / Trial).`,
      extraTip:
        'Pro tip: If you hold an Earth/Crystals card (♦/💎) in hand, click it first to peek at both Board slots before choosing!'
    };
  }

  if (view.phase === 'AWAITING_READING' && view.currentReading?.readerId === me.id) {
    return {
      stepLabel: 'Reader Duty · Truth or Bluff',
      headline: 'Inspect the highlighted target card and advise your rival',
      guidance:
        'Tell the truth or bluff! If you advise "GOOD" and they claim it — OR you advise "BAD" and they reject it — you earn a free Tier-1 Reader Bonus for your next turn.'
    };
  }

  if (view.phase === 'AWAITING_READING_DECISION' && isMyTurn) {
    const advice = view.currentReading?.advice?.toUpperCase() ?? 'GOOD';
    return {
      stepLabel: 'Step 2 · Act on the Reading',
      headline: `Your rival advised "${advice}" — trust them, reject, or intervene`,
      guidance:
        advice === 'GOOD'
          ? 'Keep & Flip reveals the target card and Left Event. Reject & Redraw sends this card to the Veil and draws a blind replacement.'
          : 'Following "BAD" (Discard & Redraw) rewards the Reader with a bonus, while ignoring them flips this card anyway.',
      extraTip: `Remember: You evolve automatically whenever you claim ${realmDesc} ranked +1 or +2 above your current Rank ${me.lineage.rank}!`
    };
  }

  if (view.phase === 'AWAITING_EVENT_RESOLUTION' && isMyTurn) {
    const reality = view.eventReality ?? 'treasure';
    const guideByReality: Record<string, string> = {
      treasure:
        'Treasure (7–9) is FREE to claim! Click Claim Treasure to add the Center card to your hand (and trigger automatic Evolution if eligible).',
      barrier:
        'Barrier (4–6) requires reaching its VP cost (2 VP) using your Lineage VP + Eclipse bonuses + optional sacrificed hand cards. You may also play an Elemental card (like Fire to burn the Barrier!) before resolving.',
      trial:
        'Trial (1–3) tests Elemental Advantage (Air > Water > Fire > Earth > Air) for +1 VP bonus. Click hand cards to pay any remaining gap, or Abandon if the Center card is not worth the cost.',
      major_resonance: 'Major Resonance activates — claim cleanly!'
    };
    return {
      stepLabel: 'Step 3 · Encounter Resolution',
      headline: `Resolve the ${reality.toUpperCase()} encounter`,
      guidance: guideByReality[reality] ?? guideByReality.treasure!,
      extraTip: `Element Cycle: ${ELEMENT_META.air.suitSymbol} Air > ${ELEMENT_META.water.suitSymbol} Water > ${ELEMENT_META.fire.suitSymbol} Fire > ${ELEMENT_META.earth.suitSymbol} Earth > Air.`
    };
  }

  if (view.phase === 'AWAITING_MARKET') {
    return {
      stepLabel: 'Trading Market',
      headline: 'Propose a consensual swap — or ask the Bot for an offer',
      guidance:
        'Trade off-realm cards that help your rival in exchange for cards that advance your own lineage. Click Close Market when done.'
    };
  }

  if (view.phase === 'READY_TO_END_TURN' && isMyTurn) {
    return {
      stepLabel: 'Step 4 · End Turn',
      headline: 'Finish your turn cleanly',
      guidance:
        'Check if you have any free Reader Bonus ready, inspect any active Major Arcana in Parallel (hover or click 🔍), then click Finish Turn.'
    };
  }

  return {
    stepLabel: isMyTurn ? 'Your Turn' : "Bot's Turn",
    headline: isMyTurn
      ? 'Follow the highlighted prompt in the Action Dock below'
      : 'Watch the Bot take its turn — get ready to act as Reader!',
    guidance:
      view.activeMajorEffects.length > 0
        ? `Active Major in play: ${view.activeMajorEffects.map((m) => `${m.title} (${m.abilitySummary})`).join(' · ')}`
        : 'Majors entering Parallel stay dormant for 1 turn, then awaken their Level 2 power. Align paired Sun & Moon Majors to form an Eclipse and unlock your Elemental Champion!'
  };
}

export function TutorialAdvisorBar({
  view,
  humanPlayerId,
  onDismiss
}: {
  view: ProjectedGameView;
  humanPlayerId: string;
  onDismiss: () => void;
}) {
  const tip = getPhaseAdvisorTip(view, humanPlayerId);
  return (
    <div className="tutorial-advisor-bar" data-testid="tutorial-advisor-bar" role="region" aria-label="Tutorial Advisor">
      <div className="tutorial-advisor-main">
        <div className="tutorial-advisor-header">
          <span className="badge badge-warn">🧭 LIVE ADVISOR · {tip.stepLabel}</span>
          <strong>{tip.headline}</strong>
        </div>
        <div className="tutorial-advisor-body">{tip.guidance}</div>
        {tip.extraTip && <div className="tutorial-advisor-extra">{tip.extraTip}</div>}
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
  );
}
