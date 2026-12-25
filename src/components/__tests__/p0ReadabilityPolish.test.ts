import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_LOCALE, setLocale } from '../../i18n';
import type { Card, PlayerState, SanitizedGameState, ShowdownResult } from '../../engine/types';
import * as tableStore from '../../store/useTableStore';
import { App, NOTICE_AUTO_DISMISS_MS } from '../../App';
import { ActionBar } from '../ActionBar';
import { AllInTableVfxOverlay } from '../AllInVfx';
import { ChipStack } from '../ChipStack';
import { PlayerList } from '../PlayerList';
import * as choreography from '../useTableChoreography';
import type { TableChoreographyState } from '../useTableChoreography';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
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
    holeCards: [makeCard('A', 'spades'), makeCard('K', 'spades')],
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

function makeChoreography(overrides: Partial<TableChoreographyState> = {}): TableChoreographyState {
  return {
    dealtHoleKeys: new Set(),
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
      runItTwiceEnabled: true,
    },
    handNumber: 3,
    phase: 'showdown',
    dealerSeatIndex: 0,
    smallBlindSeatIndex: 1,
    bigBlindSeatIndex: 2,
    activePlayerId: null,
    players: [
      makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, status: 'all_in' }),
      makePlayer({ id: 'p1', name: 'Phil Ivey', seatIndex: 1, isBot: true, status: 'all_in' }),
      makePlayer({ id: 'p2', name: 'Folded Player', seatIndex: 2, isBot: true, status: 'folded' }),
    ],
    communityCards: [
      makeCard('A', 'hearts'),
      makeCard('K', 'hearts'),
      makeCard('Q', 'hearts'),
      makeCard('J', 'hearts'),
      makeCard('T', 'hearts'),
    ],
    secondBoard: [
      makeCard('A', 'hearts'),
      makeCard('K', 'hearts'),
      makeCard('Q', 'hearts'),
      makeCard('2', 'clubs'),
      makeCard('7', 'diamonds'),
    ],
    pots: [{ id: 'main', amount: 10000, eligiblePlayerIds: ['p0', 'p1'], isMain: true }],
    currentHighestBet: 0,
    minRaiseIncrement: 20,
    lastFullBet: 20,
    lastAggressorId: null,
    lastAction: null,
    showdownResult: null,
    secondShowdownResult: null,
    blindLevel: 1,
    handsUntilNextBlind: null,
    tournamentWinnerId: null,
    squidRound: 1,
    lastSquidSettlement: null,
    revealedPlayerIds: [],
    rabbitCards: [],
    runItTwicePrompt: null,
    ...overrides,
  };
}

function renderPlayerList(gameState: SanitizedGameState, choreo: TableChoreographyState) {
  const initialStore = tableStore.useTableStore.getState();
  const hooks = [
    vi.spyOn(choreography, 'useTableChoreography').mockReturnValue(choreo),
    vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
      select({
        ...initialStore,
        mode: 'solo',
        localPlayerId: 'p0',
        gameState,
      })
    ),
  ];
  try {
    return renderToStaticMarkup(React.createElement(PlayerList));
  } finally {
    hooks.forEach((h) => h.mockRestore());
  }
}

describe('P0 table readability & polish', () => {
  beforeEach(() => {
    setLocale('zh-CN', { persist: false });
  });

  afterEach(() => {
    setLocale(DEFAULT_LOCALE, { persist: false });
    vi.restoreAllMocks();
  });

  it('P0-1: renders RIT dual-board cards at 36px width with 11px readable winner capsules and dimmed folded seats', () => {
    const nickname = '一二三四五六七八九十甲乙丙丁戊己'; // CHANGED
    const sr: ShowdownResult = {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p0',
          holeCards: [makeCard('A', 'spades'), makeCard('K', 'spades')],
          handName: 'Royal Flush',
          handDescription: 'Royal Flush',
          bestFiveCards: [],
        },
      ],
      potPayouts: [{ potId: 'main', potAmount: 9_999_999, winnerIds: ['p0'], payouts: { p0: 9_999_999 } }], // CHANGED
      totalPayouts: { p0: 9_999_999 }, // CHANGED
    };
    const state = makeState({ showdownResult: sr, secondShowdownResult: sr }); // CHANGED
    state.players[0].name = nickname; // CHANGED
    const html = renderPlayerList(
      state, // CHANGED
      makeChoreography()
    );

    expect(html).toContain('data-testid="rit-board-1"');
    expect(html).toContain('data-testid="rit-board-2"');
    // Dedicated 36px x 50px RIT cards
    expect(html).toContain('w-[36px]');
    expect(html).toContain('h-[50px]');
    // Winner capsules bumped to 11px and use animate-rit-winner-pop
    const ritBadges = html.match(/<div class="animate-rit-winner-pop[^>]*>.*?<\/div>/g) ?? [];
    expect(ritBadges).toHaveLength(2);
    expect(html).toContain('top-[40%] w-[228px]'); // CHANGED
    expect(html).toContain('max-w-[min(216px,100%)]'); // CHANGED
    for (const badge of ritBadges) { // CHANGED
      expect(badge).toContain('text-[11px]');
      expect(badge).toContain('leading-[14px]');
      expect(badge).toContain('py-px');
      expect(badge).toContain('max-w-full');
      expect(badge).toContain('whitespace-nowrap');
      expect(badge).toContain(`class="min-w-0 truncate">${nickname}</span>`);
      expect(badge).toContain('class="shrink-0 font-extrabold');
      expect(badge).toContain('皇家同花顺');
      expect(badge).toMatch(/class="shrink-0">\s\+9,999,999<\/span>/);
    }
    // Non-participating folded seat is dimmed further during RIT
    expect(html).toContain('opacity-40');
    expect(html).toContain('grayscale-[50%]');
  });

  it('P0-2: renders high-contrast pot capsule and removes decorative center deck stack', () => {
    const potHtml = renderToStaticMarkup(React.createElement(ChipStack, { amount: 2450, variant: 'pot' }));
    expect(potHtml).toContain('data-testid="pot-capsule"');
    expect(potHtml).toContain('bg-black/55');
    expect(potHtml).toContain('text-white/95');
    expect(potHtml).toContain('text-amber-300');
    expect(potHtml).toContain('tabular-nums');
    expect(potHtml).toContain('底池');
    expect(potHtml).toContain('2,450');

    const tableHtml = renderPlayerList(makeState(), makeChoreography());
    expect(tableHtml).not.toContain('aria-label="牌堆"');
    expect(tableHtml).toContain('data-testid="pot-capsule"');
  });

  it('P0-3: positions toast below header in table mode with 2000ms auto-dismiss constant and keeps elimination banner in safe zone', () => {
    expect(NOTICE_AUTO_DISMISS_MS).toBe(2000);

    const initialStore = tableStore.useTableStore.getState();
    const storeSpy = vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
      select({
        ...initialStore,
        mode: 'solo',
        localPlayerId: 'p0',
        gameState: makeState({ secondBoard: null }),
        notices: [{ id: 'n1', level: 'info', message: '全员同意发 2 次！', timestamp: Date.now() }],
      })
    );
    const choreoSpy = vi.spyOn(choreography, 'useTableChoreography').mockReturnValue(makeChoreography());
    try {
      const appHtml = renderToStaticMarkup(React.createElement(App));
      expect(appHtml).toContain('data-testid="toast-container"');
      expect(appHtml).toContain('top-[58px]');
    } finally {
      storeSpy.mockRestore();
      choreoSpy.mockRestore();
    }

    const elimHtml = renderPlayerList(
      makeState(),
      makeChoreography({
        eliminationBanner: {
          key: 'elim-1',
          playerIds: ['p1'],
          playerNames: ['Phil Ivey'],
          displayText: 'Phil Ivey',
        },
      })
    );
    expect(elimHtml).toContain('data-testid="elimination-banner"');
    expect(elimHtml).toContain('top-[18%]');
    expect(elimHtml).not.toContain('top-2.5');
  });

  it('P0-4: localizes elimination banner and seat bust-out / all-in tags to Chinese', () => {
    const html = renderPlayerList(
      makeState({
        players: [
          makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, status: 'all_in' }),
          makePlayer({ id: 'p1', name: 'Phil Ivey', seatIndex: 1, isBot: true, stack: 0, status: 'busted' }),
        ],
      }),
      makeChoreography({
        eliminationBanner: {
          key: 'elim-2',
          playerIds: ['p1'],
          playerNames: ['Phil Ivey'],
          displayText: 'Phil Ivey',
        },
      })
    );

    expect(html).toContain('出局');
    expect(html).not.toContain('ELIMINATED');
    expect(html).toContain('全下');
    expect(html).not.toContain('>All-in<');

    const vfxHtml = renderToStaticMarkup(
      React.createElement(AllInTableVfxOverlay, {
        vfxKey: 'vfx-1',
        playerName: 'Phil Ivey',
        amount: 2500,
        originLeftPct: 50,
        originTopPct: 50,
      })
    );
    expect(vfxHtml).toContain('全下');
    expect(vfxHtml).not.toContain('ALL-IN');

    const initialStore = tableStore.useTableStore.getState();
    const actionState = makeState({
      phase: 'flop',
      secondBoard: null,
      activePlayerId: 'p0',
      currentHighestBet: 200,
      players: [
        makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, status: 'active', stack: 150 }),
        makePlayer({ id: 'p1', name: 'Phil Ivey', seatIndex: 1, isBot: true, status: 'active', stack: 5000, currentBet: 200 }),
      ],
    });
    const storeSpy = vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
      select({
        ...initialStore,
        mode: 'solo',
        localPlayerId: 'p0',
        gameState: actionState,
        getMyLegalActions: () => ({
          canFold: true,
          canCheck: false,
          canCall: false,
          callAmount: 0,
          canBet: false,
          canRaise: false,
          minBet: 0,
          maxBet: 0,
          minRaiseTo: 0,
          maxRaiseTo: 0,
          canAllIn: true,
          allInAmount: 150,
          canReopenRaise: false,
          allowedActions: ['fold', 'all_in'],
        }),
      })
    );
    try {
      const actionBarHtml = renderToStaticMarkup(React.createElement(ActionBar));
      expect(actionBarHtml).toContain('全下');
      expect(actionBarHtml).not.toContain('All-in');
      expect(actionBarHtml).not.toContain('ALL-IN');
    } finally {
      storeSpy.mockRestore();
    }
  });
});
