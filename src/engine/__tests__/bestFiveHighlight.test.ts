import { describe, expect, it } from 'vitest';
import {
  evaluateBestHand,
  findWinningEvaluatedHands,
} from '../evaluator';
import {
  applyAction,
  createTable,
  startHand,
  submitRunItTwiceVote,
} from '../game';
import type { Card, GameState, Rank, Suit } from '../types';

function c(rank: Rank, suit: Suit): Card {
  return { rank, suit };
}

function keys(cards: readonly Card[]): string[] {
  return cards.map((card) => `${card.rank}${card.suit[0]}`);
}

function sortedKeys(cards: readonly Card[]): string[] {
  return keys(cards).sort();
}

describe('evaluator bestFiveCards (Standard Hold\'em)', () => {
  it('returns the exact two-pair + kicker example: 7d Kd on Kh As 7s Ac 9s -> As Ac Kh Kd 9s', () => {
    const hole: [Card, Card] = [c('7', 'diamonds'), c('K', 'diamonds')];
    const board: Card[] = [
      c('K', 'hearts'),
      c('A', 'spades'),
      c('7', 'spades'),
      c('A', 'clubs'),
      c('9', 'spades'),
    ];
    const result = evaluateBestHand(hole, board, 'standard');
    expect(result.handName).toBe('Two Pair');
    expect(sortedKeys(result.bestFiveCards)).toEqual(['9s', 'Ac', 'As', 'Kd', 'Kh']);
  });

  it('prefers community board cards on exact score ties (board plays Td 2c on As Kh Qd Jc Ts)', () => {
    const hole: [Card, Card] = [c('T', 'diamonds'), c('2', 'clubs')];
    const board: Card[] = [
      c('A', 'spades'),
      c('K', 'hearts'),
      c('Q', 'diamonds'),
      c('J', 'clubs'),
      c('T', 'spades'),
    ];
    const result = evaluateBestHand(hole, board, 'standard');
    expect(result.handName).toBe('Straight');
    expect(sortedKeys(result.bestFiveCards)).toEqual(['As', 'Jc', 'Kh', 'Qd', 'Ts']);
    expect(keys(result.bestFiveCards)).not.toContain('Td');
  });

  it('covers all standard hand categories and wheel straight', () => {
    const cases: Array<{
      name: string;
      hole: [Card, Card];
      board: Card[];
      expectedHandName: string;
      expectedCards: string[];
    }> = [
      {
        name: 'High Card',
        hole: [c('A', 'spades'), c('J', 'hearts')],
        board: [c('9', 'clubs'), c('7', 'diamonds'), c('5', 'spades'), c('3', 'hearts'), c('2', 'clubs')],
        expectedHandName: 'High Card',
        expectedCards: ['As', 'Jh', '9c', '7d', '5s'],
      },
      {
        name: 'Pair',
        hole: [c('Q', 'spades'), c('T', 'hearts')],
        board: [c('Q', 'diamonds'), c('8', 'clubs'), c('6', 'spades'), c('4', 'hearts'), c('2', 'diamonds')],
        expectedHandName: 'Pair',
        expectedCards: ['Qd', 'Qs', 'Th', '8c', '6s'],
      },
      {
        name: 'Three of a Kind',
        hole: [c('8', 'spades'), c('8', 'hearts')],
        board: [c('8', 'diamonds'), c('K', 'clubs'), c('9', 'spades'), c('4', 'hearts'), c('2', 'diamonds')],
        expectedHandName: 'Three of a Kind',
        expectedCards: ['8s', '8h', '8d', 'Kc', '9s'],
      },
      {
        name: 'Straight',
        hole: [c('9', 'spades'), c('T', 'hearts')],
        board: [c('J', 'diamonds'), c('Q', 'clubs'), c('K', 'spades'), c('3', 'hearts'), c('2', 'diamonds')],
        expectedHandName: 'Straight',
        expectedCards: ['Ks', 'Qc', 'Jd', 'Th', '9s'],
      },
      {
        name: 'Wheel Straight (A-2-3-4-5)',
        hole: [c('A', 'spades'), c('2', 'hearts')],
        board: [c('3', 'diamonds'), c('4', 'clubs'), c('5', 'spades'), c('K', 'hearts'), c('9', 'diamonds')],
        expectedHandName: 'Straight',
        expectedCards: ['5s', '4c', '3d', '2h', 'As'],
      },
      {
        name: 'Flush',
        hole: [c('A', 'hearts'), c('9', 'hearts')],
        board: [c('K', 'hearts'), c('6', 'hearts'), c('2', 'hearts'), c('Q', 'spades'), c('3', 'clubs')],
        expectedHandName: 'Flush',
        expectedCards: ['Ah', 'Kh', '9h', '6h', '2h'],
      },
      {
        name: 'Full House',
        hole: [c('K', 'spades'), c('K', 'hearts')],
        board: [c('K', 'diamonds'), c('7', 'clubs'), c('7', 'spades'), c('2', 'hearts'), c('9', 'diamonds')],
        expectedHandName: 'Full House',
        expectedCards: ['Ks', 'Kh', 'Kd', '7c', '7s'],
      },
      {
        name: 'Four of a Kind',
        hole: [c('J', 'spades'), c('J', 'hearts')],
        board: [c('J', 'diamonds'), c('J', 'clubs'), c('A', 'spades'), c('4', 'hearts'), c('2', 'diamonds')],
        expectedHandName: 'Four of a Kind',
        expectedCards: ['Js', 'Jh', 'Jd', 'Jc', 'As'],
      },
      {
        name: 'Straight Flush',
        hole: [c('9', 'clubs'), c('8', 'clubs')],
        board: [c('7', 'clubs'), c('6', 'clubs'), c('5', 'clubs'), c('A', 'spades'), c('K', 'hearts')],
        expectedHandName: 'Straight Flush',
        expectedCards: ['9c', '8c', '7c', '6c', '5c'],
      },
      {
        name: 'Royal Flush',
        hole: [c('A', 'diamonds'), c('K', 'diamonds')],
        board: [c('Q', 'diamonds'), c('J', 'diamonds'), c('T', 'diamonds'), c('2', 'clubs'), c('3', 'spades')],
        expectedHandName: 'Royal Flush',
        expectedCards: ['Ad', 'Kd', 'Qd', 'Jd', 'Td'],
      },
    ];

    for (const tc of cases) {
      const result = evaluateBestHand(tc.hole, tc.board, 'standard');
      expect(result.handName, tc.name).toBe(tc.expectedHandName);
      expect(sortedKeys(result.bestFiveCards), tc.name).toEqual([...tc.expectedCards].sort());
    }
  });
});

describe('evaluator bestFiveCards (6+ Short Deck)', () => {
  it('recognizes A-6-7-8-9 straight and orders Ace last', () => {
    const hole: [Card, Card] = [c('A', 'spades'), c('6', 'hearts')];
    const board: Card[] = [
      c('7', 'diamonds'),
      c('8', 'clubs'),
      c('9', 'spades'),
      c('K', 'hearts'),
      c('Q', 'diamonds'),
    ];
    const result = evaluateBestHand(hole, board, 'short_deck');
    expect(result.handName).toBe('Straight');
    expect(keys(result.bestFiveCards)).toEqual(['9s', '8c', '7d', '6h', 'As']);
  });

  it('ranks Flush above Full House and selects exact 5 flush cards', () => {
    const board: Card[] = [
      c('A', 'spades'),
      c('J', 'spades'),
      c('9', 'spades'),
      c('A', 'hearts'),
      c('K', 'hearts'),
    ];
    const flushHand = evaluateBestHand([c('T', 'spades'), c('8', 'spades')], board, 'short_deck');
    const fullHouseHand = evaluateBestHand([c('A', 'diamonds'), c('K', 'clubs')], board, 'short_deck');

    expect(flushHand.handName).toBe('Flush');
    expect(fullHouseHand.handName).toBe('Full House');
    expect(flushHand.score).toBeGreaterThan(fullHouseHand.score);
    expect(sortedKeys(flushHand.bestFiveCards)).toEqual(['8s', '9s', 'As', 'Js', 'Ts']);
    expect(sortedKeys(fullHouseHand.bestFiveCards)).toEqual(['Ad', 'Ah', 'As', 'Kc', 'Kh']);

    const winners = findWinningEvaluatedHands([
      { playerId: 'flush', evaluated: flushHand },
      { playerId: 'fh', evaluated: fullHouseHand },
    ]);
    expect(winners).toEqual(['flush']);
  });
});

describe('showdown bestFiveCards for split pot, side pot, and Run It Twice', () => {
  it('captures split pot winners\' bestFiveCards union independently', () => {
    const board: Card[] = [
      c('A', 'spades'),
      c('K', 'hearts'),
      c('Q', 'diamonds'),
      c('J', 'clubs'),
      c('9', 'spades'),
    ];
    const p1 = evaluateBestHand([c('T', 'spades'), c('2', 'hearts')], board, 'standard');
    const p2 = evaluateBestHand([c('T', 'diamonds'), c('3', 'clubs')], board, 'standard');
    const winners = findWinningEvaluatedHands([
      { playerId: 'p1', evaluated: p1 },
      { playerId: 'p2', evaluated: p2 },
    ]);
    expect(winners).toEqual(['p1', 'p2']);

    const union = new Set([
      ...sortedKeys(p1.bestFiveCards),
      ...sortedKeys(p2.bestFiveCards),
    ]);
    expect(Array.from(union).sort()).toEqual(['As', 'Jc', 'Kh', 'Qd', 'Td', 'Ts']);
  });

  it('captures independent Board 1 and Board 2 bestFiveCards in Run It Twice', () => {
    let state: GameState = createTable({
      config: { variant: 'standard', startingStack: 1000, smallBlind: 10, bigBlind: 20 },
      players: [
        { id: 'p0', name: 'Hero', seatIndex: 0, stack: 1000 },
        { id: 'p1', name: 'Alice', seatIndex: 1, stack: 1000 },
      ],
      fillBots: false,
    });
    state = startHand(state, () => 0.42);
    // Assign deterministic hole cards and remaining deck for two distinct winners
    state.players[0].holeCards = [c('A', 'spades'), c('K', 'spades')];
    state.players[1].holeCards = [c('7', 'hearts'), c('7', 'diamonds')];
    state.communityCards = [c('A', 'hearts'), c('8', 'clubs'), c('2', 'diamonds')];
    state.phase = 'flop';
    // Board 1 extra: Qd, 3c -> Hero wins with pair of Aces
    // Board 2 extra: 7c, 4h -> Alice wins with trip 7s
    state.deck = [
      c('Q', 'diamonds'),
      c('3', 'clubs'),
      c('7', 'clubs'),
      c('4', 'hearts'),
      c('9', 'spades'),
      c('5', 'spades'),
    ];
    state.activePlayerId = state.players[0].id;

    // Both go all-in on the flop -> triggers RIT prompt
    state = applyAction(state, state.players[0].id, { type: 'all_in' });
    state = applyAction(state, state.players[1].id, { type: 'all_in' });
    expect(state.runItTwicePrompt).not.toBeNull();

    state = submitRunItTwiceVote(state, 'p0', 2);
    state = submitRunItTwiceVote(state, 'p1', 2);

    expect(state.phase).toBe('showdown');
    expect(state.secondBoard).not.toBeNull();
    expect(state.showdownResult).not.toBeNull();
    expect(state.secondShowdownResult).not.toBeNull();

    const b1WinnerId = Object.entries(state.showdownResult!.totalPayouts).find(([, v]) => v > 0)?.[0];
    const b2WinnerId = Object.entries(state.secondShowdownResult!.totalPayouts).find(([, v]) => v > 0)?.[0];
    expect(b1WinnerId).toBe('p0');
    expect(b2WinnerId).toBe('p1');

    const b1Hero = state.showdownResult!.handResults.find((hr) => hr.playerId === 'p0')!;
    const b2Alice = state.secondShowdownResult!.handResults.find((hr) => hr.playerId === 'p1')!;
    expect(sortedKeys(b1Hero.bestFiveCards)).toEqual(['8c', 'Ah', 'As', 'Ks', 'Qd']);
    expect(sortedKeys(b2Alice.bestFiveCards)).toEqual(['7c', '7d', '7h', '8c', 'Ah']);
  });
});
