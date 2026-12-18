import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as React from 'react'; // CHANGED
import { renderToStaticMarkup } from 'react-dom/server';
import type { Card, SanitizedGameState } from '../../engine/types';
import * as tableStore from '../../store/useTableStore';
import { ActionBar } from '../ActionBar';
import { FlippableCard } from '../CardView';
import { PlayerList } from '../PlayerList';
import * as choreography from '../useTableChoreography';
import {
  TableChoreographyContext,
  createChoreographyController,
  useTableChoreography,
} from '../useTableChoreography';

vi.mock('react', async (importOriginal) => ({ // CHANGED
  ...await importOriginal<typeof React>(),
  useLayoutEffect: () => {},
}));

function makeCard(rank: Card['rank'], suit: Card['suit'] = 'spades'): Card {
  return { rank, suit };
}

function getFlopPaths(node: React.ReactNode, path: string[] = []): string[][] { // CHANGED
  return (Array.isArray(node) ? node : [node]).flatMap((child, index) => {
    if (Array.isArray(child)) return getFlopPaths(child, [...path, String(index)]);
    if (!React.isValidElement<{ children?: React.ReactNode; faceUp?: boolean }>(child)) return [];
    const type = typeof child.type === 'string' ? child.type : child.type.name;
    const childPath = [...path, `${type}:${child.key ?? index}`];
    if (child.type === FlippableCard) {
      expect(child.props.faceUp).toBe(true);
      return [childPath];
    }
    return getFlopPaths(child.props.children, childPath);
  });
}

function makeState(overrides: Partial<SanitizedGameState> = {}): SanitizedGameState {
  return {
    config: {
      variant: 'standard',
      mode: 'cash',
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
      {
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
        isDealer: true,
        isSmallBlind: false,
        isBigBlind: false,
        rebuyCount: 0,
        squidCount: 0,
      },
      {
        id: 'p1',
        name: 'Bot1',
        seatIndex: 1,
        isBot: true,
        stack: 5000,
        currentBet: 10,
        totalCommitted: 10,
        status: 'active',
        holeCards: null,
        holeCardCount: 2,
        hasActedThisRound: false,
        canReopenBetting: true,
        isDealer: false,
        isSmallBlind: true,
        isBigBlind: false,
        rebuyCount: 0,
        squidCount: 0,
      },
    ],
    communityCards: [],
    pots: [{ id: 'main', amount: 30, eligiblePlayerIds: ['p0', 'p1'], isMain: true }],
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

describe('createChoreographyController monotonic queue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('never flips Turn before Flop #3 or River before Turn during rapid Flop -> Turn -> River bursts', () => {
    const snapshots: Array<readonly string[]> = [];
    const controller = createChoreographyController(
      (next) => {
        snapshots.push([...next.communitySlots]);
      },
      () => false
    );

    // Hand 1 preflop deal (2-handed: 3 * 180 + 720 = 1260ms)
    controller.update(makeState({ handNumber: 1, phase: 'preflop', communityCards: [] }), 'solo');
    vi.advanceTimersByTime(1500);

    // Rapid burst: Flop at t=0, Turn at t=115ms, River at t=150ms
    const flop = [makeCard('2'), makeCard('7', 'hearts'), makeCard('9', 'clubs')];
    const turn = [...flop, makeCard('J', 'diamonds')];
    const river = [...turn, makeCard('Q', 'spades')];

    controller.update(makeState({ phase: 'flop', communityCards: flop }), 'host');
    vi.advanceTimersByTime(115);
    controller.update(makeState({ phase: 'turn', communityCards: turn }), 'host');
    vi.advanceTimersByTime(35);
    controller.update(makeState({ phase: 'river', communityCards: river }), 'host');

    // Run through the entire 3x timeline in 50ms increments and assert strict monotonic order
    for (let t = 0; t < 6500; t += 50) {
      vi.advanceTimersByTime(50);
      const slots = controller.getState().communitySlots;
      if (slots[3] === 'faceup') {
        expect(slots[2]).toBe('faceup');
      }
      if (slots[4] === 'faceup') {
        expect(slots[3]).toBe('faceup');
      }
    }

    expect(controller.getState().communitySlots).toEqual([
      'faceup',
      'faceup',
      'faceup',
      'faceup',
      'faceup',
    ]);
    expect(controller.getState().riverSettled).toBe(true);
    expect(controller.getState().deckActive).toBe(false);
    expect(snapshots.length).toBeGreaterThan(5);

    controller.dispose();
  });

  it('animates Run It Twice Board 1 and Board 2 sequentially without orphaned timers', () => {
    const controller = createChoreographyController(() => {}, () => false);

    controller.update(makeState({ handNumber: 1, phase: 'preflop', communityCards: [] }), 'solo');
    vi.advanceTimersByTime(1500);

    const board1 = [
      makeCard('2'),
      makeCard('5', 'hearts'),
      makeCard('8', 'clubs'),
      makeCard('T', 'diamonds'),
      makeCard('A', 'spades'),
    ];
    const board2 = [
      makeCard('3'),
      makeCard('6', 'hearts'),
      makeCard('9', 'clubs'),
      makeCard('J', 'diamonds'),
      makeCard('K', 'spades'),
    ];

    controller.update(
      makeState({
        phase: 'showdown',
        communityCards: board1,
        secondBoard: board2,
      }),
      'solo'
    );

    vi.advanceTimersByTime(14000);
    expect(controller.getState().communitySlots).toEqual([
      'faceup',
      'faceup',
      'faceup',
      'faceup',
      'faceup',
    ]);
    expect(controller.getState().secondCommunitySlots).toEqual([
      'faceup',
      'faceup',
      'faceup',
      'faceup',
      'faceup',
    ]);
    expect(controller.getState().riverSettled).toBe(true);
    expect(controller.getState().secondRiverSettled).toBe(true);
    expect(controller.getState().deckActive).toBe(false);

    controller.dispose();
  });

  it('keeps settled Board 1 flop cards mounted and face-up when Board 2 appears', () => { // CHANGED
    const flop = [makeCard('2'), makeCard('5', 'hearts'), makeCard('8', 'clubs')];
    let flopSettled = false;
    const controller = createChoreographyController((next) => {
      if (flopSettled) expect(next.communitySlots.slice(0, 3)).toEqual(['faceup', 'faceup', 'faceup']);
    }, () => false);
    let gameState = makeState({ phase: 'flop', communityCards: flop });
    const initialStore = tableStore.useTableStore.getState();
    const renderFlop = () => {
      let paths: string[][] = [];
      function CapturePlayerList() {
        paths = getFlopPaths(PlayerList());
        return null;
      }
      renderToStaticMarkup(React.createElement(CapturePlayerList));
      return paths;
    };
    const hooks = [
      vi.spyOn(choreography, 'useTableChoreography').mockImplementation(controller.getState),
      vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) => select({
        ...initialStore,
        mode: 'solo',
        localPlayerId: 'p0',
        gameState,
      })),
    ];
    try {
      controller.update(gameState, 'solo');
      vi.advanceTimersByTime(2_600);
      flopSettled = true;
      const before = renderFlop();
      expect(before).toHaveLength(3);

      gameState = makeState({
        phase: 'showdown',
        communityCards: [...flop, makeCard('T'), makeCard('A')],
        secondBoard: [...flop, makeCard('J'), makeCard('K')],
      });
      controller.update(gameState, 'solo');
      expect(renderFlop().slice(0, 3)).toEqual(before);
      expect(renderFlop()).toHaveLength(6);
      expect(vi.getTimerCount()).toBeGreaterThan(0);
    } finally {
      controller.dispose();
      hooks.forEach((hook) => hook.mockRestore());
    }
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reveals human player hole cards one-by-one in ActionBar as each card is dealt', () => {
    const controller = createChoreographyController(() => {}, () => false);
    const gameState = makeState({ handNumber: 1, phase: 'preflop', communityCards: [] });
    const initialStore = tableStore.useTableStore.getState();
    const storeSpy = vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
      select({
        ...initialStore,
        mode: 'solo',
        localPlayerId: 'p0',
        gameState,
      })
    );

    const renderActionBar = () =>
      renderToStaticMarkup(
        React.createElement(
          TableChoreographyContext.Provider,
          { value: controller.getState() },
          React.createElement(ActionBar)
        )
      );

    try {
      // p1 (SB) is dealt at t=0ms, p0 (Hero) card 1 at t=180ms, p1 card 2 at t=360ms, p0 card 2 at t=540ms
      controller.update(gameState, 'solo');
      const htmlAt0 = renderActionBar();
      expect(htmlAt0).not.toContain('aria-label="♠A"');
      expect(htmlAt0).not.toContain('aria-label="♠K"');

      vi.advanceTimersByTime(180);
      const htmlAfterRound1 = renderActionBar();
      expect(htmlAfterRound1).toContain('aria-label="♠A"');
      expect(htmlAfterRound1).not.toContain('aria-label="♠K"');
      expect(htmlAfterRound1.match(/animate-hole-card-reveal/g)).toHaveLength(1); // CHANGED

      vi.advanceTimersByTime(360);
      const htmlAfterRound2 = renderActionBar();
      expect(htmlAfterRound2).toContain('aria-label="♠A"');
      expect(htmlAfterRound2).toContain('aria-label="♠K"');
      expect(htmlAfterRound2.match(/animate-hole-card-reveal/g)).toHaveLength(2); // CHANGED

      vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) }); // CHANGED
      expect(renderActionBar()).not.toContain('animate-hole-card-reveal');
    } finally {
      vi.unstubAllGlobals(); // CHANGED
      controller.dispose();
      storeSpy.mockRestore();
    }
  });

  it.each([false, true])(
    'shows both human hole cards immediately without a fade on reduced-motion (%s) or mid-hand join', // CHANGED
    (reduced) => {
      const controller = createChoreographyController(() => {}, () => reduced);
      const flop = [makeCard('2'), makeCard('7', 'hearts'), makeCard('9', 'clubs')];
      const gameState = reduced
        ? makeState({ handNumber: 1, phase: 'preflop', communityCards: [] })
        : makeState({ handNumber: 2, phase: 'flop', communityCards: flop });

      const initialStore = tableStore.useTableStore.getState(); // CHANGED
      const storeSpy = vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
        select({ ...initialStore, mode: 'guest', localPlayerId: 'p0', gameState })
      );
      const expectCardsWithoutFade = () => {
        const html = renderToStaticMarkup(
          React.createElement(
            TableChoreographyContext.Provider,
            { value: controller.getState() },
            React.createElement(ActionBar)
          )
        );
        expect(html).toContain('aria-label="♠A"');
        expect(html).toContain('aria-label="♠K"');
        expect(html).not.toContain('animate-hole-card-reveal');
      };

      try {
        expectCardsWithoutFade(); // CHANGED: Initial render before the controller update effect.
        controller.update(gameState, 'guest');
        expect(controller.getState().isDealingHoleCards).toBe(false);
        expect(controller.getState().dealtHoleKeys.has('p0:0')).toBe(true);
        expect(controller.getState().dealtHoleKeys.has('p0:1')).toBe(true);
        expectCardsWithoutFade();
      } finally {
        controller.dispose();
        storeSpy.mockRestore();
      }
    }
  );

  it('starts synchronously with 0 visible hole cards on initial fresh preflop render (never 2 -> 0 -> 1 -> 2)', () => {
    const gameState = makeState({ handNumber: 1, phase: 'preflop', communityCards: [], lastAction: null });
    const initialStore = tableStore.useTableStore.getState();
    const storeSpy = vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
      select({
        ...initialStore,
        mode: 'solo',
        localPlayerId: 'p0',
        dealSeq: 1,
        gameState,
      })
    );

    function SynchronousWrapper() {
      const state = useTableChoreography(gameState, 'solo', 1);
      return React.createElement(
        TableChoreographyContext.Provider,
        { value: state },
        React.createElement(ActionBar)
      );
    }

    try {
      // renderToStaticMarkup runs synchronous render only (no useEffect)
      const html = renderToStaticMarkup(React.createElement(SynchronousWrapper));
      expect(html).not.toContain('aria-label="♠A"');
      expect(html).not.toContain('aria-label="♠K"');

      // With prefers-reduced-motion, synchronous render shows both cards immediately
      vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
      const reducedHtml = renderToStaticMarkup(React.createElement(SynchronousWrapper));
      expect(reducedHtml).toContain('aria-label="♠A"');
      expect(reducedHtml).toContain('aria-label="♠K"');
    } finally {
      vi.unstubAllGlobals();
      storeSpy.mockRestore();
    }
  });

  it('triggers a fresh hole-card deal when restarting Solo from Hand 1 to a new Hand 1', () => {
    const controller = createChoreographyController(() => {}, () => false);
    const hand1 = makeState({ handNumber: 1, phase: 'preflop', communityCards: [], lastAction: null });

    try {
      controller.update(hand1, 'solo', 1);
      vi.advanceTimersByTime(1500);
      expect(controller.getState().isDealingHoleCards).toBe(false);
      expect(controller.getState().dealtHoleKeys.has('p0:0')).toBe(true);
      expect(controller.getState().dealtHoleKeys.has('p0:1')).toBe(true);

      // Restart back to Hand 1 with incremented dealSeq=2
      const restartedHand1 = makeState({ handNumber: 1, phase: 'preflop', communityCards: [], lastAction: null });
      controller.update(restartedHand1, 'solo', 2);
      expect(controller.getState().isDealingHoleCards).toBe(true);
      expect(controller.getState().dealtHoleKeys.size).toBe(0);

      vi.advanceTimersByTime(180);
      expect(controller.getState().dealtHoleKeys.has('p0:0')).toBe(true);
      expect(controller.getState().dealtHoleKeys.has('p0:1')).toBe(false);

      vi.advanceTimersByTime(360);
      expect(controller.getState().dealtHoleKeys.has('p0:1')).toBe(true);
    } finally {
      controller.dispose();
    }

    // Also verify useTableStore increments dealSeq on Hand 1 -> Hand 1 restart
    const store = tableStore.useTableStore.getState();
    store.startSoloGame({ botDelayMs: 10 });
    const firstSeq = tableStore.useTableStore.getState().dealSeq;
    expect(tableStore.useTableStore.getState().gameState?.handNumber).toBe(1);

    store.startSoloGame({ botDelayMs: 10 });
    const secondSeq = tableStore.useTableStore.getState().dealSeq;
    expect(tableStore.useTableStore.getState().gameState?.handNumber).toBe(1);
    expect(secondSeq).toBeGreaterThan(firstSeq);
    tableStore.useTableStore.getState().leaveTable();
  });
});
