import { describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { applyAction, createTable, startHand } from '../../engine';
import { sanitizeStateForPlayer } from '../../network';
import * as tableStore from '../../store/useTableStore';
import { ActionBar, canShowCardsForPlayer } from '../ActionBar';

function makeFoldWinState() {
  let state = createTable({
    players: [{ id: 'local-player', name: 'Hero' }],
    config: { maxPlayers: 5, smallBlind: 10, bigBlind: 20, startingStack: 1000 },
    fillBots: true,
  });
  state = startHand(state);

  const winnerId = state.activePlayerId!;
  state = applyAction(state, winnerId, { type: 'raise', amount: 60 });
  while (state.phase !== 'showdown' && state.activePlayerId) {
    state = applyAction(state, state.activePlayerId, { type: 'fold' });
  }

  return {
    winnerId,
    gameState: sanitizeStateForPlayer(state, winnerId),
  };
}

describe('ActionBar Show Cards visibility', () => {
  it('hides Show Cards button in solo mode after a fold-out win while keeping it in P2P host and guest modes', () => {
    const { winnerId, gameState } = makeFoldWinState();

    expect(gameState.phase).toBe('showdown');
    expect(gameState.showdownResult?.endedByFold).toBe(true);

    expect(
      canShowCardsForPlayer({
        mode: 'solo',
        gameState,
        localPlayerId: winnerId,
        hostOffline: false,
      })
    ).toBe(false);

    expect(
      canShowCardsForPlayer({
        mode: 'host',
        gameState,
        localPlayerId: winnerId,
        hostOffline: false,
      })
    ).toBe(true);

    expect(
      canShowCardsForPlayer({
        mode: 'guest',
        gameState,
        localPlayerId: winnerId,
        hostOffline: false,
      })
    ).toBe(true);

    const initialStore = tableStore.useTableStore.getState();

    for (const [mode, shouldRender] of [
      ['solo', false],
      ['host', true],
      ['guest', true],
    ] as const) {
      const storeSpy = vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
        select({
          ...initialStore,
          mode,
          localPlayerId: winnerId,
          hostOffline: false,
          gameState,
        })
      );

      try {
        const html = renderToStaticMarkup(React.createElement(ActionBar));
        if (shouldRender) {
          expect(html).toContain('亮牌');
        } else {
          expect(html).not.toContain('亮牌');
        }
      } finally {
        storeSpy.mockRestore();
      }
    }
  });
});
