import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOCALE, setLocale } from '../../i18n';
import {
  ACTIVE_TABLE_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  STACK_DEPTH_OPTIONS,
  TABLE_PRESETS,
  formatLedgerSummary,
  getEffectivePresetStacks,
  sortLedgerDescending,
  useTableStore,
  type LedgerEntry,
} from '../useTableStore';

describe('useTableStore (Solo Orca Edition)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Reflect.deleteProperty(globalThis, 'orca');
    Reflect.deleteProperty(globalThis, 'localStorage');
    useTableStore.getState().leaveTable();
    useTableStore.setState({
      localPlayerId: 'local-host',
      settings: {
        nickname: '测试玩家',
        variant: 'standard',
        mode: 'tournament',
        aiDifficulty: 'regular',
        maxPlayers: 5,
        presetId: '10-20',
        stackDepthBB: 250,
        squidGameEnabled: false,
        soundEnabled: true,
        aiQuipsEnabled: true,
      },
    });
  });

  afterEach(() => {
    useTableStore.getState().leaveTable();
    setLocale(DEFAULT_LOCALE, { persist: false });
    Reflect.deleteProperty(globalThis, 'orca');
    Reflect.deleteProperty(globalThis, 'localStorage');
    vi.useRealTimers();
  });

  it('runs a solo hand through bot turns to showdown and cleans up timers on leave', () => {
    useTableStore.getState().startSoloGame({ botDelayMs: 10 });

    let state = useTableStore.getState().gameState;
    expect(state).not.toBeNull();
    expect(state?.handNumber).toBe(1);
    expect(state?.phase).toBe('preflop');
    expect(state?.players).toHaveLength(5);

    for (let step = 0; step < 30; step++) {
      state = useTableStore.getState().gameState!;
      if (state.phase === 'showdown') break;

      if (state.activePlayerId === 'local-host') {
        const legal = useTableStore.getState().getMyLegalActions();
        expect(legal).not.toBeNull();
        useTableStore.getState().performAction({ type: 'fold' });
      }
      vi.advanceTimersByTime(20);
    }

    state = useTableStore.getState().gameState!;
    expect(state.phase).toBe('showdown');
    expect(state.showdownResult).not.toBeNull();

    useTableStore.getState().startNextHand();
    expect(useTableStore.getState().gameState?.handNumber).toBe(2);

    useTableStore.getState().leaveTable();
    expect(useTableStore.getState().mode).toBe('lobby');
    expect(useTableStore.getState().gameState).toBeNull();
  });

  it('never times out or auto-folds the human player in solo mode when switching away', () => {
    useTableStore.getState().startSoloGame({ botDelayMs: 10 });

    for (let step = 0; step < 15; step++) {
      const state = useTableStore.getState().gameState!;
      if (state.activePlayerId === 'local-host') break;
      vi.advanceTimersByTime(20);
    }

    const before = useTableStore.getState().gameState!;
    expect(before.activePlayerId).toBe('local-host');

    // Simulate switching away to an Orca agent for 5 minutes
    vi.advanceTimersByTime(300_000);

    const after = useTableStore.getState().gameState!;
    expect(after.activePlayerId).toBe('local-host');
    expect(after.phase).toBe(before.phase);
    expect(after.handNumber).toBe(before.handNumber);
  });

  it('supports Short Deck 6+, Cash mode, and Squid Game settings', () => {
    useTableStore.getState().updateSettings({
      variant: 'short_deck',
      mode: 'cash',
      aiDifficulty: 'shark',
      maxPlayers: 3,
      presetId: '25-50',
      stackDepthBB: 100,
      squidGameEnabled: true,
    });

    useTableStore.getState().startSoloGame({ botDelayMs: 10 });
    const state = useTableStore.getState().gameState!;
    expect(state.config.variant).toBe('short_deck');
    expect(state.config.mode).toBe('cash');
    expect(state.config.aiDifficulty).toBe('shark');
    expect(state.config.maxPlayers).toBe(3);
    expect(state.config.smallBlind).toBe(25);
    expect(state.config.bigBlind).toBe(50);
    expect(state.config.startingStack).toBe(5000);
    expect(state.config.squidGameEnabled).toBe(true);
    expect(state.config.runItTwiceEnabled).toBe(false);
    expect(state.players).toHaveLength(3);
  });

  it('computes effective preset stacks and formats ledger summary', () => {
    expect(STACK_DEPTH_OPTIONS).toEqual([100, 200, 250]);
    expect(TABLE_PRESETS).toHaveLength(3);
    expect(getEffectivePresetStacks('10-20', 250)).toEqual({
      startingStack: 5000,
      rebuyAmount: 5000,
    });
    expect(getEffectivePresetStacks('50-100', 100)).toEqual({
      startingStack: 10000,
      rebuyAmount: 10000,
    });

    expect(formatLedgerSummary([])).toBe('No ledger records yet');
    const summary = formatLedgerSummary([
      {
        playerId: 'p0',
        name: 'Hero',
        initialStack: 5000,
        totalRebuys: 0,
        currentStack: 6200,
        netPoints: 1200,
      },
    ]);
    expect(summary).toContain('Hero');
    expect(summary).toContain('+1200');
  });

  it('sorts ledger descending by netPoints, then currentStack, then original seat order without mutating input', () => {
    const entries: LedgerEntry[] = [
      {
        playerId: 'hero',
        name: 'Hero',
        initialStack: 5000,
        totalRebuys: 0,
        currentStack: 5000,
        netPoints: 0,
      },
      {
        playerId: 'bot-busted',
        name: 'BustedBot',
        initialStack: 5000,
        totalRebuys: 0,
        currentStack: 0,
        netPoints: -5000,
      },
      {
        playerId: 'bot-rebuy-loser',
        name: 'RebuyBot',
        initialStack: 5000,
        totalRebuys: 10000,
        currentStack: 8000,
        netPoints: -7000,
      },
      {
        playerId: 'bot-leader',
        name: 'LeaderBot',
        initialStack: 5000,
        totalRebuys: 0,
        currentStack: 9500,
        netPoints: 4500,
      },
      {
        playerId: 'bot-tie-same-stack',
        name: 'TieBotSame',
        initialStack: 5000,
        totalRebuys: 0,
        currentStack: 5000,
        netPoints: 0,
      },
      {
        playerId: 'bot-tie-deeper-stack',
        name: 'TieBotDeeper',
        initialStack: 5000,
        totalRebuys: 5000,
        currentStack: 10000,
        netPoints: 0,
      },
    ];

    const originalOrder = entries.map((e) => e.playerId);
    const sorted = sortLedgerDescending(entries);

    // Non-mutating
    expect(entries.map((e) => e.playerId)).toEqual(originalOrder);

    // Primary: netPoints desc (+4500, 0, 0, 0, -5000, -7000)
    // Tie-breaker 1: currentStack desc (TieBotDeeper 10000 > Hero 5000 == TieBotSame 5000)
    // Tie-breaker 2: stable original order (Hero before TieBotSame)
    // Busted / big-rebuy losers at bottom
    expect(sorted.map((e) => e.playerId)).toEqual([
      'bot-leader',
      'bot-tie-deeper-stack',
      'hero',
      'bot-tie-same-stack',
      'bot-busted',
      'bot-rebuy-loser',
    ]);

    // formatLedgerSummary follows the same descending order
    const summaryLines = formatLedgerSummary(entries).split('\n').slice(1);
    expect(summaryLines[0]).toContain('LeaderBot');
    expect(summaryLines[1]).toContain('TieBotDeeper');
    expect(summaryLines[2]).toContain('Hero');
    expect(summaryLines[3]).toContain('TieBotSame');
    expect(summaryLines[4]).toContain('BustedBot');
    expect(summaryLines[5]).toContain('RebuyBot');
  });

  it('persists settings and active solo table to window.orca.storage and resumes seamlessly', async () => {
    const mem = new Map<string, unknown>();
    Object.defineProperty(globalThis, 'orca', {
      value: {
        storage: {
          get: async (key: string) => (mem.has(key) ? mem.get(key) : null),
          set: async (key: string, value: unknown) => {
            mem.set(key, value);
          },
          delete: async (key: string) => {
            mem.delete(key);
          },
        },
      },
      configurable: true,
      writable: true,
    });

    useTableStore.getState().updateSettings({ nickname: 'OrcaHero', stackDepthBB: 200 });
    await Promise.resolve();
    expect(mem.has(SETTINGS_STORAGE_KEY)).toBe(true);

    useTableStore.getState().startSoloGame({ botDelayMs: 10 });
    await Promise.resolve();
    expect(mem.has(ACTIVE_TABLE_STORAGE_KEY)).toBe(true);

    const savedHandNumber = useTableStore.getState().gameState!.handNumber;
    const savedPlayerCount = useTableStore.getState().gameState!.players.length;

    // Simulate panel unmount (suspendSession keeps persisted session intact)
    useTableStore.getState().suspendSession();
    useTableStore.setState({ mode: 'lobby', gameState: null, handLog: [], ledger: [] });
    expect(mem.has(ACTIVE_TABLE_STORAGE_KEY)).toBe(true);

    // Simulate panel remount
    const restored = await useTableStore.getState().hydrateSession();
    expect(restored).toBe(true);
    expect(useTableStore.getState().mode).toBe('solo');
    expect(useTableStore.getState().gameState?.handNumber).toBe(savedHandNumber);
    expect(useTableStore.getState().gameState?.players).toHaveLength(savedPlayerCount);

    // Explicit leaveTable clears persisted table
    useTableStore.getState().leaveTable();
    await Promise.resolve();
    expect(mem.has(ACTIVE_TABLE_STORAGE_KEY)).toBe(false);
  });

  it('prevents rebuy in tournament mode with warning notice', () => {
    useTableStore.getState().updateSettings({ mode: 'tournament' });
    useTableStore.getState().startSoloGame({ botDelayMs: 10 });
    useTableStore.getState().requestRebuy();
    expect(useTableStore.getState().notices.some((n) => n.level === 'warning')).toBe(true);
  });

  it('restarts solo table cleanly', () => {
    useTableStore.getState().startSoloGame({ botDelayMs: 10 });
    const firstDealSeq = useTableStore.getState().dealSeq;
    useTableStore.getState().restartTable();
    expect(useTableStore.getState().mode).toBe('solo');
    expect(useTableStore.getState().dealSeq).toBe(firstDealSeq + 1);
    expect(useTableStore.getState().gameState?.handNumber).toBe(1);
  });
});
