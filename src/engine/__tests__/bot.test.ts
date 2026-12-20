import { describe, expect, it } from 'vitest';
import {
  applyAction,
  chooseBotAction,
  chooseBotRunItTwiceVote,
  createTable,
  decideBotAction,
  getBotThinkingDelayMs,
  getCoachAdvice,
  getLegalActions,
  rebuyPlayer,
  startHand,
  submitRunItTwiceVote,
} from '../index';
import type { BotStyle, Card, Rng } from '../types';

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

  it('plays legal actions across short_deck 3-player and 6-player multi-hand simulations', () => {
    const rng = createSeededRng(777);
    let state = createTable({
      config: {
        variant: 'short_deck',
        maxPlayers: 3,
        smallBlind: 10,
        bigBlind: 20,
        startingStack: 1000,
        rebuyAmount: 1000,
      },
      players: [
        { id: 'tag', name: 'TAG', isBot: true, botStyle: 'tight-aggressive' },
        { id: 'tricky', name: 'Tricky', isBot: true, botStyle: 'loose-passive' },
        { id: 'bal', name: 'Balanced', isBot: true, botStyle: 'balanced' },
      ],
    });

    let totalRebuys = 0;
    for (let hand = 0; hand < 10; hand++) {
      for (const p of state.players) {
        if (p.stack === 0) {
          state = rebuyPlayer(state, p.id);
          totalRebuys += state.config.rebuyAmount;
        }
      }
      state = startHand(state, rng);
      let steps = 0;
      while (state.phase !== 'showdown') {
        steps++;
        expect(steps).toBeLessThan(150);
        const ritPrompt = state.runItTwicePrompt;
        if (ritPrompt && ritPrompt.resolvedRuns === undefined) {
          for (const id of ritPrompt.eligiblePlayerIds) {
            if (ritPrompt.votes[id] === undefined) {
              state = submitRunItTwiceVote(state, id, chooseBotRunItTwiceVote(rng));
            }
          }
          continue;
        }
        if (!state.activePlayerId) break;
        const actor = state.activePlayerId;
        const legal = getLegalActions(state, actor);
        const action = decideBotAction(state, actor, rng);
        expect(legal.allowedActions).toContain(action.type);
        state = applyAction(state, actor, action);
      }
      expect(state.phase).toBe('showdown');
      expect(state.players.reduce((sum, p) => sum + p.stack, 0)).toBe(3000 + totalRebuys);
    }
  });

  it('folds weak trash facing a large bet and value-bets or raises the nuts', () => {
    const c = (rank: Card['rank'], suit: Card['suit']): Card => ({ rank, suit });

    // Scenario A: Bot holds 7-2o on A-K-Q-J-8 board facing a full-pot bet -> must fold
    let trashState = createTable({
      config: { variant: 'standard', maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'hero', name: 'Hero', seatIndex: 0, stack: 1000 },
        { id: 'bot-1', name: 'Shark', seatIndex: 1, isBot: true, botStyle: 'balanced', stack: 1000 },
        { id: 'p2', name: 'P2', seatIndex: 2, stack: 1000 },
        { id: 'p3', name: 'P3', seatIndex: 3, stack: 1000 },
        { id: 'p4', name: 'P4', seatIndex: 4, stack: 1000 },
      ],
    });
    trashState = startHand(trashState, createSeededRng(11));
    trashState.players[1].holeCards = [c('7', 'clubs'), c('2', 'diamonds')];
    trashState.phase = 'river';
    trashState.communityCards = [
      c('A', 'spades'),
      c('K', 'hearts'),
      c('Q', 'diamonds'),
      c('J', 'clubs'),
      c('8', 'spades'),
    ];
    trashState.players[2].status = 'folded';
    trashState.players[3].status = 'folded';
    trashState.players[4].status = 'folded';
    trashState.players[0].currentBet = 200;
    trashState.players[0].totalCommitted = 300;
    trashState.players[0].stack = 700;
    trashState.players[0].hasActedThisRound = true;
    trashState.players[1].currentBet = 0;
    trashState.players[1].totalCommitted = 100;
    trashState.players[1].stack = 900;
    trashState.players[1].hasActedThisRound = false;
    trashState.currentHighestBet = 200;
    trashState.minRaiseIncrement = 200;
    trashState.lastFullBet = 200;
    trashState.pots = [{ id: 'main', amount: 400, eligiblePlayerIds: ['hero', 'bot-1'], isMain: true }];
    trashState.activePlayerId = 'bot-1';

    const trashDecision = decideBotAction(trashState, 'bot-1', createSeededRng(99));
    expect(trashDecision.type).toBe('fold');

    // Scenario B: Bot holds the Royal Flush on the river in short_deck facing a check -> must bet
    const nutsState = {
      ...trashState,
      config: { ...trashState.config, variant: 'short_deck' as const },
      communityCards: [
        c('A', 'spades'),
        c('K', 'spades'),
        c('Q', 'spades'),
        c('8', 'clubs'),
        c('9', 'diamonds'),
      ],
      players: trashState.players.map((p, idx) =>
        idx === 1
          ? { ...p, holeCards: [c('J', 'spades'), c('T', 'spades')] as [Card, Card] }
          : idx === 0
            ? { ...p, currentBet: 0, totalCommitted: 200, stack: 800 }
            : p
      ),
      currentHighestBet: 0,
      minRaiseIncrement: 20,
      lastFullBet: 0,
    };
    const nutsDecision = decideBotAction(nutsState, 'bot-1', createSeededRng(44));
    expect(['bet', 'all_in']).toContain(nutsDecision.type);
  });

  it('executes single decisions fast (< 50ms) without peeking at deck or opponent hole cards', () => {
    let state = createTable({
      config: { variant: 'standard', maxPlayers: 9, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      fillBots: true,
    });
    state = startHand(state, createSeededRng(33));
    // Advance to flop
    while (state.phase === 'preflop' && state.activePlayerId) {
      const legal = getLegalActions(state, state.activePlayerId);
      state = applyAction(
        state,
        state.activePlayerId,
        legal.canCheck ? { type: 'check' } : { type: 'call' }
      );
    }

    const actorId = state.activePlayerId!;
    const redactedState = {
      ...state,
      deck: [],
      players: state.players.map((p) => (p.id === actorId ? p : { ...p, holeCards: null })),
    };

    const startMs = performance.now();
    const d1 = decideBotAction(state, actorId, createSeededRng(505));
    const elapsedMs = performance.now() - startMs;
    const d2 = decideBotAction(redactedState, actorId, createSeededRng(505));

    expect(elapsedMs).toBeLessThan(50);
    expect(d1).toEqual(d2);
  });

  it('plays legal actions with chip conservation across multi-hand Squid Game simulations', () => {
    const rng = createSeededRng(424242);
    let state = createTable({
      config: {
        variant: 'standard',
        mode: 'cash',
        maxPlayers: 5,
        smallBlind: 10,
        bigBlind: 20,
        startingStack: 2000,
        rebuyAmount: 2000,
        squidGameEnabled: true,
      },
      players: [
        { id: 'b0', name: 'B0', isBot: true, botStyle: 'tight-aggressive' },
        { id: 'b1', name: 'B1', isBot: true, botStyle: 'loose-passive' },
        { id: 'b2', name: 'B2', isBot: true, botStyle: 'balanced' },
        { id: 'b3', name: 'B3', isBot: true, botStyle: 'tight-aggressive' },
        { id: 'b4', name: 'B4', isBot: true, botStyle: 'balanced' },
      ],
    });

    let totalRebuys = 0;
    for (let hand = 0; hand < 10; hand++) {
      for (const p of state.players) {
        if (p.stack === 0) {
          state = rebuyPlayer(state, p.id);
          totalRebuys += state.config.rebuyAmount;
        }
      }
      state = startHand(state, rng);
      let steps = 0;
      while (state.phase !== 'showdown' && state.activePlayerId) {
        steps++;
        expect(steps).toBeLessThan(200);
        const actorId = state.activePlayerId;
        const legal = getLegalActions(state, actorId);
        const t0 = performance.now();
        const action = decideBotAction(state, actorId, rng);
        expect(performance.now() - t0).toBeLessThan(25);
        expect(legal.allowedActions).toContain(action.type);
        state = applyAction(state, actorId, action);
      }
      expect(state.phase).toBe('showdown');
      expect(state.players.reduce((s, p) => s + p.stack, 0)).toBe(10000 + totalRebuys);
    }
  });

  it('increases calling/opening willingness when bot is a desperate zero-squid player (zeroSquidCount <= 2)', () => {
    const c = (rank: Card['rank'], suit: Card['suit']): Card => ({ rank, suit });
    // Marginal preflop hand on BTN facing an unopened pot in tight-aggressive style:
    // Q-4o has strength ~0.397, which folds normally (threshold 0.45) but opens (0.39) when desperate for a squid!
    let baseState = createTable({
      config: {
        variant: 'standard',
        mode: 'cash',
        maxPlayers: 5,
        smallBlind: 10,
        bigBlind: 20,
        startingStack: 1000,
        squidGameEnabled: false,
      },
      players: [
        { id: 'btn', name: 'BTN', seatIndex: 0, isBot: true, botStyle: 'tight-aggressive', stack: 1000 },
        { id: 'sb', name: 'SB', seatIndex: 1, isBot: true, botStyle: 'balanced', stack: 1000 },
        { id: 'bb', name: 'BB', seatIndex: 2, isBot: true, botStyle: 'balanced', stack: 1000 },
        { id: 'utg', name: 'UTG', seatIndex: 3, isBot: true, botStyle: 'balanced', stack: 1000 },
        { id: 'co', name: 'CO', seatIndex: 4, isBot: true, botStyle: 'balanced', stack: 1000 },
      ],
    });
    baseState = startHand(baseState, createSeededRng(10));
    baseState.players[0].holeCards = [c('Q', 'spades'), c('4', 'hearts')];
    baseState = applyAction(baseState, 'utg', { type: 'fold' });
    baseState = applyAction(baseState, 'co', { type: 'fold' });
    expect(baseState.activePlayerId).toBe('btn');

    const normalDecision = decideBotAction(baseState, 'btn', createSeededRng(7));
    expect(normalDecision.type).toBe('fold');

    // Enable Squid Game where 3 opponents already have squids (only btn & sb at 0 squids -> zeroSquidCount === 2)
    const squidDesperateState = {
      ...baseState,
      config: { ...baseState.config, squidGameEnabled: true },
      players: baseState.players.map((p) =>
        p.id === 'bb' || p.id === 'utg' || p.id === 'co'
          ? { ...p, squidCount: 1 }
          : { ...p, squidCount: 0 }
      ),
    };
    const squidDecision = decideBotAction(squidDesperateState, 'btn', createSeededRng(7));
    expect(squidDecision.type).toBe('raise');
  });

  it('getCoachAdvice returns legal, fast, variant-aware advice with valid equity and Chinese reasoning', () => {
    const variants = ['standard', 'short_deck'] as const;

    for (const variant of variants) {
      const rng = createSeededRng(variant === 'standard' ? 1234 : 5678);
      let state = createTable({
        config: {
          variant,
          mode: 'cash',
          maxPlayers: 5,
          smallBlind: 10,
          bigBlind: 20,
          startingStack: 1000,
        },
        players: [
          { id: 'hero', name: 'Hero', seatIndex: 0, isBot: false, stack: 1000 },
          { id: 'phil', name: 'Phil', seatIndex: 1, isBot: true, botStyle: 'balanced', stack: 1000 },
          { id: 'tom', name: 'Tom', seatIndex: 2, isBot: true, botStyle: 'loose-passive', stack: 1000 },
        ],
        fillBots: false,
      });

      for (let hand = 0; hand < 3; hand++) {
        state = startHand(state, rng);
        let steps = 0;
        while (state.phase !== 'showdown' && state.activePlayerId) {
          steps++;
          expect(steps).toBeLessThan(100);
          const actorId = state.activePlayerId;
          const legal = getLegalActions(state, actorId);

          if (actorId === 'hero') {
            const t0 = performance.now();
            const advice = getCoachAdvice(state, 'hero', rng);
            const elapsedMs = performance.now() - t0;

            expect(elapsedMs).toBeLessThan(15);
            expect(legal.allowedActions).toContain(advice.recommendedAction.type);
            expect(Number.isInteger(advice.equityPercent)).toBe(true);
            expect(advice.equityPercent).toBeGreaterThanOrEqual(0);
            expect(advice.equityPercent).toBeLessThanOrEqual(100);
            expect(advice.actionLabel.trim().length).toBeGreaterThan(0);
            expect(advice.handLabel.trim().length).toBeGreaterThan(0);
            expect(advice.reason.trim().length).toBeGreaterThan(0);
            expect(advice.actionLabel + advice.handLabel + advice.reason).not.toMatch(/[\u0024\u00A5]/);

            state = applyAction(state, 'hero', advice.recommendedAction);
          } else {
            const botAction = decideBotAction(state, actorId, rng);
            state = applyAction(state, actorId, botAction);
          }
        }
        expect(state.phase).toBe('showdown');
      }
    }
  });

  it('getCoachAdvice never peeks at opponents holeCards or state.deck (strict anti-peek)', () => {
    const rng = createSeededRng(909);
    let state = createTable({
      config: { variant: 'standard', maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
      players: [
        { id: 'hero', name: 'Hero', seatIndex: 0, isBot: false, stack: 1000 },
        { id: 'opp-1', name: 'Opp 1', seatIndex: 1, isBot: true, stack: 1000 },
        { id: 'opp-2', name: 'Opp 2', seatIndex: 2, isBot: true, stack: 1000 },
      ],
      fillBots: false,
    });
    state = startHand(state, rng);

    // Advance to flop if hero is not first or after preflop call
    while (state.phase === 'preflop' && state.activePlayerId) {
      const actor = state.activePlayerId;
      const legal = getLegalActions(state, actor);
      state = applyAction(state, actor, legal.canCheck ? { type: 'check' } : { type: 'call' });
    }

    const heroId = state.activePlayerId!;
    const guardedPlayers = state.players.map((p) => {
      if (p.id === heroId) return p;
      const guarded = { ...p };
      Object.defineProperty(guarded, 'holeCards', {
        enumerable: true,
        get() {
          throw new Error(`Anti-peek violation: accessed opponent ${p.id} holeCards`);
        },
      });
      return guarded;
    });

    const guardedState = { ...state, players: guardedPlayers };
    Object.defineProperty(guardedState, 'deck', {
      enumerable: true,
      get() {
        throw new Error('Anti-peek violation: accessed state.deck');
      },
    });

    const advice = getCoachAdvice(guardedState, heroId, createSeededRng(42));
    const legal = getLegalActions(state, heroId);
    expect(legal.allowedActions).toContain(advice.recommendedAction.type);
    expect(advice.equityPercent).toBeGreaterThanOrEqual(0);
    expect(advice.equityPercent).toBeLessThanOrEqual(100);
  });
});
