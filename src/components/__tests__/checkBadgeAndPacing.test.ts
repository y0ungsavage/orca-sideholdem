import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTable, startHand } from '../../engine/game';
import { DEFAULT_LOCALE, setLocale } from '../../i18n';
import { sanitizeStateForPlayer } from '../../lib/sanitizeState';
import * as tableStore from '../../store/useTableStore';
import {
  BOT_ACTION_DELAY_MS,
  BOT_FOLD_DELAY_MS,
  getTieredBotActionDelayMs,
} from '../../store/useTableStore';
import { PlayerList, didPlayerCheckThisStreet } from '../PlayerList';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  useLayoutEffect: () => {},
}));

beforeEach(() => {
  setLocale(DEFAULT_LOCALE, { persist: false });
});

afterEach(() => {
  vi.restoreAllMocks();
  setLocale(DEFAULT_LOCALE, { persist: false });
});

describe('AI Check badge & Tiered AI Action Pacing (v1.1.1)', () => {
  it('renders Check / 过牌 badge under AI player name when they check and clears on street or hand transition', () => {
    const table = createTable({
      config: {
        variant: 'standard',
        mode: 'cash',
        maxPlayers: 5,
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
    const started = startHand(table);
    const bot = started.players.find((p) => p.isBot)!;
    started.phase = 'flop';
    started.communityCards = [
      { rank: 'A', suit: 'spades' },
      { rank: '7', suit: 'hearts' },
      { rank: '2', suit: 'clubs' },
    ];
    started.handActions = [
      {
        playerId: bot.id,
        street: 'flop',
        type: 'check',
        amount: 0,
        potBefore: 60,
        wasOverbet: false,
        wasShove: false,
      },
    ];
    started.lastAction = {
      playerId: bot.id,
      street: 'flop',
      type: 'check',
      amount: 0,
    };

    const sanitized = sanitizeStateForPlayer(started, 'hero');
    expect(didPlayerCheckThisStreet(sanitized, bot)).toBe(true);

    const mockStoreState = {
      mode: 'solo',
      localPlayerId: 'hero',
      gameState: sanitized,
      dealSeq: 1,
      activeQuip: null,
    } as unknown as tableStore.TableStoreState;

    vi.spyOn(tableStore, 'useTableStore').mockImplementation(((
      selector?: (s: tableStore.TableStoreState) => unknown
    ) => (selector ? selector(mockStoreState) : mockStoreState)) as typeof tableStore.useTableStore);

    const enHtml = renderToStaticMarkup(React.createElement(PlayerList));
    expect(enHtml).toContain('data-testid="seat-check-badge"');
    expect(enHtml).toContain(`data-player-id="${bot.id}"`);
    expect(enHtml).toContain('Check');

    setLocale('zh-CN', { persist: false });
    const zhHtml = renderToStaticMarkup(React.createElement(PlayerList));
    expect(zhHtml).toContain('data-testid="seat-check-badge"');
    expect(zhHtml).toContain('过牌');

    // Clears automatically when street advances to turn
    const turnState = { ...sanitized, phase: 'turn' as const };
    expect(didPlayerCheckThisStreet(turnState, bot)).toBe(false);

    // Clears automatically if the player later calls on the same street
    const afterCallState = {
      ...sanitized,
      handActions: [
        ...(sanitized.handActions ?? []),
        {
          playerId: bot.id,
          street: 'flop' as const,
          type: 'call' as const,
          amount: 40,
          potBefore: 100,
          wasOverbet: false,
          wasShove: false,
        },
      ],
    };
    expect(didPlayerCheckThisStreet(afterCallState, bot)).toBe(false);
  });

  it('enforces Scheme B tiered AI action pacing bounds (fold ~1.2s vs non-fold 1.85-2.0s)', () => {
    const foldMin = getTieredBotActionDelayMs('fold', () => 0);
    const foldMid = getTieredBotActionDelayMs('fold', () => 0.5);
    const foldMax = getTieredBotActionDelayMs('fold', () => 1);
    expect(foldMin).toBe(BOT_FOLD_DELAY_MS[0]);
    expect(foldMid).toBe(1200);
    expect(foldMax).toBe(BOT_FOLD_DELAY_MS[1]);
    expect(foldMin).toBeGreaterThanOrEqual(1150);
    expect(foldMax).toBeLessThanOrEqual(1250);

    for (const actionType of ['check', 'call', 'bet', 'raise', 'all_in'] as const) {
      const min = getTieredBotActionDelayMs(actionType, () => 0);
      const max = getTieredBotActionDelayMs(actionType, () => 1);
      expect(min).toBe(BOT_ACTION_DELAY_MS[0]);
      expect(max).toBe(BOT_ACTION_DELAY_MS[1]);
      expect(min).toBeGreaterThanOrEqual(1800);
      expect(max).toBeLessThanOrEqual(2000);
    }
  });
});
