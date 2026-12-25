import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as soundEngine from '../../audio/soundEngine';
import type { Card, PlayerState, SanitizedGameState } from '../../engine/types';
import * as tableStore from '../../store/useTableStore';
import { PlayerList } from '../PlayerList';
import * as choreography from '../useTableChoreography';
import {
  ELIMINATION_BANNER_MS,
  ELIMINATION_VIGNETTE_MS,
  createChoreographyController,
  formatEliminationNames,
  isPlayerEliminated,
} from '../useTableChoreography';

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof React>(),
  useLayoutEffect: () => {},
}));

function makeCard(rank: Card['rank'], suit: Card['suit'] = 'spades'): Card {
  return { rank, suit };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 'p0',
    name: 'Hero',
    seatIndex: 0,
    isBot: false,
    stack: 5000,
    currentBet: 0,
    totalCommitted: 0,
    status: 'active',
    holeCards: [makeCard('A'), makeCard('K')],
    holeCardCount: 2,
    hasActedThisRound: false,
    canReopenBetting: true,
    isDealer: false,
    isSmallBlind: false,
    isBigBlind: false,
    rebuyCount: 0,
    squidCount: 0,
    ...overrides,
  };
}

function makeState(overrides: Partial<SanitizedGameState> = {}): SanitizedGameState {
  return {
    config: {
      variant: 'standard',
      mode: 'tournament',
      maxPlayers: 5,
      smallBlind: 10,
      bigBlind: 20,
      baseSmallBlind: 10,
      baseBigBlind: 20,
      startingStack: 5000,
      rebuyAmount: 5000,
      blindIntervalHands: 0,
      squidGameEnabled: false,
      runItTwiceEnabled: false,
    },
    handNumber: 1,
    phase: 'preflop',
    dealerSeatIndex: 0,
    smallBlindSeatIndex: 1,
    bigBlindSeatIndex: 2,
    activePlayerId: 'p0',
    players: [
      makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, isDealer: true }),
      makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, isSmallBlind: true, holeCards: null }),
      makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, isBot: true, isBigBlind: true, holeCards: null }),
    ],
    communityCards: [],
    pots: [{ id: 'main', amount: 30, eligiblePlayerIds: ['p0', 'p1', 'p2'], isMain: true }],
    currentHighestBet: 20,
    minRaiseIncrement: 20,
    lastFullBet: 20,
    lastAggressorId: null,
    lastAction: null,
    showdownResult: null,
    blindLevel: 1,
    handsUntilNextBlind: null,
    tournamentWinnerId: null,
    squidRound: 1,
    lastSquidSettlement: null,
    revealedPlayerIds: [],
    rabbitCards: [],
    secondBoard: null,
    secondShowdownResult: null,
    runItTwicePrompt: null,
    ...overrides,
  };
}

describe('Plan C player elimination choreography', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('triggers elimination FX + SFX once on active -> busted transition and does not re-trigger on next hand or re-renders', () => {
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    try {
      const hand1Preflop = makeState({ handNumber: 1, phase: 'preflop' });
      controller.update(hand1Preflop, 'solo', 1, 'p0');
      vi.advanceTimersByTime(2000);
      expect(playElimSpy).not.toHaveBeenCalled();

      // Alice busts at showdown (river already dealt)
      const hand1Showdown = makeState({
        handNumber: 1,
        phase: 'showdown',
        players: [
          makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 10000 }),
          makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 0, status: 'busted', holeCards: null }),
          makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, isBot: true, stack: 5000, holeCards: null }),
        ],
      });

      controller.update(hand1Showdown, 'solo', 1, 'p0');
      expect(playElimSpy).toHaveBeenCalledTimes(1);
      expect(controller.getState().newlyEliminatedIds.has('p1')).toBe(true);
      expect(controller.getState().eliminationBanner?.displayText).toBe('Alice');
      expect(controller.getState().localEliminatedVignette).toBe(false);

      // Unrelated re-render with same state must NOT re-trigger
      controller.update(hand1Showdown, 'solo', 1, 'p0');
      expect(playElimSpy).toHaveBeenCalledTimes(1);

      // Banner and seat FX clear cleanly after ELIMINATION_BANNER_MS
      vi.advanceTimersByTime(ELIMINATION_BANNER_MS);
      expect(controller.getState().newlyEliminatedIds.size).toBe(0);
      expect(controller.getState().eliminationBanner).toBeNull();

      // Hand 2 starts with Alice still busted -> must NOT re-trigger
      const hand2Preflop = makeState({
        handNumber: 2,
        phase: 'preflop',
        players: [
          makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 10000 }),
          makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 0, status: 'busted', holeCards: null }),
          makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, isBot: true, stack: 5000, holeCards: null }),
        ],
      });
      controller.update(hand2Preflop, 'solo', 1, 'p0');
      vi.advanceTimersByTime(2000);
      expect(playElimSpy).toHaveBeenCalledTimes(1);
      expect(controller.getState().newlyEliminatedIds.size).toBe(0);
    } finally {
      controller.dispose();
    }
  });

  it('does NOT trigger elimination FX on mid-hand join or reload with already-busted seats', () => {
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    try {
      const midHandState = makeState({
        handNumber: 4,
        phase: 'flop',
        communityCards: [makeCard('2'), makeCard('7', 'hearts'), makeCard('9', 'clubs')],
        players: [
          makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 8000 }),
          makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 0, status: 'busted', holeCards: null }),
          makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, isBot: true, stack: 7000, holeCards: null }),
        ],
      });

      controller.update(midHandState, 'guest', 1, 'p0');
      vi.advanceTimersByTime(5000);
      expect(playElimSpy).not.toHaveBeenCalled();
      expect(controller.getState().newlyEliminatedIds.size).toBe(0);
      expect(controller.getState().eliminationBanner).toBeNull();
    } finally {
      controller.dispose();
    }
  });

  it('aggregates multi-player simultaneous bust-outs cleanly and plays SFX only once', () => {
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    try {
      controller.update(makeState({ handNumber: 1, phase: 'preflop' }), 'solo', 1, 'p0');
      vi.advanceTimersByTime(2000);

      // Both Alice and Bob bust in the same showdown
      const multiBust = makeState({
        handNumber: 1,
        phase: 'showdown',
        players: [
          makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 15000 }),
          makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 0, status: 'busted', holeCards: null }),
          makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, isBot: true, stack: 0, status: 'busted', holeCards: null }),
        ],
      });

      controller.update(multiBust, 'solo', 1, 'p0');
      expect(playElimSpy).toHaveBeenCalledTimes(1);
      expect(controller.getState().newlyEliminatedIds).toEqual(new Set(['p1', 'p2']));
      expect(controller.getState().eliminationBanner?.displayText).toBe('Alice & Bob');
      expect(formatEliminationNames(['Alice', 'Bob', 'Carol'])).toBe('Alice, Bob, Carol');
    } finally {
      controller.dispose();
    }
  });

  it('sets localEliminatedVignette when the local human player busts and clears after ~950ms', () => {
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    try {
      controller.update(makeState({ handNumber: 1, phase: 'preflop' }), 'solo', 1, 'p0');
      vi.advanceTimersByTime(2000);

      const heroBusted = makeState({
        handNumber: 1,
        phase: 'showdown',
        players: [
          makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 0, status: 'busted' }),
          makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 10000, holeCards: null }),
          makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, isBot: true, stack: 5000, holeCards: null }),
        ],
      });

      controller.update(heroBusted, 'solo', 1, 'p0');
      expect(playElimSpy).toHaveBeenCalledTimes(1);
      expect(controller.getState().newlyEliminatedIds.has('p0')).toBe(true);
      expect(controller.getState().localEliminatedVignette).toBe(true);
      expect(controller.getState().eliminationBanner?.displayText).toBe('Hero');

      vi.advanceTimersByTime(ELIMINATION_VIGNETTE_MS);
      expect(controller.getState().localEliminatedVignette).toBe(false);
      // Banner still visible until ELIMINATION_BANNER_MS
      expect(controller.getState().eliminationBanner).not.toBeNull();

      vi.advanceTimersByTime(ELIMINATION_BANNER_MS - ELIMINATION_VIGNETTE_MS);
      expect(controller.getState().eliminationBanner).toBeNull();
    } finally {
      controller.dispose();
    }
  });

  it('resets tracking on rebuy and restart so subsequent bust-outs trigger cleanly', () => {
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    try {
      controller.update(makeState({ handNumber: 1, phase: 'preflop' }), 'solo', 1, 'p0');
      vi.advanceTimersByTime(2000);

      // Alice busts in hand 1
      controller.update(
        makeState({
          handNumber: 1,
          phase: 'showdown',
          players: [
            makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 10000 }),
            makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 0, status: 'busted', holeCards: null }),
          ],
        }),
        'solo',
        1,
        'p0'
      );
      expect(playElimSpy).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(ELIMINATION_BANNER_MS);

      // Alice rebuys for hand 2
      controller.update(
        makeState({
          handNumber: 2,
          phase: 'preflop',
          players: [
            makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 10000 }),
            makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 5000, status: 'active', holeCards: null }),
          ],
        }),
        'solo',
        1,
        'p0'
      );
      vi.advanceTimersByTime(2000);

      // Alice busts again in hand 2 -> should trigger again!
      controller.update(
        makeState({
          handNumber: 2,
          phase: 'showdown',
          players: [
            makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 15000 }),
            makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 0, status: 'busted', holeCards: null }),
          ],
        }),
        'solo',
        1,
        'p0'
      );
      expect(playElimSpy).toHaveBeenCalledTimes(2);
      expect(controller.getState().newlyEliminatedIds.has('p1')).toBe(true);
    } finally {
      controller.dispose();
    }
  });

  it('synchronizes elimination FX with board runout timeline and cleans up timers on dispose', () => {
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    controller.update(makeState({ handNumber: 1, phase: 'preflop' }), 'solo', 1, 'p0');
    vi.advanceTimersByTime(2000);

    const board = [
      makeCard('2'),
      makeCard('5', 'hearts'),
      makeCard('8', 'clubs'),
      makeCard('T', 'diamonds'),
      makeCard('A', 'spades'),
    ];
    controller.update(
      makeState({
        handNumber: 1,
        phase: 'showdown',
        communityCards: board,
        players: [
          makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 10000, status: 'all_in' }),
          makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 0, status: 'busted', holeCards: null }),
        ],
      }),
      'solo',
      1,
      'p0'
    );

    // Not fired yet while board is still running out
    expect(playElimSpy).not.toHaveBeenCalled();
    expect(controller.getState().eliminationBanner).toBeNull();

    // Advance partway, then dispose -> must clean up all timers without firing
    vi.advanceTimersByTime(1000);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    controller.dispose();
    expect(vi.getTimerCount()).toBe(0);
    expect(playElimSpy).not.toHaveBeenCalled();
  });

  it('skips motion timers under prefers-reduced-motion while rendering static ELIMINATED badge', () => {
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => true);

    const hand1 = makeState({ handNumber: 1, phase: 'preflop' });
    controller.update(hand1, 'solo', 1, 'p0');

    const bustedState = makeState({
      handNumber: 1,
      phase: 'showdown',
      players: [
        makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 10000 }),
        makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 0, status: 'busted', holeCards: null }),
      ],
    });

    controller.update(bustedState, 'solo', 1, 'p0');
    expect(playElimSpy).toHaveBeenCalledTimes(1);
    expect(controller.getState().newlyEliminatedIds.size).toBe(0);
    expect(controller.getState().eliminationBanner).toBeNull();
    expect(controller.getState().localEliminatedVignette).toBe(false);
    expect(vi.getTimerCount()).toBe(0);

    expect(isPlayerEliminated(bustedState.players[1], 'showdown')).toBe(true);

    const initialStore = tableStore.useTableStore.getState();
    const hooks = [
      vi.spyOn(choreography, 'useTableChoreography').mockImplementation(controller.getState),
      vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
        select({
          ...initialStore,
          mode: 'solo',
          localPlayerId: 'p0',
          gameState: bustedState,
        })
      ),
    ];

    try {
      const html = renderToStaticMarkup(React.createElement(PlayerList));
      expect(html).toContain('Eliminated');
      expect(html).not.toContain('ELIMINATED');
      expect(html).not.toContain('animate-elim-crimson-slash');
      expect(html).not.toContain('animate-elim-stamp-in');
      expect(html).toContain('motion-reduce:transition-none');
    } finally {
      controller.dispose();
      hooks.forEach((h) => h.mockRestore());
    }
  });

  it('does NOT trigger elimination FX or SFX when a previously unseen seat appears already busted', () => {
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    try {
      // Initial state only has Hero and Alice (both active)
      controller.update(
        makeState({
          handNumber: 1,
          phase: 'preflop',
          players: [
            makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 5000 }),
            makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 5000, holeCards: null }),
          ],
        }),
        'guest',
        1,
        'p0'
      );
      vi.advanceTimersByTime(2000);
      expect(playElimSpy).not.toHaveBeenCalled();

      // A previously unseen seat (Bob, p2) appears already busted on a later snapshot
      controller.update(
        makeState({
          handNumber: 1,
          phase: 'showdown',
          players: [
            makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 5000 }),
            makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 5000, holeCards: null }),
            makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, isBot: true, stack: 0, status: 'busted', holeCards: null }),
          ],
        }),
        'guest',
        1,
        'p0'
      );
      vi.advanceTimersByTime(2000);
      expect(playElimSpy).not.toHaveBeenCalled();
      expect(controller.getState().newlyEliminatedIds.size).toBe(0);
      expect(controller.getState().eliminationBanner).toBeNull();
    } finally {
      controller.dispose();
    }
  });

  it('immediately clears seat FX, prunes banner, and clears local vignette on same-hand rebuy', () => {
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    try {
      controller.update(makeState({ handNumber: 1, phase: 'preflop' }), 'solo', 1, 'p0');
      vi.advanceTimersByTime(2000);

      // Both Hero (p0) and Alice (p1) bust in hand 1 showdown
      controller.update(
        makeState({
          handNumber: 1,
          phase: 'showdown',
          players: [
            makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 0, status: 'busted' }),
            makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 0, status: 'busted', holeCards: null }),
            makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, isBot: true, stack: 15000, holeCards: null }),
          ],
        }),
        'solo',
        1,
        'p0'
      );
      expect(playElimSpy).toHaveBeenCalledTimes(1);
      expect(controller.getState().newlyEliminatedIds).toEqual(new Set(['p0', 'p1']));
      expect(controller.getState().eliminationBanner?.displayText).toBe('Hero & Alice');
      expect(controller.getState().localEliminatedVignette).toBe(true);

      // Hero rebuys during the same hand (still handNumber: 1, phase: 'showdown')
      controller.update(
        makeState({
          handNumber: 1,
          phase: 'showdown',
          players: [
            makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 5000, status: 'active' }),
            makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 0, status: 'busted', holeCards: null }),
            makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, isBot: true, stack: 15000, holeCards: null }),
          ],
        }),
        'solo',
        1,
        'p0'
      );
      expect(controller.getState().newlyEliminatedIds).toEqual(new Set(['p1']));
      expect(controller.getState().eliminationBanner?.displayText).toBe('Alice');
      expect(controller.getState().localEliminatedVignette).toBe(false);

      // Alice also rebuys during the same hand -> banner hides completely
      controller.update(
        makeState({
          handNumber: 1,
          phase: 'showdown',
          players: [
            makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 5000, status: 'active' }),
            makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, stack: 5000, status: 'active', holeCards: null }),
            makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, isBot: true, stack: 15000, holeCards: null }),
          ],
        }),
        'solo',
        1,
        'p0'
      );
      expect(controller.getState().newlyEliminatedIds.size).toBe(0);
      expect(controller.getState().eliminationBanner).toBeNull();
      expect(controller.getState().localEliminatedVignette).toBe(false);
    } finally {
      controller.dispose();
    }
  });
});
