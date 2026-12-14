import { rankToValue } from './deck';
import type { Card, GameVariant, Rank, Suit } from './types';

export interface EvaluatedHand {
  score: number;
  handName: string;
  handDescription: string;
  rankCategory: number;
  bestFiveCards: Card[];
}

const RANK_VALUES: Record<Rank, number> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

const RANK_LABELS: Record<number, string> = {
  14: 'A',
  13: 'K',
  12: 'Q',
  11: 'J',
  10: '10',
  9: '9',
  8: '8',
  7: '7',
  6: '6',
  5: '5',
  4: '4',
  3: '3',
  2: '2',
};

const SUIT_INDEX: Record<Suit, number> = {
  spades: 0,
  hearts: 1,
  diamonds: 2,
  clubs: 3,
};

const STANDARD_STRAIGHT_MASKS: ReadonlyArray<readonly [number, number]> = [
  [(1 << 14) | (1 << 13) | (1 << 12) | (1 << 11) | (1 << 10), 14],
  [(1 << 13) | (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9), 13],
  [(1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8), 12],
  [(1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 7), 11],
  [(1 << 10) | (1 << 9) | (1 << 8) | (1 << 7) | (1 << 6), 10],
  [(1 << 9) | (1 << 8) | (1 << 7) | (1 << 6) | (1 << 5), 9],
  [(1 << 8) | (1 << 7) | (1 << 6) | (1 << 5) | (1 << 4), 8],
  [(1 << 7) | (1 << 6) | (1 << 5) | (1 << 4) | (1 << 3), 7],
  [(1 << 6) | (1 << 5) | (1 << 4) | (1 << 3) | (1 << 2), 6],
  [(1 << 14) | (1 << 5) | (1 << 4) | (1 << 3) | (1 << 2), 5],
];

const SHORT_DECK_STRAIGHT_MASKS: ReadonlyArray<readonly [number, number]> = [
  [(1 << 14) | (1 << 13) | (1 << 12) | (1 << 11) | (1 << 10), 14],
  [(1 << 13) | (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9), 13],
  [(1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8), 12],
  [(1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 7), 11],
  [(1 << 10) | (1 << 9) | (1 << 8) | (1 << 7) | (1 << 6), 10],
  [(1 << 14) | (1 << 9) | (1 << 8) | (1 << 7) | (1 << 6), 9],
];

// Reusable scratch buffers for zero-allocation Monte Carlo evaluation
const RANK_COUNTS = new Uint8Array(15);
const SUIT_COUNTS = new Uint8Array(4);
const SUIT_MASKS = new Uint16Array(4);

function findStraightHigh(mask: number, variant: GameVariant): number {
  const masks = variant === 'short_deck' ? SHORT_DECK_STRAIGHT_MASKS : STANDARD_STRAIGHT_MASKS;
  for (let i = 0; i < masks.length; i++) {
    const straightMask = masks[i][0];
    if ((mask & straightMask) === straightMask) {
      return masks[i][1];
    }
  }
  return 0;
}

function packTop5FromMask(category: number, mask: number): number {
  let score = category << 20;
  let shift = 16;
  for (let v = 14; v >= 2 && shift >= 0; v--) {
    if ((mask & (1 << v)) !== 0) {
      score |= v << shift;
      shift -= 4;
    }
  }
  return score;
}

/**
 * Fast, zero-allocation 5-to-7 card evaluator returning a strictly comparable integer score.
 * Supports both 'standard' (52-card) and 'short_deck' (36-card 6+ Hold'em: Flush > Full House, A-6-7-8-9 straight).
 */
export function evaluateCardsFast(
  cards: readonly Card[],
  variant: GameVariant = 'standard'
): number {
  RANK_COUNTS.fill(0);
  SUIT_COUNTS.fill(0);
  SUIT_MASKS.fill(0);

  let allRankMask = 0;
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const v = RANK_VALUES[c.rank];
    const s = SUIT_INDEX[c.suit];
    RANK_COUNTS[v]++;
    SUIT_COUNTS[s]++;
    SUIT_MASKS[s] |= 1 << v;
    allRankMask |= 1 << v;
  }

  let flushMask = 0;
  for (let s = 0; s < 4; s++) {
    if (SUIT_COUNTS[s] >= 5) {
      flushMask = SUIT_MASKS[s];
      break;
    }
  }

  if (flushMask !== 0) {
    const sfHigh = findStraightHigh(flushMask, variant);
    if (sfHigh > 0) {
      return (9 << 20) | (sfHigh << 16);
    }
  }

  let quadRank = 0;
  let trips1 = 0;
  let trips2 = 0;
  let pair1 = 0;
  let pair2 = 0;
  let pair3 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let s4 = 0;
  let s5 = 0;

  for (let v = 14; v >= 2; v--) {
    const cnt = RANK_COUNTS[v];
    if (cnt === 0) continue;
    if (cnt >= 4) {
      if (quadRank === 0) quadRank = v;
    } else if (cnt === 3) {
      if (trips1 === 0) trips1 = v;
      else if (trips2 === 0) trips2 = v;
    } else if (cnt === 2) {
      if (pair1 === 0) pair1 = v;
      else if (pair2 === 0) pair2 = v;
      else if (pair3 === 0) pair3 = v;
    } else {
      if (s1 === 0) s1 = v;
      else if (s2 === 0) s2 = v;
      else if (s3 === 0) s3 = v;
      else if (s4 === 0) s4 = v;
      else if (s5 === 0) s5 = v;
    }
  }

  if (quadRank > 0) {
    const kicker = Math.max(s1, trips1, pair1);
    return (8 << 20) | (quadRank << 16) | (kicker << 12);
  }

  const hasFullHouse = trips1 > 0 && (pair1 > 0 || trips2 > 0);
  const fhPair = Math.max(pair1, trips2);

  if (variant === 'short_deck') {
    // In 6+ Hold'em, Flush (7) beats Full House (6).
    if (flushMask !== 0) {
      return packTop5FromMask(7, flushMask);
    }
    if (hasFullHouse) {
      return (6 << 20) | (trips1 << 16) | (fhPair << 12);
    }
  } else {
    // In Standard Hold'em, Full House (7) beats Flush (6).
    if (hasFullHouse) {
      return (7 << 20) | (trips1 << 16) | (fhPair << 12);
    }
    if (flushMask !== 0) {
      return packTop5FromMask(6, flushMask);
    }
  }

  const straightHigh = findStraightHigh(allRankMask, variant);
  if (straightHigh > 0) {
    return (5 << 20) | (straightHigh << 16);
  }

  if (trips1 > 0) {
    return (4 << 20) | (trips1 << 16) | (s1 << 12) | (s2 << 8);
  }

  if (pair1 > 0 && pair2 > 0) {
    const kicker = Math.max(s1, pair3);
    return (3 << 20) | (pair1 << 16) | (pair2 << 12) | (kicker << 8);
  }

  if (pair1 > 0) {
    return (2 << 20) | (pair1 << 16) | (s1 << 12) | (s2 << 8) | (s3 << 4);
  }

  return (1 << 20) | (s1 << 16) | (s2 << 12) | (s3 << 8) | (s4 << 4) | s5;
}

function getHandMetadata(
  score: number,
  variant: GameVariant
): { rankCategory: number; handName: string; handDescription: string } {
  const category = (score >>> 20) & 0xf;
  const r1 = (score >>> 16) & 0xf;
  const r2 = (score >>> 12) & 0xf;
  const r3 = (score >>> 8) & 0xf;
  const l1 = RANK_LABELS[r1] ?? String(r1);
  const l2 = RANK_LABELS[r2] ?? String(r2);
  const l3 = RANK_LABELS[r3] ?? String(r3);

  if (category === 9) {
    if (r1 === 14) {
      return {
        rankCategory: 9,
        handName: 'Royal Flush',
        handDescription: 'Royal Flush',
      };
    }
    return {
      rankCategory: 9,
      handName: 'Straight Flush',
      handDescription: `Straight Flush, ${l1}-high`,
    };
  }

  if (category === 8) {
    return {
      rankCategory: 8,
      handName: 'Four of a Kind',
      handDescription: `Four of a Kind, ${l1}s`,
    };
  }

  const isFlushCategory =
    (variant === 'short_deck' && category === 7) ||
    (variant === 'standard' && category === 6);

  if (isFlushCategory) {
    return {
      rankCategory: category,
      handName: 'Flush',
      handDescription: `Flush, ${l1}-high`,
    };
  }

  const isFullHouseCategory =
    (variant === 'short_deck' && category === 6) ||
    (variant === 'standard' && category === 7);

  if (isFullHouseCategory) {
    return {
      rankCategory: category,
      handName: 'Full House',
      handDescription: `Full House, ${l1}s full of ${l2}s`,
    };
  }

  if (category === 5) {
    return {
      rankCategory: 5,
      handName: 'Straight',
      handDescription: `Straight, ${l1}-high`,
    };
  }

  if (category === 4) {
    return {
      rankCategory: 4,
      handName: 'Three of a Kind',
      handDescription: `Three of a Kind, ${l1}s`,
    };
  }

  if (category === 3) {
    return {
      rankCategory: 3,
      handName: 'Two Pair',
      handDescription: `Two Pair, ${l1}s & ${l2}s (${l3})`,
    };
  }

  if (category === 2) {
    return {
      rankCategory: 2,
      handName: 'Pair',
      handDescription: `Pair of ${l1}s`,
    };
  }

  return {
    rankCategory: 1,
    handName: 'High Card',
    handDescription: `${l1} High`,
  };
}

function orderBestFiveCards(cards: Card[], score: number, variant: GameVariant): Card[] {
  const category = (score >>> 20) & 0xf;
  const r1 = (score >>> 16) & 0xf;
  const counts = new Map<Rank, number>();
  for (const c of cards) {
    counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  }

  // Wheel straight ordering: place Ace last (e.g. 5-4-3-2-A or 9-8-7-6-A)
  const isWheel =
    (category === 5 || category === 9) &&
    ((variant === 'standard' && r1 === 5) || (variant === 'short_deck' && r1 === 9));

  return [...cards].sort((a, b) => {
    if (isWheel) {
      const va = a.rank === 'A' ? 1 : RANK_VALUES[a.rank];
      const vb = b.rank === 'A' ? 1 : RANK_VALUES[b.rank];
      return vb - va;
    }
    const ca = counts.get(a.rank) ?? 0;
    const cb = counts.get(b.rank) ?? 0;
    if (cb !== ca) return cb - ca;
    return RANK_VALUES[b.rank] - RANK_VALUES[a.rank];
  });
}

/**
 * Evaluates the best 5-card Texas Hold'em hand from 2 hole cards and 3-5 community cards.
 */
export function evaluateBestHand(
  holeCards: readonly [Card, Card],
  communityCards: readonly Card[],
  variant: GameVariant = 'standard'
): EvaluatedHand {
  const allCards = [...holeCards, ...communityCards];
  if (allCards.length < 5) {
    throw new Error(`At least 5 cards are required to evaluate a hand (got ${allCards.length})`);
  }

  let bestScore = -1;
  let bestFive: Card[] = [];

  if (allCards.length === 5) {
    bestScore = evaluateCardsFast(allCards, variant);
    bestFive = allCards.map((c) => ({ ...c }));
  } else {
    const n = allCards.length;
    const combo: Card[] = [allCards[0], allCards[1], allCards[2], allCards[3], allCards[4]];
    for (let a = 0; a < n - 4; a++) {
      combo[0] = allCards[a];
      for (let b = a + 1; b < n - 3; b++) {
        combo[1] = allCards[b];
        for (let c = b + 1; c < n - 2; c++) {
          combo[2] = allCards[c];
          for (let d = c + 1; d < n - 1; d++) {
            combo[3] = allCards[d];
            for (let e = d + 1; e < n; e++) {
              combo[4] = allCards[e];
              const score = evaluateCardsFast(combo, variant);
              if (score > bestScore) {
                bestScore = score;
                bestFive = combo.map((card) => ({ ...card }));
              }
            }
          }
        }
      }
    }
  }

  const meta = getHandMetadata(bestScore, variant);
  return {
    score: bestScore,
    handName: meta.handName,
    handDescription: meta.handDescription,
    rankCategory: meta.rankCategory,
    bestFiveCards: orderBestFiveCards(bestFive, bestScore, variant),
  };
}

/**
 * Backwards-compatible alias for evaluateBestHand.
 */
export function evaluateSevenCardHand(
  holeCards: readonly [Card, Card],
  communityCards: readonly Card[],
  variant: GameVariant = 'standard'
): EvaluatedHand {
  return evaluateBestHand(holeCards, communityCards, variant);
}

export function findWinningEvaluatedHands(
  entries: ReadonlyArray<{ playerId: string; evaluated: EvaluatedHand }>
): string[] {
  if (entries.length === 0) return [];
  if (entries.length === 1) return [entries[0].playerId];

  let bestScore = -1;
  let winners: string[] = [];
  for (const entry of entries) {
    if (entry.evaluated.score > bestScore) {
      bestScore = entry.evaluated.score;
      winners = [entry.playerId];
    } else if (entry.evaluated.score === bestScore) {
      winners.push(entry.playerId);
    }
  }
  return winners;
}

/**
 * Variant-aware preflop 2-card hand strength in [0, 1].
 * In Short Deck (6+), suitedness, connectivity (including A-6..9 wheel connectors),
 * and Broadway cards carry higher equity relative to standard 52-card Hold'em.
 */
export function estimatePreflopStrength(
  holeCards: readonly [Card, Card],
  variant: GameVariant = 'standard'
): number {
  const [c1, c2] = holeCards;
  const v1 = rankToValue(c1.rank);
  const v2 = rankToValue(c2.rank);
  const high = Math.max(v1, v2);
  const low = Math.min(v1, v2);
  const suited = c1.suit === c2.suit;
  const paired = v1 === v2;
  const gap = high - low;

  if (variant === 'short_deck') {
    // Short deck ranks span 6..14 (9 ranks). Equities run much closer preflop;
    // suited connectors and Broadway hands gain substantial value.
    const normHigh = Math.max(0, (high - 6) / 8); // 0..1
    const normLow = Math.max(0, (low - 6) / 8); // 0..1

    if (paired) {
      // 66..AA -> ~0.58..0.98
      return Math.max(0.08, Math.min(0.99, 0.58 + normHigh * 0.4));
    }

    let score = 0.24 + normHigh * 0.34 + normLow * 0.16;
    if (suited) score += 0.11; // Flush beats Full House in Short Deck
    if (gap === 1) score += 0.09;
    else if (gap === 2) score += 0.06;
    else if (gap === 3) score += 0.03;
    // Wheel connector bonus (A-9, A-8, A-7, A-6)
    if (high === 14 && low >= 6 && low <= 9) {
      score += 0.05;
    }
    if (high >= 12 && low >= 10) score += 0.09;
    if (gap >= 5 && !(high === 14 && low <= 9)) score -= 0.05;

    return Math.max(0.08, Math.min(0.99, score));
  }

  // Standard 52-card Hold'em
  if (paired) {
    const score = 0.48 + ((high - 2) / 12) * 0.51;
    return Math.max(0.05, Math.min(0.99, score));
  }

  let score = ((high - 2) / 12) * 0.48 + ((low - 2) / 12) * 0.22;
  if (suited) score += 0.08;
  if (gap === 1) score += 0.07;
  else if (gap === 2) score += 0.04;
  else if (gap === 3) score += 0.02;
  else if (gap >= 6 && !(high === 14 && low <= 5)) score -= 0.04;
  if (high === 14 && low <= 5) score += 0.03; // Wheel Ace
  if (high >= 12 && low >= 10) score += 0.1;

  return Math.max(0.05, Math.min(0.99, score));
}

/**
 * Heuristic postflop hand strength in [0, 1] using made hand category plus draw bonuses.
 */
export function estimatePostflopStrength(
  holeCards: readonly [Card, Card],
  communityCards: readonly Card[],
  variant: GameVariant = 'standard'
): number {
  if (communityCards.length < 3) {
    return estimatePreflopStrength(holeCards, variant);
  }

  const evaluated = evaluateBestHand(holeCards, communityCards, variant);
  const baseByRankStandard: Record<number, number> = {
    1: 0.18,
    2: 0.42,
    3: 0.62,
    4: 0.76,
    5: 0.83,
    6: 0.87,
    7: 0.93,
    8: 0.97,
    9: 0.99,
  };
  const baseByRankShortDeck: Record<number, number> = {
    1: 0.16,
    2: 0.36,
    3: 0.56,
    4: 0.72,
    5: 0.80,
    6: 0.88, // Full House
    7: 0.94, // Flush (> Full House)
    8: 0.97,
    9: 0.99,
  };
  const baseTable = variant === 'short_deck' ? baseByRankShortDeck : baseByRankStandard;
  let strength = baseTable[evaluated.rankCategory] ?? 0.2;

  if (evaluated.rankCategory === 1 || evaluated.rankCategory === 2) {
    const holeHigh = Math.max(rankToValue(holeCards[0].rank), rankToValue(holeCards[1].rank));
    const minRank = variant === 'short_deck' ? 6 : 2;
    const span = 14 - minRank;
    strength += ((holeHigh - minRank) / span) * 0.1;

    if (evaluated.rankCategory === 2) {
      const boardMax = Math.max(...communityCards.map((c) => rankToValue(c.rank)));
      const holeMatchesBoard = holeCards.some((hc) =>
        communityCards.some((bc) => bc.rank === hc.rank)
      );
      const pocketOverpair =
        holeCards[0].rank === holeCards[1].rank && rankToValue(holeCards[0].rank) > boardMax;
      if (pocketOverpair) {
        strength += 0.14;
      } else if (
        holeMatchesBoard &&
        holeCards.some((hc) => rankToValue(hc.rank) === boardMax)
      ) {
        strength += 0.1;
      }
    }
  }

  // Draw bonuses on flop/turn
  if (communityCards.length < 5 && evaluated.rankCategory < 5) {
    const allCards = [...holeCards, ...communityCards];
    const suitCounts = new Map<Suit, number>();
    for (const c of allCards) {
      suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
    }
    const maxSuitCount = Math.max(...suitCounts.values());
    if (maxSuitCount === 4) {
      strength += variant === 'short_deck' ? 0.17 : 0.14;
    }

    const uniqueVals = Array.from(new Set(allCards.map((c) => rankToValue(c.rank)))).sort(
      (a, b) => a - b
    );
    if (uniqueVals.includes(14)) {
      uniqueVals.unshift(variant === 'short_deck' ? 5 : 1);
    }
    let maxRun = 1;
    let curRun = 1;
    for (let i = 1; i < uniqueVals.length; i++) {
      if (uniqueVals[i] === uniqueVals[i - 1] + 1) {
        curRun++;
        if (curRun > maxRun) maxRun = curRun;
      } else {
        curRun = 1;
      }
    }
    if (maxRun >= 4) {
      strength += variant === 'short_deck' ? 0.14 : 0.11;
    }
  }

  return Math.max(0.05, Math.min(0.99, strength));
}
