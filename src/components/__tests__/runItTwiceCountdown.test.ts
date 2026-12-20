// CHANGED: Render the actual guest prompt with and without a conservative time bound.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { applyAction, createTable, startHand } from '../../engine';
import { sanitizeStateForPlayer } from '../../network';
import { useTableStore } from '../../store/useTableStore';
import { PlayerList } from '../PlayerList';

vi.mock('../../store/useTableStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useTableStore')>();
  return {
    ...actual,
    useTableStore: Object.assign(
      (selector: (state: ReturnType<typeof actual.useTableStore.getState>) => unknown) =>
        selector(actual.useTableStore.getState()),
      actual.useTableStore,
    ),
  };
});

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof React>(),
  useLayoutEffect: () => {},
}));

it('shows pending confirmation without a safe whole second and keeps both RIT choices', () => {
  const initial = startHand(createTable({
    players: [{ id: 'p0', name: 'Host', seatIndex: 0 }, { id: 'p1', name: 'Guest', seatIndex: 1 }],
  }));
  const shoved = applyAction(initial, initial.activePlayerId!, { type: 'all_in' });
  const pending = applyAction(shoved, shoved.activePlayerId!, { type: 'call' });
  const state = sanitizeStateForPlayer(pending, 'p1');
  const original = useTableStore.getState();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000);
  try {
    useTableStore.setState({ mode: 'guest', localPlayerId: 'p1', gameState: state });
    for (const runItTwiceDeadlineAt of [null, 1_999, 1_000]) {
      useTableStore.setState({ runItTwiceDeadlineAt });
      const html = renderToStaticMarkup(React.createElement(PlayerList));
      expect(html).toContain('role="status">等待房主确认');
      expect(html).not.toContain('预计剩余');
      expect(html).toMatch(/>发 1 次<.*>发 2 次</);
    }

    useTableStore.setState({ runItTwiceDeadlineAt: 2_999 });
    const html = renderToStaticMarkup(React.createElement(PlayerList));
    expect(html).toContain('预计剩余 1s');
    expect(html).not.toContain('等待房主确认');
  } finally {
    clock.mockRestore();
    useTableStore.setState(original);
  }
});
