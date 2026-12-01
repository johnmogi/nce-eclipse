import { ELEMENT_META, isMajorCard, type Card, type Element } from '../../engine/index.js';
import { getVisualCardArt, type Nexus92CardMeta } from '../generated/nexus92Manifest.js';

export type TarotCardSize = 'mini' | 'sm' | 'hand' | 'board' | 'spotlight' | 'gallery';
export type CardSkinMode = 'illustrated' | 'classic';

export interface ZoomInspectPayload {
  readonly cardId?: string;
  readonly title: string;
  readonly classicLabel?: string;
  readonly shortLabel: string;
  readonly element?: Element | null;
  readonly color?: 'black' | 'red';
  readonly vp?: number;
  readonly courtBonus?: number;
  readonly deck?: 'sunlight' | 'moonlight';
  readonly arcana?: 'Major' | 'Minor';
  readonly lineage?: string;
  readonly pairedCard?: string;
  readonly coreMeaning?: string;
  readonly lgUrl: string | null;
  readonly smUrl: string | null;
  readonly hasArtwork: boolean;
  readonly lifecycle?: string;
}

const ELEMENT_COLOR_VAR: Record<Element, string> = {
  air: '#8fb8e6',
  fire: '#f0945d',
  water: '#e46c8a',
  earth: '#c7a45b'
};

function FallbackTarotVector({
  element,
  deck,
  isMajor
}: {
  element: Element | null;
  deck: 'sunlight' | 'moonlight';
  isMajor: boolean;
}) {
  const stroke = element ? ELEMENT_COLOR_VAR[element] : deck === 'sunlight' ? '#e7c275' : '#9fb4e8';
  return (
    <svg className="tarot-fallback-svg" viewBox="0 0 180 300" aria-hidden="true">
      <rect x="8" y="8" width="164" height="284" rx="10" fill="none" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.5" />
      <rect x="15" y="15" width="150" height="270" rx="6" fill="none" stroke={stroke} strokeOpacity="0.22" strokeWidth="1" />
      <polygon
        points="90,46 144,150 90,254 36,150"
        fill={stroke}
        fillOpacity="0.06"
        stroke={stroke}
        strokeOpacity="0.35"
        strokeWidth="1.2"
      />
      <circle cx="90" cy="150" r={isMajor ? 40 : 32} fill="none" stroke={stroke} strokeOpacity="0.4" strokeWidth="1.4" />
      <circle cx="90" cy="150" r={isMajor ? 22 : 16} fill={stroke} fillOpacity="0.14" stroke={stroke} strokeWidth="1.6" />
    </svg>
  );
}

export function buildZoomPayloadFromEngineCard(card: Card): ZoomInspectPayload {
  const art = getVisualCardArt(card.id);
  return {
    cardId: art?.id ?? card.id,
    title: art ? art.printedTitle : card.label,
    classicLabel: card.label,
    shortLabel: card.shortLabel,
    element: card.element ?? art?.element ?? null,
    color: card.color,
    vp: card.vp,
    courtBonus: card.courtBonus,
    deck: card.realm ?? art?.deck,
    arcana: art?.arcana ?? (isMajorCard(card) ? 'Major' : 'Minor'),
    lineage: card.lineageSuit ?? art?.lineage,
    pairedCard: card.pairedMajorId ?? art?.pairedCard,
    coreMeaning: art?.coreMeaning,
    lgUrl: art?.lgUrl ?? null,
    smUrl: art?.smUrl ?? null,
    hasArtwork: Boolean(art?.hasArtwork),
    lifecycle: art?.lifecycle
  };
}

export function buildZoomPayloadFromMaster(meta: Nexus92CardMeta): ZoomInspectPayload {
  const elMeta = meta.element ? ELEMENT_META[meta.element] : null;
  const rankShort =
    meta.arcana === 'Major'
      ? String(meta.rank).padStart(2, '0')
      : meta.rank === 1
        ? 'A'
        : String(meta.rank);
  return {
    cardId: meta.id,
    title: meta.printedTitle,
    shortLabel: elMeta ? `${rankShort}${elMeta.suitSymbol}` : `${rankShort} ☀`,
    element: meta.element,
    color: meta.deck === 'sunlight' ? 'red' : 'black',
    vp: meta.arcana === 'Minor' ? (meta.rank <= 3 ? 1 : meta.rank <= 6 ? 2 : 3) : 0,
    deck: meta.deck,
    arcana: meta.arcana,
    lineage: meta.lineage,
    pairedCard: meta.pairedCard,
    coreMeaning: meta.coreMeaning,
    lgUrl: meta.lgUrl,
    smUrl: meta.smUrl,
    hasArtwork: meta.hasArtwork,
    lifecycle: meta.lifecycle
  };
}

export function TarotCard({
  card,
  masterMeta,
  size = 'hand',
  skin = 'illustrated',
  statusTag,
  subtitle,
  selected,
  selectionOrder,
  highlighted,
  disabled,
  dormant,
  parallelRole,
  disableCardClickZoom,
  onClick,
  onZoom
}: {
  card?: Card;
  masterMeta?: Nexus92CardMeta;
  size?: TarotCardSize;
  skin?: CardSkinMode;
  statusTag?: string;
  subtitle?: string;
  selected?: boolean;
  selectionOrder?: number;
  highlighted?: boolean;
  disabled?: boolean;
  dormant?: boolean;
  parallelRole?: 'lead' | 'anchor' | 'dormant';
  disableCardClickZoom?: boolean;
  onClick?: () => void;
  onZoom?: (payload: ZoomInspectPayload) => void;
}) {
  const art = masterMeta ?? (card ? getVisualCardArt(card.id) : null);
  const showArt = skin === 'illustrated' && Boolean(art?.hasArtwork && art.smUrl);

  const isMajor = isMajorCard(card) || art?.arcana === 'Major';

  const element = card?.element ?? art?.element ?? null;
  const elMeta = element ? ELEMENT_META[element] : null;
  const deck = card?.realm ?? art?.deck ?? (card?.color === 'red' ? 'sunlight' : 'moonlight');
  const colorClass = card?.color === 'red' || deck === 'sunlight' ? 'color-red' : 'color-black';

  const shortGlyph =
    card?.shortLabel ??
    (art
      ? art.arcana === 'Major'
        ? `${String(art.rank).padStart(2, '0')}${art.deck === 'sunlight' ? '☀' : '☾'}`
        : `${art.rank === 1 ? 'A' : art.rank}${elMeta?.suitSymbol ?? ''}`
      : '?');

  const isNativeNexusCard = Boolean(
    card && (card.family === 'sun-minor' || card.family === 'moon-minor' || card.family === 'sun-major' || card.family === 'moon-major')
  );

  const bottomTitle = isNativeNexusCard
    ? card!.label
    : skin === 'illustrated' && art
      ? art.printedTitle
      : card?.label ?? art?.printedTitle ?? '';

  const vpOrAuraLabel =
    selectionOrder !== undefined
      ? `#${selectionOrder}`
      : isMajorCard(card)
        ? `+${card?.courtBonus ?? 1}`
        : card
          ? `${card.vp} VP`
          : art?.arcana === 'Major'
            ? art.deck === 'sunlight'
              ? 'SUN'
              : 'MOON'
            : `${art && art.rank <= 3 ? 1 : art && art.rank <= 6 ? 2 : 3} VP`;

  const isClickable = Boolean(onClick) && !disabled;
  const zoomPayload = card
    ? buildZoomPayloadFromEngineCard(card)
    : masterMeta
      ? buildZoomPayloadFromMaster(masterMeta)
      : null;
  const canClickToZoom = Boolean(
    !isClickable && !disabled && !disableCardClickZoom && onZoom && zoomPayload && size !== 'mini'
  );
  const canInspect = Boolean(onZoom && zoomPayload && size !== 'mini');

  return (
    <div
      className={`tarot-card tarot-size-${size} ${colorClass} tarot-realm-${deck} ${
        isMajor ? 'tarot-is-major' : 'tarot-is-minor'
      } ${showArt ? 'tarot-has-art' : 'tarot-no-art'} ${isClickable ? 'clickable' : ''} ${
        canClickToZoom ? 'tarot-zoomable' : ''
      } ${selected ? 'tarot-selected' : ''} ${highlighted ? 'tarot-highlighted' : ''} ${
        disabled ? 'card-disabled' : ''
      } ${dormant ? 'tarot-dormant' : ''} ${
        parallelRole ? `tarot-parallel-${parallelRole}` : ''
      }`}
      title={
        canClickToZoom
          ? `Click to inspect ${bottomTitle} full-size`
          : canInspect
            ? `${bottomTitle} (Right-click or press ⤢ to inspect full-size)`
            : undefined
      }
      onClick={
        isClickable
          ? onClick
          : canClickToZoom
            ? (e) => {
                e.stopPropagation();
                onZoom!(zoomPayload!);
              }
            : undefined
      }
      onContextMenu={
        canInspect
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              onZoom!(zoomPayload!);
            }
          : undefined
      }
      role={isClickable || canClickToZoom ? 'button' : undefined}
      tabIndex={isClickable || canClickToZoom ? 0 : undefined}
      onKeyDown={
        isClickable && onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : canClickToZoom
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onZoom!(zoomPayload!);
                }
              }
            : undefined
      }
    >
      {/* Artwork Layer */}
      {showArt && art?.smUrl ? (
        <img
          src={art.smUrl}
          alt={bottomTitle}
          className="tarot-art-img"
          loading="lazy"
          draggable={false}
        />
      ) : (
        <div className="tarot-fallback-backdrop">
          <FallbackTarotVector element={element} deck={deck} isMajor={isMajor} />
          <div className="tarot-fallback-center">
            <span className="tarot-fallback-glyph">{shortGlyph}</span>
            {size !== 'mini' && (
              <span className="tarot-fallback-el">
                {elMeta ? elMeta.label : deck === 'sunlight' ? 'Sunlight' : 'Moonlight'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Top Gameplay Indices (Always legible at a glance) */}
      <div className="tarot-top-bar">
        <span className={`tarot-corner-index ${colorClass}`}>{shortGlyph}</span>
        <span
          className={`tarot-vp-pill ${
            selectionOrder !== undefined
              ? 'pill-selected'
              : isMajor
                ? 'pill-major'
                : 'pill-minor'
          }`}
        >
          {vpOrAuraLabel}
        </span>
      </div>

      {/* Optional Full-Art Inspect Trigger (also accessible via Right-Click or direct click when card isn't a gameplay target) */}
      {onZoom && zoomPayload && size !== 'mini' && (
        <button
          type="button"
          className="tarot-zoom-btn"
          title="Inspect full-size artwork & ability (or right-click card)"
          aria-label={`Inspect ${bottomTitle}`}
          onClick={(e) => {
            e.stopPropagation();
            onZoom(zoomPayload);
          }}
        >
          <span className="tarot-zoom-icon" aria-hidden="true">⤢</span>
          <span className="tarot-zoom-label">Zoom</span>
        </button>
      )}

      {/* Bottom Title & Status Scrim */}
      <div className="tarot-bottom-scrim">
        {statusTag && <div className="tarot-status-tag">{statusTag}</div>}
        <div className="tarot-title-line">{bottomTitle}</div>
        {size !== 'mini' && isNativeNexusCard && subtitle && (
          <div className="tarot-sub-line">{subtitle}</div>
        )}
        {size !== 'mini' && !isNativeNexusCard && card && skin === 'illustrated' && art && (
          <div className="tarot-sub-line">
            {card.label}
            {subtitle ? ` · ${subtitle}` : ''}
          </div>
        )}
        {size !== 'mini' && !isNativeNexusCard && (!card || skin !== 'illustrated') && subtitle && (
          <div className="tarot-sub-line">{subtitle}</div>
        )}
      </div>
    </div>
  );
}
