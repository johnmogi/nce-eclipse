import { TarotCard, type CardSkinMode } from '../components/TarotCard.js';
import type {
  EclipseBeatKind,
  EclipsePresentationBeat,
  EclipsePresentationSequenceItem
} from '../presentationSequence.js';

function getStepChipLabel(
  kind: EclipseBeatKind,
  item: EclipsePresentationSequenceItem
): string {
  switch (kind) {
    case 'trigger':
      return item.rejectedCenterCard
        ? `Reject ${item.rejectedCenterCard.shortLabel} → Veil`
        : 'Board Trigger';
    case 'arrival':
      return item.arrivingCard && item.residentCard
        ? `${item.arrivingCard.shortLabel} Meets ${item.residentCard.shortLabel}`
        : 'Court Arrives';
    case 'eclipse':
      return `☀ Eclipse +${item.bonusVP} VP`;
    case 'veil_transfer':
      return item.veiledCards.length === 2 ? 'Courts → Veil' : 'Settle Courts';
  }
}

function EclipseStepRail({
  item,
  currentBeat
}: {
  item: EclipsePresentationSequenceItem;
  currentBeat: EclipsePresentationBeat;
}) {
  return (
    <div className="eclipse-step-rail" data-testid="eclipse-step-rail" aria-label="Eclipse sequence">
      {item.beats.map((beat, idx) => {
        const isDone = beat.stepNumber < currentBeat.stepNumber;
        const isActive = beat.stepNumber === currentBeat.stepNumber;
        return (
          <div key={beat.kind} className="eclipse-step-rail-item">
            <span
              className={`eclipse-step-node ${
                isActive ? 'step-active' : isDone ? 'step-done' : ''
              }`}
            >
              {isDone ? '✓ ' : isActive ? '● ' : ''}
              {getStepChipLabel(beat.kind, item)}
            </span>
            {idx < item.beats.length - 1 && (
              <span className="eclipse-step-arrow" aria-hidden="true">
                →
              </span>
            )}
          </div>
        );
      })}
      <span className="eclipse-step-arrow" aria-hidden="true">
        →
      </span>
      <span className="eclipse-step-node">Reveal Board</span>
    </div>
  );
}

/**
 * Unblurred inline tabletop sequence banner shown during the brief auto-timed beats
 * (`trigger`, `arrival`, `veil_transfer`) so the player watches the live Board and Veil
 * animate step by step with an instant Continue option.
 */
export function EclipseStageBanner({
  item,
  beat,
  onSkipToNext,
  onSkipAll
}: {
  item: EclipsePresentationSequenceItem;
  beat: EclipsePresentationBeat;
  onSkipToNext: () => void;
  onSkipAll: () => void;
}) {
  return (
    <div
      className="eclipse-stage-banner"
      role="status"
      aria-live="polite"
      data-testid="eclipse-stage-banner"
      data-beat-kind={beat.kind}
    >
      <div className="eclipse-stage-banner-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="badge badge-warn">
            ☀ ECLIPSE SEQUENCE
            {item.queueTotal > 1 ? ` · ${item.queueIndex + 1} OF ${item.queueTotal}` : ''}
          </span>
          <strong className="eclipse-stage-headline">{beat.headline}</strong>
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            data-testid="eclipse-stage-skip-btn"
            onClick={onSkipToNext}
          >
            {beat.kind === 'veil_transfer' ? 'Reveal Board Now →' : 'Continue Now →'}
          </button>
          {item.queueTotal > 1 && (
            <button
              type="button"
              className="btn btn-sm"
              data-testid="skip-all-presentation-btn"
              onClick={onSkipAll}
            >
              Skip All ({item.queueTotal - item.queueIndex})
            </button>
          )}
        </div>
      </div>

      <div className="eclipse-stage-detail">{beat.detail}</div>
      <EclipseStepRail item={item} currentBeat={beat} />
    </div>
  );
}

/**
 * Paused Eclipse Resolution Spotlight shown on the `eclipse` beat while BOTH matching Courts
 * remain visibly paired on the staged Board behind it and before the final replacement Board
 * or Endgame state is revealed.
 */
export function EventPlaybackOverlay({
  item,
  beat,
  cardSkin = 'illustrated',
  onAcknowledge,
  onSkipAll
}: {
  item: EclipsePresentationSequenceItem | null;
  beat: EclipsePresentationBeat | null;
  cardSkin?: CardSkinMode;
  onAcknowledge: () => void;
  onSkipAll?: () => void;
}) {
  if (!item || !beat || beat.kind !== 'eclipse') return null;

  return (
    <div
      className="eclipse-spotlight-backdrop"
      role="dialog"
      aria-label="Eclipse Resolution"
      data-testid="eclipse-resolution-overlay"
      data-trigger-kind={item.provenance.triggerKind}
    >
      <div className="eclipse-spotlight-card eclipse-spotlight-wide">
        <div className="eclipse-spotlight-eyebrow">
          ECLIPSE RESOLUTION
          {item.queueTotal > 1 ? ` · ${item.queueIndex + 1} OF ${item.queueTotal}` : ''}
        </div>

        <EclipseStepRail item={item} currentBeat={beat} />

        <div className="eclipse-cards-pair">
          <div className="eclipse-court-column">
            {item.residentCard ? (
              <TarotCard
                card={item.residentCard}
                size="spotlight"
                skin={cardSkin}
                statusTag="RESIDENT"
              />
            ) : (
              <div className="eclipse-court-tile">
                <div className="eclipse-court-short">Major</div>
              </div>
            )}
            <div className="eclipse-court-role">
              Resident Court ({item.residentSlot === 'parallel' ? 'Parallel' : item.residentSlot})
            </div>
          </div>

          <div className="eclipse-plus" aria-hidden="true">
            ☀
          </div>

          <div className="eclipse-court-column">
            {item.arrivingCard ? (
              <TarotCard
                card={item.arrivingCard}
                size="spotlight"
                skin={cardSkin}
                statusTag="ARRIVING"
              />
            ) : (
              <div className="eclipse-court-tile">
                <div className="eclipse-court-short">Major</div>
              </div>
            )}
            <div className="eclipse-court-role">Arriving Court</div>
          </div>
        </div>

        <div className="eclipse-banner-title">☀ ECLIPSE FORMED — {item.actorName}</div>
        <div
          className="brand-sub"
          data-testid="eclipse-trigger-label"
          style={{ textAlign: 'center', marginTop: -6 }}
        >
          {item.provenance.label}
        </div>

        <div className="eclipse-metrics-row">
          <div className="eclipse-metric">
            <div className="eclipse-metric-value">+{item.bonusVP} VP</div>
            <div className="eclipse-metric-label">Permanent reward</div>
          </div>
          <div className="eclipse-metric">
            <div className="eclipse-metric-value">
              {item.eclipseCount} / {item.requiredEclipses}
            </div>
            <div className="eclipse-metric-label">
              {item.isWinningEclipse ? 'Eclipse Victory!' : 'Eclipses earned'}
            </div>
          </div>
          <div className="eclipse-metric">
            <div className="eclipse-metric-value">{item.trophyLabel}</div>
            <div className="eclipse-metric-label">Trophy locked</div>
          </div>
        </div>

        <p className="eclipse-spotlight-note">
          {item.disposition === 'both_to_veil'
            ? 'Next: both Courts move to the Veil so Water can bring them back into circulation, then the Board continues.'
            : 'Your permanent Eclipse reward is locked beside your Primary Ace.'}
        </p>

        <div className="toolbar-group" style={{ justifyContent: 'center' }}>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="acknowledge-eclipse-btn"
            onClick={onAcknowledge}
          >
            Continue →
          </button>
          {item.queueTotal > 1 && onSkipAll && (
            <button
              type="button"
              className="btn"
              data-testid="skip-all-presentation-btn"
              onClick={onSkipAll}
            >
              Skip Remaining ({item.queueTotal - item.queueIndex})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
