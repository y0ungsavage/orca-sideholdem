import type { Card, Suit } from '../engine/types';

export type CardSize = 'sm' | 'md' | 'lg';

interface CardViewProps {
  card?: Card | null;
  hidden?: boolean;
  size?: CardSize;
  highlighted?: boolean;
}

const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

const SIZE_CLASSES: Record<CardSize, { box: string; rank: string; suit: string }> = {
  sm: {
    box: 'h-9 w-6 rounded',
    rank: 'text-[10px] leading-none',
    suit: 'text-[11px] leading-none',
  },
  md: {
    box: 'h-16 w-11 rounded-md',
    rank: 'text-xs leading-none',
    suit: 'text-base leading-none',
  },
  lg: {
    box: 'h-[68px] w-12 rounded-md',
    rank: 'text-sm leading-none',
    suit: 'text-lg leading-none',
  },
};

function formatRank(rank: Card['rank']): string {
  return rank === 'T' ? '10' : rank;
}

export function CardView({ card, hidden = false, size = 'md', highlighted = false }: CardViewProps) {
  const s = SIZE_CLASSES[size];

  if (hidden) {
    return (
      <div
        aria-label="暗牌"
        className={`${s.box} relative flex shrink-0 items-center justify-center overflow-hidden border border-slate-600 bg-slate-800 shadow-sm`}
      >
        <div className="h-[78%] w-[74%] rounded-[2px] border border-emerald-500/30 bg-slate-900/80" />
      </div>
    );
  }

  if (!card) {
    return (
      <div
        aria-hidden="true"
        className={`${s.box} shrink-0 border border-dashed border-slate-700/80 bg-slate-900/40`}
      />
    );
  }

  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const colorClass = isRed ? 'text-rose-600' : 'text-slate-900';
  const ringClass = highlighted ? 'ring-2 ring-emerald-400 shadow-emerald-500/20' : '';

  return (
    <div
      aria-label={`${SUIT_SYMBOLS[card.suit]}${formatRank(card.rank)}`}
      className={`${s.box} ${ringClass} flex shrink-0 flex-col items-center justify-center gap-0.5 border border-slate-300 bg-slate-100 font-bold shadow-sm select-none`}
    >
      <span className={`${s.rank} ${colorClass}`}>{formatRank(card.rank)}</span>
      <span className={`${s.suit} ${colorClass}`}>{SUIT_SYMBOLS[card.suit]}</span>
    </div>
  );
}
