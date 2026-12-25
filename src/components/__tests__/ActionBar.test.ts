import { describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { applyAction, createTable, startHand } from '../../engine';
import { sanitizeStateForPlayer } from '../../lib/sanitizeState';
import * as tableStore from '../../store/useTableStore';
import { ActionBar } from '../ActionBar';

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

describe('ActionBar solo mode controls', () => {
  it('never renders Show Cards or P2P emote buttons after a fold-out win, while keeping Rabbit Hunt and Next Hand', () => {
    const { winnerId, gameState } = makeFoldWinState();

    expect(gameState.phase).toBe('showdown');
    expect(gameState.showdownResult?.endedByFold).toBe(true);

    const initialStore = tableStore.useTableStore.getState();
    const storeSpy = vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
      select({
        ...initialStore,
        mode: 'solo',
        localPlayerId: winnerId,
        gameState,
      })
    );

    try {
      const html = renderToStaticMarkup(React.createElement(ActionBar));
      expect(html).not.toContain('Show');
      expect(html).not.toContain('Send quick emote');
      expect(html).toContain('Rabbit');
      expect(html).toContain('Next Hand');
    } finally {
      storeSpy.mockRestore();
    }
  });
});
