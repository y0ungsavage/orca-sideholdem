import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createTable,
  getLegalActions,
  startHand,
} from '../index';
import type { Card, GameState, Rng } from '../index';

function createSeededRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const card = (rank: Card['rank'], suit: Card['suit']): Card => ({ rank, suit });

const LOSING_HAND: [Card, Card] = [card('7', 'clubs'), card('2', 'diamonds')];
const WINNING_HAND: [Card, Card] = [card('A', 'spades'), card('A', 'hearts')];
const FOLDED_HAND: [Card, Card] = [card('9', 'clubs'), card('3', 'diamonds')];
const DRY_BOARD: Card[] = [
  card('K', 'spades'),
  card('Q', 'hearts'),
  card('J', 'diamonds'),
  card('8', 'clubs'),
  card('4', 'spades'),
];

/**
 * Plays the started hand to showdown with deterministic cards so that every
 * player in `bustIds` loses their whole stack to `winnerId`.
 * Uses only the public engine API (startHand / getLegalActions / applyAction).
 */
function finishHandBusting(
  state: GameState,
  winnerId: string,
  bustIds: readonly string[]
): GameState {
  for (const player of state.players) {
    if (player.id === winnerId) {
      player.holeCards = [{ ...WINNING_HAND[0] }, { ...WINNING_HAND[1] }];
    } else if (bustIds.includes(player.id)) {
      player.holeCards = [{ ...LOSING_HAND[0] }, { ...LOSING_HAND[1] }];
    } else {
      player.holeCards = [{ ...FOLDED_HAND[0] }, { ...FOLDED_HAND[1] }];
    }
    player.holeCardCount = 2;
  }
  state.deck = DRY_BOARD.map((c) => ({ ...c }));

  let next = state;
  while (next.phase !== 'showdown' && next.activePlayerId) {
    const id = next.activePlayerId;
    const legal = getLegalActions(next, id);
    if (bustIds.includes(id)) {
      next = applyAction(next, id, { type: 'all_in' });
    } else if (id === winnerId) {
      next = applyAction(next, id, legal.canCheck ? { type: 'check' } : { type: 'call' });
    } else {
      next = applyAction(next, id, { type: 'fold' });
    }
  }
  return next;
}

function seatOf(state: GameState, id: string): number {
  return state.players.find((p) => p.id === id)!.seatIndex;
}

describe('Heads-up transition dealer selection (Poker TDA Rule 36-C)', () => {
  it('gives the button to the previous big blind when the prior dealer busts into heads-up', () => {
    let state = createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'btn', name: 'BTN', seatIndex: 0, stack: 100 },
        { id: 'sb', name: 'SB', seatIndex: 1, stack: 1000 },
        { id: 'bb', name: 'BB', seatIndex: 2, stack: 1000 },
      ],
    });

    state = startHand(state, createSeededRng(101));
    expect(state.dealerSeatIndex).toBe(0);
    expect(state.smallBlindSeatIndex).toBe(1);
    expect(state.bigBlindSeatIndex).toBe(2);

    state = finishHandBusting(state, 'bb', ['btn']);
    expect(state.phase).toBe('showdown');
    expect(state.players.find((p) => p.id === 'btn')!.status).toBe('busted');
    expect(state.bigBlindSeatIndex).toBe(seatOf(state, 'bb'));

    state = startHand(state, createSeededRng(102));
    // Naive rotation would put seat 1 on the button and seat 2 (the previous BB)
    // on the big blind again. TDA 36-C requires the button to be adjusted so no
    // player posts the big blind twice in a row; in heads-up the button is the
    // small blind, so the previous big blind becomes the dealer.
    expect(state.dealerSeatIndex).toBe(2);
    expect(state.smallBlindSeatIndex).toBe(2);
    expect(state.bigBlindSeatIndex).toBe(1);

    const newButton = state.players.find((p) => p.id === 'bb')!;
    const newBigBlind = state.players.find((p) => p.id === 'sb')!;
    expect(newButton.isDealer).toBe(true);
    expect(newButton.isSmallBlind).toBe(true);
    expect(newButton.isBigBlind).toBe(false);
    expect(newBigBlind.isDealer).toBe(false);
    expect(newBigBlind.isSmallBlind).toBe(false);
    expect(newBigBlind.isBigBlind).toBe(true);
    expect(newButton.currentBet).toBe(10);
    expect(newBigBlind.currentBet).toBe(20);
    expect(state.activePlayerId).toBe('bb');

    // The next heads-up hand resumes normal button rotation.
    state = applyAction(state, state.activePlayerId!, { type: 'fold' });
    expect(state.phase).toBe('showdown');
    state = startHand(state, createSeededRng(103));
    expect(state.dealerSeatIndex).toBe(1);
    expect(state.smallBlindSeatIndex).toBe(1);
    expect(state.bigBlindSeatIndex).toBe(2);
    expect(state.activePlayerId).toBe('sb');
  });

  it('keeps the previous big blind off the big blind when the small blind busts into heads-up', () => {
    let state = createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'btn', name: 'BTN', seatIndex: 0, stack: 1000 },
        { id: 'sb', name: 'SB', seatIndex: 1, stack: 100 },
        { id: 'bb', name: 'BB', seatIndex: 2, stack: 1000 },
      ],
    });

    state = startHand(state, createSeededRng(111));
    expect(state.dealerSeatIndex).toBe(0);
    expect(state.smallBlindSeatIndex).toBe(1);
    expect(state.bigBlindSeatIndex).toBe(2);

    state = finishHandBusting(state, 'btn', ['sb']);
    expect(state.phase).toBe('showdown');
    expect(state.players.find((p) => p.id === 'sb')!.status).toBe('busted');

    state = startHand(state, createSeededRng(112));
    // Seat 2 was the previous big blind and must not post it twice; skipping the
    // empty seat 1 already lands the button on seat 2.
    expect(state.dealerSeatIndex).toBe(2);
    expect(state.smallBlindSeatIndex).toBe(2);
    expect(state.bigBlindSeatIndex).toBe(0);
    expect(state.activePlayerId).toBe('bb');
  });

  it('does not adjust the button when the previous big blind busts into heads-up', () => {
    let state = createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'btn', name: 'BTN', seatIndex: 0, stack: 1000 },
        { id: 'sb', name: 'SB', seatIndex: 1, stack: 1000 },
        { id: 'bb', name: 'BB', seatIndex: 2, stack: 100 },
      ],
    });

    state = startHand(state, createSeededRng(121));
    expect(state.dealerSeatIndex).toBe(0);
    expect(state.smallBlindSeatIndex).toBe(1);
    expect(state.bigBlindSeatIndex).toBe(2);

    state = finishHandBusting(state, 'sb', ['bb']);
    expect(state.phase).toBe('showdown');
    expect(state.players.find((p) => p.id === 'bb')!.status).toBe('busted');

    state = startHand(state, createSeededRng(122));
    // The previous big blind is gone, so the normal clockwise button move stands.
    expect(state.dealerSeatIndex).toBe(1);
    expect(state.smallBlindSeatIndex).toBe(1);
    expect(state.bigBlindSeatIndex).toBe(0);
    expect(state.activePlayerId).toBe('sb');
  });

  it('adjusts the button across sparse seats when the prior dealer busts into heads-up', () => {
    let state = createTable({
      config: { maxPlayers: 6, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'd1', name: 'D1', seatIndex: 1, stack: 100 },
        { id: 's3', name: 'S3', seatIndex: 3, stack: 1000 },
        { id: 'b5', name: 'B5', seatIndex: 5, stack: 1000 },
      ],
    });

    state = startHand(state, createSeededRng(131));
    expect(state.dealerSeatIndex).toBe(1);
    expect(state.smallBlindSeatIndex).toBe(3);
    expect(state.bigBlindSeatIndex).toBe(5);

    state = finishHandBusting(state, 'b5', ['d1']);
    expect(state.phase).toBe('showdown');
    expect(state.players.find((p) => p.id === 'd1')!.status).toBe('busted');

    state = startHand(state, createSeededRng(132));
    // Naive clockwise move from seat 1 would land on seat 3, making seat 5
    // (previous big blind) post the big blind again. The previous big blind
    // takes the button instead.
    expect(state.dealerSeatIndex).toBe(5);
    expect(state.smallBlindSeatIndex).toBe(5);
    expect(state.bigBlindSeatIndex).toBe(3);
    expect(state.activePlayerId).toBe('b5');
  });

  it('adjusts the button across sparse seats with wrap-around after a prior hand rotation', () => {
    let state = createTable({
      config: { maxPlayers: 6, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 's1', name: 'S1', seatIndex: 1, stack: 1000 },
        { id: 'd3', name: 'D3', seatIndex: 3, stack: 100 },
        { id: 'b5', name: 'B5', seatIndex: 5, stack: 1000 },
      ],
    });

    state = startHand(state, createSeededRng(141));
    expect(state.dealerSeatIndex).toBe(1);
    expect(state.smallBlindSeatIndex).toBe(3);
    expect(state.bigBlindSeatIndex).toBe(5);

    // Hand 1: fold around to the big blind so the button advances without a bust.
    expect(state.activePlayerId).toBe('s1');
    state = applyAction(state, 's1', { type: 'fold' });
    expect(state.activePlayerId).toBe('d3');
    state = applyAction(state, 'd3', { type: 'fold' });
    expect(state.phase).toBe('showdown');

    // Hand 2: button seat 3, small blind wraps to seat 5, big blind wraps to seat 1.
    state = startHand(state, createSeededRng(142));
    expect(state.dealerSeatIndex).toBe(3);
    expect(state.smallBlindSeatIndex).toBe(5);
    expect(state.bigBlindSeatIndex).toBe(1);

    // The button (seat 3) busts; seat 1 was the previous big blind.
    state = finishHandBusting(state, 's1', ['d3']);
    expect(state.phase).toBe('showdown');
    expect(state.players.find((p) => p.id === 'd3')!.status).toBe('busted');

    // Naive move from seat 3 lands on seat 5 (across empty seat 4), which would
    // make seat 1 (previous big blind) post the big blind twice in a row.
    state = startHand(state, createSeededRng(143));
    expect(state.dealerSeatIndex).toBe(1);
    expect(state.smallBlindSeatIndex).toBe(1);
    expect(state.bigBlindSeatIndex).toBe(5);
    expect(state.activePlayerId).toBe('s1');
  });

  it('keeps the previous big blind off the big blind when multiple players including the dealer bust', () => {
    let state = createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'btn', name: 'BTN', seatIndex: 0, stack: 100 },
        { id: 'sb', name: 'SB', seatIndex: 1, stack: 1000 },
        { id: 'bb', name: 'BB', seatIndex: 2, stack: 1000 },
        { id: 'utg', name: 'UTG', seatIndex: 3, stack: 100 },
      ],
    });

    state = startHand(state, createSeededRng(151));
    expect(state.dealerSeatIndex).toBe(0);
    expect(state.smallBlindSeatIndex).toBe(1);
    expect(state.bigBlindSeatIndex).toBe(2);

    state = finishHandBusting(state, 'bb', ['btn', 'utg']);
    expect(state.phase).toBe('showdown');
    expect(state.players.find((p) => p.id === 'btn')!.status).toBe('busted');
    expect(state.players.find((p) => p.id === 'utg')!.status).toBe('busted');

    state = startHand(state, createSeededRng(152));
    // Survivors are the previous small blind (seat 1) and previous big blind
    // (seat 2). Seat 2 takes the button so nobody posts the big blind twice.
    expect(state.dealerSeatIndex).toBe(2);
    expect(state.smallBlindSeatIndex).toBe(2);
    expect(state.bigBlindSeatIndex).toBe(1);
    expect(state.activePlayerId).toBe('bb');
  });

  it('does not adjust the button on the first hand with only two active players', () => {
    let state = createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'out', name: 'Out', seatIndex: 0, stack: 0 },
        { id: 'a', name: 'A', seatIndex: 1, stack: 1000 },
        { id: 'b', name: 'B', seatIndex: 2, stack: 1000 },
      ],
    });
    expect(state.handNumber).toBe(0);
    expect(state.bigBlindSeatIndex).toBeNull();

    state = startHand(state, createSeededRng(161));
    expect(state.handNumber).toBe(1);
    expect(state.dealerSeatIndex).toBe(1);
    expect(state.smallBlindSeatIndex).toBe(1);
    expect(state.bigBlindSeatIndex).toBe(2);
    expect(state.activePlayerId).toBe('a');
  });

  it('does not adjust the button on the first hand with sparse seats and two active players', () => {
    let state = createTable({
      config: { maxPlayers: 6, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'a', name: 'A', seatIndex: 3, stack: 1000 },
        { id: 'b', name: 'B', seatIndex: 5, stack: 1000 },
      ],
    });
    expect(state.handNumber).toBe(0);
    expect(state.bigBlindSeatIndex).toBeNull();

    state = startHand(state, createSeededRng(171));
    expect(state.handNumber).toBe(1);
    expect(state.dealerSeatIndex).toBe(3);
    expect(state.smallBlindSeatIndex).toBe(3);
    expect(state.bigBlindSeatIndex).toBe(5);
    expect(state.activePlayerId).toBe('a');
  });

  it('rotates the button and blinds normally on subsequent heads-up hands', () => {
    let state = createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'a', name: 'A', seatIndex: 0, stack: 1000 },
        { id: 'b', name: 'B', seatIndex: 1, stack: 1000 },
      ],
    });

    state = startHand(state, createSeededRng(181));
    expect(state.dealerSeatIndex).toBe(0);
    expect(state.smallBlindSeatIndex).toBe(0);
    expect(state.bigBlindSeatIndex).toBe(1);
    expect(state.activePlayerId).toBe('a');

    const expectedRotation = [
      { dealer: 1, bigBlind: 0, actor: 'b' },
      { dealer: 0, bigBlind: 1, actor: 'a' },
      { dealer: 1, bigBlind: 0, actor: 'b' },
      { dealer: 0, bigBlind: 1, actor: 'a' },
    ];
    let previousBigBlindSeat = state.bigBlindSeatIndex;

    for (let i = 0; i < expectedRotation.length; i++) {
      // Fold the button/small blind so the hand settles and the button rotates.
      state = applyAction(state, state.activePlayerId!, { type: 'fold' });
      expect(state.phase).toBe('showdown');

      state = startHand(state, createSeededRng(182 + i));
      const expected = expectedRotation[i];
      expect(state.dealerSeatIndex).toBe(expected.dealer);
      expect(state.smallBlindSeatIndex).toBe(expected.dealer);
      expect(state.bigBlindSeatIndex).toBe(expected.bigBlind);
      expect(state.activePlayerId).toBe(expected.actor);
      expect(state.bigBlindSeatIndex).not.toBe(previousBigBlindSeat);
      previousBigBlindSeat = state.bigBlindSeatIndex;
    }
  });
});
