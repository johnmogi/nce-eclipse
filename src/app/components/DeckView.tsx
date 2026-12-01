import { useMemo, useState } from 'react';
import {
  ELEMENT_META,
  ELEMENTS,
  isMajorCard,
  type ProjectedGameView,
  type Viewer
} from '../../engine/index.js';
import { NEXUS_92_CARDS } from '../generated/nexus92Manifest.js';
import { CardBack } from './CardBack.js';
import { CardZoomModal } from './CardZoomModal.js';
import { TarotCard, type ZoomInspectPayload } from './TarotCard.js';

type DeckTab = 'gallery92' | 'tracker';
type GalleryFilter = 'all' | 'majors' | 'minors' | 'sunlight' | 'moonlight' | 'ready' | 'pending';

export function DeckView({ view, viewer }: { view: ProjectedGameView; viewer: Viewer }) {
  const [tab, setTab] = useState<DeckTab>('gallery92');
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [zoomCard, setZoomCard] = useState<ZoomInspectPayload | null>(null);

  const readyCount = useMemo(() => NEXUS_92_CARDS.filter((c) => c.hasArtwork).length, []);
  const pendingCount = NEXUS_92_CARDS.length - readyCount;

  const filteredCards = useMemo(() => {
    return NEXUS_92_CARDS.filter((c) => {
      if (filter === 'majors') return c.arcana === 'Major';
      if (filter === 'minors') return c.arcana === 'Minor';
      if (filter === 'sunlight') return c.deck === 'sunlight';
      if (filter === 'moonlight') return c.deck === 'moonlight';
      if (filter === 'ready') return c.hasArtwork;
      if (filter === 'pending') return !c.hasArtwork;
      return true;
    });
  }, [filter]);

  return (
    <section className="panel">
      <CardZoomModal card={zoomCard} onClose={() => setZoomCard(null)} />

      <div className="panel-header">
        <div>
          <h2 className="panel-title">
            {tab === 'gallery92'
              ? `Sun & Moon Nexus Master Deck · 92 Cards (${readyCount} Illustrated · ${pendingCount} Vector Fallback)`
              : `Live Game Deck Tracker · ${view.deckComponents.length} Cards (${view.ruleset.name})`}
          </h2>
          <div className="brand-sub">
            {tab === 'gallery92'
              ? 'Full 92-card Sun & Moon catalog (20 Paired Majors + 72 Minors across 8 lineages) plus all 4 Card Backs. Click any card to inspect full high-resolution artwork & canon lore.'
              : 'Static suit-by-suit card catalogue with visibility-safe known locations for the active match.'}
          </div>
        </div>
        <div className="toolbar-group">
          <button
            type="button"
            className={`btn btn-sm ${tab === 'gallery92' ? 'btn-active' : ''}`}
            data-testid="deck-tab-gallery92"
            onClick={() => setTab('gallery92')}
          >
            🃏 92-Card Master Gallery
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'tracker' ? 'btn-active' : ''}`}
            data-testid="deck-tab-tracker"
            onClick={() => setTab('tracker')}
          >
            📋 Live Match Tracker ({view.deckComponents.length})
          </button>
        </div>
      </div>

      {tab === 'gallery92' ? (
        <>
          {/* Card Backs Showcase */}
          <div className="backs-showcase-bar" data-testid="card-backs-showcase">
            <div className="backs-showcase-header">
              <strong>Card Back System (Visibility-Safe Table Signals)</strong>
              <span className="brand-sub">
                Distinct Minor vs. Major backs keep card identity hidden while signaling incoming Court/Major timing in Immediate Future #1–#3.
              </span>
            </div>
            <div className="backs-showcase-row">
              <div className="back-showcase-item">
                <CardBack backGroup="sun-minor" size="sm" />
                <span className="brand-sub">☀ Sunlight Minor</span>
              </div>
              <div className="back-showcase-item">
                <CardBack backGroup="moon-minor" size="sm" />
                <span className="brand-sub">☾ Moonlight Minor</span>
              </div>
              <div className="back-showcase-item">
                <CardBack backGroup="sun-major" size="sm" />
                <span className="brand-sub">☀ Sunlight Major</span>
              </div>
              <div className="back-showcase-item">
                <CardBack backGroup="moon-major" size="sm" />
                <span className="brand-sub">☾ Moonlight Major</span>
              </div>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="toolbar-group" style={{ marginBottom: 14 }}>
            {(
              [
                ['all', `All (${NEXUS_92_CARDS.length})`],
                ['majors', '20 Sun & Moon Majors'],
                ['minors', '72 Minors (8 Lineages)'],
                ['sunlight', '☀ Sunlight (46)'],
                ['moonlight', '☾ Moonlight (46)'],
                ['ready', `✓ Illustrated (${readyCount})`],
                ['pending', `◌ Pending Art (${pendingCount})`]
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`btn btn-sm ${filter === key ? 'btn-active' : ''}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="nexus92-gallery-grid" data-testid="nexus92-gallery-grid">
            {filteredCards.map((meta) => (
              <TarotCard
                key={meta.id}
                masterMeta={meta}
                size="gallery"
                skin="illustrated"
                statusTag={
                  meta.arcana === 'Major'
                    ? `${meta.deck === 'sunlight' ? '☀ SUN' : '☾ MOON'} MAJOR ${String(meta.rank).padStart(2, '0')}`
                    : `${meta.lineage.toUpperCase()} · ${meta.hasArtwork ? 'READY' : 'PENDING'}`
                }
                subtitle={meta.pairedCard}
                onClick={() =>
                  setZoomCard({
                    title: meta.printedTitle,
                    shortLabel:
                      meta.arcana === 'Major'
                        ? String(meta.rank).padStart(2, '0')
                        : meta.rank === 1
                          ? 'A'
                          : String(meta.rank),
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
                  })
                }
                onZoom={(p) => setZoomCard(p)}
              />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-label">Total Cards</div>
              <div className="metric-value">{view.deckComponents.length}</div>
              <div className="brand-sub">
                {view.ruleset.deckProfile === 'nexus-92'
                  ? '36 Sunlight (Roses/Vines/Vessels/Crystals) + 36 Moonlight (Air/Fire/Water/Earth) + 20 Paired Majors'
                  : view.ruleset.includeCourts
                    ? `4 suits × Ranks A–${view.ruleset.maxMinorRank} + 12 Classic Courts`
                    : `4 suits × Ranks A–${view.ruleset.maxMinorRank}`}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Event Realities (Left)</div>
              <div className="metric-value">3 / 2 / 1 VP</div>
              <div className="brand-sub">7–9 Treasure · 4–6 Barrier · 1–3 Trial</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Advantage Cycle</div>
              <div className="metric-value">♠ &gt; ♥ &gt; ♣ &gt; ♦</div>
              <div className="brand-sub">Air &gt; Water &gt; Fire &gt; Earth &gt; Air</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">View Mode</div>
              <div className="metric-value" style={{ fontSize: '1rem' }}>
                {viewer.role === 'admin' ? 'Admin' : viewer.playerId.toUpperCase()}
              </div>
              <div className="brand-sub">Visibility-safe card locations</div>
            </div>
          </div>

          {view.ruleset.deckProfile === 'nexus-92' ? (
            <div className="deck-matrix">
              {(
                [
                  ['roses', '🌹 Roses (Sun · Air)', 'sunlight'],
                  ['vines', '🌿 Vines (Sun · Fire)', 'sunlight'],
                  ['vessels', '🏺 Vessels (Sun · Water)', 'sunlight'],
                  ['crystals', '💎 Crystals (Sun · Earth)', 'sunlight'],
                  ['air', '♠ Air (Moon)', 'moonlight'],
                  ['fire', '♣ Fire (Moon)', 'moonlight'],
                  ['water', '♥ Water (Moon)', 'moonlight'],
                  ['earth', '♦ Earth (Moon)', 'moonlight']
                ] as const
              ).map(([suit, title, realm]) => {
                const suitCards = view.deckComponents.filter((d) => d.card.lineageSuit === suit);
                return (
                  <div key={suit} className="suit-column">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{title}</strong>
                      <span className="badge">{realm === 'sunlight' ? '☀ Sun' : '☾ Moon'}</span>
                    </div>
                    {suitCards.map(({ card, knownLocation }) => (
                      <div key={card.id} className="deck-row">
                        <span>
                          <strong>{card.shortLabel}</strong> {card.label} ({card.vp} VP)
                        </span>
                        <span className="brand-sub">{knownLocation}</span>
                      </div>
                    ))}
                  </div>
                );
              })}
              <div className="suit-column">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>☀☾ Sun & Moon Majors (20)</strong>
                  <span className="badge badge-ok">10 Eclipse Pairs</span>
                </div>
                {view.deckComponents
                  .filter((d) => isMajorCard(d.card))
                  .map(({ card, knownLocation }) => (
                    <div key={card.id} className="deck-row">
                      <span>
                        <strong>{card.shortLabel}</strong> {card.label} (+{card.courtBonus ?? 1})
                      </span>
                      <span className="brand-sub">{knownLocation}</span>
                    </div>
                  ))}
              </div>
            </div>
          ) : (
            <div className="deck-matrix">
              {ELEMENTS.map((el) => {
                const meta = ELEMENT_META[el];
                const suitCards = view.deckComponents.filter((d) => d.card.element === el);
                return (
                  <div key={el} className="suit-column">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>
                        {meta.suitSymbol} {meta.label} ({meta.classicSuit})
                      </strong>
                      <span className="badge">{meta.color}</span>
                    </div>
                    <div className="brand-sub">
                      Beats {ELEMENT_META[meta.beats].label} · Vulnerable to{' '}
                      {ELEMENT_META[meta.vulnerableTo].label}
                    </div>
                    {suitCards.map(({ card, knownLocation }) => (
                      <div key={card.id} className="deck-row">
                        <span>
                          <strong>{card.shortLabel}</strong> {card.label}{' '}
                          {isMajorCard(card)
                            ? `(Major · +${card.courtBonus ?? 1})`
                            : `(${card.vp} VP)`}
                        </span>
                        <span className="brand-sub">{knownLocation}</span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
