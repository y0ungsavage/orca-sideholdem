import { describe, expect, it } from 'vitest';
import { createTable, startHand } from '../../engine/game';
import type { GameState } from '../../engine/types';
import {
  MAX_QUIPS_PER_HAND,
  evaluateActionQuip,
  evaluateShowdownQuip,
} from '../aiQuips';
import { useTableStore } from '../../store/useTableStore';

function buildBaseGame(): GameState {
  const table = createTable({
    config: {
      variant: 'standard',
      mode: 'cash',
      maxPlayers: 6,
      smallBlind: 10,
      bigBlind: 20,
      baseSmallBlind: 10,
      baseBigBlind: 20,
      startingStack: 2000,
      rebuyAmount: 2000,
      blindIntervalHands: 0,
      squidGameEnabled: false,
      runItTwiceEnabled: false,
      aiDifficulty: 'shark',
    },
    players: [{ id: 'hero', name: 'Hero', seatIndex: 0, isBot: false }],
    fillBots: true,
  });
  return startHand(table);
}

describe('aiQuips', () => {
  it('triggers anti-exploit quip when calling a shove-spamming human in EN and ZH', () => {
    const state = buildBaseGame();
    const bot = state.players.find((p) => p.isBot)!;
    state.lastAggressorId = 'hero';
    state.currentHighestBet = 400;
    bot.currentBet = 20;
    state.playerHistory = {
      hero: [
        {
          handNumber: 1,
          vpip: true,
          pfr: true,
          preflopShove: true,
          postflopShove: false,
          overbet: true,
          aggressionActions: 1,
          passiveActions: 0,
        },
        {
          handNumber: 2,
          vpip: true,
          pfr: true,
          preflopShove: true,
          postflopShove: false,
          overbet: true,
          aggressionActions: 1,
          passiveActions: 0,
        },
      ],
    };

    const enQuip = evaluateActionQuip({
      stateBefore: state,
      botId: bot.id,
      action: { type: 'call' },
      quipsThisHand: 0,
      enabled: true,
      locale: 'en',
      rng: () => 0.1,
    });
    expect(enQuip).not.toBeNull();
    expect(enQuip?.reason).toBe('anti_exploit');
    expect(enQuip?.text).toBe('Again? Call.');

    const zhQuip = evaluateActionQuip({
      stateBefore: state,
      botId: bot.id,
      action: { type: 'call' },
      quipsThisHand: 0,
      enabled: true,
      locale: 'zh-CN',
      rng: () => 0.1,
    });
    expect(zhQuip?.text).toBe('又来？接了。');
  });

  it('triggers trap/value quip on strong postflop hand and forced-fold reaction on huge bet', () => {
    const state = buildBaseGame();
    const bot = state.players.find((p) => p.isBot)!;
    state.phase = 'flop';
    state.communityCards = [
      { rank: 'A', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: '7', suit: 'clubs' },
    ];
    bot.holeCards = [
      { rank: 'A', suit: 'diamonds' },
      { rank: 'K', suit: 'spades' },
    ];

    const trapQuip = evaluateActionQuip({
      stateBefore: state,
      botId: bot.id,
      action: { type: 'raise', amount: 160 },
      quipsThisHand: 0,
      enabled: true,
      locale: 'en',
      rng: () => 0.1,
    });
    expect(trapQuip?.reason).toBe('trap_value');

    state.pots = [{ id: 'main', amount: 200, eligiblePlayerIds: ['hero', bot.id], isMain: true }];
    state.currentHighestBet = 300;
    bot.currentBet = 0;

    const foldQuip = evaluateActionQuip({
      stateBefore: state,
      botId: bot.id,
      action: { type: 'fold' },
      quipsThisHand: 0,
      enabled: true,
      locale: 'en',
      rng: () => 0.1,
    });
    expect(foldQuip?.reason).toBe('forced_fold');
  });

  it('enforces per-hand cap and Settings toggle (aiQuipsEnabled)', () => {
    const state = buildBaseGame();
    const bot = state.players.find((p) => p.isBot)!;
    state.phase = 'showdown';
    state.showdownResult = {
      endedByFold: false,
      handResults: [],
      potPayouts: [],
      totalPayouts: { [bot.id]: 400 },
    };

    // Allowed when enabled and under cap
    const ok = evaluateShowdownQuip({
      stateAfter: state,
      quipsThisHand: 0,
      enabled: true,
      locale: 'en',
      rng: () => 0.1,
    });
    expect(ok?.reason).toBe('big_pot_win');

    // Blocked when at per-hand cap
    const capped = evaluateShowdownQuip({
      stateAfter: state,
      quipsThisHand: MAX_QUIPS_PER_HAND,
      enabled: true,
      locale: 'en',
      rng: () => 0.1,
    });
    expect(capped).toBeNull();

    // Blocked when disabled in Settings
    const disabled = evaluateShowdownQuip({
      stateAfter: state,
      quipsThisHand: 0,
      enabled: false,
      locale: 'en',
      rng: () => 0.1,
    });
    expect(disabled).toBeNull();

    // Store setting defaults to true and updates cleanly
    expect(useTableStore.getState().settings.aiQuipsEnabled).toBe(true);
    useTableStore.getState().updateSettings({ aiQuipsEnabled: false });
    expect(useTableStore.getState().settings.aiQuipsEnabled).toBe(false);
    useTableStore.getState().updateSettings({ aiQuipsEnabled: true });
  });
});
