import type { BackGroup } from '../../engine/index.js';

const BACK_META: Readonly<
  Record<
    BackGroup,
    {
      readonly title: string;
      readonly tag: string;
      readonly subtitle: string;
      readonly cssClass: string;
    }
  >
> = {
  minor: {
    title: 'Minor Arcana',
    tag: 'MINOR',
    subtitle: 'Days',
    cssClass: 'card-back-minor'
  },
  major: {
    title: 'Major Arcana · Court',
    tag: 'MAJOR',
    subtitle: 'Eclipse Arcana',
    cssClass: 'card-back-major'
  },
  'sun-major': {
    title: 'Sunlight Major Arcana',
    tag: 'SUN MAJOR',
    subtitle: 'Solar Realm',
    cssClass: 'card-back-sun'
  },
  'moon-major': {
    title: 'Moonlight Major Arcana',
    tag: 'MOON MAJOR',
    subtitle: 'Lunar Realm',
    cssClass: 'card-back-moon'
  }
};

function OrnateBackArtwork({ backGroup }: { backGroup: BackGroup }) {
  return (
    <svg className="card-back-art-svg" viewBox="0 0 180 300" aria-hidden="true">
      {/* Ornate Double Border & Corner Filigree */}
      <rect x="8" y="8" width="164" height="284" rx="10" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.4" />
      <rect x="14" y="14" width="152" height="272" rx="7" fill="none" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1" />
      {/* Corner Stars */}
      <path d="M24 24l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="currentColor" fillOpacity="0.5" />
      <path d="M156 24l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="currentColor" fillOpacity="0.5" />
      <path d="M24 276l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="currentColor" fillOpacity="0.5" />
      <path d="M156 276l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="currentColor" fillOpacity="0.5" />
      {/* Axis Lattice */}
      <line x1="90" y1="26" x2="90" y2="274" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1" />
      <line x1="28" y1="150" x2="152" y2="150" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1" />
      <polygon points="90,34 148,150 90,266 32,150" fill="none" stroke="currentColor" strokeOpacity="0.24" strokeWidth="1.2" />

      {backGroup === 'sun-major' && (
        <g>
          <circle cx="90" cy="150" r="46" fill="none" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.4" />
          <circle cx="90" cy="150" r="24" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="2.2" />
          {Array.from({ length: 12 }, (_, idx) => {
            const angle = (idx * 30 * Math.PI) / 180;
            const x1 = 90 + Math.cos(angle) * 30;
            const y1 = 150 + Math.sin(angle) * 30;
            const x2 = 90 + Math.cos(angle) * (idx % 2 === 0 ? 54 : 42);
            const y2 = 150 + Math.sin(angle) * (idx % 2 === 0 ? 54 : 42);
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="currentColor"
                strokeWidth={idx % 2 === 0 ? '2.2' : '1.3'}
                strokeLinecap="round"
              />
            );
          })}
        </g>
      )}

      {backGroup === 'moon-major' && (
        <g>
          <circle cx="90" cy="150" r="48" fill="none" stroke="currentColor" strokeOpacity="0.32" strokeWidth="1.2" strokeDasharray="3 4" />
          <path
            d="M104 108a42 42 0 1 0 24 72A34 34 0 0 1 104 108Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="114" cy="130" r="3.2" fill="currentColor" />
          <circle cx="126" cy="148" r="2" fill="currentColor" fillOpacity="0.7" />
          <circle cx="110" cy="166" r="2.2" fill="currentColor" fillOpacity="0.65" />
        </g>
      )}

      {backGroup === 'major' && (
        <g>
          {/* Eclipse Ring: Sunburst + Lunar Crescent Interlocking */}
          <circle cx="90" cy="150" r="48" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.6" />
          <circle cx="90" cy="150" r="36" fill="none" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="4 3" />
          <polygon points="90,94 134,150 90,206 46,150" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="83" cy="150" r="18" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <path
            d="M99 133a18 18 0 1 0 0 34 14 14 0 0 1 0-34Z"
            fill="currentColor"
            fillOpacity="0.35"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </g>
      )}

      {backGroup === 'minor' && (
        <g>
          <circle cx="90" cy="150" r="40" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.3" />
          <circle cx="90" cy="150" r="26" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" />
          <path
            d="M98 124a26 26 0 1 0 18 44 21 21 0 0 1-18-44Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M110 128v10M105 133h10M120 144v6M117 147h6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      )}
    </svg>
  );
}

export function CardBack({
  backGroup,
  label,
  subtitle,
  stacked,
  size = 'md',
  highlighted,
  selected,
  onClick
}: {
  backGroup: BackGroup;
  label?: string;
  subtitle?: string;
  stacked?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'board' | 'hand';
  highlighted?: boolean;
  selected?: boolean;
  onClick?: () => void;
}) {
  const meta = BACK_META[backGroup];
  return (
    <div
      className={`card-back-frame ${meta.cssClass} card-back-${size} ${
        stacked ? 'card-back-stacked' : ''
      } ${highlighted ? 'target-highlight' : ''} ${selected ? 'target-selected' : ''} ${
        onClick ? 'clickable' : ''
      }`}
      data-back-group={backGroup}
      aria-label={label ?? meta.title}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <OrnateBackArtwork backGroup={backGroup} />
      <div className="card-back-overlay">
        <span className="card-back-pill">{label ?? meta.tag}</span>
        {subtitle && <span className="card-back-sub-pill">{subtitle}</span>}
      </div>
    </div>
  );
}
