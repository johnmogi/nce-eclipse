import {
  ELEMENT_META,
  type Command,
  type ProjectedMajorContentionView
} from '../../engine/index.js';

export function MajorContentionModal({
  contention,
  canAct,
  onSendCommand
}: {
  contention: ProjectedMajorContentionView;
  canAct: boolean;
  onSendCommand: (cmd: Command) => void;
}) {
  const { incumbentCard, incumbentCards, arrivingCard, incumbentDormant, playerId } = contention;
  const residents = incumbentCards && incumbentCards.length > 0 ? incumbentCards : [incumbentCard];
  const isTwoSlot = residents.length > 1;
  const arrEl = arrivingCard.element ? ELEMENT_META[arrivingCard.element].label : '';
  const residentLabels = residents.map((c) => `${c.label} (${c.shortLabel})`).join(' & ');

  return (
    <div className="contention-panel" data-testid="major-contention-panel">
      <div className="action-row">
        <div>
          <h2 className="decision-title">
            ✦ Rank 7–9 Major Contention — Choose Which Court Exits to the Veil
          </h2>
          <div className="brand-sub">
            {arrivingCard.label} ({arrivingCard.shortLabel}) arrived while {residentLabels}{' '}
            {isTwoSlot ? 'fill both Parallel slots' : 'holds Parallel'}. Pick which Court exits to
            the Veil.
          </div>
        </div>
      </div>

      <div className="contention-choices-grid">
        {residents.map((resCard, idx) => {
          const resEl = resCard.element ? ELEMENT_META[resCard.element].label : '';
          return (
            <div key={resCard.id} className="contention-choice-card">
              <div className="badge">
                {isTwoSlot
                  ? idx === 0
                    ? 'Resident · Slot 1 (Older)'
                    : 'Resident · Slot 2 (Newer)'
                  : incumbentDormant
                    ? 'Resident (Dormant)'
                    : 'Resident (Active)'}
              </div>
              <div
                className={`eclipse-court-tile ${
                  resCard.color === 'red' ? 'color-red' : 'color-black'
                }`}
              >
                <div className="eclipse-court-short">{resCard.shortLabel}</div>
                <div className="eclipse-court-name">{resCard.label}</div>
              </div>
              <div className="brand-sub">
                +{resCard.courtBonus ?? 1} {resEl} aura while active
              </div>
              <button
                type="button"
                className="btn btn-primary"
                data-testid={
                  !isTwoSlot ? 'contention-keep-arriving-btn' : `contention-exit-card-${resCard.id}`
                }
                disabled={!canAct}
                onClick={() =>
                  onSendCommand({
                    type: 'ChooseMajorExit',
                    playerId,
                    cardId: resCard.id
                  })
                }
              >
                Send {resCard.shortLabel} to Veil · Welcome {arrivingCard.shortLabel}
              </button>
            </div>
          );
        })}

        <div className="contention-choice-card">
          <div className="badge badge-warn">Arriving Court</div>
          <div
            className={`eclipse-court-tile ${
              arrivingCard.color === 'red' ? 'color-red' : 'color-black'
            }`}
          >
            <div className="eclipse-court-short">{arrivingCard.shortLabel}</div>
            <div className="eclipse-court-name">{arrivingCard.label}</div>
          </div>
          <div className="brand-sub">
            +{arrivingCard.courtBonus ?? 1} {arrEl} aura (dormant 1 turn on arrival)
          </div>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="contention-keep-incumbent-btn"
            disabled={!canAct}
            onClick={() =>
              onSendCommand({
                type: 'ChooseMajorExit',
                playerId,
                cardId: arrivingCard.id
              })
            }
          >
            Send {arrivingCard.shortLabel} to Veil · Keep{' '}
            {residents.map((c) => c.shortLabel).join(' & ')}
          </button>
        </div>
      </div>
    </div>
  );
}
