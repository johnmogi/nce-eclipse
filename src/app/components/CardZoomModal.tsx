import { useEffect } from 'react';
import { ELEMENT_META, getMajorSpec } from '../../engine/index.js';
import { NEXUS_92_BY_ID } from '../generated/nexus92Manifest.js';
import type { ZoomInspectPayload } from './TarotCard.js';

export function CardZoomModal({
  card,
  onClose
}: {
  card: ZoomInspectPayload | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, onClose]);

  if (!card) return null;

  const elMeta = card.element ? ELEMENT_META[card.element] : null;
  const paired = card.pairedCard ? NEXUS_92_BY_ID[card.pairedCard] : null;
  const majorSpec = card.cardId ? getMajorSpec(card.cardId) : null;
  const imgSrc = card.lgUrl ?? card.smUrl;

  return (
    <div
      className="card-zoom-backdrop"
      data-testid="card-zoom-modal"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Card inspection: ${card.title}`}
    >
      <div className="card-zoom-sheet" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="btn btn-sm card-zoom-close"
          onClick={onClose}
          aria-label="Close card preview"
        >
          ✕ Close
        </button>

        <div className="card-zoom-art-col">
          {imgSrc ? (
            <img src={imgSrc} alt={card.title} className="card-zoom-img" />
          ) : (
            <div className="card-zoom-placeholder">
              <div className="card-zoom-placeholder-glyph">{card.shortLabel}</div>
              <div className="brand-sub">{card.title}</div>
              <span className="badge">Artwork Pending ({card.lifecycle ?? 'STUB'})</span>
            </div>
          )}
        </div>

        <div className="card-zoom-info-col">
          <div className="card-zoom-kicker">
            <span className="badge badge-ok">
              {card.arcana === 'Major' ? 'Major Arcana' : 'Minor Arcana'}
            </span>
            {card.deck && (
              <span className="badge">
                {card.deck === 'sunlight' ? '☀ Sunlight Realm' : '☾ Moonlight Realm'}
              </span>
            )}
            {elMeta && (
              <span className="badge">
                {elMeta.suitSymbol} {elMeta.label}
              </span>
            )}
          </div>

          <h2 className="card-zoom-title">{card.title}</h2>
          {card.classicLabel && card.classicLabel !== card.title && (
            <div className="brand-sub">Classic Slot Identity: {card.classicLabel} ({card.shortLabel})</div>
          )}

          <div className="card-zoom-stats">
            {card.courtBonus ? (
              <div className="metric-box">
                <div className="metric-label">Court Aura / Eclipse VP</div>
                <div className="metric-value">+{card.courtBonus} VP</div>
              </div>
            ) : (
              <div className="metric-box">
                <div className="metric-label">Value Power (VP)</div>
                <div className="metric-value">{card.vp ?? 0} VP</div>
              </div>
            )}
            {elMeta && (
              <div className="metric-box">
                <div className="metric-label">Elemental Dominance</div>
                <div className="metric-value" style={{ fontSize: '0.95rem' }}>
                  Beats {ELEMENT_META[elMeta.beats].label} · Weak to{' '}
                  {ELEMENT_META[elMeta.vulnerableTo].label}
                </div>
              </div>
            )}
          </div>

          {majorSpec && (
            <div className="card-zoom-lore" data-testid="card-zoom-level2-spec">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="metric-label">Level 2 Major Ability</span>
                <span className={`badge ${majorSpec.specStatus === 'agreed' ? 'badge-ok' : 'badge-warn'}`}>
                  {majorSpec.specStatus.toUpperCase()}
                  {majorSpec.championElement ? ` · ${ELEMENT_META[majorSpec.championElement].label} Champion` : ''}
                </span>
              </div>
              <p>{majorSpec.abilitySummary}</p>
            </div>
          )}

          {card.coreMeaning && card.coreMeaning.trim().toLowerCase() !== 'unresolved' && (
            <div className="card-zoom-lore">
              <div className="metric-label">Nexus Canon Meaning</div>
              <p>{card.coreMeaning}</p>
            </div>
          )}

          {paired && (
            <div className="card-zoom-pair">
              <div className="metric-label">Paired Sun / Moon Counterpart</div>
              <div>
                <strong>{paired.printedTitle}</strong> ({paired.deck === 'sunlight' ? '☀ Sunlight' : '☾ Moonlight'} ·{' '}
                {paired.id})
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
