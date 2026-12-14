import type { Card, GameVariant, Rank, Rng, Suit } from './types';

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'] as const;

export const RANKS: readonly Rank[] = [
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'T',
  'J',
  'Q',
  'K',
  'A',
] as const;

export const SHORT_DECK_RANKS: readonly Rank[] = [
  '6',
  '7',
  '8',
  '9',
  'T',
  'J',
  'Q',
  'K',
  'A',
] as const;

const SUIT_TO_CODE: Record<Suit, string> = {
  spades: 's',
  hearts: 'h',
  diamonds: 'd',
  clubs: 'c',
};

const CODE_TO_SUIT: Record<string, Suit> = {
  s: 'spades',
  h: 'hearts',
  d: 'diamonds',
  c: 'clubs',
};

export function getRanksForVariant(variant: GameVariant = 'standard'): readonly Rank[] {
  return variant === 'short_deck' ? SHORT_DECK_RANKS : RANKS;
}

export function createDeck(variant: GameVariant = 'standard'): Card[] {
  const ranks = getRanksForVariant(variant);
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of ranks) {
      deck.push({ rank, suit });
    }
  }
  return deck;
}

export function shuffleDeck(deck: readonly Card[], rng: Rng = Math.random): Card[] {
  const copy = deck.map((c) => ({ ...c }));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function cardToCode(card: Card): string {
  return `${card.rank}${SUIT_TO_CODE[card.suit]}`;
}

export function codeToCard(code: string): Card {
  if (code.length < 2) {
    throw new Error(`Invalid card code: ${code}`);
  }
  const rawRank = code.slice(0, code.length - 1).toUpperCase();
  const rank = (rawRank === '10' ? 'T' : rawRank) as Rank;
  const suitChar = code.slice(-1).toLowerCase();
  const suit = CODE_TO_SUIT[suitChar];
  if (!suit || !RANKS.includes(rank)) {
    throw new Error(`Invalid card code: ${code}`);
  }
  return { rank, suit };
}

export function rankToValue(rank: Rank): number {
  return RANKS.indexOf(rank) + 2; // 2..14
}
