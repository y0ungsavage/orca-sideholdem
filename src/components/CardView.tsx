import { forwardRef, useEffect, useRef } from 'react'; // CHANGED
import type { Card, Suit } from '../engine/types';
import { t } from '../i18n';
import { RIVER_FLIP_DURATION_MS, RIVER_FLIP_SETTLE_MARGIN_MS } from './useTableChoreography'; // CHANGED

export type CardSize = 'xs' | 'mini' | 'rank' | 'sm' | 'rit' | 'md' | 'lg';

interface CardViewProps {
  card?: Card | null;
  hidden?: boolean;
  size?: CardSize;
  highlighted?: boolean;
  dimmed?: boolean;
  lift?: boolean;
}

const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

const SIZE_CLASSES: Record<
  CardSize,
  { box: string; rank: string; suit: string; centerSuit: string }
> = {
  xs: {
    box: 'h-6 w-[18px] rounded-[3px]',
    rank: 'text-[8px] leading-none',
    suit: 'text-[8px] leading-none',
    centerSuit: 'text-[9px] leading-none',
  },
  mini: {
    box: 'h-[36px] w-[26px] rounded-[4px]',
    rank: 'text-[9px] leading-none',
    suit: 'text-[8.5px] leading-none',
    centerSuit: 'text-[12px] leading-[0.85]',
  },
  rank: {
    box: 'h-[38px] w-[28px] rounded-[4px]',
    rank: 'text-[9.5px] leading-none',
    suit: 'text-[9px] leading-none',
    centerSuit: 'text-[13px] leading-[0.85]',
  },
  sm: {
    box: 'h-[46px] w-[32px] rounded-[5px]',
    rank: 'text-[10px] leading-none',
    suit: 'text-[10.5px] leading-none',
    centerSuit: 'text-[15.5px] leading-[0.85]',
  },
  rit: {
    box: 'h-[50px] w-[36px] rounded-[5px]',
    rank: 'text-[11px] leading-none',
    suit: 'text-[11px] leading-none',
    centerSuit: 'text-[17.5px] leading-[0.85]',
  },
  md: {
    box: 'h-14 w-10 rounded-md',
    rank: 'text-[11px] leading-none',
    suit: 'text-[11.5px] leading-none',
    centerSuit: 'text-[19px] leading-[0.85]',
  },
  lg: {
    box: 'h-[68px] w-12 rounded-md',
    rank: 'text-xs leading-none',
    suit: 'text-[13px] leading-none',
    centerSuit: 'text-[22.5px] leading-[0.85]',
  },
};

function formatRank(rank: Card['rank']): string {
  return rank === 'T' ? '10' : rank;
}

export function CardView({
  card,
  hidden = false,
  size = 'md',
  highlighted = false,
  dimmed = false,
  lift = true,
}: CardViewProps) {
  const s = SIZE_CLASSES[size];
  const dimClass = dimmed ? 'opacity-45 brightness-75 grayscale-[30%]' : '';
  const transitionClass =
    'showdown-card-transition transition-[transform,opacity,filter,box-shadow] duration-300 ease-out motion-reduce:transition-none';

  if (hidden) {
    return (
      <div
        aria-label={t('card.hiddenAria')}
        className={`${s.box} ${dimClass} relative flex shrink-0 items-center justify-center overflow-hidden border border-amber-300/35 bg-gradient-to-br from-emerald-900 via-emerald-950 to-slate-950 shadow-[0_2px_4px_rgba(0,0,0,0.5)]`}
      >
        <div
          className="h-[80%] w-[76%] rounded-[2px] border border-amber-400/35 bg-emerald-950/90"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(16,185,129,0.14) 0px, rgba(16,185,129,0.14) 2px, transparent 2px, transparent 4px)',
          }}
        />
      </div>
    );
  }

  if (!card) {
    return (
      <div
        aria-hidden="true"
        className={`${s.box} shrink-0 border border-emerald-200/15 bg-emerald-950/35 shadow-[inset_0_1px_3px_rgba(0,0,0,0.45)]`}
      />
    );
  }

  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const colorClass = isRed ? 'text-rose-600' : 'text-slate-950';
  const ringClass = highlighted
    ? `${lift ? 'z-10 -translate-y-1 ' : ''}border-amber-300/90 ring-2 ring-amber-300/95 shadow-[0_0_8px_rgba(251,191,36,0.62),0_3px_8px_rgba(0,0,0,0.42)]`
    : 'border-slate-300/90 shadow-[0_2px_5px_rgba(0,0,0,0.45)]';

  if (size === 'xs') {
    return (
      <div
        aria-label={`${SUIT_SYMBOLS[card.suit]}${formatRank(card.rank)}`}
        data-card-highlighted={highlighted ? 'true' : undefined}
        data-card-dimmed={dimmed ? 'true' : undefined}
        className={`${s.box} ${ringClass} ${dimClass} ${transitionClass} flex shrink-0 flex-col items-center justify-center border bg-gradient-to-br from-white via-slate-50 to-slate-200 font-extrabold select-none`}
      >
        <span className={`${s.rank} ${colorClass}`}>{formatRank(card.rank)}</span>
        <span className={`${s.suit} ${colorClass}`}>{SUIT_SYMBOLS[card.suit]}</span>
      </div>
    );
  }

  const padClass = size === 'mini' || size === 'rank' ? 'p-[2.5px]' : size === 'rit' ? 'p-[3px]' : 'p-1';

  return (
    <div
      aria-label={`${SUIT_SYMBOLS[card.suit]}${formatRank(card.rank)}`}
      data-card-highlighted={highlighted ? 'true' : undefined}
      data-card-dimmed={dimmed ? 'true' : undefined}
      className={`${s.box} ${ringClass} ${dimClass} ${transitionClass} ${padClass} relative flex shrink-0 flex-col justify-between overflow-hidden border bg-gradient-to-br from-white via-slate-50 to-slate-200 font-extrabold select-none`}
    >
      <div className={`flex flex-col items-center self-start leading-none ${colorClass}`}>
        <span className={s.rank}>{formatRank(card.rank)}</span>
        <span className={s.suit}>{SUIT_SYMBOLS[card.suit]}</span>
      </div>
      <span
        className={`${s.centerSuit} ${colorClass} pointer-events-none self-center`}
      >
        {SUIT_SYMBOLS[card.suit]}
      </span>
    </div>
  );
}

interface FlippableCardProps {
  card: Card;
  size?: CardSize;
  faceUp: boolean;
  isRiver?: boolean;
  settledHighlight?: boolean;
  highlighted?: boolean;
  dimmed?: boolean;
  onFlipComplete?: () => void; // CHANGED
}

export function FlippableCard({
  card,
  size = 'sm',
  faceUp,
  isRiver = false,
  settledHighlight = false,
  highlighted = false,
  dimmed = false,
  onFlipComplete, // CHANGED
}: FlippableCardProps) {
  const s = SIZE_CLASSES[size];
  const innerRef = useRef<HTMLDivElement>(null); // CHANGED
  useEffect(() => {
    const inner = innerRef.current;
    if (!inner || !isRiver || !faceUp || !onFlipComplete) return;
    let timer: ReturnType<typeof setTimeout>;

    const finish = () => {
      clearTimeout(timer);
      inner.removeEventListener('transitionend', handleEnd);
      onFlipComplete();
    };
    const handleEnd = (event: TransitionEvent) => {
      if (event.target === inner && event.propertyName === 'transform' && !event.pseudoElement) {
        finish();
      }
    };
    const checkFallback = () => {
      // A backgrounded renderer can leave the transform pending beyond its CSS duration.
      const isFlipping = inner.getAnimations?.().some((animation) =>
        'transitionProperty' in animation && animation.transitionProperty === 'transform' &&
        animation.playState !== 'finished'
      );
      if (isFlipping) timer = setTimeout(checkFallback, RIVER_FLIP_SETTLE_MARGIN_MS);
      else finish();
    };

    inner.addEventListener('transitionend', handleEnd);
    timer = setTimeout(checkFallback, RIVER_FLIP_DURATION_MS + RIVER_FLIP_SETTLE_MARGIN_MS);
    return () => {
      clearTimeout(timer);
      inner.removeEventListener('transitionend', handleEnd);
    };
  }, [isRiver, faceUp, onFlipComplete]);
  return (
    <div
      className={`card-3d-perspective showdown-card-transition ${s.box} relative shrink-0 transition-transform duration-300 ease-out motion-reduce:transition-none ${
        highlighted ? 'z-10 -translate-y-1' : ''
      } ${settledHighlight ? 'animate-river-settle' : ''}`}
    >
      <div
        ref={innerRef} // CHANGED
        className={`card-3d-inner relative h-full w-full ${
          isRiver ? 'is-river' : ''
        } ${faceUp ? 'is-face-up' : 'is-face-down'}`}
      >
        <div className="card-3d-face absolute inset-0">
          <CardView
            card={card}
            size={size}
            highlighted={highlighted}
            dimmed={dimmed}
            lift={false}
          />
        </div>
        <div className="card-3d-face card-3d-back absolute inset-0">
          <CardView hidden size={size} />
        </div>
      </div>
    </div>
  );
}

export const DeckStack = forwardRef<HTMLDivElement, { active?: boolean }>(
  function DeckStack({ active = false }, ref) {
    return (
      <div
        ref={ref}
        aria-label={t('card.deckAria')}
        className={`relative h-[30px] w-[22px] shrink-0 select-none transition-transform duration-200 ${
          active ? 'scale-[1.03]' : 'opacity-90'
        }`}
      >
        <div className="absolute left-[3px] top-[3px] h-[26px] w-[19px] rounded-[3.5px] border border-amber-300/25 bg-emerald-950/90 shadow-[0_2px_6px_rgba(0,0,0,0.6)]" />
        <div className="absolute left-[1.5px] top-[1.5px] h-[26px] w-[19px] rounded-[3.5px] border border-amber-300/30 bg-emerald-950 shadow-[0_2px_5px_rgba(0,0,0,0.55)]" />
        <div className="relative flex h-[26px] w-[19px] items-center justify-center overflow-hidden rounded-[3.5px] border border-amber-300/40 bg-gradient-to-br from-emerald-900 via-emerald-950 to-slate-950 shadow-[0_3px_8px_rgba(0,0,0,0.65)]">
          <div
            className="h-[78%] w-[74%] rounded-[2px] border border-amber-400/35 bg-emerald-950/90"
            style={{
              backgroundImage:
                'repeating-linear-gradient(45deg, rgba(16,185,129,0.16) 0px, rgba(16,185,129,0.16) 2px, transparent 2px, transparent 4px)',
            }}
          />
        </div>
      </div>
    );
  }
);
