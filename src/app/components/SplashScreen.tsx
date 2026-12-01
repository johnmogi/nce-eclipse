import { useEffect } from 'react';
import { CARD_BACK_URLS, NEXUS_92_BY_ID } from '../generated/nexus92Manifest.js';

export function SplashScreen({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 2100);
    const onKey = () => onDone();
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onDone]);

  const sunArt = NEXUS_92_BY_ID['SUN-MAJ-00']?.smUrl ?? CARD_BACK_URLS['sun-major'];
  const moonArt = NEXUS_92_BY_ID['MOON-MAJ-00']?.smUrl ?? CARD_BACK_URLS['moon-major'];

  return (
    <div
      className="splash-screen"
      data-testid="splash-screen"
      onClick={onDone}
      role="button"
      tabIndex={0}
      aria-label="Nexus Eclipse splash screen — click or press any key to continue"
    >
      <div className="splash-card-crest">
        <img src={sunArt} alt="The Sun" className="splash-crest-card splash-crest-sun" />
        <div className="splash-eclipse-orb" aria-hidden="true">
          ☀
        </div>
        <img src={moonArt} alt="The Moon" className="splash-crest-card splash-crest-moon" />
      </div>
      <div className="splash-title-block">
        <div className="splash-eyebrow">SUNLIGHT &amp; MOONLIGHT NEXUS · 92-CARD EDITION</div>
        <h1 className="splash-title">NEXUS ECLIPSE</h1>
        <p className="splash-tagline">
          Readings, Deception, Elemental Mastery &amp; Paired Major Arcana
        </p>
        <span className="splash-skip-hint">Click anywhere or press any key to enter →</span>
      </div>
    </div>
  );
}
