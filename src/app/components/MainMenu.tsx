import { useState } from 'react';
import type { PlayControlMode } from '../../sim/botController.js';
import { CARD_BACK_URLS, NEXUS_92_BY_ID } from '../generated/nexus92Manifest.js';
import type { PersistedSession } from '../storage.js';

export function MainMenu({
  savedSessions,
  onStartSunMoon,
  onStartTutorial,
  onStartClassic,
  onOpenGallery,
  onResumeSession
}: {
  savedSessions: readonly PersistedSession[];
  onStartSunMoon: (opts: { controlMode: PlayControlMode; seed?: string }) => void;
  onStartTutorial: () => void;
  onStartClassic: (opts: { controlMode: PlayControlMode }) => void;
  onOpenGallery: () => void;
  onResumeSession: (session: PersistedSession) => void;
}) {
  const [controlMode, setControlMode] = useState<PlayControlMode>('human-vs-bot');
  const [customSeed, setCustomSeed] = useState('');

  const latestSave = savedSessions.length > 0 ? savedSessions[0]! : null;
  const sunPreview = NEXUS_92_BY_ID['SUN-MAJ-00']?.smUrl;
  const moonPreview = NEXUS_92_BY_ID['MOON-MAJ-00']?.smUrl;
  const rosesPreview = NEXUS_92_BY_ID['SUN-ROSES-01']?.smUrl;
  const waterPreview = NEXUS_92_BY_ID['MOON-WATER-01']?.smUrl;

  return (
    <div className="menu-shell" data-testid="main-menu">
      <div className="menu-hero">
        <div className="menu-hero-copy">
          <div className="menu-kicker">SUNLIGHT &amp; MOONLIGHT TAROT STRATEGY</div>
          <h1 className="menu-title">NEXUS ECLIPSE</h1>
          <p className="menu-subtitle">
            Outread your rival, command the four elements, awaken paired Major Arcana, and claim
            your Elemental Champion across the full 92-card low-poly Nexus deck.
          </p>

          <div className="menu-mode-row">
            <span className="menu-label">Play Mode:</span>
            <button
              type="button"
              className={`btn btn-sm ${controlMode === 'human-vs-bot' ? 'btn-active' : ''}`}
              onClick={() => setControlMode('human-vs-bot')}
            >
              👤 vs 🤖 Solo vs Bot
            </button>
            <button
              type="button"
              className={`btn btn-sm ${controlMode === 'hotseat' ? 'btn-active' : ''}`}
              onClick={() => setControlMode('hotseat')}
            >
              👥 2P Local Hotseat
            </button>
            <input
              type="text"
              className="input input-compact mono"
              placeholder="optional seed..."
              value={customSeed}
              onChange={(e) => setCustomSeed(e.target.value)}
              aria-label="Optional custom match seed"
              style={{ maxWidth: 150 }}
            />
          </div>

          <div className="menu-primary-actions">
            <button
              type="button"
              className="btn btn-primary menu-cta-btn"
              data-testid="menu-play-sun-moon-btn"
              onClick={() =>
                onStartSunMoon({
                  controlMode,
                  seed: customSeed.trim() || undefined
                })
              }
            >
              ☀ Play Sun &amp; Moon Nexus (92 Cards)
            </button>
            <button
              type="button"
              className="btn btn-warn menu-cta-btn"
              data-testid="menu-play-tutorial-btn"
              onClick={onStartTutorial}
            >
              🧭 Guided Tutorial (With Live Advisor)
            </button>
          </div>
        </div>

        <div className="menu-hero-fan" aria-hidden="true">
          {rosesPreview && <img src={rosesPreview} alt="" className="menu-fan-card fan-1" />}
          {sunPreview && <img src={sunPreview} alt="" className="menu-fan-card fan-2" />}
          {moonPreview && <img src={moonPreview} alt="" className="menu-fan-card fan-3" />}
          {waterPreview && <img src={waterPreview} alt="" className="menu-fan-card fan-4" />}
        </div>
      </div>

      {latestSave && (
        <div className="menu-resume-bar" data-testid="menu-resume-bar">
          <div>
            <strong>Continue Saved Match:</strong>{' '}
            <span className="brand-sub">
              {latestSave.label} · Seed <span className="mono">{latestSave.seed}</span> · Round{' '}
              {latestSave.round}, Turn {latestSave.turn}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="menu-resume-latest-btn"
            onClick={() => onResumeSession(latestSave)}
          >
            Resume Match →
          </button>
        </div>
      )}

      <div className="menu-cards-grid">
        <div className="menu-tile">
          <div className="menu-tile-head">
            <span className="badge badge-ok">LEVEL 2 · 92 CARDS</span>
            <strong>Sun &amp; Moon Double Deck</strong>
          </div>
          <p className="menu-tile-body">
            36 Sunlight Minors (Roses, Vines, Vessels, Crystals) + 36 Moonlight Minors (Air, Fire,
            Water, Earth) + 18 playable Majors &amp; 2 Gatekeepers with live Level 2 abilities and
            Elemental Champions.
          </p>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() =>
              onStartSunMoon({
                controlMode,
                seed: customSeed.trim() || undefined
              })
            }
          >
            Launch Level 2 →
          </button>
        </div>

        <div className="menu-tile">
          <div className="menu-tile-head">
            <span className="badge badge-warn">ONBOARDING</span>
            <strong>Guided Advisor Tutorial</strong>
          </div>
          <p className="menu-tile-body">
            Learn by playing: a live phase-by-phase Advisor explains Target Selection, Readings,
            Evolution, Elemental Actions, Level 2 Majors, and Sun–Moon Eclipses without blocking the
            table.
          </p>
          <button
            type="button"
            className="btn btn-sm btn-warn"
            onClick={onStartTutorial}
          >
            Start With Advisor →
          </button>
        </div>

        <div className="menu-tile">
          <div className="menu-tile-head">
            <span className="badge">LEVEL 1 · 48 CARDS</span>
            <strong>Classic Nexus Eclipse</strong>
          </div>
          <p className="menu-tile-body">
            The complete 48-card Bicycle/Poker MVP with Classic Courts (J/Q/K), 1-Slot LIFO
            contention, Reading bluffs, and 2-round Trading Market — skinned in full low-poly art.
          </p>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="menu-play-classic-btn"
            onClick={() => onStartClassic({ controlMode })}
          >
            Play Classic 48 →
          </button>
        </div>

        <div className="menu-tile">
          <div className="menu-tile-head">
            <span className="badge badge-ok">92 / 92 ART READY</span>
            <strong>Master Deck Gallery &amp; Backs</strong>
          </div>
          <p className="menu-tile-body">
            Inspect every single low-poly Sunlight &amp; Moonlight card in high resolution, read
            each Major&apos;s Level 2 ability, and preview all 4 painted card backs.
          </p>
          <div className="menu-mini-backs">
            <img src={CARD_BACK_URLS['sun-minor']} alt="Sun Minor back" />
            <img src={CARD_BACK_URLS['moon-minor']} alt="Moon Minor back" />
            <img src={CARD_BACK_URLS['sun-major']} alt="Sun Major back" />
            <img src={CARD_BACK_URLS['moon-major']} alt="Moon Major back" />
          </div>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="menu-open-gallery-btn"
            onClick={onOpenGallery}
          >
            Open 92-Card Gallery →
          </button>
        </div>
      </div>
    </div>
  );
}
