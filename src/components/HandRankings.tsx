import type { Card, GameVariant, Rank, Suit } from '../engine/types';

const RANK_BITMAPS: Record<Rank, readonly string[]> = {
  A: [
    '01110',
    '10001',
    '11111',
    '10001',
    '10001',
    '10001',
  ],
  K: [
    '10001',
    '10010',
    '11100',
    '10010',
    '10001',
    '10001',
  ],
  Q: [
    '01110',
    '10001',
    '10001',
    '10101',
    '10010',
    '01101',
  ],
  J: [
    '0011',
    '0001',
    '0001',
    '1001',
    '1001',
    '0110',
  ],
  T: [
    '01000110',
    '11001001',
    '01001001',
    '01001001',
    '01001001',
    '11100110',
  ],
  '9': [
    '0110',
    '1001',
    '1001',
    '0111',
    '0001',
    '0110',
  ],
  '8': [
    '0110',
    '1001',
    '0110',
    '1001',
    '1001',
    '0110',
  ],
  '7': [
    '1111',
    '0001',
    '0010',
    '0100',
    '0100',
    '0100',
  ],
  '6': [
    '0110',
    '1000',
    '1110',
    '1001',
    '1001',
    '0110',
  ],
  '5': [
    '1111',
    '1000',
    '1110',
    '0001',
    '0001',
    '1110',
  ],
  '4': [
    '1001',
    '1001',
    '1111',
    '0001',
    '0001',
    '0001',
  ],
  '3': [
    '1110',
    '0001',
    '0110',
    '0001',
    '0001',
    '1110',
  ],
  '2': [
    '0110',
    '1001',
    '0010',
    '0100',
    '1000',
    '1111',
  ],
};

const SUIT_BITMAPS: Record<Suit, readonly string[]> = {
  spades: [
    '0001000',
    '0011100',
    '0111110',
    '1111111',
    '1101011',
    '0001000',
    '0011100',
  ],
  hearts: [
    '0110110',
    '1111111',
    '1111111',
    '0111110',
    '0011100',
    '0001000',
    '0000000',
  ],
  diamonds: [
    '0001000',
    '0011100',
    '0111110',
    '1111111',
    '0111110',
    '0011100',
    '0001000',
  ],
  clubs: [
    '0011100',
    '0011100',
    '1101011',
    '1111111',
    '1101011',
    '0001000',
    '0011100',
  ],
};

const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

function renderBitmap(
  rows: readonly string[],
  offsetX: number,
  offsetY: number,
  fill: string
) {
  const rects: JSX.Element[] = [];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '1') {
        rects.push(
          <rect
            key={`${offsetX}-${offsetY}-${x}-${y}`}
            x={offsetX + x}
            y={offsetY + y}
            width={1}
            height={1}
            fill={fill}
          />
        );
      }
    }
  }
  return rects;
}

export interface PixelMiniCardProps {
  card: Card;
  compact?: boolean;
  highlighted?: boolean;
}

/**
 * Tiny Apple + micro-pixel playing card (~20x28 normal, ~16x22 compact)
 * rendered with crisp stepped pixel corners and bitmap rank/suit icons.
 */
export function PixelMiniCard({
  card,
  compact = false,
  highlighted = false,
}: PixelMiniCardProps) {
  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const ink = isRed ? '#e11d48' : '#0f172a';
  const borderColor = highlighted ? '#fbbf24' : '#cbd5e1';
  const w = compact ? 16 : 20;
  const h = compact ? 22 : 28;
  const label = `${SUIT_SYMBOLS[card.suit]}${card.rank === 'T' ? '10' : card.rank}`;

  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 19 27"
      shapeRendering="crispEdges"
      aria-label={label}
      className={`block shrink-0 ${
        highlighted ? 'drop-shadow-[0_0_4px_rgba(251,191,36,0.55)]' : 'drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]'
      }`}
    >
      {/* Stepped pixel card frame */}
      <rect x={1} y={0} width={17} height={27} fill={borderColor} />
      <rect x={0} y={1} width={19} height={25} fill={borderColor} />
      {/* High-contrast ivory face */}
      <rect x={1} y={1} width={17} height={25} fill="#f8fafc" />
      <rect x={2} y={2} width={15} height={23} fill="#ffffff" />
      {/* Top-left crisp pixel rank */}
      {renderBitmap(RANK_BITMAPS[card.rank], 3, 3, ink)}
      {/* Centered pixel suit icon */}
      {renderBitmap(SUIT_BITMAPS[card.suit], 6, 13, ink)}
      {/* Bottom-right mini corner pip */}
      <rect x={14} y={22} width={2} height={2} fill={ink} fillOpacity={0.7} />
    </svg>
  );
}

interface HandRankingEntry {
  rank: number;
  name: string;
  badge?: string;
  cards: readonly Card[];
  highlightIndices?: readonly number[];
}

const STANDARD_RANKINGS: readonly HandRankingEntry[] = [
  {
    rank: 1,
    name: '皇家同花顺',
    cards: [
      { rank: 'T', suit: 'spades' },
      { rank: 'J', suit: 'spades' },
      { rank: 'Q', suit: 'spades' },
      { rank: 'K', suit: 'spades' },
      { rank: 'A', suit: 'spades' },
    ],
  },
  {
    rank: 2,
    name: '同花顺',
    cards: [
      { rank: '5', suit: 'hearts' },
      { rank: '6', suit: 'hearts' },
      { rank: '7', suit: 'hearts' },
      { rank: '8', suit: 'hearts' },
      { rank: '9', suit: 'hearts' },
    ],
  },
  {
    rank: 3,
    name: '四条',
    cards: [
      { rank: 'A', suit: 'spades' },
      { rank: 'A', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: 'A', suit: 'clubs' },
      { rank: 'K', suit: 'spades' },
    ],
    highlightIndices: [0, 1, 2, 3],
  },
  {
    rank: 4,
    name: '葫芦',
    cards: [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'K', suit: 'diamonds' },
      { rank: '9', suit: 'clubs' },
      { rank: '9', suit: 'spades' },
    ],
  },
  {
    rank: 5,
    name: '同花',
    cards: [
      { rank: '2', suit: 'diamonds' },
      { rank: '6', suit: 'diamonds' },
      { rank: '9', suit: 'diamonds' },
      { rank: 'J', suit: 'diamonds' },
      { rank: 'A', suit: 'diamonds' },
    ],
  },
  {
    rank: 6,
    name: '顺子',
    cards: [
      { rank: 'A', suit: 'spades' },
      { rank: '2', suit: 'hearts' },
      { rank: '3', suit: 'clubs' },
      { rank: '4', suit: 'diamonds' },
      { rank: '5', suit: 'spades' },
    ],
  },
  {
    rank: 7,
    name: '三条',
    cards: [
      { rank: 'Q', suit: 'spades' },
      { rank: 'Q', suit: 'hearts' },
      { rank: 'Q', suit: 'clubs' },
      { rank: '7', suit: 'diamonds' },
      { rank: '4', suit: 'spades' },
    ],
    highlightIndices: [0, 1, 2],
  },
  {
    rank: 8,
    name: '两对',
    cards: [
      { rank: 'J', suit: 'spades' },
      { rank: 'J', suit: 'diamonds' },
      { rank: '8', suit: 'hearts' },
      { rank: '8', suit: 'clubs' },
      { rank: 'A', suit: 'spades' },
    ],
    highlightIndices: [0, 1, 2, 3],
  },
  {
    rank: 9,
    name: '一对',
    cards: [
      { rank: 'T', suit: 'hearts' },
      { rank: 'T', suit: 'clubs' },
      { rank: 'A', suit: 'spades' },
      { rank: '9', suit: 'diamonds' },
      { rank: '4', suit: 'clubs' },
    ],
    highlightIndices: [0, 1],
  },
  {
    rank: 10,
    name: '高牌',
    cards: [
      { rank: 'A', suit: 'clubs' },
      { rank: 'Q', suit: 'diamonds' },
      { rank: '9', suit: 'spades' },
      { rank: '6', suit: 'hearts' },
      { rank: '2', suit: 'clubs' },
    ],
    highlightIndices: [0],
  },
];

const SHORT_DECK_RANKINGS: readonly HandRankingEntry[] = [
  {
    rank: 1,
    name: '皇家同花顺',
    cards: [
      { rank: 'T', suit: 'spades' },
      { rank: 'J', suit: 'spades' },
      { rank: 'Q', suit: 'spades' },
      { rank: 'K', suit: 'spades' },
      { rank: 'A', suit: 'spades' },
    ],
  },
  {
    rank: 2,
    name: '同花顺',
    cards: [
      { rank: '6', suit: 'hearts' },
      { rank: '7', suit: 'hearts' },
      { rank: '8', suit: 'hearts' },
      { rank: '9', suit: 'hearts' },
      { rank: 'T', suit: 'hearts' },
    ],
  },
  {
    rank: 3,
    name: '四条',
    cards: [
      { rank: 'A', suit: 'spades' },
      { rank: 'A', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: 'A', suit: 'clubs' },
      { rank: 'K', suit: 'spades' },
    ],
    highlightIndices: [0, 1, 2, 3],
  },
  {
    rank: 4,
    name: '同花',
    badge: '同花 > 葫芦',
    cards: [
      { rank: '6', suit: 'hearts' },
      { rank: '8', suit: 'hearts' },
      { rank: 'T', suit: 'hearts' },
      { rank: 'J', suit: 'hearts' },
      { rank: 'A', suit: 'hearts' },
    ],
  },
  {
    rank: 5,
    name: '葫芦',
    cards: [
      { rank: 'A', suit: 'spades' },
      { rank: 'A', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'K', suit: 'spades' },
    ],
  },
  {
    rank: 6,
    name: '顺子',
    cards: [
      { rank: 'A', suit: 'spades' },
      { rank: '6', suit: 'hearts' },
      { rank: '7', suit: 'clubs' },
      { rank: '8', suit: 'diamonds' },
      { rank: '9', suit: 'spades' },
    ],
    highlightIndices: [0, 1, 2, 3, 4],
  },
  {
    rank: 7,
    name: '三条',
    cards: [
      { rank: 'Q', suit: 'spades' },
      { rank: 'Q', suit: 'hearts' },
      { rank: 'Q', suit: 'clubs' },
      { rank: '8', suit: 'diamonds' },
      { rank: '6', suit: 'spades' },
    ],
    highlightIndices: [0, 1, 2],
  },
  {
    rank: 8,
    name: '两对',
    cards: [
      { rank: 'J', suit: 'spades' },
      { rank: 'J', suit: 'diamonds' },
      { rank: '8', suit: 'hearts' },
      { rank: '8', suit: 'clubs' },
      { rank: 'A', suit: 'spades' },
    ],
    highlightIndices: [0, 1, 2, 3],
  },
  {
    rank: 9,
    name: '一对',
    cards: [
      { rank: 'T', suit: 'hearts' },
      { rank: 'T', suit: 'clubs' },
      { rank: 'A', suit: 'spades' },
      { rank: '9', suit: 'diamonds' },
      { rank: '6', suit: 'clubs' },
    ],
    highlightIndices: [0, 1],
  },
  {
    rank: 10,
    name: '高牌',
    cards: [
      { rank: 'A', suit: 'clubs' },
      { rank: 'Q', suit: 'diamonds' },
      { rank: '9', suit: 'spades' },
      { rank: '7', suit: 'hearts' },
      { rank: '6', suit: 'clubs' },
    ],
    highlightIndices: [0],
  },
];

export interface HandRankingsProps {
  variant: GameVariant;
  compact?: boolean;
}

export function HandRankings({ variant, compact = false }: HandRankingsProps) {
  const isShortDeck = variant === 'short_deck';
  const rows = isShortDeck ? SHORT_DECK_RANKINGS : STANDARD_RANKINGS;

  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      {isShortDeck && (
        <div className="flex items-center justify-between gap-2 pb-0.5">
          <span className="text-[10px] font-semibold text-amber-200/90">短牌 6+ 牌型顺序</span>
          <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[9px] font-bold text-amber-200">
            去2-5 · A6789成顺
          </span>
        </div>
      )}

      {rows.map((item) => (
        <div
          key={`${variant}-${item.rank}`}
          className={`flex items-center justify-between gap-1.5 border ${
            item.badge
              ? 'border-amber-400/35 bg-amber-500/15'
              : compact
                ? 'border-white/10 bg-white/[0.06]'
                : 'border-white/10 bg-slate-950/50'
          } ${compact ? 'rounded-lg px-2 py-1' : 'rounded-xl px-2.5 py-1.5'}`}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={`inline-flex shrink-0 items-center justify-center rounded-full font-mono font-bold ${
                item.rank <= 3
                  ? 'bg-amber-400/25 text-amber-200'
                  : 'bg-emerald-500/20 text-emerald-300'
              } ${compact ? 'h-4 w-4 text-[9px]' : 'h-[18px] w-[18px] text-[10px]'}`}
            >
              {item.rank}
            </span>
            <span
              className={`truncate font-bold text-white ${
                compact ? 'text-[11px]' : 'text-xs'
              }`}
            >
              {item.name}
            </span>
            {item.badge && (
              <span className="shrink-0 rounded-full border border-amber-400/50 bg-amber-400/20 px-1.5 py-[1px] text-[8px] font-bold leading-tight text-amber-200">
                {item.badge}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-[2.5px]">
            {item.cards.map((card, cIdx) => (
              <PixelMiniCard
                key={`${item.rank}-${cIdx}`}
                card={card}
                compact={compact}
                highlighted={item.highlightIndices?.includes(cIdx) ?? false}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
