import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Card, PlayerState, SanitizedGameState, ShowdownResult } from '../../engine/types';
import * as tableStore from '../../store/useTableStore';
import { ActionBar } from '../ActionBar';
import { PlayerList } from '../PlayerList';
import {
  cardKey,
  computeShowdownHighlights,
  getCommunityCardVisualState,
  getHoleCardVisualState,
} from '../showdownHighlight';
import {
  RIVER_FLIP_DURATION_MS,
  RIVER_FLIP_SETTLE_MARGIN_MS,
  TableChoreographyContext,
  createChoreographyController,
  type TableChoreographyState,
} from '../useTableChoreography';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  useLayoutEffect: () => {},
}));

function c(rank: Card['rank'], suit: Card['suit']): Card {
  return { rank, suit };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 'p0',
    name: 'Hero',
    seatIndex: 0,
    isBot: false,
    stack: 2000,
    currentBet: 0,
    totalCommitted: 0,
    status: 'active',
    holeCards: [c('7', 'diamonds'), c('K', 'diamonds')],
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

function makeChoreography(
  overrides: Partial<TableChoreographyState> = {}
): TableChoreographyState {
  return {
    dealtHoleKeys: new Set(['p0:0', 'p0:1', 'p1:0', 'p1:1']),
    isDealingHoleCards: false,
    communitySlots: ['faceup', 'faceup', 'faceup', 'faceup', 'faceup'],
    secondCommunitySlots: ['faceup', 'faceup', 'faceup', 'faceup', 'faceup'],
    riverSettled: false,
    secondRiverSettled: false,
    deckActive: false,
    newlyEliminatedIds: new Set(),
    eliminationBanner: null,
    localEliminatedVignette: false,
    settlementRevealed: true,
    board1WinnerRevealed: true,
    board2WinnerRevealed: true,
    squidSnapshot: null,
    potAwardKey: null,
    potAwardTargets: [],
    potAwarded: false,
    ...overrides,
  };
}

function makeBaseState(overrides: Partial<SanitizedGameState> = {}): SanitizedGameState {
  return {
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
      runItTwiceEnabled: true,
    },
    handNumber: 1,
    phase: 'showdown',
    dealerSeatIndex: 0,
    smallBlindSeatIndex: 1,
    bigBlindSeatIndex: 2,
    activePlayerId: null,
    players: [
      makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, holeCards: [c('7', 'diamonds'), c('K', 'diamonds')] }),
      makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, isBot: true, holeCards: [c('Q', 'clubs'), c('J', 'clubs')] }),
    ],
    communityCards: [
      c('K', 'hearts'),
      c('A', 'spades'),
      c('7', 'spades'),
      c('A', 'clubs'),
      c('9', 'spades'),
    ],
    pots: [{ id: 'main', amount: 1000, eligiblePlayerIds: ['p0', 'p1'], isMain: true }],
    currentHighestBet: 0,
    minRaiseIncrement: 20,
    lastFullBet: 20,
    lastAggressorId: null,
    lastAction: null,
    showdownResult: {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p0',
          holeCards: [c('7', 'diamonds'), c('K', 'diamonds')],
          handName: 'Two Pair',
          handDescription: 'Two Pair, As & Ks (9)',
          bestFiveCards: [
            c('A', 'spades'),
            c('A', 'clubs'),
            c('K', 'hearts'),
            c('K', 'diamonds'),
            c('9', 'spades'),
          ],
        },
        {
          playerId: 'p1',
          holeCards: [c('Q', 'clubs'), c('J', 'clubs')],
          handName: 'Pair',
          handDescription: 'Pair of As',
          bestFiveCards: [
            c('A', 'spades'),
            c('A', 'clubs'),
            c('K', 'hearts'),
            c('Q', 'clubs'),
            c('J', 'clubs'),
          ],
        },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 1000, winnerIds: ['p0'], payouts: { p0: 1000 } },
      ],
      totalPayouts: { p0: 1000 },
    },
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

function mockStore(state: SanitizedGameState) {
  const storeState = {
    mode: 'solo',
    gameState: state,
    dealSeq: 1,
    localPlayerId: 'p0',
    hostOffline: false,
    activeEmotes: {},
    turnDeadlineAt: null,
    runItTwiceDeadlineAt: null,
    preAction: null,
    submitRunItTwiceVote: vi.fn(),
    performAction: vi.fn(),
    startNextHand: vi.fn(),
    requestRebuy: vi.fn(),
    restartTable: vi.fn(),
    getMyLegalActions: () => null,
    leaveTable: vi.fn(),
    setPreAction: vi.fn(),
    sendEmote: vi.fn(),
    requestShowCards: vi.fn(),
    requestRabbitHunt: vi.fn(),
  };
  vi.spyOn(tableStore, 'useTableStore').mockImplementation(((selector: (s: typeof storeState) => unknown) =>
    selector(storeState)) as typeof tableStore.useTableStore);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('showdownHighlight helpers', () => {
  it('never highlights or dims before reveal or on fold win', () => {
    const showdown = makeBaseState().showdownResult!;
    const foldResult: ShowdownResult = {
      endedByFold: true,
      handResults: [],
      potPayouts: [{ potId: 'main', potAmount: 100, winnerIds: ['p0'], payouts: { p0: 100 } }],
      totalPayouts: { p0: 100 },
    };

    const runout = computeShowdownHighlights({
      phase: 'showdown',
      isRunItTwice: false,
      showdownResult: showdown,
      secondShowdownResult: null,
      isBoard1WinnerRevealed: false,
      isBoard2WinnerRevealed: false,
    });
    expect(runout.board1Active).toBe(false);
    expect(runout.holeCardsActive).toBe(false);

    const foldWin = computeShowdownHighlights({
      phase: 'showdown',
      isRunItTwice: false,
      showdownResult: foldResult,
      secondShowdownResult: null,
      isBoard1WinnerRevealed: true,
      isBoard2WinnerRevealed: true,
    });
    expect(foldWin.board1Active).toBe(false);
    expect(foldWin.holeCardsActive).toBe(false);
  });

  it('highlights exact winning best-5 cards and dims unused cards for 7d Kd on Kh As 7s Ac 9s', () => {
    const state = makeBaseState();
    const highlights = computeShowdownHighlights({
      phase: 'showdown',
      isRunItTwice: false,
      showdownResult: state.showdownResult,
      secondShowdownResult: null,
      isBoard1WinnerRevealed: true,
      isBoard2WinnerRevealed: false,
    });

    expect(Array.from(highlights.board1WinningKeys).sort()).toEqual([
      cardKey(c('9', 'spades')),
      cardKey(c('A', 'clubs')),
      cardKey(c('A', 'spades')),
      cardKey(c('K', 'diamonds')),
      cardKey(c('K', 'hearts')),
    ]);

    expect(getCommunityCardVisualState(c('A', 'spades'), highlights.board1Active, highlights.board1WinningKeys)).toEqual({
      highlighted: true,
      dimmed: false,
    });
    expect(getCommunityCardVisualState(c('7', 'spades'), highlights.board1Active, highlights.board1WinningKeys)).toEqual({
      highlighted: false,
      dimmed: true,
    });
    expect(getHoleCardVisualState(c('K', 'diamonds'), 'p0', highlights)).toEqual({
      highlighted: true,
      dimmed: false,
    });
    expect(getHoleCardVisualState(c('7', 'diamonds'), 'p0', highlights)).toEqual({
      highlighted: false,
      dimmed: true,
    });
    // Loser hole cards are dimmed
    expect(getHoleCardVisualState(c('Q', 'clubs'), 'p1', highlights)).toEqual({
      highlighted: false,
      dimmed: true,
    });
  });

  it('highlights all 5 board cards and dims hero Td/2c when board straight plays', () => {
    const board = [
      c('A', 'spades'),
      c('K', 'hearts'),
      c('Q', 'diamonds'),
      c('J', 'clubs'),
      c('T', 'spades'),
    ];
    const result: ShowdownResult = {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p0',
          holeCards: [c('T', 'diamonds'), c('2', 'clubs')],
          handName: 'Straight',
          handDescription: 'Straight, A-high',
          bestFiveCards: board,
        },
      ],
      potPayouts: [{ potId: 'main', potAmount: 1000, winnerIds: ['p0'], payouts: { p0: 1000 } }],
      totalPayouts: { p0: 1000 },
    };
    const highlights = computeShowdownHighlights({
      phase: 'showdown',
      isRunItTwice: false,
      showdownResult: result,
      secondShowdownResult: null,
      isBoard1WinnerRevealed: true,
      isBoard2WinnerRevealed: false,
    });
    for (const card of board) {
      expect(
        getCommunityCardVisualState(card, highlights.board1Active, highlights.board1WinningKeys)
      ).toEqual({ highlighted: true, dimmed: false });
    }
    expect(getHoleCardVisualState(c('T', 'diamonds'), 'p0', highlights)).toEqual({
      highlighted: false,
      dimmed: true,
    });
    expect(getHoleCardVisualState(c('2', 'clubs'), 'p0', highlights)).toEqual({
      highlighted: false,
      dimmed: true,
    });
  });

  it('unions best-5 cards across split-pot and side-pot multi-winners', () => {
    const result: ShowdownResult = {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p0',
          holeCards: [c('A', 'spades'), c('K', 'hearts')],
          handName: 'Pair',
          handDescription: 'Pair of As',
          bestFiveCards: [c('A', 'spades'), c('A', 'clubs'), c('K', 'hearts'), c('9', 'diamonds'), c('7', 'clubs')],
        },
        {
          playerId: 'p1',
          holeCards: [c('Q', 'diamonds'), c('J', 'diamonds')],
          handName: 'Flush',
          handDescription: 'Flush',
          bestFiveCards: [c('Q', 'diamonds'), c('J', 'diamonds'), c('9', 'diamonds'), c('5', 'diamonds'), c('2', 'diamonds')],
        },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 500, winnerIds: ['p0'], payouts: { p0: 500 } },
        { potId: 'side-1', potAmount: 300, winnerIds: ['p1'], payouts: { p1: 300 } },
      ],
      totalPayouts: { p0: 500, p1: 300 },
    };

    const highlights = computeShowdownHighlights({
      phase: 'showdown',
      isRunItTwice: false,
      showdownResult: result,
      secondShowdownResult: null,
      isBoard1WinnerRevealed: true,
      isBoard2WinnerRevealed: false,
    });

    expect(highlights.board1WinningKeys.has(cardKey(c('K', 'hearts')))).toBe(true);
    expect(highlights.board1WinningKeys.has(cardKey(c('Q', 'diamonds')))).toBe(true);
    expect(highlights.revealedWinnerIds.has('p0')).toBe(true);
    expect(highlights.revealedWinnerIds.has('p1')).toBe(true);
  });

  it('stages Run It Twice highlights independently without spoiling Board 2', () => {
    const b1: ShowdownResult = {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p0',
          holeCards: [c('A', 'spades'), c('K', 'spades')],
          handName: 'Pair',
          handDescription: 'Pair of As',
          bestFiveCards: [c('A', 'spades'), c('A', 'hearts'), c('K', 'spades'), c('Q', 'diamonds'), c('8', 'clubs')],
        },
      ],
      potPayouts: [{ potId: 'main', potAmount: 500, winnerIds: ['p0'], payouts: { p0: 500 } }],
      totalPayouts: { p0: 500 },
    };
    const b2: ShowdownResult = {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p1',
          holeCards: [c('7', 'hearts'), c('7', 'diamonds')],
          handName: 'Three of a Kind',
          handDescription: 'Three of a Kind, 7s',
          bestFiveCards: [c('7', 'hearts'), c('7', 'diamonds'), c('7', 'clubs'), c('A', 'hearts'), c('8', 'clubs')],
        },
      ],
      potPayouts: [{ potId: 'main', potAmount: 500, winnerIds: ['p1'], payouts: { p1: 500 } }],
      totalPayouts: { p1: 500 },
    };

    // Stage 1: Board 1 revealed, Board 2 still flipping
    const stage1 = computeShowdownHighlights({
      phase: 'showdown',
      isRunItTwice: true,
      showdownResult: b1,
      secondShowdownResult: b2,
      isBoard1WinnerRevealed: true,
      isBoard2WinnerRevealed: false,
    });
    expect(stage1.board1Active).toBe(true);
    expect(stage1.board2Active).toBe(false);
    expect(getHoleCardVisualState(c('A', 'spades'), 'p0', stage1)).toEqual({
      highlighted: true,
      dimmed: false,
    });
    // Board 2 winner p1 is NOT spoiled or dimmed yet
    expect(getHoleCardVisualState(c('7', 'hearts'), 'p1', stage1)).toEqual({
      highlighted: false,
      dimmed: false,
    });

    // Stage 2: Both boards revealed
    const stage2 = computeShowdownHighlights({
      phase: 'showdown',
      isRunItTwice: true,
      showdownResult: b1,
      secondShowdownResult: b2,
      isBoard1WinnerRevealed: true,
      isBoard2WinnerRevealed: true,
    });
    expect(stage2.board1Active).toBe(true);
    expect(stage2.board2Active).toBe(true);
    expect(getHoleCardVisualState(c('A', 'spades'), 'p0', stage2)).toEqual({
      highlighted: true,
      dimmed: false,
    });
    expect(getHoleCardVisualState(c('7', 'hearts'), 'p1', stage2)).toEqual({
      highlighted: true,
      dimmed: false,
    });
  });
});

describe('PlayerList & ActionBar showdown card markup', () => {
  it('renders no highlight/dim markers while settlementRevealed is false', () => {
    const state = makeBaseState();
    mockStore(state);
    const html = renderToStaticMarkup(
      React.createElement(
        TableChoreographyContext.Provider,
        { value: makeChoreography({ settlementRevealed: false, board1WinnerRevealed: false }) },
        React.createElement(PlayerList),
        React.createElement(ActionBar)
      )
    );
    expect(html).not.toContain('data-card-highlighted="true"');
    expect(html).not.toContain('data-card-dimmed="true"');
  });

  it('highlights the 4 board cards + Kd and dims 7s + 7d + loser hole cards when revealed', () => {
    const state = makeBaseState();
    mockStore(state);
    const html = renderToStaticMarkup(
      React.createElement(
        TableChoreographyContext.Provider,
        { value: makeChoreography({ settlementRevealed: true, board1WinnerRevealed: true }) },
        React.createElement(PlayerList),
        React.createElement(ActionBar)
      )
    );
    // Winning cards: As, Ac, Kh, 9s (board) + Kd (Hero hole card) => 5 highlighted cards
    const highlightedMatches = html.match(/data-card-highlighted="true"/g) ?? [];
    const dimmedMatches = html.match(/data-card-dimmed="true"/g) ?? [];
    expect(highlightedMatches.length).toBe(5);
    // Dimmed cards: 7s (board) + 7d (Hero hole card) + Qc, Jc (Alice hole cards) => 4 dimmed cards
    expect(dimmedMatches.length).toBe(4);
  });

  it('reveals RIT board1WinnerRevealed and board2WinnerRevealed strictly after the river flip settle margin', () => {
    vi.useFakeTimers();
    try {
      const controller = createChoreographyController(() => {}, () => false);
      const b1 = makeBaseState({
        communityCards: [
          c('A', 'spades'),
          c('K', 'hearts'),
          c('2', 'clubs'),
          c('3', 'diamonds'),
          c('4', 'hearts'),
        ],
        secondBoard: [
          c('A', 'spades'),
          c('K', 'hearts'),
          c('2', 'clubs'),
          c('5', 'clubs'),
          c('6', 'diamonds'),
        ],
        secondShowdownResult: makeBaseState().showdownResult,
      });

      // Seed active flop first so RIT runout animates Board 1 and Board 2 turn/river
      controller.update(
        makeBaseState({
          phase: 'flop',
          communityCards: b1.communityCards.slice(0, 3),
          secondBoard: null,
          showdownResult: null,
          secondShowdownResult: null,
        }),
        'solo',
        1,
        'p0'
      );
      vi.advanceTimersByTime(5000);

      // Now trigger RIT showdown
      controller.update(b1, 'solo', 1, 'p0');

      // Advance until Board 1 river starts flipping (riverSettled becomes true)
      while (!controller.getState().riverSettled) {
        vi.advanceTimersByTime(10);
      }
      // At exact CSS flip duration (1080ms), Board 1 winner must NOT be revealed yet
      vi.advanceTimersByTime(RIVER_FLIP_DURATION_MS);
      expect(controller.getState().board1WinnerRevealed).toBe(false);
      // After the settle margin, Board 1 winner IS revealed while Board 2 is still hidden
      vi.advanceTimersByTime(RIVER_FLIP_SETTLE_MARGIN_MS);
      expect(controller.getState().board1WinnerRevealed).toBe(true);
      expect(controller.getState().board2WinnerRevealed).toBe(false);

      // Advance until Board 2 river starts flipping (secondRiverSettled becomes true)
      while (!controller.getState().secondRiverSettled) {
        vi.advanceTimersByTime(10);
      }
      // At exact CSS flip duration (1080ms), Board 2 winner must NOT be revealed yet
      vi.advanceTimersByTime(RIVER_FLIP_DURATION_MS);
      expect(controller.getState().board2WinnerRevealed).toBe(false);
      // After the settle margin, Board 2 winner IS revealed
      vi.advanceTimersByTime(RIVER_FLIP_SETTLE_MARGIN_MS);
      expect(controller.getState().board2WinnerRevealed).toBe(true);

      controller.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
