import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrysteroRoomFactory } from '../../network';
import {
  SOLO_AUTO_DEAL_FOLD_MS,
  SOLO_AUTO_DEAL_SHOWDOWN_MS,
  shouldAutoDealNextHand,
  useTableStore,
} from '../useTableStore';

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

    expect(useTableStore.getState().autoNextHandDeadlineAt).not.toBeNull();

    // Still in showdown before countdown finishes
    vi.advanceTimersByTime(expectedDelay - 100);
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

  it('pauses auto-next-hand when human chips reach 0 or all AI opponents are busted', () => {
    // (a) Human chips === 0
    expect(
      shouldAutoDealNextHand(
        'solo',
        {
          phase: 'showdown',
          tournamentWinnerId: null,
          players: [
            { id: 'local-host', status: 'busted', stack: 0 } as never,
            { id: 'bot-1', status: 'active', stack: 10000 } as never,
            { id: 'bot-2', status: 'active', stack: 5000 } as never,
          ],
        },
        'local-host'
      )
    ).toBe(false);

    // (b) All AI opponents busted (match over, only human has chips)
    expect(
      shouldAutoDealNextHand(
        'solo',
        {
          phase: 'showdown',
          tournamentWinnerId: 'local-host',
          players: [
            { id: 'local-host', status: 'active', stack: 25000 } as never,
            { id: 'bot-1', status: 'busted', stack: 0 } as never,
            { id: 'bot-2', status: 'busted', stack: 0 } as never,
          ],
        },
        'local-host'
      )
    ).toBe(false);

    // Active solo showdown with >=2 eligible players returns true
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
