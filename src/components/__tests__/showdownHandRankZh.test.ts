import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOCALE, setLocale } from '../../i18n';
import { evaluateBestHand } from '../../engine/evaluator';
import type { Card, PlayerState, SanitizedGameState, ShowdownResult } from '../../engine/types';
import {
  buildWinnerSummary,
  formatCompactChipAmount,
  translateHandName,
} from '../../lib/handRankLabels';
import * as tableStore from '../../store/useTableStore';
import { PlayerList } from '../PlayerList';
import { TableChoreographyContext, type TableChoreographyState } from '../useTableChoreography';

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
    holeCards: [c('A', 'spades'), c('K', 'spades')],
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
    riverSettled: true,
    secondRiverSettled: true,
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
      startingStack: 2000,
      rebuyAmount: 2000,
      blindIntervalHands: 0,
      squidGameEnabled: false,
      runItTwiceEnabled: false,
    },
    handNumber: 1,
    phase: 'showdown',
    dealerSeatIndex: 0,
    smallBlindSeatIndex: 1,
    bigBlindSeatIndex: 2,
    activePlayerId: null,
    players: [
      makePlayer({ id: 'p0', name: 'Tom Dwan', seatIndex: 0 }),
      makePlayer({ id: 'p1', name: 'Phil Ivey', seatIndex: 1, isBot: true }),
    ],
    communityCards: [
      c('2', 'clubs'),
      c('7', 'diamonds'),
      c('9', 'hearts'),
      c('J', 'spades'),
      c('Q', 'clubs'),
    ],
    pots: [],
    currentHighestBet: 0,
    minRaiseIncrement: 20,
    lastFullBet: 0,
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

function renderPlayerList(
  state: SanitizedGameState,
  choreography: TableChoreographyState
): string {
  vi.spyOn(tableStore, 'useTableStore').mockImplementation(((selector: (s: unknown) => unknown) =>
    selector({
      gameState: state,
      dealSeq: 1,
      localPlayerId: 'p0',
      mode: 'solo',
      hostOffline: false,
      activeEmotes: {},
      turnDeadlineAt: null,
      runItTwiceDeadlineAt: null,
      submitRunItTwiceVote: vi.fn(),
    })) as typeof tableStore.useTableStore);

  return renderToStaticMarkup(
    React.createElement(
      TableChoreographyContext.Provider,
      { value: choreography },
      React.createElement(PlayerList)
    )
  );
}

beforeEach(() => {
  setLocale('zh-CN', { persist: false });
});

afterEach(() => {
  setLocale(DEFAULT_LOCALE, { persist: false });
  vi.restoreAllMocks();
});

describe('Chinese hand rank label mappings', () => {
  it('maps all 10 hand categories cleanly to Chinese (including Pair and One Pair aliases)', () => {
    expect(translateHandName('High Card')).toBe('高牌');
    expect(translateHandName('Pair')).toBe('一对');
    expect(translateHandName('One Pair')).toBe('一对');
    expect(translateHandName('Two Pair')).toBe('两对');
    expect(translateHandName('Three of a Kind')).toBe('三条');
    expect(translateHandName('Straight')).toBe('顺子');
    expect(translateHandName('Flush')).toBe('同花');
    expect(translateHandName('Full House')).toBe('葫芦');
    expect(translateHandName('Four of a Kind')).toBe('四条');
    expect(translateHandName('Straight Flush')).toBe('同花顺');
    expect(translateHandName('Royal Flush')).toBe('皇家同花顺');
  });

  it('distinguishes Royal Flush from Straight Flush in both Standard Holdem and 6+ Short Deck', () => {
    const royal = evaluateBestHand(
      [c('A', 'spades'), c('K', 'spades')],
      [c('Q', 'spades'), c('J', 'spades'), c('T', 'spades'), c('6', 'clubs'), c('7', 'hearts')],
      'standard'
    );
    expect(translateHandName(royal.handName)).toBe('皇家同花顺');

    const royalShortDeck = evaluateBestHand(
      [c('A', 'hearts'), c('K', 'hearts')],
      [c('Q', 'hearts'), c('J', 'hearts'), c('T', 'hearts'), c('6', 'clubs'), c('8', 'diamonds')],
      'short_deck'
    );
    expect(translateHandName(royalShortDeck.handName)).toBe('皇家同花顺');

    const sfShortDeck = evaluateBestHand(
      [c('K', 'spades'), c('Q', 'spades')],
      [c('J', 'spades'), c('T', 'spades'), c('9', 'spades'), c('6', 'clubs'), c('7', 'hearts')],
      'short_deck'
    );
    expect(translateHandName(sfShortDeck.handName)).toBe('同花顺');

    const flushShortDeck = evaluateBestHand(
      [c('A', 'clubs'), c('J', 'clubs')],
      [c('9', 'clubs'), c('7', 'clubs'), c('6', 'clubs'), c('K', 'hearts'), c('Q', 'diamonds')],
      'short_deck'
    );
    expect(translateHandName(flushShortDeck.handName)).toBe('同花');

    const fullHouseShortDeck = evaluateBestHand(
      [c('A', 'spades'), c('A', 'hearts')],
      [c('A', 'clubs'), c('K', 'spades'), c('K', 'hearts'), c('6', 'diamonds'), c('7', 'clubs')],
      'short_deck'
    );
    expect(translateHandName(fullHouseShortDeck.handName)).toBe('葫芦');
  });
});

describe('Single-board showdown winner banner (Chinese hand ranks)', () => {
  it('renders Chinese hand rank for single winner without English label', () => {
    const showdownResult: ShowdownResult = {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p0',
          holeCards: [c('A', 'spades'), c('K', 'spades')],
          handName: 'Two Pair',
          handDescription: 'Two Pair, As & Ks (Q)',
          bestFiveCards: [],
        },
        {
          playerId: 'p1',
          holeCards: [c('9', 'clubs'), c('8', 'clubs')],
          handName: 'Pair',
          handDescription: 'Pair of 9s',
          bestFiveCards: [],
        },
      ],
      potPayouts: [{ potId: 'main', potAmount: 2390, winnerIds: ['p0'], payouts: { p0: 2390 } }],
      totalPayouts: { p0: 2390 },
    };

    const html = renderPlayerList(makeState({ showdownResult }), makeChoreography());
    expect(html).toContain('Tom Dwan');
    expect(html).toContain('两对');
    expect(html).toContain('+2,390');
    expect(html).not.toContain('Two Pair');
    // Losing seat rank must not clutter the UI
    expect(html).not.toContain('一对');
  });

  it('omits hand rank completely on fold win', () => {
    const showdownResult: ShowdownResult = {
      endedByFold: true,
      handResults: [],
      potPayouts: [{ potId: 'main', potAmount: 1500, winnerIds: ['p0'], payouts: { p0: 1500 } }],
      totalPayouts: { p0: 1500 },
    };

    const html = renderPlayerList(makeState({ showdownResult }), makeChoreography());
    expect(html).toContain('Tom Dwan');
    expect(html).toContain('+1,500');
    expect(html).not.toContain('高牌');
    expect(html).not.toContain('一对');
    expect(html).not.toContain('&nbsp;·&nbsp;');
  });

  it('renders single-board split pot with Chinese hand rank cleanly', () => {
    const showdownResult: ShowdownResult = {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p0',
          holeCards: [c('A', 'hearts'), c('2', 'hearts')],
          handName: 'Flush',
          handDescription: 'Flush, A-high',
          bestFiveCards: [],
        },
        {
          playerId: 'p1',
          holeCards: [c('A', 'diamonds'), c('3', 'diamonds')],
          handName: 'Flush',
          handDescription: 'Flush, A-high',
          bestFiveCards: [],
        },
      ],
      potPayouts: [
        {
          potId: 'main',
          potAmount: 10176,
          winnerIds: ['p0', 'p1'],
          payouts: { p0: 5088, p1: 5088 },
        },
      ],
      totalPayouts: { p0: 5088, p1: 5088 },
    };

    const html = renderPlayerList(makeState({ showdownResult }), makeChoreography());
    expect(html).toContain('平分');
    expect(html).toContain('同花');
    expect(html).toContain('+5,088');
    expect(html).not.toContain('Flush');
  });

  it('handles long player name + 皇家同花顺 with single-line truncation classes', () => {
    const longName = 'SuperLongHighStakesPokerLegendName';
    const showdownResult: ShowdownResult = {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p0',
          holeCards: [c('A', 'spades'), c('K', 'spades')],
          handName: 'Royal Flush',
          handDescription: 'Royal Flush',
          bestFiveCards: [],
        },
      ],
      potPayouts: [{ potId: 'main', potAmount: 12000, winnerIds: ['p0'], payouts: { p0: 12000 } }],
      totalPayouts: { p0: 12000 },
    };

    const html = renderPlayerList(
      makeState({
        players: [makePlayer({ id: 'p0', name: longName, seatIndex: 0 }), makePlayer({ id: 'p1', name: 'Villain', seatIndex: 1 })],
        showdownResult,
      }),
      makeChoreography()
    );
    expect(html).toContain(longName);
    expect(html).toContain('皇家同花顺');
    expect(html).toContain('+12,000');
    expect(html).toContain('whitespace-nowrap');
    expect(html).toContain('overflow-hidden');
    expect(html).toContain('min-w-0 truncate');
    expect(html).toContain('shrink-0 font-extrabold');
  });
});

describe('Run It Twice (RIT) staged Board 1 & Board 2 winner capsules', () => {
  const board1Result: ShowdownResult = {
    endedByFold: false,
    handResults: [
      {
        playerId: 'p1',
        holeCards: [c('T', 'spades'), c('8', 'spades')],
        handName: 'Straight',
        handDescription: 'Straight, Q-high',
        bestFiveCards: [],
      },
      {
        playerId: 'p0',
        holeCards: [c('A', 'spades'), c('K', 'spades')],
        handName: 'High Card',
        handDescription: 'A High',
        bestFiveCards: [],
      },
    ],
    potPayouts: [{ potId: 'main', potAmount: 10175, winnerIds: ['p1'], payouts: { p1: 10175 } }],
    totalPayouts: { p1: 10175 },
  };

  const board2Result: ShowdownResult = {
    endedByFold: false,
    handResults: [
      {
        playerId: 'p0',
        holeCards: [c('A', 'spades'), c('K', 'spades')],
        handName: 'Two Pair',
        handDescription: 'Two Pair, As & Ks',
        bestFiveCards: [],
      },
      {
        playerId: 'p1',
        holeCards: [c('T', 'spades'), c('8', 'spades')],
        handName: 'Pair',
        handDescription: 'Pair of 8s',
        bestFiveCards: [],
      },
    ],
    potPayouts: [{ potId: 'main', potAmount: 10175, winnerIds: ['p0'], payouts: { p0: 10175 } }],
    totalPayouts: { p0: 10175 },
  };

  const secondBoard: Card[] = [
    c('A', 'clubs'),
    c('K', 'diamonds'),
    c('3', 'hearts'),
    c('4', 'spades'),
    c('5', 'clubs'),
  ];

  it('hides both Board 1 and Board 2 hand ranks before flip reveals (zero-spoiler)', () => {
    const html = renderPlayerList(
      makeState({
        secondBoard,
        showdownResult: board1Result,
        secondShowdownResult: board2Result,
      }),
      makeChoreography({
        settlementRevealed: false,
        board1WinnerRevealed: false,
        board2WinnerRevealed: false,
      })
    );
    expect(html).not.toContain('1组');
    expect(html).not.toContain('2组');
    expect(html).not.toContain('顺子');
    expect(html).not.toContain('两对');
  });

  it('reveals Board 1 rank while keeping Board 2 hidden until Board 2 river flip completes', () => {
    const html = renderPlayerList(
      makeState({
        secondBoard,
        showdownResult: board1Result,
        secondShowdownResult: board2Result,
      }),
      makeChoreography({
        settlementRevealed: false,
        board1WinnerRevealed: true,
        board2WinnerRevealed: false,
      })
    );
    expect(html).toContain('1组');
    expect(html).toContain('Phil Ivey');
    expect(html).toContain('顺子');
    expect(html).toContain('+10,175');
    expect(html).not.toContain('2组');
    expect(html).not.toContain('两对');
  });

  it('renders independent Chinese hand ranks for Board 1 and Board 2 when both revealed', () => {
    const html = renderPlayerList(
      makeState({
        secondBoard,
        showdownResult: board1Result,
        secondShowdownResult: board2Result,
      }),
      makeChoreography({
        settlementRevealed: true,
        board1WinnerRevealed: true,
        board2WinnerRevealed: true,
      })
    );
    expect(html).toContain('1组');
    expect(html).toContain('顺子');
    expect(html).toContain('2组');
    expect(html).toContain('两对');
    expect(html).not.toContain('高牌');
    expect(html).not.toContain('一对');
  });

  it('renders concise split-pot capsule on a RIT board', () => {
    const splitBoard1: ShowdownResult = {
      endedByFold: false,
      handResults: [
        { playerId: 'p0', holeCards: [c('A', 'hearts'), c('2', 'hearts')], handName: 'Flush', handDescription: '', bestFiveCards: [] },
        { playerId: 'p1', holeCards: [c('A', 'diamonds'), c('3', 'diamonds')], handName: 'Flush', handDescription: '', bestFiveCards: [] },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 10176, winnerIds: ['p0', 'p1'], payouts: { p0: 5088, p1: 5088 } },
      ],
      totalPayouts: { p0: 5088, p1: 5088 },
    };

    const html = renderPlayerList(
      makeState({
        secondBoard,
        showdownResult: splitBoard1,
        secondShowdownResult: board2Result,
      }),
      makeChoreography()
    );
    expect(html).toContain('1组 平分');
    expect(html).toContain('同花');
    expect(html).toContain('+5,088');
  });

  it.each([ // CHANGED
    ['equal two-way', [1500, 1500], '+1,500'], // CHANGED
    ['odd-chip two-way', [1501, 1500], '共3,001'], // CHANGED
    ['odd-chip three-way', [1001, 1000, 1000], '共3,001'], // CHANGED
    ['one-chip two-way', [1, 0], '共1'], // CHANGED
    ['extreme odd-chip', [2_000_000_000_000_001, 2_000_000_000_000_000], '共4.0Q'], // CHANGED
  ])('renders the %s split amount in single-board and RIT capsules', (_, shares, amountLabel) => { // CHANGED
    const players = shares.map((_, seatIndex) => makePlayer({ id: `p${seatIndex}`, seatIndex })); // CHANGED
    const winnerIds = players.map((player) => player.id); // CHANGED
    const payouts = Object.fromEntries(winnerIds.map((id, index) => [id, shares[index]])); // CHANGED
    const potAmount = shares.reduce((sum, share) => sum + share, 0); // CHANGED
    const suits = ['spades', 'hearts', 'diamonds'] as const; // CHANGED
    const showdownResult: ShowdownResult = { // CHANGED
      endedByFold: false, // CHANGED
      handResults: players.map((player, index) => ({ // CHANGED
        playerId: player.id, // CHANGED
        holeCards: [c('A', suits[index]), c('K', suits[index])], // CHANGED
        handName: 'Straight', // CHANGED
        handDescription: '', // CHANGED
        bestFiveCards: [], // CHANGED
      })), // CHANGED
      potPayouts: [{ potId: 'main', potAmount, winnerIds, payouts }], // CHANGED
      totalPayouts: payouts, // CHANGED
    }; // CHANGED

    const singleHtml = renderPlayerList(makeState({ players, showdownResult }), makeChoreography()); // CHANGED
    const ritHtml = renderPlayerList( // CHANGED
      makeState({ players, secondBoard, showdownResult, secondShowdownResult: showdownResult }), // CHANGED
      makeChoreography() // CHANGED
    ); // CHANGED
    const singleBanner = singleHtml.match(/<div class="mt-0\.5 flex max-w-\[min\(178px,100%\)\][^>]*>.*?<\/div>/)?.[0] ?? ''; // CHANGED
    const ritBadges = ritHtml.match(/<div class="animate-rit-winner-pop[^>]*>.*?<\/div>/g) ?? []; // CHANGED
    const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' '); // CHANGED
    expect.soft(text(singleBanner)).toBe(`平分 · 顺子 ${amountLabel}`); // CHANGED
    expect(ritBadges.map(text)).toEqual([`1组 平分 · 顺子 ${amountLabel}`, `2组 平分 · 顺子 ${amountLabel}`]); // CHANGED
  }); // CHANGED

  it('renders same-winner-set multi-pot odd-chip totals and equal shares on single-board and RIT capsules', () => {
    const players = [
      makePlayer({ id: 'p0', name: 'Alice', seatIndex: 0 }),
      makePlayer({ id: 'p1', name: 'Bob', seatIndex: 1 }),
    ];
    const oddMultiPot: ShowdownResult = {
      endedByFold: false,
      handResults: [
        { playerId: 'p0', holeCards: [c('A', 'hearts'), c('K', 'hearts')], handName: 'Straight', handDescription: '', bestFiveCards: [] },
        { playerId: 'p1', holeCards: [c('A', 'diamonds'), c('K', 'diamonds')], handName: 'Straight', handDescription: '', bestFiveCards: [] },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 2001, winnerIds: ['p0', 'p1'], payouts: { p0: 1001, p1: 1000 } },
        { potId: 'side-1', potAmount: 2000, winnerIds: ['p0', 'p1'], payouts: { p0: 1000, p1: 1000 } },
      ],
      totalPayouts: { p0: 2001, p1: 2000 },
    };
    const equalMultiPot: ShowdownResult = {
      endedByFold: false,
      handResults: oddMultiPot.handResults,
      potPayouts: [
        { potId: 'main', potAmount: 2000, winnerIds: ['p0', 'p1'], payouts: { p0: 1000, p1: 1000 } },
        { potId: 'side-1', potAmount: 2000, winnerIds: ['p0', 'p1'], payouts: { p0: 1000, p1: 1000 } },
      ],
      totalPayouts: { p0: 2000, p1: 2000 },
    };

    const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' ');
    const singleOddHtml = renderPlayerList(makeState({ players, showdownResult: oddMultiPot }), makeChoreography());
    const singleOddBanner = singleOddHtml.match(/<div class="mt-0\.5 flex max-w-\[min\(178px,100%\)\][^>]*>.*?<\/div>/)?.[0] ?? '';
    expect(text(singleOddBanner)).toBe('平分 · 顺子 共4,001');

    const ritOddHtml = renderPlayerList(
      makeState({ players, secondBoard, showdownResult: oddMultiPot, secondShowdownResult: equalMultiPot }),
      makeChoreography()
    );
    const ritBadges = ritOddHtml.match(/<div class="animate-rit-winner-pop[^>]*>.*?<\/div>/g) ?? [];
    expect(ritBadges.map(text)).toEqual(['1组 平分 · 顺子 共4,001', '2组 平分 · 顺子 +2,000']);
  });

  it('handles side-pot multi-winner with multi-pot scope and full awarded payout', () => {
    const players = [
      makePlayer({ id: 'p0', name: 'Alice', seatIndex: 0 }),
      makePlayer({ id: 'p1', name: 'Bob', seatIndex: 1 }),
      makePlayer({ id: 'p2', name: 'Carol', seatIndex: 2 }),
    ];
    const sidePotResult: ShowdownResult = {
      endedByFold: false,
      handResults: [
        { playerId: 'p0', holeCards: [c('A', 'spades'), c('A', 'hearts')], handName: 'Three of a Kind', handDescription: '', bestFiveCards: [] },
        { playerId: 'p1', holeCards: [c('K', 'spades'), c('K', 'hearts')], handName: 'Pair', handDescription: '', bestFiveCards: [] },
        { playerId: 'p2', holeCards: [c('Q', 'spades'), c('J', 'spades')], handName: 'High Card', handDescription: '', bestFiveCards: [] },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 3000, winnerIds: ['p0'], payouts: { p0: 3000 } },
        { potId: 'side-1', potAmount: 1200, winnerIds: ['p1'], payouts: { p1: 1200 } },
      ],
      totalPayouts: { p0: 3000, p1: 1200 },
    };

    const summary = buildWinnerSummary(sidePotResult, players);
    expect(summary).toEqual({
      names: '多池',
      handNameZh: '三条 等',
      amount: 4200,
      isSplitPot: false,
      isMultiPotSplit: true,
    });
  });

  it('surfaces multi-pot scope and total payout for mixed main-pot split + distinct side-pot winner (single-board & RIT)', () => {
    const players = [
      makePlayer({ id: 'p0', name: 'Alice', seatIndex: 0 }),
      makePlayer({ id: 'p1', name: 'Bob', seatIndex: 1 }),
      makePlayer({ id: 'p2', name: 'Carol', seatIndex: 2 }),
    ];
    const mixedBoard1: ShowdownResult = {
      endedByFold: false,
      handResults: [
        { playerId: 'p0', holeCards: [c('9', 'spades'), c('8', 'spades')], handName: 'Straight', handDescription: '', bestFiveCards: [] },
        { playerId: 'p1', holeCards: [c('9', 'hearts'), c('8', 'hearts')], handName: 'Straight', handDescription: '', bestFiveCards: [] },
        { playerId: 'p2', holeCards: [c('A', 'clubs'), c('A', 'diamonds')], handName: 'Three of a Kind', handDescription: '', bestFiveCards: [] },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 3000, winnerIds: ['p0', 'p1'], payouts: { p0: 1500, p1: 1500 } },
        { potId: 'side-1', potAmount: 4200, winnerIds: ['p2'], payouts: { p2: 4200 } },
      ],
      totalPayouts: { p0: 1500, p1: 1500, p2: 4200 },
    };
    const sameRankMultiPotBoard2: ShowdownResult = {
      endedByFold: false,
      handResults: [
        { playerId: 'p0', holeCards: [c('A', 'spades'), c('K', 'spades')], handName: 'Two Pair', handDescription: '', bestFiveCards: [] },
        { playerId: 'p2', holeCards: [c('A', 'hearts'), c('K', 'hearts')], handName: 'Two Pair', handDescription: '', bestFiveCards: [] },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 2000, winnerIds: ['p0'], payouts: { p0: 2000 } },
        { potId: 'side-1', potAmount: 3000, winnerIds: ['p2'], payouts: { p2: 3000 } },
      ],
      totalPayouts: { p0: 2000, p2: 3000 },
    };

    // Single-board showdown must NOT collapse into `平分 · 顺子 +1,500`
    const singleHtml = renderPlayerList(
      makeState({ players, showdownResult: mixedBoard1 }),
      makeChoreography()
    );
    const singleBanner = singleHtml.match(/<div class="mt-0\.5 flex max-w-\[min\(178px,100%\)\][^>]*>.*?<\/div>/)?.[0] ?? '';
    expect(singleBanner).toContain('多池');
    expect(singleBanner).toContain('顺子 等');
    expect(singleBanner).toContain('+7,200');
    expect(singleBanner).not.toContain('平分');
    expect(singleBanner).not.toContain('+1,500');

    // RIT capsules show multi-pot scope and full awarded total on each board
    const ritHtml = renderPlayerList(
      makeState({
        players,
        secondBoard,
        showdownResult: mixedBoard1,
        secondShowdownResult: sameRankMultiPotBoard2,
      }),
      makeChoreography()
    );
    expect(ritHtml).toContain('1组 多池');
    expect(ritHtml).toContain('顺子 等');
    expect(ritHtml).toContain('+7,200');
    expect(ritHtml).toContain('2组 多池');
    expect(ritHtml).toContain('两对');
    expect(ritHtml).toContain('+5,000');
    expect(ritHtml).not.toContain('两对 等');
  });

  it('formats extreme safe-integer payouts compactly while preserving exact normal payouts', () => {
    expect(formatCompactChipAmount(2390)).toBe('2,390');
    expect(formatCompactChipAmount(999_999)).toBe('999,999');
    expect(formatCompactChipAmount(9_999_999)).toBe('9,999,999');
    expect(formatCompactChipAmount(10_000_000)).toBe('10.0M');
    expect(formatCompactChipAmount(999_949_999)).toBe('999.9M');
    expect(formatCompactChipAmount(999_950_000)).toBe('1.0B');
    expect(formatCompactChipAmount(999_999_999)).toBe('1.0B');
    expect(formatCompactChipAmount(1_000_000_000)).toBe('1.0B');
    expect(formatCompactChipAmount(999_999_999_999)).toBe('1.0T');
    expect(formatCompactChipAmount(4_000_000_000_000_000)).toBe('4.0Q');
    expect(formatCompactChipAmount(Number.MAX_SAFE_INTEGER)).toBe('9.0Q');

    const extremeSingle: ShowdownResult = {
      endedByFold: false,
      handResults: [
        { playerId: 'p0', holeCards: [c('A', 'spades'), c('K', 'spades')], handName: 'Royal Flush', handDescription: '', bestFiveCards: [] },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 4_000_000_000_000_000, winnerIds: ['p0'], payouts: { p0: 4_000_000_000_000_000 } },
      ],
      totalPayouts: { p0: 4_000_000_000_000_000 },
    };
    const extremeRit2: ShowdownResult = {
      endedByFold: false,
      handResults: [
        { playerId: 'p1', holeCards: [c('K', 'spades'), c('K', 'hearts')], handName: 'Four of a Kind', handDescription: '', bestFiveCards: [] },
      ],
      potPayouts: [
        { potId: 'main', potAmount: Number.MAX_SAFE_INTEGER, winnerIds: ['p1'], payouts: { p1: Number.MAX_SAFE_INTEGER } },
      ],
      totalPayouts: { p1: Number.MAX_SAFE_INTEGER },
    };

    const singleHtml = renderPlayerList(makeState({ showdownResult: extremeSingle }), makeChoreography());
    const singleBanner = singleHtml.match(/<div class="mt-0\.5 flex max-w-\[min\(178px,100%\)\][^>]*>.*?<\/div>/)?.[0] ?? '';
    expect(singleBanner).toContain('+4.0Q');
    expect(singleBanner).not.toContain('4,000,000,000,000,000');

    const ritHtml = renderPlayerList(
      makeState({
        secondBoard,
        showdownResult: extremeSingle,
        secondShowdownResult: extremeRit2,
      }),
      makeChoreography()
    );
    const ritBadges = ritHtml.match(/<div class="animate-rit-winner-pop[^>]*>.*?<\/div>/g) ?? [];
    expect(ritBadges).toHaveLength(2);
    expect(ritBadges[0]).toContain('+4.0Q');
    expect(ritBadges[0]).not.toContain('4,000,000,000,000,000');
    expect(ritBadges[1]).toContain('+9.0Q');
    expect(ritBadges[1]).not.toContain('9,007,199,254,740,991');
  });
});
