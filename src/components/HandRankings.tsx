import type { Card, GameVariant } from '../engine/types';
import { useLocale, type TranslationKey } from '../i18n';
import { CardView } from './CardView';

interface HandRankingEntry {
  rank: number;
  nameKey: TranslationKey;
  badgeKey?: TranslationKey;
  cards: readonly Card[];
  highlightIndices?: readonly number[];
}

const STANDARD_RANKINGS: readonly HandRankingEntry[] = [
  {
    rank: 1,
    nameKey: 'hand.royalFlush',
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
    nameKey: 'hand.straightFlush',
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
    nameKey: 'hand.fourOfAKind',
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
    nameKey: 'hand.fullHouse',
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
    nameKey: 'hand.flush',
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
    nameKey: 'hand.straight',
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
    nameKey: 'hand.threeOfAKind',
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
    nameKey: 'hand.twoPair',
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
    nameKey: 'hand.onePair',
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
    nameKey: 'hand.highCard',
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
    nameKey: 'hand.royalFlush',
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
    nameKey: 'hand.straightFlush',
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
    nameKey: 'hand.fourOfAKind',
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
    nameKey: 'hand.flush',
    badgeKey: 'rankings.flushBeatsFullHouse',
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
    nameKey: 'hand.fullHouse',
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
    nameKey: 'hand.straight',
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
    nameKey: 'hand.threeOfAKind',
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
    nameKey: 'hand.twoPair',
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
    nameKey: 'hand.onePair',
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
    nameKey: 'hand.highCard',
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
  const { t } = useLocale();
  const isShortDeck = variant === 'short_deck';
  const rows = isShortDeck ? SHORT_DECK_RANKINGS : STANDARD_RANKINGS;

  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      {isShortDeck && (
        <div className="flex items-center justify-between gap-2 pb-0.5">
          <span className="text-[10px] font-semibold text-amber-200/90">
            {t('rankings.shortDeckOrder')}
          </span>
          <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[9px] font-bold text-amber-200">
            {t('rankings.shortDeckTag')}
          </span>
        </div>
      )}

      {rows.map((item) => (
        <div
          key={`${variant}-${item.rank}`}
          className={`flex items-center justify-between gap-1.5 border ${
            item.badgeKey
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
              } ${compact ? 'h-5 w-5 text-[10px]' : 'h-[22px] w-[22px] text-[11px]'}`}
            >
              {item.rank}
            </span>
            <span
              className={`truncate font-bold text-white ${
                compact ? 'text-xs' : 'text-[13px]'
              }`}
            >
              {t(item.nameKey)}
            </span>
            {item.badgeKey && (
              <span className="shrink-0 rounded-full border border-amber-400/50 bg-amber-400/20 px-1.5 py-[1px] text-[9px] font-bold leading-tight text-amber-200">
                {t(item.badgeKey)}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-[3px]">
            {item.cards.map((card, cIdx) => (
              <CardView
                key={`${item.rank}-${cIdx}`}
                card={card}
                size={compact ? 'mini' : 'rank'}
                highlighted={item.highlightIndices?.includes(cIdx) ?? false}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
