import * as pokersolver from 'pokersolver';
import type { SolvedHand, SolverCard } from 'pokersolver';
import { cardToCode, codeToCard, rankToValue } from './deck';
import type { Card } from './types';

function getHandSolver(): typeof pokersolver.Hand {
  const mod = pokersolver as unknown as {
    Hand?: typeof pokersolver.Hand;
    default?: { Hand?: typeof pokersolver.Hand };
  };
  const hand = mod.Hand ?? mod.default?.Hand;
  if (!hand) {
    throw new Error('pokersolver Hand API unavailable');
  }
  return hand;
}

function solverCardToCard(sc: SolverCard): Card {
  const rankRaw = sc.value === '1' ? 'A' : sc.value;
  return codeToCard(`${rankRaw}${sc.suit}`);
}

export interface EvaluatedHand {
  solved: SolvedHand;
  handName: string;
  handDescription: string;
  rankCategory: number;
  bestFiveCards: Card[];
}

export function evaluateSevenCardHand(
  holeCards: readonly [Card, Card],
  communityCards: readonly Card[]
): EvaluatedHand {
  const Hand = getHandSolver();
  const codes = [...holeCards, ...communityCards].map(cardToCode);
  const solved = Hand.solve(codes);
  return {
    solved,
    handName: solved.name,
    handDescription: solved.descr,
    rankCategory: solved.rank,
    bestFiveCards: solved.cards.slice(0, 5).map(solverCardToCard),
  };
}

export function findWinningEvaluatedHands(
  entries: ReadonlyArray<{ playerId: string; evaluated: EvaluatedHand }>
): string[] {
  if (entries.length === 0) return [];
  if (entries.length === 1) return [entries[0].playerId];

  const Hand = getHandSolver();
  const solvedList = entries.map((e) => e.evaluated.solved);
  const winners = Hand.winners(solvedList);
  const winnerSet = new Set(winners);
  return entries.filter((e) => winnerSet.has(e.evaluated.solved)).map((e) => e.playerId);
}

/**
 * Estimates preflop 2-card hand strength in [0, 1] for bot decision heuristics.
 */
export function estimatePreflopStrength(holeCards: readonly [Card, Card]): number {
  const [c1, c2] = holeCards;
  const v1 = rankToValue(c1.rank);
  const v2 = rankToValue(c2.rank);
  const high = Math.max(v1, v2);
  const low = Math.min(v1, v2);
  const suited = c1.suit === c2.suit;
  const paired = v1 === v2;
  const gap = high - low;

  let score = (high - 2) / 24 + (low - 2) / 48; // ~0.0 .. 0.75
  if (paired) {
    score = 0.48 + ((high - 2) / 12) * 0.52;
  } else {
    if (suited) score += 0.08;
    if (gap === 1) score += 0.07;
    else if (gap === 2) score += 0.04;
    else if (gap === 3) score += 0.02;
    if (high >= 12 && low >= 10) score += 0.1;
  }

  return Math.max(0.05, Math.min(0.99, score));
}

/**
 * Estimates postflop hand strength in [0, 1] using pokersolver rank plus draw bonuses.
 */
export function estimatePostflopStrength(
  holeCards: readonly [Card, Card],
  communityCards: readonly Card[]
): number {
  if (communityCards.length < 3) {
    return estimatePreflopStrength(holeCards);
  }

  const evaluated = evaluateSevenCardHand(holeCards, communityCards);
  // pokersolver rank: 1 = High Card, 2 = Pair, 3 = Two Pair, 4 = Trips,
  // 5 = Straight, 6 = Flush, 7 = Full House, 8 = Quads, 9 = Straight Flush
  const baseByRank: Record<number, number> = {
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
  let strength = baseByRank[evaluated.rankCategory] ?? 0.2;

  // Kicker / pair strength adjustment for High Card and One Pair
  if (evaluated.rankCategory === 1 || evaluated.rankCategory === 2) {
    const holeHigh = Math.max(rankToValue(holeCards[0].rank), rankToValue(holeCards[1].rank));
    strength += ((holeHigh - 2) / 12) * 0.1;

    // Check top pair bonus on One Pair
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
    const suitCounts = new Map<string, number>();
    for (const c of allCards) {
      suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
    }
    const maxSuitCount = Math.max(...suitCounts.values());
    if (maxSuitCount === 4) {
      strength += 0.14; // Flush draw
    }

    const uniqueVals = Array.from(new Set(allCards.map((c) => rankToValue(c.rank)))).sort(
      (a, b) => a - b
    );
    if (uniqueVals.includes(14)) uniqueVals.unshift(1);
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
      strength += 0.11; // Open-ended straight draw
    }
  }

  return Math.max(0.05, Math.min(0.99, strength));
}
