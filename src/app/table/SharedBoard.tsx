import {
  isMajorCard,
  type BoardTargetSlot,
  type ProjectedGameView
} from '../../engine/index.js';
import { CardBack } from '../components/CardBack.js';
import type { AdvisorHighlightZone } from '../components/TutorialAdvisorBar.js';
import {
  TarotCard,
  type CardSkinMode,
  type ZoomInspectPayload
} from '../components/TarotCard.js';
import type { ElementalSelectionState, ElementalTargetContext } from '../elementalTargeting.js';

export function SharedBoard({
  view,
  canTargetZones,
  canPickReadingTarget = false,
  cardSkin = 'illustrated',
  elementalSelection,
  elementalCtx,
  daysBrowserOpen,
  veilTrayOpen,
  presentationHighlightZone = null,
  advisorHighlightZone = null,
  eclipsePairingActive = false,
  onToggleDaysBrowser,
  onToggleVeilTray,
  onClickDaysZone,
  onClickBoardSlot,
  onChooseReadingTarget,
  onZoomCard
}: {
  view: ProjectedGameView;
  canTargetZones: boolean;
  canPickReadingTarget?: boolean;
  cardSkin?: CardSkinMode;
  elementalSelection: ElementalSelectionState;
  elementalCtx: ElementalTargetContext;
  daysBrowserOpen: boolean;
  veilTrayOpen: boolean;
  presentationHighlightZone?: 'veil' | 'parallel' | 'board' | 'player' | null;
  advisorHighlightZone?: AdvisorHighlightZone;
  eclipsePairingActive?: boolean;
  onToggleDaysBrowser: () => void;
  onToggleVeilTray: () => void;
  onClickDaysZone: () => void;
  onClickBoardSlot: (slot: BoardTargetSlot) => void;
  onChooseReadingTarget?: (slot: 'event' | 'center') => void;
  onZoomCard?: (payload: ZoomInspectPayload) => void;
}) {
  const daysClickable = canTargetZones && elementalCtx.eligibleZones.days;
  const eventTargetPick = canPickReadingTarget && Boolean(onChooseReadingTarget);
  const centerTargetPick = canPickReadingTarget && Boolean(onChooseReadingTarget);
  const eventClickable = eventTargetPick || (canTargetZones && elementalCtx.eligibleZones.boardEvent);
  const centerClickable = centerTargetPick || (canTargetZones && elementalCtx.eligibleZones.boardCenter);
  const parallelClickable = canTargetZones && elementalCtx.eligibleZones.boardParallel;
  const veilHighlighted = canTargetZones && elementalCtx.eligibleZones.veil;
  const topVeilCard = view.veil.length > 0 ? view.veil[view.veil.length - 1]! : null;
  const dormantSet = new Set(view.dormantMajorCardIds);
  const activeMajorIds = new Set(view.activeMajorEffects.map((m) => m.id));
  const isLevel2 = view.ruleset.deckProfile === 'nexus-92';
  const latestOnlyParallel = view.ruleset.parallelActiveRulePolicy === 'latest_only';

  const getParallelDisplayMeta = (
    cardId: string,
    courtBonus?: number
  ): { tag: string; role: 'lead' | 'anchor' | 'dormant' } => {
    const dormant = dormantSet.has(cardId);
    if (dormant) {
      return {
        tag: isLevel2 ? '⏳ DORMANT · 1T' : `Court +${courtBonus ?? 1} · Dormant`,
        role: 'dormant'
      };
    }
    if (isLevel2) {
      const isLead = activeMajorIds.has(cardId);
      if (view.board.parallel.length > 1 && latestOnlyParallel) {
        return isLead
          ? { tag: '★ ACTIVE · LEAD', role: 'lead' }
          : { tag: '◇ ANCHOR · ECLIPSE', role: 'anchor' };
      }
      return { tag: '★ ACTIVE', role: 'lead' };
    }
    return {
      tag: `Court +${courtBonus ?? 1} · Active`,
      role: 'lead'
    };
  };

  return (
    <div className="table-zones-row table-zones-big">
      {/* ZONE 1: DECK OF DAYS */}
      <div
        className={`table-zone table-zone-stack ${daysClickable ? 'zone-target-eligible' : ''} ${
          elementalSelection.daysSelected || daysBrowserOpen ? 'zone-target-selected' : ''
        } ${advisorHighlightZone === 'days' ? 'advisor-spotlight' : ''}`}
        data-testid="deck-of-days-zone"
        onClick={daysClickable ? onClickDaysZone : onToggleDaysBrowser}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (daysClickable) onClickDaysZone();
            else onToggleDaysBrowser();
          }
        }}
      >
        <div className="table-zone-title">
          DECK OF DAYS{' '}
          <span className="zone-count-pill">
            {view.daysCount} {view.daysCount === 1 ? 'card' : 'cards'}
          </span>
        </div>
        <div className="table-zone-visual">
          {view.daysCount > 0 && view.daysTopBackGroup ? (
            <CardBack
              backGroup={view.daysTopBackGroup}
              size="board"
              stacked={view.daysCount > 1}
              highlighted={daysClickable}
              selected={elementalSelection.daysSelected}
            />
          ) : (
            <div className="empty-card-outline tarot-empty-board">Empty</div>
          )}
        </div>
        <div className="table-zone-sub">
          {daysClickable
            ? elementalSelection.daysSelected
              ? `✓ Top ${elementalSelection.daysCount} targeted`
              : 'Click to target Days'
            : daysBrowserOpen
              ? 'Hide #1–#3 ▲'
              : 'Future #1–#3 ▾'}
        </div>
        {daysClickable && (
          <button
            type="button"
            className="btn btn-sm zone-inline-browse-btn"
            onClick={(e) => {
              e.stopPropagation();
              onToggleDaysBrowser();
            }}
          >
            {daysBrowserOpen ? 'Hide #1–#3' : 'Open #1–#3'}
          </button>
        )}
      </div>

      {/* ZONE 2: SHARED BOARD (EVENT · CENTER · PARALLEL) */}
      <div className="table-zone table-zone-board">
        <div className="shared-board-header">
          <div className="table-zone-title">SHARED BOARD</div>
          {(view.phase === 'AWAITING_ELEMENTAL_ACTION' ||
            view.phase === 'AWAITING_TARGET_SELECTION' ||
            (view.phase === 'AWAITING_READING_DECISION' &&
              view.ruleset.elementalTiming === 'after_reading_before_reveal')) && (
            <span className="badge badge-ok" data-testid="board-filled-badge">
              ✓{' '}
              {view.board.event.length +
                view.board.center.length +
                Math.min(1, view.board.parallel.length)}
              /3 Dealt
            </span>
          )}
        </div>
        <div className="board-three-slots board-three-slots-big">
          {/* LEFT: EVENT */}
          <div
            className={`board-slot-card board-slot-big ${eventClickable ? 'slot-target-eligible' : ''} ${
              elementalSelection.boardSlots.includes('event') ? 'slot-target-selected' : ''
            } ${advisorHighlightZone === 'board-targets' ? 'advisor-spotlight' : ''}`}
            data-testid="board-slot-event"
            onClick={
              eventTargetPick
                ? () => onChooseReadingTarget?.('event')
                : eventClickable
                  ? () => onClickBoardSlot('event')
                  : undefined
            }
            role={eventClickable ? 'button' : undefined}
            tabIndex={eventClickable ? 0 : undefined}
            onKeyDown={
              eventClickable
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (eventTargetPick) onChooseReadingTarget?.('event');
                      else onClickBoardSlot('event');
                    }
                  }
                : undefined
            }
          >
            <div className="slot-heading">
              {eventTargetPick ? '👈 Left · Pick?' : 'Left · Event'}
            </div>
            {view.board.event.length === 0 ? (
              <div className="empty-card-outline tarot-empty-board">Empty</div>
            ) : (
              view.board.event.map((item, idx) =>
                item.hidden ? (
                  <CardBack
                    key={`ev-back-${idx}`}
                    backGroup={item.backGroup}
                    size="board"
                    label={eventTargetPick ? 'PICK LEFT' : undefined}
                    highlighted={eventClickable}
                    selected={elementalSelection.boardSlots.includes('event')}
                  />
                ) : (
                  <TarotCard
                    key={item.card.id}
                    card={item.card}
                    size="board"
                    skin={cardSkin}
                    statusTag={
                      isMajorCard(item.card)
                        ? 'MAJOR RESONANCE'
                        : view.eventReality
                          ? view.eventReality.toUpperCase()
                          : undefined
                    }
                    highlighted={eventClickable}
                    selected={elementalSelection.boardSlots.includes('event')}
                    disableCardClickZoom={eventClickable}
                    onZoom={onZoomCard}
                  />
                )
              )
            )}
          </div>

          {/* CENTER */}
          <div
            className={`board-slot-card board-slot-big ${centerClickable ? 'slot-target-eligible' : ''} ${
              elementalSelection.boardSlots.includes('center') ? 'slot-target-selected' : ''
            } ${view.centerAbandoned ? 'slot-abandoned' : ''} ${
              advisorHighlightZone === 'board-targets' ? 'advisor-spotlight' : ''
            }`}
            data-testid="board-slot-center"
            onClick={
              centerTargetPick
                ? () => onChooseReadingTarget?.('center')
                : centerClickable
                  ? () => onClickBoardSlot('center')
                  : undefined
            }
            role={centerClickable ? 'button' : undefined}
            tabIndex={centerClickable ? 0 : undefined}
            onKeyDown={
              centerClickable
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (centerTargetPick) onChooseReadingTarget?.('center');
                      else onClickBoardSlot('center');
                    }
                  }
                : undefined
            }
          >
            <div className="slot-heading">
              {centerTargetPick ? '👆 Center · Pick?' : 'Center · Target'}
            </div>
            {view.board.center.length === 0 ? (
              <div className="empty-card-outline tarot-empty-board">Empty</div>
            ) : (
              view.board.center.map((item, idx) =>
                item.hidden ? (
                  <CardBack
                    key={`ctr-back-${idx}`}
                    backGroup={item.backGroup}
                    size="board"
                    label={centerTargetPick ? 'PICK CENTER' : undefined}
                    highlighted={centerClickable}
                    selected={elementalSelection.boardSlots.includes('center')}
                  />
                ) : (
                  <TarotCard
                    key={item.card.id}
                    card={item.card}
                    size="board"
                    skin={cardSkin}
                    statusTag={
                      item.privateToReader
                        ? 'READER PEEK'
                        : view.centerAbandoned
                          ? 'ABANDONED · FREE'
                          : undefined
                    }
                    highlighted={centerClickable}
                    selected={elementalSelection.boardSlots.includes('center')}
                    disableCardClickZoom={centerClickable}
                    onZoom={onZoomCard}
                  />
                )
              )
            )}
          </div>

          {/* RIGHT: PARALLEL DIMENSION */}
          <div
            className={`board-slot-card board-slot-big ${!view.ruleset.features.majors ? 'slot-parallel' : ''} ${
              parallelClickable ? 'slot-target-eligible' : ''
            } ${elementalSelection.boardSlots.includes('parallel') ? 'slot-target-selected' : ''} ${
              eclipsePairingActive || presentationHighlightZone === 'parallel'
                ? 'slot-eclipse-resonance'
                : ''
            } ${advisorHighlightZone === 'parallel' ? 'advisor-spotlight' : ''}`}
            data-testid="board-slot-parallel"
            onClick={parallelClickable ? () => onClickBoardSlot('parallel') : undefined}
            role={parallelClickable ? 'button' : undefined}
            tabIndex={parallelClickable ? 0 : undefined}
            onKeyDown={
              parallelClickable
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onClickBoardSlot('parallel');
                    }
                  }
                : undefined
            }
          >
            <div className="slot-heading">
              Parallel
              {view.ruleset.boardOccupancyLimits.parallel > 1
                ? ` (${view.board.parallel.length}/${view.ruleset.boardOccupancyLimits.parallel})`
                : ''}
            </div>
            {view.board.parallel.length === 0 ? (
              <div className="empty-card-outline tarot-empty-board">◇</div>
            ) : (
              <div
                className={
                  view.board.parallel.length > 1 ? 'parallel-cards-row' : 'parallel-single-wrap'
                }
              >
                {view.board.parallel.map((item, idx) =>
                  item.hidden ? (
                    <CardBack
                      key={`par-back-${idx}`}
                      backGroup={item.backGroup}
                      size={view.board.parallel.length > 1 ? 'sm' : 'board'}
                      highlighted={parallelClickable}
                      selected={elementalSelection.boardSlots.includes('parallel')}
                    />
                  ) : (() => {
                    const meta = isMajorCard(item.card)
                      ? getParallelDisplayMeta(item.card.id, item.card.courtBonus)
                      : null;
                    return (
                      <TarotCard
                        key={item.card.id}
                        card={item.card}
                        size={view.board.parallel.length > 1 ? 'sm' : 'board'}
                        skin={cardSkin}
                        dormant={dormantSet.has(item.card.id)}
                        parallelRole={meta?.role}
                        statusTag={
                          meta
                            ? meta.tag
                            : item.privateToReader
                              ? 'NEXT (HIDDEN)'
                              : undefined
                        }
                        highlighted={parallelClickable}
                        selected={elementalSelection.boardSlots.includes('parallel')}
                        disableCardClickZoom={parallelClickable}
                        onZoom={onZoomCard}
                      />
                    );
                  })()
                )}
              </div>
            )}
          </div>
        </div>
        <div className="table-zone-sub">
          {eventTargetPick
            ? 'Click Left or Center to choose which card the Reader inspects'
            : eventClickable || centerClickable || parallelClickable
              ? 'Click a highlighted Board card'
              : 'Click any face-up card (or right-click) to inspect full artwork & ability'}
        </div>
      </div>

      {/* ZONE 3: THE VEIL */}
      <div
        className={`table-zone table-zone-stack ${veilHighlighted ? 'zone-target-eligible' : ''} ${
          veilTrayOpen || elementalSelection.veilCardIds.length > 0 ? 'zone-target-selected' : ''
        } ${presentationHighlightZone === 'veil' ? 'zone-eclipse-highlight' : ''} ${
          advisorHighlightZone === 'veil' ? 'advisor-spotlight' : ''
        }`}
        data-testid="veil-zone"
        onClick={onToggleVeilTray}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleVeilTray();
          }
        }}
      >
        <div className="table-zone-title">
          THE VEIL{' '}
          <span className="zone-count-pill">
            {view.veil.length} {view.veil.length === 1 ? 'card' : 'cards'}
          </span>
        </div>
        <div className="table-zone-visual">
          {topVeilCard ? (
            <TarotCard
              card={topVeilCard}
              size="board"
              skin={cardSkin}
              statusTag="TOP OF VEIL"
              highlighted={veilHighlighted}
              selected={elementalSelection.veilCardIds.length > 0}
              disableCardClickZoom
              onZoom={onZoomCard}
            />
          ) : (
            <div className="empty-card-outline tarot-empty-board">Empty</div>
          )}
        </div>
        <div className="table-zone-sub">
          {veilHighlighted
            ? elementalSelection.veilCardIds.length > 0
              ? `✓ ${elementalSelection.veilCardIds.length} selected`
              : 'Click to pick Veil cards'
            : veilTrayOpen
              ? 'Hide Veil ▲'
              : 'Browse Veil ▾'}
        </div>
      </div>
    </div>
  );
}
