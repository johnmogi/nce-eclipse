import type {
  BoardTargetSlot,
  Card,
  EclipseProvenance,
  EclipseTrophy,
  GameEvent,
  ProjectedBoardSlotItem,
  ProjectedGameView,
  ProjectedPlayerView
} from '../engine/index.js';

export type EclipseBeatKind = 'trigger' | 'arrival' | 'eclipse' | 'veil_transfer';

export interface EclipsePresentationBeat {
  readonly kind: EclipseBeatKind;
  readonly stepNumber: number;
  readonly totalSteps: number;
  readonly headline: string;
  readonly detail: string;
  readonly autoAdvanceMs: number | null; // null = pauses for explicit player Continue
  readonly stagedView: ProjectedGameView;
  readonly highlightZone: 'veil' | 'parallel' | 'board' | 'player';
}

export interface EclipsePresentationSequenceItem {
  readonly id: string;
  readonly eventSeq: number;
  readonly queueIndex: number;
  readonly queueTotal: number;
  readonly actorId: string;
  readonly actorName: string;
  readonly residentCard: Card | null;
  readonly arrivingCard: Card | null;
  readonly residentSlot: BoardTargetSlot;
  readonly rejectedCenterCard: Card | null;
  readonly bonusVP: number;
  readonly eclipseCount: number;
  readonly requiredEclipses: number;
  readonly isWinningEclipse: boolean;
  readonly disposition: string;
  readonly provenance: EclipseProvenance;
  readonly trophyLabel: string;
  readonly veiledCards: readonly Card[];
  readonly summary: string;
  readonly beats: readonly EclipsePresentationBeat[];
}

export const ECLIPSE_BEAT_TIMING_MS = {
  trigger: 550,
  arrival: 650,
  veilTransfer: 480
} as const;

const FALLBACK_PROVENANCE: EclipseProvenance = {
  triggerKind: 'board_arrival',
  label: 'Triggered on Board Court arrival'
};

interface MutableStagedBoard {
  event: ProjectedBoardSlotItem[];
  center: ProjectedBoardSlotItem[];
  parallel: ProjectedBoardSlotItem[];
}

function buildPublicCardLookup(
  prevView: ProjectedGameView,
  nextView: ProjectedGameView
): Map<string, Card> {
  const map = new Map<string, Card>();
  const register = (card: Card | undefined | null) => {
    if (card && !map.has(card.id)) {
      map.set(card.id, card);
    }
  };
  for (const dc of nextView.deckComponents) register(dc.card);
  for (const dc of prevView.deckComponents) register(dc.card);
  for (const c of nextView.veil) register(c);
  for (const c of prevView.veil) register(c);
  for (const item of [...prevView.board.event, ...prevView.board.center, ...prevView.board.parallel]) {
    if (!item.hidden) register(item.card);
  }
  for (const item of [...nextView.board.event, ...nextView.board.center, ...nextView.board.parallel]) {
    if (!item.hidden) register(item.card);
  }
  return map;
}

function parseProvenance(payload: Readonly<Record<string, unknown>> | undefined): EclipseProvenance {
  const raw = payload?.provenance;
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.triggerKind === 'string' && typeof obj.label === 'string') {
      return {
        triggerKind: obj.triggerKind as EclipseProvenance['triggerKind'],
        commandType:
          typeof obj.commandType === 'string'
            ? (obj.commandType as EclipseProvenance['commandType'])
            : undefined,
        label: obj.label
      };
    }
  }
  return FALLBACK_PROVENANCE;
}

function parseResidentSlot(payload: Readonly<Record<string, unknown>> | undefined): BoardTargetSlot {
  const slot = payload?.residentSlot;
  if (slot === 'event' || slot === 'center' || slot === 'parallel') {
    return slot;
  }
  return 'parallel';
}

function removeCardIdFromSlot(
  items: ProjectedBoardSlotItem[],
  cardId: string
): ProjectedBoardSlotItem[] {
  return items.filter((item) => item.hidden || item.card.id !== cardId);
}

function addVisibleCardToSlot(
  items: ProjectedBoardSlotItem[],
  card: Card
): ProjectedBoardSlotItem[] {
  const withoutDup = items.filter((item) => item.hidden || item.card.id !== card.id);
  return [...withoutDup, { hidden: false, card }];
}

function pushUniqueCards(target: Card[], incoming: readonly Card[]): Card[] {
  const seen = new Set(target.map((c) => c.id));
  const next = [...target];
  for (const card of incoming) {
    if (!seen.has(card.id)) {
      seen.add(card.id);
      next.push(card);
    }
  }
  return next;
}

function buildStagedProjectedView(params: {
  basePrev: ProjectedGameView;
  nextView: ProjectedGameView;
  board: MutableStagedBoard;
  veil: readonly Card[];
  daysCount: number;
  players: readonly ProjectedPlayerView[];
  eventRevealed: boolean;
  eventReality: ProjectedGameView['eventReality'];
  centerRevealed: boolean;
  centerAbandoned: boolean;
  maxEventSeq: number;
}): ProjectedGameView {
  const {
    basePrev,
    nextView,
    board,
    veil,
    daysCount,
    players,
    eventRevealed,
    eventReality,
    centerRevealed,
    centerAbandoned,
    maxEventSeq
  } = params;

  const stagedEvents = nextView.events.filter((ev) => ev.seq <= maxEventSeq);

  return {
    ...basePrev,
    status: 'playing',
    outcome: undefined,
    round: basePrev.round,
    turn: basePrev.turn,
    activePlayerId: basePrev.activePlayerId,
    phase: basePrev.phase,
    daysCount: Math.max(0, daysCount),
    veil: [...veil],
    eventRevealed,
    eventReality: eventRevealed ? eventReality : null,
    centerRevealed,
    centerAbandoned,
    pendingEarthReorder: null,
    pendingMajorContention: null,
    pendingReaderEventReward: null,
    market: null,
    players: players.map((p) => ({
      ...p,
      eclipseTrophies: [...p.eclipseTrophies]
    })),
    board: {
      event: [...board.event],
      center: [...board.center],
      parallel: [...board.parallel]
    },
    events: stagedEvents,
    legalActions: [],
    actionDescriptors: []
  };
}

/**
 * Pure, strictly player-safe builder that derives a sequential Eclipse tabletop presentation
 * solely from `(prevView, nextView)` — NEVER reading authoritative `GameState` or hidden zones.
 *
 * Guarantees:
 * - Zero extra commands, turns, or card draws; atomic engine resolution is preserved.
 * - Final replacement Center / revealed Event / Endgame state is withheld behind the staged
 *   Board until every queued Eclipse completes its arrival -> Eclipse -> Veil transfer beats.
 * - Multiple Eclipses triggered by a single command are queued cleanly in exact event order.
 */
export function buildEclipsePresentationQueue(
  prevView: ProjectedGameView,
  nextView: ProjectedGameView
): EclipsePresentationSequenceItem[] {
  const prevLastSeq =
    prevView.events.length > 0 ? prevView.events[prevView.events.length - 1]!.seq : 0;
  const deltaEvents = nextView.events.filter((ev) => ev.seq > prevLastSeq);
  const eclipseEvents = deltaEvents.filter((ev) => ev.type === 'EclipseFormed');

  if (eclipseEvents.length === 0) {
    return [];
  }

  const cardLookup = buildPublicCardLookup(prevView, nextView);
  const lookupCard = (id: string | undefined): Card | null => (id ? cardLookup.get(id) ?? null : null);

  // Running staged table state that progresses strictly along public deltaEvents
  const stagedBoard: MutableStagedBoard = {
    event: [...prevView.board.event],
    center: [...prevView.board.center],
    parallel: [...prevView.board.parallel]
  };
  let stagedVeil: Card[] = [...prevView.veil];
  let stagedDaysCount = prevView.daysCount;
  let stagedEventRevealed = prevView.eventRevealed;
  let stagedEventReality = prevView.eventReality;
  let stagedCenterRevealed = prevView.centerRevealed;
  let stagedCenterAbandoned = prevView.centerAbandoned;
  let stagedPlayers: ProjectedPlayerView[] = prevView.players.map((p) => ({
    ...p,
    eclipseTrophies: [...p.eclipseTrophies]
  }));

  const queue: EclipsePresentationSequenceItem[] = [];
  let cursorIdx = 0;

  for (let qIdx = 0; qIdx < eclipseEvents.length; qIdx++) {
    const eclipseEvent = eclipseEvents[qIdx]!;
    const eclipseEventDeltaIndex = deltaEvents.findIndex((ev) => ev.seq === eclipseEvent.seq);

    // Apply all public events leading up to THIS EclipseFormed event
    let triggerHeadline: string | null = null;
    let triggerDetail: string | null = null;
    let triggerHighlight: EclipsePresentationBeat['highlightZone'] = 'veil';
    let triggerMaxSeq = prevLastSeq;
    let rejectedCenterCard: Card | null = null;
    let arrivalEvent: GameEvent | null = null;

    for (let i = cursorIdx; i < eclipseEventDeltaIndex; i++) {
      const ev = deltaEvents[i]!;
      const payload = ev.payload ?? {};

      if (ev.type === 'CenterDiscarded') {
        const discardedId = ev.affectedCardIds[0];
        const discardedCard = lookupCard(discardedId);
        stagedBoard.center = [];
        stagedCenterRevealed = false;
        stagedCenterAbandoned = false;
        if (discardedCard) {
          rejectedCenterCard = discardedCard;
          stagedVeil = pushUniqueCards(stagedVeil, [discardedCard]);
          triggerHeadline = `Rejected ${discardedCard.shortLabel} (${discardedCard.label}) → Veil`;
          triggerDetail = 'Drawing replacement card from Deck of Days…';
          triggerHighlight = 'veil';
          triggerMaxSeq = ev.seq;
        }
      } else if (ev.type === 'CardMoved') {
        const from = typeof payload.from === 'string' ? payload.from : '';
        const to = typeof payload.to === 'string' ? payload.to : '';
        const movedCards = ev.affectedCardIds
          .map((id) => lookupCard(id))
          .filter((c): c is Card => c !== null);

        if (ev.reason === 'elemental-source-consumed' && movedCards.length > 0) {
          const consumed = movedCards[0]!;
          stagedVeil = pushUniqueCards(stagedVeil, [consumed]);
          stagedPlayers = stagedPlayers.map((p) =>
            p.id === ev.actor && p.hand
              ? {
                  ...p,
                  hand: p.hand.filter((c) => c.id !== consumed.id),
                  handCount: Math.max(0, p.handCount - 1)
                }
              : p
          );
          triggerHeadline = triggerHeadline ?? `Activated ${consumed.shortLabel} (${consumed.label})`;
          triggerDetail = triggerDetail ?? 'Resolving elemental effect on the Board…';
          triggerHighlight = 'veil';
          triggerMaxSeq = ev.seq;
        } else if (to === 'veil' && (from === 'event' || from === 'center' || from === 'parallel')) {
          if (from === 'event') {
            stagedBoard.event = [];
            stagedEventRevealed = false;
            stagedEventReality = null;
          } else if (from === 'center') {
            stagedBoard.center = [];
            stagedCenterRevealed = false;
            stagedCenterAbandoned = false;
          } else if (from === 'parallel') {
            if (movedCards.length > 0) {
              for (const c of movedCards) {
                stagedBoard.parallel = removeCardIdFromSlot(stagedBoard.parallel, c.id);
              }
            } else {
              stagedBoard.parallel = [];
            }
          }
          if (movedCards.length > 0) {
            stagedVeil = pushUniqueCards(stagedVeil, movedCards);
          }
          if (ev.reason === 'fire-burn-board' || ev.reason === 'displaced-by-major-arrival') {
            triggerHeadline =
              ev.reason === 'fire-burn-board'
                ? `Burned ${from.toUpperCase()} card → Veil`
                : `Displaced Minor from Parallel → Veil`;
            triggerDetail = 'Drawing replacement from Deck of Days…';
            triggerHighlight = 'veil';
            triggerMaxSeq = ev.seq;
          }
        } else if (ev.reason === 'reconciliation-sacrifice' && movedCards.length > 0) {
          stagedVeil = pushUniqueCards(stagedVeil, movedCards);
          triggerMaxSeq = ev.seq;
        }
      } else if (
        ev.type === 'TreasureClaimed' ||
        ev.type === 'BarrierReconciled' ||
        ev.type === 'TrialPassed'
      ) {
        // Clear claimed Center immediately; Event removal/Veil transfer is driven by explicit CardMoved
        stagedBoard.center = [];
        stagedCenterRevealed = false;
        stagedCenterAbandoned = false;
        triggerHeadline =
          ev.type === 'TreasureClaimed'
            ? 'Treasure claimed — refilling Board'
            : ev.type === 'BarrierReconciled'
              ? 'Barrier reconciled — refilling Board'
              : 'Trial passed — refilling Board';
        triggerDetail = 'Sliding next card from Deck of Days onto the Board…';
        triggerHighlight = 'board';
        triggerMaxSeq = ev.seq;
      } else if (ev.type === 'AbandonedCardClaimed') {
        stagedBoard.center = [];
        stagedCenterRevealed = false;
        stagedCenterAbandoned = false;
        triggerHeadline = 'Abandoned card claimed — refilling Board';
        triggerDetail = 'Drawing next card from Deck of Days…';
        triggerHighlight = 'board';
        triggerMaxSeq = ev.seq;
      } else if (ev.type === 'MajorArrived') {
        if (ev.reason === 'major-arrived-for-eclipse') {
          arrivalEvent = ev;
        } else {
          // Non-eclipse Court arrived before this Eclipse in the same command
          const arrived = lookupCard(
            typeof payload.cardId === 'string' ? payload.cardId : ev.affectedCardIds[0]
          );
          if (arrived) {
            stagedBoard.parallel = addVisibleCardToSlot(stagedBoard.parallel, arrived);
            stagedDaysCount = Math.max(0, stagedDaysCount - 1);
          }
        }
      } else if (ev.type === 'MajorContentionResolved') {
        const exited = lookupCard(typeof payload.exitedCardId === 'string' ? payload.exitedCardId : undefined);
        const kept = lookupCard(typeof payload.keptCardId === 'string' ? payload.keptCardId : undefined);
        if (exited) {
          stagedBoard.parallel = removeCardIdFromSlot(stagedBoard.parallel, exited.id);
          stagedVeil = pushUniqueCards(stagedVeil, [exited]);
        }
        if (kept) {
          stagedBoard.parallel = addVisibleCardToSlot(stagedBoard.parallel, kept);
        }
        stagedDaysCount = Math.max(0, stagedDaysCount - 1);
      }
    }

    // Parse THIS EclipseFormed event's structured fields
    const ePayload = eclipseEvent.payload ?? {};
    const residentId =
      typeof ePayload.residentCardId === 'string'
        ? ePayload.residentCardId
        : eclipseEvent.affectedCardIds[0];
    const arrivingId =
      typeof ePayload.arrivingCardId === 'string'
        ? ePayload.arrivingCardId
        : eclipseEvent.affectedCardIds[1];
    const residentCard = lookupCard(residentId);
    const arrivingCard = lookupCard(arrivingId);
    const residentSlot = parseResidentSlot(ePayload);
    const provenance = parseProvenance(ePayload);
    const bonusVP = typeof ePayload.courtBonusVP === 'number' ? ePayload.courtBonusVP : 1;
    const eclipseCount = typeof ePayload.eclipseCount === 'number' ? ePayload.eclipseCount : 1;
    const requiredEclipses =
      typeof ePayload.requiredEclipses === 'number' ? ePayload.requiredEclipses : 3;
    const disposition =
      typeof ePayload.disposition === 'string' ? ePayload.disposition : 'both_to_veil';
    const rawTrophy = ePayload.trophy as EclipseTrophy | undefined;
    const trophyLabel = rawTrophy?.shortLabel ?? `☀ +${bonusVP}`;

    // Identify the companion eclipse-resolved Veil movement event right after EclipseFormed
    const nextEv = deltaEvents[eclipseEventDeltaIndex + 1];
    const veilMoveEvent =
      nextEv && nextEv.type === 'CardMoved' && nextEv.reason === 'eclipse-resolved' ? nextEv : null;
    const veiledIdsFromPayload = Array.isArray(ePayload.veiledCardIds)
      ? (ePayload.veiledCardIds.filter((id): id is string => typeof id === 'string') as string[])
      : veilMoveEvent
        ? [...veilMoveEvent.affectedCardIds]
        : disposition === 'both_to_veil'
          ? [residentId, arrivingId].filter((id): id is string => Boolean(id))
          : [];
    const veiledCards = veiledIdsFromPayload
      .map((id) => lookupCard(id))
      .filter((c): c is Card => c !== null);

    // Ensure Resident Court is visible in its Board slot before Arrival
    if (residentCard) {
      if (residentSlot === 'parallel') {
        stagedBoard.parallel = addVisibleCardToSlot(stagedBoard.parallel, residentCard);
      } else if (residentSlot === 'event') {
        stagedBoard.event = addVisibleCardToSlot(stagedBoard.event, residentCard);
      } else {
        stagedBoard.center = addVisibleCardToSlot(stagedBoard.center, residentCard);
      }
    }

    const beatsDraft: Omit<EclipsePresentationBeat, 'stepNumber' | 'totalSteps'>[] = [];

    // BEAT 1 (optional): Trigger beat (e.g. rejected Center -> Veil, Fire burn, claim clear)
    if (triggerHeadline) {
      beatsDraft.push({
        kind: 'trigger',
        headline: triggerHeadline,
        detail: triggerDetail ?? provenance.label,
        autoAdvanceMs: ECLIPSE_BEAT_TIMING_MS.trigger,
        highlightZone: triggerHighlight,
        stagedView: buildStagedProjectedView({
          basePrev: prevView,
          nextView,
          board: stagedBoard,
          veil: stagedVeil,
          daysCount: stagedDaysCount,
          players: stagedPlayers,
          eventRevealed: stagedEventRevealed,
          eventReality: stagedEventReality,
          centerRevealed: stagedCenterRevealed,
          centerAbandoned: stagedCenterAbandoned,
          maxEventSeq: triggerMaxSeq
        })
      });
    }

    // BEAT 2: Arriving Court drawn & visibly meets Resident Court in Parallel / Board!
    if (arrivingCard) {
      if (residentSlot === 'parallel') {
        stagedBoard.parallel = addVisibleCardToSlot(stagedBoard.parallel, arrivingCard);
      } else if (residentSlot === 'event') {
        stagedBoard.event = addVisibleCardToSlot(stagedBoard.event, arrivingCard);
      } else {
        stagedBoard.center = addVisibleCardToSlot(stagedBoard.center, arrivingCard);
      }
    }
    if (arrivalEvent) {
      stagedDaysCount = Math.max(0, stagedDaysCount - 1);
    }

    const arrivalMaxSeq = arrivalEvent ? arrivalEvent.seq : Math.max(triggerMaxSeq, eclipseEvent.seq - 1);
    beatsDraft.push({
      kind: 'arrival',
      headline: arrivingCard
        ? `${arrivingCard.shortLabel} (${arrivingCard.label}) drawn from Deck of Days`
        : 'Matching Classic Court arrived!',
      detail:
        residentCard && arrivingCard
          ? `${arrivingCard.shortLabel} meets resident ${residentCard.shortLabel} (${residentCard.label}) in ${residentSlot === 'parallel' ? 'Parallel Dimension' : residentSlot.toUpperCase()}!`
          : 'Matching opposite-color Courts aligned on the Board!',
      autoAdvanceMs: ECLIPSE_BEAT_TIMING_MS.arrival,
      highlightZone: 'parallel',
      stagedView: buildStagedProjectedView({
        basePrev: prevView,
        nextView,
        board: stagedBoard,
        veil: stagedVeil,
        daysCount: stagedDaysCount,
        players: stagedPlayers,
        eventRevealed: stagedEventRevealed,
        eventReality: stagedEventReality,
        centerRevealed: stagedCenterRevealed,
        centerAbandoned: stagedCenterAbandoned,
        maxEventSeq: arrivalMaxSeq
      })
    });

    // BEAT 3: Eclipse Scored (PAUSED — Spotlight opens, trophy & +VP lock beside Ace, BOTH Courts still visible on Board!)
    const actor = stagedPlayers.find((p) => p.id === eclipseEvent.actor);
    const actorName = actor?.name ?? eclipseEvent.actor;
    stagedPlayers = stagedPlayers.map((p) => {
      if (p.id !== eclipseEvent.actor) return p;
      const nextTrophies =
        rawTrophy && !p.eclipseTrophies.some((t) => t.id === rawTrophy.id)
          ? [...p.eclipseTrophies, rawTrophy]
          : p.eclipseTrophies;
      return {
        ...p,
        eclipseCount,
        eclipseBonusVP: p.eclipseBonusVP + bonusVP,
        eclipseTrophies: nextTrophies
      };
    });

    beatsDraft.push({
      kind: 'eclipse',
      headline: `☀ ECLIPSE FORMED — ${actorName}`,
      detail: `+${bonusVP} permanent VP · ${eclipseCount}/${requiredEclipses} Eclipses · Trophy ${trophyLabel} locked beside Ace`,
      autoAdvanceMs: null,
      highlightZone: 'player',
      stagedView: buildStagedProjectedView({
        basePrev: prevView,
        nextView,
        board: stagedBoard,
        veil: stagedVeil,
        daysCount: stagedDaysCount,
        players: stagedPlayers,
        eventRevealed: stagedEventRevealed,
        eventReality: stagedEventReality,
        centerRevealed: stagedCenterRevealed,
        centerAbandoned: stagedCenterAbandoned,
        maxEventSeq: eclipseEvent.seq
      })
    });

    // BEAT 4: Both Courts depart Board -> Veil (final replacement Center / Event STILL withheld!)
    if (residentCard) {
      stagedBoard.parallel = removeCardIdFromSlot(stagedBoard.parallel, residentCard.id);
      stagedBoard.event = removeCardIdFromSlot(stagedBoard.event, residentCard.id);
      stagedBoard.center = removeCardIdFromSlot(stagedBoard.center, residentCard.id);
    }
    if (arrivingCard) {
      stagedBoard.parallel = removeCardIdFromSlot(stagedBoard.parallel, arrivingCard.id);
      stagedBoard.event = removeCardIdFromSlot(stagedBoard.event, arrivingCard.id);
      stagedBoard.center = removeCardIdFromSlot(stagedBoard.center, arrivingCard.id);
    }
    if (veiledCards.length > 0) {
      stagedVeil = pushUniqueCards(stagedVeil, veiledCards);
    }

    const veilBeatMaxSeq = veilMoveEvent ? veilMoveEvent.seq : eclipseEvent.seq;
    const isLastInQueue = qIdx === eclipseEvents.length - 1;
    beatsDraft.push({
      kind: 'veil_transfer',
      headline:
        veiledCards.length === 2
          ? `Both Courts (${veiledCards.map((c) => c.shortLabel).join(' & ')}) moved to the Veil`
          : veiledCards.length === 1
            ? `${veiledCards[0]!.shortLabel} moved to the Veil`
            : 'Eclipse Courts settled beside Ace',
      detail: isLastInQueue
        ? 'Revealing final Board state…'
        : `Proceeding to Eclipse ${qIdx + 2} of ${eclipseEvents.length}…`,
      autoAdvanceMs: ECLIPSE_BEAT_TIMING_MS.veilTransfer,
      highlightZone: 'veil',
      stagedView: buildStagedProjectedView({
        basePrev: prevView,
        nextView,
        board: stagedBoard,
        veil: stagedVeil,
        daysCount: stagedDaysCount,
        players: stagedPlayers,
        eventRevealed: stagedEventRevealed,
        eventReality: stagedEventReality,
        centerRevealed: stagedCenterRevealed,
        centerAbandoned: stagedCenterAbandoned,
        maxEventSeq: veilBeatMaxSeq
      })
    });

    const totalSteps = beatsDraft.length;
    const beats: EclipsePresentationBeat[] = beatsDraft.map((b, idx) => ({
      ...b,
      stepNumber: idx + 1,
      totalSteps
    }));

    queue.push({
      id: `eclipse-seq-${eclipseEvent.seq}`,
      eventSeq: eclipseEvent.seq,
      queueIndex: qIdx,
      queueTotal: eclipseEvents.length,
      actorId: eclipseEvent.actor,
      actorName,
      residentCard,
      arrivingCard,
      residentSlot,
      rejectedCenterCard,
      bonusVP,
      eclipseCount,
      requiredEclipses,
      isWinningEclipse: eclipseCount >= requiredEclipses,
      disposition,
      provenance,
      trophyLabel,
      veiledCards,
      summary: eclipseEvent.summary,
      beats
    });

    cursorIdx = veilMoveEvent ? eclipseEventDeltaIndex + 2 : eclipseEventDeltaIndex + 1;
  }

  return queue;
}
