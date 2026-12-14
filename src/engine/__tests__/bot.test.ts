import { describe, expect, it } from 'vitest';
import {
  applyAction,
  chooseBotAction,
  createTable,
  getBotThinkingDelayMs,
  getLegalActions,
  rebuyPlayer,
  startHand,
} from '../index';
import type { BotStyle, Rng } from '../types';

function createSeededRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('Bot AI Engine', () => {
  it('returns thinking delays strictly within 600-1400ms across all styles', () => {
    const rng = createSeededRng(101);
    const styles: BotStyle[] = ['tight-aggressive', 'loose-passive', 'balanced'];
    for (const style of styles) {
      for (let i = 0; i < 30; i++) {
        const delay = getBotThinkingDelayMs(style, rng);
        expect(delay).toBeGreaterThanOrEqual(600);
        expect(delay).toBeLessThanOrEqual(1400);
      }
    }
  });

  it('produces valid legal actions for all 3 bot styles across multi-hand simulations', () => {
    const rng = createSeededRng(2026);
    let state = createTable({
      config: { maxPlayers: 6, smallBlind: 10, bigBlind: 20, startingStack: 1000, rebuyAmount: 1000 },
      players: [
        { id: 'tag-1', name: 'TAG 1', isBot: true, botStyle: 'tight-aggressive' },
        { id: 'lp-1', name: 'LP 1', isBot: true, botStyle: 'loose-passive' },
        { id: 'bal-1', name: 'BAL 1', isBot: true, botStyle: 'balanced' },
        { id: 'tag-2', name: 'TAG 2', isBot: true, botStyle: 'tight-aggressive' },
        { id: 'lp-2', name: 'LP 2', isBot: true, botStyle: 'loose-passive' },
        { id: 'bal-2', name: 'BAL 2', isBot: true, botStyle: 'balanced' },
      ],
    });

    let totalRebuys = 0;

    for (let hand = 0; hand < 12; hand++) {
      for (const p of state.players) {
        if (p.stack === 0) {
          state = rebuyPlayer(state, p.id);
          totalRebuys += state.config.rebuyAmount;
        }
      }

      state = startHand(state, rng);
      let safetySteps = 0;

      while (state.phase !== 'showdown' && state.activePlayerId) {
        safetySteps++;
        expect(safetySteps).toBeLessThan(200);

        const actorId = state.activePlayerId;
        const legal = getLegalActions(state, actorId);
        const action = chooseBotAction(state, actorId, rng);

        expect(legal.allowedActions).toContain(action.type);
        expect(() => {
          state = applyAction(state, actorId, action);
        }).not.toThrow();
      }

      expect(state.phase).toBe('showdown');
      const totalChips = state.players.reduce((sum, p) => sum + p.stack, 0);
      expect(totalChips).toBe(6000 + totalRebuys);
    }
  });

  it('never folds when check is available', () => {
    const rng = createSeededRng(88);
    let state = createTable({
      config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'b0', name: 'B0', isBot: true, botStyle: 'tight-aggressive' },
        { id: 'b1', name: 'B1', isBot: true, botStyle: 'loose-passive' },
        { id: 'b2', name: 'B2', isBot: true, botStyle: 'balanced' },
        { id: 'b3', name: 'B3', isBot: true, botStyle: 'tight-aggressive' },
        { id: 'b4', name: 'B4', isBot: true, botStyle: 'balanced' },
      ],
    });
    state = startHand(state, rng);

    // Everyone calls preflop up to BB
    while (state.phase === 'preflop' && state.activePlayerId && state.activePlayerId !== 'b2') {
      const legal = getLegalActions(state, state.activePlayerId);
      state = applyAction(
        state,
        state.activePlayerId,
        legal.canCheck ? { type: 'check' } : { type: 'call' }
      );
    }

    if (state.phase === 'preflop' && state.activePlayerId === 'b2') {
      const legal = getLegalActions(state, 'b2');
      expect(legal.canCheck).toBe(true);
      const decision = chooseBotAction(state, 'b2', rng);
      expect(decision.type).not.toBe('fold');
    }
  });
});
