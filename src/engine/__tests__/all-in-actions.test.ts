import { describe, expect, it } from 'vitest';
import { applyAction, createTable, getLegalActions, startHand } from '../index';
import type { GameState, Rng } from '../index';

function createSeededRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function startTable(stacks: [number, number, number, number, number], seed: number): GameState {
  return startHand(
    createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: stacks.map((stack, seatIndex) => ({
        id: `p${seatIndex}`,
        name: `P${seatIndex}`,
        seatIndex,
        stack,
      })),
    }),
    createSeededRng(seed)
  );
}

function faceSingleAllIn(stacks: [number, number, number, number, number], seed: number): GameState {
  // Seat 0=D, 1=SB(10), 2=BB(20), 3=UTG, 4=CO. Fold to CO's shove, then fold to BB.
  let state = startTable(stacks, seed);
  state = applyAction(state, 'p3', { type: 'fold' });
  state = applyAction(state, 'p4', { type: 'all_in' });
  state = applyAction(state, 'p0', { type: 'fold' });
  state = applyAction(state, 'p1', { type: 'fold' });
  expect(state.activePlayerId).toBe('p2');
  return state;
}

describe('all-in legal actions', () => {
  it('blocks advertised raises and overcall shoves when all remaining opponents are all-in', () => {
    const state = faceSingleAllIn([1000, 1000, 1000, 1000, 100], 101);
    expect(state.currentHighestBet).toBe(100);

    const legal = getLegalActions(state, 'p2');
    expect(legal).toMatchObject({
      canFold: true,
      canCheck: false,
      canCall: true,
      callAmount: 80,
      canBet: false,
      minBet: 0,
      maxBet: 0,
      canRaise: false,
      minRaiseTo: 0,
      maxRaiseTo: 0,
      canAllIn: false,
      allInAmount: 0,
      allowedActions: ['fold', 'call'],
    });

    expect(() => applyAction(state, 'p2', { type: 'raise', amount: 180 })).toThrow(
      /Illegal action "raise"/
    );
    expect(() => applyAction(state, 'p2', { type: 'all_in' })).toThrow(
      /Illegal action "all_in"/
    );

    const called = applyAction(state, 'p2', { type: 'call' });
    expect(called.phase).toBe('showdown');
    expect(called.lastAction).toEqual({
      playerId: 'p2',
      type: 'call',
      amount: 80,
      street: 'preflop',
    });
  });

  it('blocks raises and overcall shoves on a postflop all-in', () => {
    let state = startTable([1000, 1000, 1000, 1000, 300], 102);
    for (const id of ['p3', 'p4', 'p0', 'p1']) {
      state = applyAction(state, id, { type: 'call' });
    }
    state = applyAction(state, 'p2', { type: 'check' });
    expect(state.phase).toBe('flop');
    expect(state.activePlayerId).toBe('p1');

    state = applyAction(state, 'p1', { type: 'fold' });
    state = applyAction(state, 'p2', { type: 'fold' });
    state = applyAction(state, 'p3', { type: 'fold' });
    state = applyAction(state, 'p4', { type: 'all_in' });
    expect(state.activePlayerId).toBe('p0');
    expect(state.currentHighestBet).toBe(280);

    const legal = getLegalActions(state, 'p0');
    expect(legal).toMatchObject({
      canFold: true,
      canCall: true,
      callAmount: 280,
      canRaise: false,
      minRaiseTo: 0,
      maxRaiseTo: 0,
      canAllIn: false,
      allInAmount: 0,
      allowedActions: ['fold', 'call'],
    });
    expect(() => applyAction(state, 'p0', { type: 'raise', amount: 560 })).toThrow(
      /Illegal action "raise"/
    );
    expect(() => applyAction(state, 'p0', { type: 'all_in' })).toThrow(
      /Illegal action "all_in"/
    );

    const called = applyAction(state, 'p0', { type: 'call' });
    expect(called.phase).toBe('showdown');
  });

  it('preserves an exact all-in call without allowing a raise or overcall shove', () => {
    const state = faceSingleAllIn([1000, 1000, 100, 1000, 100], 103);
    const hero = state.players.find((p) => p.id === 'p2')!;
    expect(hero.stack).toBe(80);
    expect(state.currentHighestBet - hero.currentBet).toBe(80);

    const legal = getLegalActions(state, 'p2');
    expect(legal).toMatchObject({
      canFold: true,
      canCall: true,
      callAmount: 80,
      canRaise: false,
      minRaiseTo: 0,
      maxRaiseTo: 0,
      canAllIn: true,
      allInAmount: 100,
      allowedActions: ['fold', 'call', 'all_in'],
    });
    expect(() => applyAction(state, 'p2', { type: 'raise', amount: 180 })).toThrow(
      /Illegal action "raise"/
    );

    const shoved = applyAction(state, 'p2', { type: 'all_in' });
    expect(shoved.phase).toBe('showdown');
    expect(shoved.lastAction).toEqual({
      playerId: 'p2',
      type: 'all_in',
      amount: 100,
      street: 'preflop',
    });

    const called = applyAction(state, 'p2', { type: 'call' });
    expect(called.phase).toBe('showdown');
    expect(called.lastAction).toEqual({
      playerId: 'p2',
      type: 'call',
      amount: 80,
      street: 'preflop',
    });
  });

  it('preserves a short all-in call without allowing a raise or overcall shove', () => {
    const state = faceSingleAllIn([1000, 1000, 70, 1000, 100], 104);
    const hero = state.players.find((p) => p.id === 'p2')!;
    expect(hero.stack).toBe(50);
    expect(state.currentHighestBet - hero.currentBet).toBe(80);

    const legal = getLegalActions(state, 'p2');
    expect(legal).toMatchObject({
      canFold: true,
      canCall: true,
      callAmount: 50,
      canRaise: false,
      minRaiseTo: 0,
      maxRaiseTo: 0,
      canAllIn: true,
      allInAmount: 70,
      allowedActions: ['fold', 'call', 'all_in'],
    });
    expect(() => applyAction(state, 'p2', { type: 'raise', amount: 180 })).toThrow(
      /Illegal action "raise"/
    );

    const shoved = applyAction(state, 'p2', { type: 'all_in' });
    expect(shoved.phase).toBe('showdown');
    expect(shoved.lastAction).toEqual({
      playerId: 'p2',
      type: 'all_in',
      amount: 70,
      street: 'preflop',
    });

    const called = applyAction(state, 'p2', { type: 'call' });
    expect(called.phase).toBe('showdown');
    expect(called.lastAction).toEqual({
      playerId: 'p2',
      type: 'call',
      amount: 50,
      street: 'preflop',
    });
  });

  it('keeps multiway raises legal while another opponent can still act', () => {
    let state = startTable([1000, 1000, 1000, 100, 0], 105);
    expect(state.activePlayerId).toBe('p3');
    state = applyAction(state, 'p3', { type: 'all_in' });
    expect(state.activePlayerId).toBe('p0');

    const legal = getLegalActions(state, 'p0');
    expect(legal).toMatchObject({
      canFold: true,
      canCall: true,
      callAmount: 100,
      canRaise: true,
      minRaiseTo: 180,
      maxRaiseTo: 1000,
      canAllIn: true,
      allInAmount: 1000,
      allowedActions: ['fold', 'call', 'raise', 'all_in'],
    });

    const raised = applyAction(state, 'p0', { type: 'raise', amount: 180 });
    expect(raised.currentHighestBet).toBe(180);
    expect(raised.activePlayerId).toBe('p1');

    const shoved = applyAction(state, 'p0', { type: 'all_in' });
    expect(shoved.activePlayerId).toBe('p1');
    expect(shoved.players.find((p) => p.id === 'p0')).toMatchObject({
      stack: 0,
      status: 'all_in',
    });
  });

  it('keeps preflop bring-in and raise rights while an active opponent remains', () => {
    let state = startTable([100, 100, 5, 0, 0], 106);
    expect(state.activePlayerId).toBe('p0');
    expect(state.currentHighestBet).toBe(20);

    const legal = getLegalActions(state, 'p0');
    expect(legal).toMatchObject({
      canFold: true,
      canCall: true,
      callAmount: 20,
      canRaise: true,
      minRaiseTo: 40,
      maxRaiseTo: 100,
      canAllIn: true,
      allInAmount: 100,
      allowedActions: ['fold', 'call', 'raise', 'all_in'],
    });

    const raised = applyAction(state, 'p0', { type: 'raise', amount: 40 });
    expect(raised.currentHighestBet).toBe(40);
    expect(raised.activePlayerId).toBe('p1');
  });
});
