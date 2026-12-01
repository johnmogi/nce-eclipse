import type { BackGroup } from '../../engine/index.js';
import { CARD_BACK_URLS } from '../generated/nexus92Manifest.js';

const BACK_META: Readonly<
  Record<
    BackGroup,
    {
      readonly title: string;
      readonly tag: string;
      readonly cssClass: string;
    }
  >
> = {
  minor: {
    title: 'Minor Arcana',
    tag: 'MINOR',
    cssClass: 'card-back-minor'
  },
  major: {
    title: 'Major Arcana · Court',
    tag: 'MAJOR',
    cssClass: 'card-back-major'
  },
  'sun-minor': {
    title: 'Sunlight Minor Arcana',
    tag: 'SUN MINOR',
    cssClass: 'card-back-sun-minor'
  },
  'moon-minor': {
    title: 'Moonlight Minor Arcana',
    tag: 'MOON MINOR',
    cssClass: 'card-back-moon-minor'
  },
  'sun-major': {
    title: 'Sunlight Major Arcana',
    tag: 'SUN MAJOR',
    cssClass: 'card-back-sun'
  },
  'moon-major': {
    title: 'Moonlight Major Arcana',
    tag: 'MOON MAJOR',
    cssClass: 'card-back-moon'
  }
};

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
  const imgUrl = CARD_BACK_URLS[backGroup];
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
      <img
        src={imgUrl}
        alt={label ?? meta.title}
        className="card-back-img"
        draggable={false}
      />
      <div className="card-back-overlay">
        <span className="card-back-pill">{label ?? meta.tag}</span>
        {subtitle && <span className="card-back-sub-pill">{subtitle}</span>}
      </div>
    </div>
  );
}
