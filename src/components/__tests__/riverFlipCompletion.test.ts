import { describe, expect, it, vi } from 'vitest';
import { createTable, startHand } from '../../engine/game';
import type { Card, SanitizedGameState } from '../../engine/types';
import { createChoreographyController, RIT_BOARD2_POP_BEAT_MS } from '../useTableChoreography';

const flop: Card[] = [
  { rank: 'A', suit: 'hearts' },
  { rank: '8', suit: 'clubs' },
  { rank: '2', suit: 'diamonds' },
];
const before = startHand(createTable({
  players: [{ id: 'hero', name: 'Hero', seatIndex: 0 }, { id: 'alice', name: 'Alice', seatIndex: 1 }],
  fillBots: false,
}), () => 0.42);
const showdown: SanitizedGameState = {
  ...before,
  phase: 'showdown',
  activePlayerId: null,
  communityCards: [...flop, { rank: 'Q', suit: 'diamonds' }, { rank: '3', suit: 'clubs' }],
  secondBoard: [...flop, { rank: '7', suit: 'clubs' }, { rank: '4', suit: 'hearts' }],
};

describe('rendered river flip completion', () => { // CHANGED
  it('holds each RIT reveal past its wall-clock deadline and keeps the post-Board 2 beat', () => {
    vi.useFakeTimers();
    const controller = createChoreographyController(() => {}, () => false, true);
    try {
      controller.update(before, 'guest', 1);
      controller.update(showdown, 'guest', 1);
      vi.runAllTimers();
      expect(controller.getState()).toMatchObject({
        board1WinnerRevealed: false,
        board2WinnerRevealed: false,
        settlementRevealed: false,
      });
      controller.update(showdown, 'guest', 1);
      controller.completeRiverFlip('primary', before.handNumber, 0);
      expect(controller.getState().board1WinnerRevealed).toBe(false);
      controller.completeRiverFlip('primary', before.handNumber, 1);
      expect(controller.getState().board1WinnerRevealed).toBe(true);
      expect(controller.getState().board2WinnerRevealed).toBe(false);

      controller.completeRiverFlip('second', before.handNumber, 1);
      expect(controller.getState().board2WinnerRevealed).toBe(true);
      vi.advanceTimersByTime(RIT_BOARD2_POP_BEAT_MS - 1);
      controller.update(showdown, 'guest', 1);
      expect(controller.getState().settlementRevealed).toBe(false);
      vi.advanceTimersByTime(1);
      expect(controller.getState().settlementRevealed).toBe(true);
    } finally {
      controller.dispose();
      vi.useRealTimers();
    }
  });

  it('holds single-board settlement when the river was already scheduled on a prior snapshot', () => {
    vi.useFakeTimers();
    const controller = createChoreographyController(() => {}, () => false, true);
    try {
      controller.update(before, 'solo', 1);
      controller.update({ ...showdown, phase: 'river', secondBoard: null }, 'solo', 1);
      vi.runAllTimers();
      controller.update({ ...showdown, secondBoard: null }, 'solo', 1);
      expect(controller.getState().settlementRevealed).toBe(false);
      controller.completeRiverFlip('primary', before.handNumber, 1);
      expect(controller.getState().settlementRevealed).toBe(true);
    } finally {
      controller.dispose();
      vi.useRealTimers();
    }
  });
});
