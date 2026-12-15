import type { Suit } from '../engine/types';

type PixelRank = 'A' | 'K' | 'Q' | 'J' | 'T';

interface RainCardSpec {
  kind: 'front' | 'back';
  rank?: PixelRank;
  suit?: Suit;
}

interface ColumnSpec {
  id: string;
  leftPercent: number;
  durationSec: number;
  delaySec: number;
  opacityClass: string;
  cards: readonly RainCardSpec[];
}

const COLUMNS: readonly ColumnSpec[] = [
  {
    id: 'col-1',
    leftPercent: 4,
    durationSec: 42,
    delaySec: -10,
    opacityClass: 'opacity-[0.17]',
    cards: [
      { kind: 'front', rank: 'A', suit: 'spades' },
      { kind: 'back' },
      { kind: 'front', rank: 'K', suit: 'hearts' },
      { kind: 'front', rank: 'T', suit: 'clubs' },
      { kind: 'back' },
      { kind: 'front', rank: 'Q', suit: 'diamonds' },
      { kind: 'front', rank: 'J', suit: 'spades' },
      { kind: 'back' },
      { kind: 'front', rank: 'A', suit: 'hearts' },
      { kind: 'front', rank: 'K', suit: 'clubs' },
      { kind: 'back' },
      { kind: 'front', rank: 'T', suit: 'diamonds' },
    ],
  },
  {
    id: 'col-2',
    leftPercent: 28,
    durationSec: 50,
    delaySec: -28,
    opacityClass: 'opacity-[0.14]',
    cards: [
      { kind: 'back' },
      { kind: 'front', rank: 'Q', suit: 'spades' },
      { kind: 'front', rank: 'J', suit: 'diamonds' },
      { kind: 'back' },
      { kind: 'front', rank: 'A', suit: 'hearts' },
      { kind: 'front', rank: 'K', suit: 'clubs' },
      { kind: 'front', rank: 'T', suit: 'spades' },
      { kind: 'back' },
      { kind: 'front', rank: 'Q', suit: 'hearts' },
      { kind: 'front', rank: 'J', suit: 'clubs' },
      { kind: 'back' },
      { kind: 'front', rank: 'A', suit: 'diamonds' },
    ],
  },
  {
    id: 'col-3',
    leftPercent: 53,
    durationSec: 38,
    delaySec: -17,
    opacityClass: 'opacity-[0.20]',
    cards: [
      { kind: 'front', rank: 'J', suit: 'hearts' },
      { kind: 'front', rank: 'A', suit: 'diamonds' },
      { kind: 'back' },
      { kind: 'front', rank: 'K', suit: 'spades' },
      { kind: 'back' },
      { kind: 'front', rank: 'T', suit: 'hearts' },
      { kind: 'front', rank: 'Q', suit: 'clubs' },
      { kind: 'back' },
      { kind: 'front', rank: 'J', suit: 'diamonds' },
      { kind: 'front', rank: 'A', suit: 'clubs' },
      { kind: 'back' },
      { kind: 'front', rank: 'K', suit: 'diamonds' },
    ],
  },
  {
    id: 'col-4',
    leftPercent: 77,
    durationSec: 46,
    delaySec: -34,
    opacityClass: 'opacity-[0.16]',
    cards: [
      { kind: 'back' },
      { kind: 'front', rank: 'T', suit: 'spades' },
      { kind: 'back' },
      { kind: 'front', rank: 'Q', suit: 'hearts' },
      { kind: 'front', rank: 'A', suit: 'clubs' },
      { kind: 'front', rank: 'J', suit: 'clubs' },
      { kind: 'back' },
      { kind: 'front', rank: 'K', suit: 'hearts' },
      { kind: 'front', rank: 'T', suit: 'hearts' },
      { kind: 'back' },
      { kind: 'front', rank: 'Q', suit: 'spades' },
      { kind: 'front', rank: 'J', suit: 'hearts' },
    ],
  },
] as const;

/** 5x7 pixel-art bitmap glyphs for ranks A K Q J T */
const RANK_BITMAPS: Record<PixelRank, readonly string[]> = {
  A: [
    '01110',
    '10001',
    '10001',
    '11111',
    '10001',
    '10001',
    '10001',
  ],
  K: [
    '10001',
    '10010',
    '10100',
    '11000',
    '10100',
    '10010',
    '10001',
  ],
  Q: [
    '01110',
    '10001',
    '10001',
    '10001',
    '10101',
    '10010',
    '01101',
  ],
  J: [
    '00111',
    '00010',
    '00010',
    '00010',
    '10010',
    '10010',
    '01100',
  ],
  T: [
    '11111',
    '00100',
    '00100',
    '00100',
    '00100',
    '00100',
    '00100',
  ],
};

/** 7x7 pixel-art bitmap glyphs for suits */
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

function PixelCardSvg({ spec }: { spec: RainCardSpec }) {
  if (spec.kind === 'back') {
    return (
      <svg
        viewBox="0 0 24 32"
        width={48}
        height={64}
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="block shrink-0"
      >
        {/* Stepped pixel border */}
        <rect x={1} y={0} width={22} height={32} fill="#34d399" />
        <rect x={0} y={1} width={24} height={30} fill="#34d399" />
        <rect x={1} y={1} width={22} height={30} fill="#064e3b" />
        <rect x={3} y={3} width={18} height={26} fill="#022c22" />
        {/* Pixel-grid inner diamond & checker */}
        <rect x={4} y={4} width={16} height={1} fill="#10b981" fillOpacity={0.5} />
        <rect x={4} y={27} width={16} height={1} fill="#10b981" fillOpacity={0.5} />
        <rect x={11} y={10} width={2} height={2} fill="#fbbf24" fillOpacity={0.75} />
        <rect x={9} y={12} width={6} height={2} fill="#10b981" fillOpacity={0.6} />
        <rect x={7} y={14} width={10} height={4} fill="#34d399" fillOpacity={0.55} />
        <rect x={9} y={18} width={6} height={2} fill="#10b981" fillOpacity={0.6} />
        <rect x={11} y={20} width={2} height={2} fill="#fbbf24" fillOpacity={0.75} />
        {/* Corner pips */}
        <rect x={5} y={6} width={2} height={2} fill="#fbbf24" fillOpacity={0.5} />
        <rect x={17} y={6} width={2} height={2} fill="#fbbf24" fillOpacity={0.5} />
        <rect x={5} y={24} width={2} height={2} fill="#fbbf24" fillOpacity={0.5} />
        <rect x={17} y={24} width={2} height={2} fill="#fbbf24" fillOpacity={0.5} />
      </svg>
    );
  }

  const rank = spec.rank ?? 'A';
  const suit = spec.suit ?? 'spades';
  const isRed = suit === 'hearts' || suit === 'diamonds';
  const ink = isRed ? '#e11d48' : '#0f172a';

  return (
    <svg
      viewBox="0 0 24 32"
      width={48}
      height={64}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block shrink-0"
    >
      {/* Stepped pixel card silhouette */}
      <rect x={1} y={0} width={22} height={32} fill="#cbd5e1" />
      <rect x={0} y={1} width={24} height={30} fill="#cbd5e1" />
      <rect x={1} y={1} width={22} height={30} fill="#f8fafc" />
      {/* Subtle inner highlight */}
      <rect x={2} y={2} width={20} height={28} fill="#ffffff" />
      {/* Top-left rank */}
      {renderBitmap(RANK_BITMAPS[rank], 3, 3, ink)}
      {/* Center suit */}
      {renderBitmap(SUIT_BITMAPS[suit], 9, 13, ink)}
      {/* Bottom-right mini pip */}
      <rect x={18} y={26} width={2} height={2} fill={ink} fillOpacity={0.75} />
    </svg>
  );
}

export function PixelCardRain() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      style={{
        background:
          'radial-gradient(ellipse at 50% 35%, #115a43 0%, #0c4232 45%, #07281e 80%, #051d16 100%)',
      }}
    >
      {/* 4 seamless infinite waterfall columns */}
      {COLUMNS.map((col) => {
        const halfTrackHeight = col.cards.length * 88;
        return (
          <div
            key={col.id}
            style={{ left: `${col.leftPercent}%` }}
            className={`absolute inset-y-0 h-full w-12 overflow-hidden ${col.opacityClass}`}
          >
            <div
              className="animate-pixel-card-fall flex flex-col"
              style={{
                height: `${halfTrackHeight * 2}px`,
                animationDuration: `${col.durationSec}s`,
                animationDelay: `${col.delaySec}s`,
              }}
            >
              {[0, 1].map((half) => (
                <div
                  key={half}
                  style={{ height: `${halfTrackHeight}px` }}
                  className="flex shrink-0 flex-col"
                >
                  {col.cards.map((card, idx) => (
                    <div key={`${half}-${idx}`} className="h-[88px] shrink-0 pb-[24px]">
                      <PixelCardSvg spec={card} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {/* Soft emerald vignette overlay so foreground Apple-style UI pops */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(5, 29, 22, 0.18) 0%, rgba(5, 29, 22, 0.55) 68%, rgba(2, 14, 10, 0.84) 100%)',
        }}
      />
    </div>
  );
}
