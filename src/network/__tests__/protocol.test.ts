import { describe, expect, it } from 'vitest';
import { applyAction, createTable, getLegalActions, startHand } from '../../engine';
import type { Card, Rng } from '../../engine/types';
import {
  isProtocolMessage,
  sanitizeStateForPlayer,
  toRoomNamespace,
} from '../protocol';

function createSeededRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('P2P Protocol & Anti-Peek Sanitizer', () => {
  it('builds deterministic room namespaces and rejects empty codes', () => {
    expect(toRoomNamespace('ab12cd')).toBe('side-holdem-v1-AB12CD');
    expect(toRoomNamespace('  xyz9  ')).toBe('side-holdem-v1-XYZ9');
    expect(() => toRoomNamespace('   ')).toThrow();
  });

  it('validates protocol message shapes with isProtocolMessage', () => {
    expect(
      isProtocolMessage({
        type: 'JOIN_REQUEST',
        playerId: 'p1',
        playerName: 'Alice',
      })
    ).toBe(true);
    expect(
      isProtocolMessage({
        type: 'ROOM_NOTICE',
        level: 'info',
        code: 'JOINED',
        message: 'Joined table',
        timestamp: 123,
      })
    ).toBe(true);
    expect(isProtocolMessage({ type: 'UNKNOWN_MSG' })).toBe(false);
    expect(isProtocolMessage(null)).toBe(false);
  });

  it('rejects malformed payload shapes across all protocol message types', () => {
    // Malformed JOIN_REQUEST cases
    expect(isProtocolMessage({ type: 'JOIN_REQUEST', playerId: 'p1' })).toBe(false);
    expect(isProtocolMessage({ type: 'JOIN_REQUEST', playerId: 'p1', playerName: 123 })).toBe(false);
    expect(isProtocolMessage({ type: 'JOIN_REQUEST', playerId: '   ', playerName: 'Alice' })).toBe(false);
    expect(
      isProtocolMessage({ type: 'JOIN_REQUEST', playerId: 'p1', playerName: 'Alice', preferredSeat: -1 })
    ).toBe(false);
    expect(
      isProtocolMessage({ type: 'JOIN_REQUEST', playerId: 'p1', playerName: 'Alice', preferredSeat: 1.5 })
    ).toBe(false);
    expect(
      isProtocolMessage({ type: 'JOIN_REQUEST', playerId: 'p1', playerName: 'Alice', preferredSeat: 9 })
    ).toBe(false);
    expect(
      isProtocolMessage({ type: 'JOIN_REQUEST', playerId: 'p1', playerName: 'Alice', preferredSeat: 2 })
    ).toBe(true);

    // Malformed PLAYER_ACTION cases
    expect(
      isProtocolMessage({
        type: 'PLAYER_ACTION',
        playerId: 'p1',
        handNumber: 1.5,
        action: { type: 'fold' },
      })
    ).toBe(false);
    expect(
      isProtocolMessage({
        type: 'PLAYER_ACTION',
        playerId: 'p1',
        handNumber: 1,
        action: { type: 'raise', amount: 40.25 },
      })
    ).toBe(false);
    expect(
      isProtocolMessage({
        type: 'PLAYER_ACTION',
        playerId: 'p1',
        handNumber: 1,
        action: { type: 'invalid_action' },
      })
    ).toBe(false);
    expect(
      isProtocolMessage({
        type: 'PLAYER_ACTION',
        playerId: 'p1',
        handNumber: 1,
        action: { type: 'raise', amount: 40 },
      })
    ).toBe(true);

    // Malformed REBUY_REQUEST / START_HAND / STATE_SNAPSHOT / ROOM_NOTICE
    expect(isProtocolMessage({ type: 'REBUY_REQUEST', playerId: '' })).toBe(false);
    expect(isProtocolMessage({ type: 'START_HAND', requestedBy: 42 })).toBe(false);
    expect(
      isProtocolMessage({ type: 'STATE_SNAPSHOT', viewerPlayerId: 'p1', state: null, sentAt: 100 })
    ).toBe(false);
    expect(
      isProtocolMessage({
        type: 'STATE_SNAPSHOT',
        viewerPlayerId: 'p1',
        state: {},
        sentAt: Number.NaN,
      })
    ).toBe(false);
    expect(
      isProtocolMessage({
        type: 'ROOM_NOTICE',
        level: 'debug',
        code: 'C',
        message: 'M',
        timestamp: 100,
      })
    ).toBe(false);
  });

  it('redacts opponents hole cards and deck pre-showdown while keeping viewer own cards', () => {
    let state = createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'p0', name: 'Alice' },
        { id: 'p1', name: 'Bob' },
        { id: 'p2', name: 'Carol' },
        { id: 'p3', name: 'Dave' },
        { id: 'p4', name: 'Eve' },
      ],
    });
    state = startHand(state, createSeededRng(99));

    const snapshotForBob = sanitizeStateForPlayer(state, 'p1');
    expect('deck' in snapshotForBob).toBe(false);

    for (const p of snapshotForBob.players) {
      expect(p.holeCardCount).toBe(2);
      if (p.id === 'p1') {
        expect(p.holeCards).toHaveLength(2);
        expect(p.holeCards).toEqual(state.players.find((orig) => orig.id === 'p1')!.holeCards);
      } else {
        expect(p.holeCards).toBeNull();
      }
    }
  });

  it('reveals only non-folded contenders at showdown (including busted all-in contenders) and hides folded hands', () => {
    const card = (rank: Card['rank'], suit: Card['suit']): Card => ({ rank, suit });
    let state = createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 100 },
      players: [
        { id: 'p0', name: 'Alice', seatIndex: 0, stack: 100 },
        { id: 'p1', name: 'Bob', seatIndex: 1, stack: 100 },
        { id: 'p2', name: 'Carol', seatIndex: 2, stack: 100 },
        { id: 'p3', name: 'Dave', seatIndex: 3, stack: 100 },
        { id: 'p4', name: 'Eve', seatIndex: 4, stack: 100 },
      ],
    });

    state = startHand(state, createSeededRng(10));
    state.deck = [
      card('A', 'spades'),
      card('K', 'spades'),
      card('Q', 'diamonds'),
      card('7', 'clubs'),
      card('2', 'hearts'),
    ];
    state.players[0].holeCards = [card('A', 'hearts'), card('A', 'clubs')]; // Winner
    state.players[1].holeCards = [card('3', 'clubs'), card('4', 'diamonds')]; // Busted all-in contender
    state.players[2].holeCards = [card('9', 'hearts'), card('8', 'clubs')]; // Folds
    state.players[3].holeCards = [card('6', 'hearts'), card('5', 'clubs')]; // Folds
    state.players[4].holeCards = [card('T', 'hearts'), card('J', 'clubs')]; // Folds

    // p3 (UTG) folds, p4 (CO) folds, p0 (D) all-in, p1 (SB) calls all-in, p2 (BB) folds
    state = applyAction(state, 'p3', { type: 'fold' });
    state = applyAction(state, 'p4', { type: 'fold' });
    state = applyAction(state, 'p0', { type: 'all_in' });
    state = applyAction(state, 'p1', { type: 'call' });
    state = applyAction(state, 'p2', { type: 'fold' });

    expect(state.phase).toBe('showdown');
    expect(state.showdownResult!.endedByFold).toBe(false);

    // Snapshot for Carol (p2, who folded):
    // - Carol sees her own hole cards
    // - Alice (p0) and Bob (p1, even though busted!) are revealed because they reached showdown
    // - Dave (p3) and Eve (p4) folded, so their hole cards stay hidden (null)
    const snapshotForCarol = sanitizeStateForPlayer(state, 'p2');
    const byId = new Map(snapshotForCarol.players.map((p) => [p.id, p]));

    expect(byId.get('p0')!.holeCards).not.toBeNull();
    expect(byId.get('p1')!.holeCards).not.toBeNull();
    expect(byId.get('p1')!.status).toBe('busted');
    expect(byId.get('p2')!.holeCards).not.toBeNull(); // viewer's own folded cards
    expect(byId.get('p3')!.holeCards).toBeNull(); // opponent who folded
    expect(byId.get('p4')!.holeCards).toBeNull(); // opponent who folded
  });

  it('keeps all opponents hole cards hidden when a hand ends by fold without showdown', () => {
    let state = createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      fillBots: true,
    });
    state = startHand(state, createSeededRng(17));

    // UTG raises, everyone else folds
    const raiser = state.activePlayerId!;
    state = applyAction(state, raiser, { type: 'raise', amount: 60 });
    while (state.phase !== 'showdown' && state.activePlayerId) {
      const legal = getLegalActions(state, state.activePlayerId);
      expect(legal.canFold).toBe(true);
      state = applyAction(state, state.activePlayerId, { type: 'fold' });
    }

    expect(state.phase).toBe('showdown');
    expect(state.showdownResult!.endedByFold).toBe(true);

    const snapshotForBot0 = sanitizeStateForPlayer(state, 'bot-0');
    for (const p of snapshotForBot0.players) {
      if (p.id === 'bot-0') {
        expect(p.holeCards).not.toBeNull();
      } else {
        expect(p.holeCards).toBeNull();
      }
    }
  });
});
