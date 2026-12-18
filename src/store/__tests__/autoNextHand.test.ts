import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createChoreographyController } from '../../components/useTableChoreography'; // CHANGED
import { chooseBotAction } from '../../engine'; // CHANGED
import type { TrysteroRoomFactory } from '../../network';
import {
  SOLO_AUTO_DEAL_FOLD_MS,
  SOLO_AUTO_DEAL_SHOWDOWN_MS,
  shouldAutoDealNextHand,
  useTableStore,
} from '../useTableStore';

vi.mock('../../engine', async (importOriginal) => { // CHANGED
  const engine = await importOriginal<typeof import('../../engine')>();
  return { ...engine, chooseBotAction: vi.fn(engine.chooseBotAction) };
});

function playToShowdownByFolding(botDelayMs = 10) {
  for (let step = 0; step < 60; step++) {
    const state = useTableStore.getState().gameState!;
    if (state.phase === 'showdown') return state;
    if (state.activePlayerId === 'local-host') {
      useTableStore.getState().performAction({ type: 'fold' });
    }
    vi.advanceTimersByTime(botDelayMs + 5);
  }
  return useTableStore.getState().gameState!;
}

describe('Single-player auto-next-hand & AI animation sync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useTableStore.getState().leaveTable();
    useTableStore.setState({
      localPlayerId: 'local-host',
      settings: {
        nickname: '测试玩家',
        variant: 'standard',
        mode: 'cash',
        maxPlayers: 5,
        presetId: '10-20',
        stackDepthBB: 250,
        squidGameEnabled: false,
        fillBotsInHost: true,
        runItTwiceEnabled: false,
        soundEnabled: true,
      },
    });
  });

  afterEach(() => {
    useTableStore.getState().leaveTable();
    vi.mocked(chooseBotAction).mockReset(); // CHANGED
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('auto-deals next hand after fold-out or showdown pause in solo mode and supports manual skip', () => {
    useTableStore.getState().startSoloGame({ botDelayMs: 10 });
    const settled = playToShowdownByFolding(10);
    expect(settled.phase).toBe('showdown');
    expect(settled.handNumber).toBe(1);

    const expectedDelay = settled.showdownResult?.endedByFold
      ? SOLO_AUTO_DEAL_FOLD_MS
      : SOLO_AUTO_DEAL_SHOWDOWN_MS;

    const deadline = useTableStore.getState().autoNextHandDeadlineAt!;
    expect(deadline - Date.now()).toBeGreaterThanOrEqual(expectedDelay - 15); // CHANGED

    // Still in showdown before countdown finishes
    vi.advanceTimersByTime(deadline - Date.now() - 100); // CHANGED
    expect(useTableStore.getState().gameState?.handNumber).toBe(1);

    // Advances to hand 2 once countdown completes
    vi.advanceTimersByTime(150);
    expect(useTableStore.getState().gameState?.handNumber).toBe(2);
    expect(useTableStore.getState().gameState?.phase).toBe('preflop');
    expect(useTableStore.getState().autoNextHandDeadlineAt).toBeNull();

    // Play hand 2 to showdown, then test manual skip (no double-deal!)
    const settled2 = playToShowdownByFolding(10);
    expect(settled2.phase).toBe('showdown');
    expect(useTableStore.getState().autoNextHandDeadlineAt).not.toBeNull();

    useTableStore.getState().startNextHand();
    expect(useTableStore.getState().gameState?.handNumber).toBe(3);
    expect(useTableStore.getState().autoNextHandDeadlineAt).toBeNull();

    // Advancing past old countdown must NOT double-deal to hand 4
    vi.advanceTimersByTime(SOLO_AUTO_DEAL_SHOWDOWN_MS + 500);
    expect(useTableStore.getState().gameState?.handNumber).toBe(3);
  });

  it('cleans up auto-next-hand timer on leaveTable', () => {
    useTableStore.getState().startSoloGame({ botDelayMs: 10 });
    const settled = playToShowdownByFolding(10);
    expect(settled.phase).toBe('showdown');
    expect(useTableStore.getState().autoNextHandDeadlineAt).not.toBeNull();

    useTableStore.getState().leaveTable();
    expect(useTableStore.getState().mode).toBe('lobby');
    expect(useTableStore.getState().autoNextHandDeadlineAt).toBeNull();

    vi.advanceTimersByTime(SOLO_AUTO_DEAL_SHOWDOWN_MS + 500);
    expect(useTableStore.getState().gameState).toBeNull();
  });

  it('excludes P2P host mode from auto-next-hand', () => {
    const noopFactory: TrysteroRoomFactory = () => ({
      makeAction: () => [vi.fn(), vi.fn()],
      onPeerJoin: vi.fn(),
      onPeerLeave: vi.fn(),
      leave: vi.fn(),
    });
    useTableStore.getState().createHostRoom({ roomFactory: noopFactory, botDelayMs: 10 });
    useTableStore.getState().startNextHand();
    const hostSettled = playToShowdownByFolding(10);
    expect(hostSettled.phase).toBe('showdown');
    expect(useTableStore.getState().autoNextHandDeadlineAt).toBeNull();

    vi.advanceTimersByTime(SOLO_AUTO_DEAL_SHOWDOWN_MS + 500);
    expect(useTableStore.getState().gameState?.handNumber).toBe(1);
  });

  it('pauses when the human stack is zero even with two funded opponents', () => { // CHANGED
    expect(
      shouldAutoDealNextHand(
        'solo',
        {
          phase: 'showdown',
          tournamentWinnerId: null,
          players: [
            { id: 'local-host', status: 'active', stack: 0 } as never, // CHANGED
            { id: 'bot-1', status: 'active', stack: 10000 } as never,
            { id: 'bot-2', status: 'active', stack: 5000 } as never,
          ],
        },
        'local-host'
      )
    ).toBe(false);
  });

  it('pauses when only one player is eligible and no tournament winner is set', () => { // CHANGED
    expect(
      shouldAutoDealNextHand(
        'solo',
        {
          phase: 'showdown',
          tournamentWinnerId: null, // CHANGED
          players: [
            { id: 'local-host', status: 'active', stack: 25000 } as never,
            { id: 'bot-1', status: 'busted', stack: 0 } as never,
            { id: 'bot-2', status: 'busted', stack: 0 } as never,
          ],
        },
        'local-host'
      )
    ).toBe(false);
  });

  it('allows a solo showdown with at least two eligible players', () => { // CHANGED
    expect(
      shouldAutoDealNextHand(
        'solo',
        {
          phase: 'showdown',
          tournamentWinnerId: null,
          players: [
            { id: 'local-host', status: 'active', stack: 5000 } as never,
            { id: 'bot-1', status: 'active', stack: 5000 } as never,
          ],
        },
        'local-host'
      )
    ).toBe(true);
  });

  it.each([false, true])('waits for a preflop Run It Twice runout (reduced motion: %s)', (reduced) => { // CHANGED
    vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    vi.mocked(chooseBotAction).mockImplementation((state, playerId) => ({
      type: playerId === state.players[1].id ? 'call' : 'fold',
    }));
    useTableStore.setState(({ settings }) => ({
      settings: { ...settings, runItTwiceEnabled: true },
    }));
    let runoutSettledAt = 0;
    const controller = createChoreographyController((next) => {
      if (next.secondRiverSettled && !next.deckActive) runoutSettledAt = Date.now();
    }, () => reduced);
    const unsubscribe = useTableStore.subscribe(({ gameState, mode }, prev) => {
      if (gameState !== prev.gameState) controller.update(gameState, mode);
    });
    try {
      useTableStore.getState().startSoloGame({ botDelayMs: 10 });
      vi.advanceTimersByTime(20);
      expect(useTableStore.getState().gameState?.activePlayerId).toBe('local-host');
      useTableStore.getState().performAction({ type: 'all_in' });
      vi.advanceTimersByTime(20);
      const { gameState, autoNextHandDeadlineAt } = useTableStore.getState();
      expect(gameState?.phase).toBe('showdown');
      expect(gameState?.secondBoard).toHaveLength(5);
      expect(autoNextHandDeadlineAt).not.toBeNull();
      const remainingMs = autoNextHandDeadlineAt! - Date.now();
      if (reduced) {
        expect(remainingMs).toBe(SOLO_AUTO_DEAL_SHOWDOWN_MS);
      } else {
        expect(remainingMs).toBeGreaterThan(4_333);
        vi.advanceTimersByTime(SOLO_AUTO_DEAL_SHOWDOWN_MS);
        expect(useTableStore.getState().gameState?.handNumber).toBe(1);
        vi.advanceTimersByTime(remainingMs - SOLO_AUTO_DEAL_SHOWDOWN_MS - 1);
        expect(controller.getState().secondRiverSettled).toBe(true);
        expect(controller.getState().deckActive).toBe(false);
        expect(autoNextHandDeadlineAt! - runoutSettledAt).toBe(SOLO_AUTO_DEAL_SHOWDOWN_MS);
      }
      vi.advanceTimersByTime(reduced ? remainingMs - 1 : 0);
      expect(useTableStore.getState().gameState?.handNumber).toBe(1);
      vi.advanceTimersByTime(1);
      expect(useTableStore.getState().gameState?.handNumber).toBe(2);
    } finally {
      unsubscribe();
      controller.dispose();
    }
  });

  it('delays AI bot action during initial hole-card dealing animation when botDelayOverride is unset', () => {
    useTableStore.getState().startSoloGame();
    const initial = useTableStore.getState().gameState!;
    expect(initial.handNumber).toBe(1);
    expect(initial.phase).toBe('preflop');

    // Advance 300ms (still mid-deal animation): no bot action should have executed yet
    vi.advanceTimersByTime(300);
    expect(useTableStore.getState().gameState?.lastAction).toBeNull();
  });
});
