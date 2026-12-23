import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card, PlayerState, SanitizedGameState, ShowdownResult } from '../../engine/types';
import { buildWinnerSummary, translateHandName } from '../../lib/handRankLabels';
import { localizeCoachAdvice } from '../../lib/coachAdviceLabels';
import { getPhaseLabel } from '../../lib/phaseLabels';
import { buildNetworkError } from '../../network';
import * as tableStore from '../../store/useTableStore';
import { Lobby } from '../../components/Lobby';
import { NetworkErrorModal } from '../../components/NetworkErrorModal';
import { PlayerList } from '../../components/PlayerList';
import { SettingsModal } from '../../components/SettingsModal';
import {
  TableChoreographyContext,
  type TableChoreographyState,
} from '../../components/useTableChoreography';
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  getLocale,
  hydrateLocale,
  normalizeLocale,
  setLocale,
  t,
} from '../index';
import { en } from '../en';
import { zh } from '../zh';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  useLayoutEffect: () => {},
}));

const CJK_RE = /[\u4e00-\u9fff]/;

function c(rank: Card['rank'], suit: Card['suit']): Card {
  return { rank, suit };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 'p0',
    name: 'Alice',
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
    pots: [{ id: 'main', amount: 1500, eligiblePlayerIds: ['p0', 'p1'], isMain: true }],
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

const originalChromeDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'chrome');
const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'localStorage'
);

beforeEach(() => {
  setLocale(DEFAULT_LOCALE, { persist: false });
});

afterEach(() => {
  vi.restoreAllMocks();
  setLocale(DEFAULT_LOCALE, { persist: false });
  if (originalChromeDescriptor) {
    Object.defineProperty(globalThis, 'chrome', originalChromeDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'chrome');
  }
  if (originalLocalStorageDescriptor) {
    Object.defineProperty(globalThis, 'localStorage', originalLocalStorageDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

describe('i18n dictionary parity', () => {
  it('has identical key sets with zero empty strings in zh-CN and en', () => {
    const zhKeys = Object.keys(zh).sort();
    const enKeys = Object.keys(en).sort();

    expect(enKeys).toEqual(zhKeys);

    for (const key of zhKeys as Array<keyof typeof zh>) {
      expect(zh[key].trim().length, `zh empty for ${key}`).toBeGreaterThan(0);
      expect(en[key].trim().length, `en empty for ${key}`).toBeGreaterThan(0);
    }
  });

  it('contains zero CJK characters in en dictionary except native 简体中文 label', () => {
    const offenders: string[] = [];
    for (const [key, value] of Object.entries(en)) {
      if (key === 'settings.langZh') {
        expect(value).toBe('简体中文');
        continue;
      }
      if (CJK_RE.test(value)) {
        offenders.push(`${key}: ${value}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('interpolates parameters cleanly in both locales', () => {
    expect(t('action.call', { amount: 250 }, 'zh-CN')).toBe('跟注 250');
    expect(t('action.call', { amount: 250 }, 'en')).toBe('Call 250');
    expect(t('netError.roomCode', { code: 'AB34' }, 'en')).toBe('Room: AB34');
  });
});

describe('i18n locale persistence & hydration', () => {
  it('defaults to zh-CN and rejects invalid values', () => {
    expect(getLocale()).toBe('zh-CN');
    expect(normalizeLocale(undefined)).toBe('zh-CN');
    expect(normalizeLocale('fr')).toBe('zh-CN');
    expect(normalizeLocale('en')).toBe('en');
  });

  it('persists locale to chrome.storage.local and restores via hydrateLocale', async () => {
    const store = new Map<string, unknown>();
    Object.defineProperty(globalThis, 'chrome', {
      value: {
        storage: {
          local: {
            get: async (key: string) => ({ [key]: store.get(key) }),
            set: async (items: Record<string, unknown>) => {
              for (const [k, v] of Object.entries(items)) {
                store.set(k, v);
              }
            },
          },
        },
      },
      configurable: true,
      writable: true,
    });

    setLocale('en');
    await Promise.resolve();
    expect(store.get(LOCALE_STORAGE_KEY)).toBe('en');
    expect(getLocale()).toBe('en');

    // Simulate cold restart
    setLocale('zh-CN', { persist: false });
    expect(getLocale()).toBe('zh-CN');

    const restored = await hydrateLocale();
    expect(restored).toBe('en');
    expect(getLocale()).toBe('en');
  });

  it('falls back to localStorage when chrome.storage.local is unavailable', async () => {
    const lsMap = new Map<string, string>();
    Reflect.deleteProperty(globalThis, 'chrome');
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => lsMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          lsMap.set(k, v);
        },
      },
      configurable: true,
      writable: true,
    });

    setLocale('en');
    await Promise.resolve();
    expect(lsMap.get(LOCALE_STORAGE_KEY)).toBe('"en"');

    setLocale('zh-CN', { persist: false });
    expect(await hydrateLocale()).toBe('en');
  });
});

describe('UI locale switching (zero leftover Chinese in English mode)', () => {
  it('renders Lobby in zh-CN and en with Settings button', () => {
    setLocale('zh-CN', { persist: false });
    const zhHtml = renderToStaticMarkup(React.createElement(Lobby));
    expect(zhHtml).toContain('data-testid="settings-button"');
    expect(zhHtml).toContain('开始游戏');
    expect(zhHtml).toContain('设置');

    setLocale('en', { persist: false });
    const enHtml = renderToStaticMarkup(React.createElement(Lobby));
    expect(enHtml).toContain('data-testid="settings-button"');
    expect(enHtml).toContain('Start Game');
    expect(enHtml).toContain('Play with Friends');
    expect(enHtml).toContain('Tutorial');
    expect(enHtml).toContain('Settings');
    expect(CJK_RE.test(enHtml)).toBe(false);
  });

  it('renders SettingsModal with native 简体中文 and English radio buttons', () => {
    setLocale('en', { persist: false });
    const html = renderToStaticMarkup(
      React.createElement(SettingsModal, { onClose: vi.fn() })
    );
    expect(html).toContain('data-testid="settings-modal"');
    expect(html).toContain('Language');
    expect(html).toContain('简体中文');
    expect(html).toContain('English');
    // Only the intentional native label 简体中文 should contain CJK
    expect(CJK_RE.test(html.replace('简体中文', ''))).toBe(false);
  });

  it('renders all 5 NetworkErrorModal errors in English with zero CJK', () => {
    setLocale('en', { persist: false });
    const codes = [
      'relay_unreachable',
      'join_timeout',
      'handshake_timeout',
      'ice_failed',
      'host_disconnected',
    ] as const;

    for (const code of codes) {
      const error = buildNetworkError(code, 'AB34');
      const html = renderToStaticMarkup(
        React.createElement(NetworkErrorModal, {
          error,
          onRetry: vi.fn(),
          onBackToLobby: vi.fn(),
        })
      );
      expect(html).toContain('Retry');
      expect(html).toContain('Back to Lobby');
      expect(html).toContain('Room: AB34');
      expect(CJK_RE.test(html)).toBe(false);
    }
  });

  it('translates handRankLabels, buildWinnerSummary, and phaseLabels in English', () => {
    expect(translateHandName('Royal Flush', 'en')).toBe('Royal Flush');
    expect(translateHandName('Two Pair', 'en')).toBe('Two Pair');
    expect(translateHandName('Pair', 'en')).toBe('One Pair');
    expect(getPhaseLabel('preflop', 'en')).toBe('Preflop');
    expect(getPhaseLabel('showdown', 'en')).toBe('Showdown');

    const splitResult: ShowdownResult = {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p0',
          holeCards: [c('A', 'hearts'), c('2', 'hearts')],
          handName: 'Flush',
          handDescription: '',
          bestFiveCards: [],
        },
        {
          playerId: 'p1',
          holeCards: [c('A', 'diamonds'), c('3', 'diamonds')],
          handName: 'Flush',
          handDescription: '',
          bestFiveCards: [],
        },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 1001, winnerIds: ['p0', 'p1'], payouts: { p0: 501, p1: 500 } },
      ],
      totalPayouts: { p0: 501, p1: 500 },
    };
    const summary = buildWinnerSummary(
      splitResult,
      [makePlayer({ id: 'p0' }), makePlayer({ id: 'p1' })],
      'en'
    );
    expect(summary?.names).toBe('Split');
    expect(summary?.handNameZh).toBe('Flush');
  });

  it('renders PlayerList showdown + RIT capsules in English with zero CJK', () => {
    setLocale('en', { persist: false });
    const showdownResult: ShowdownResult = {
      endedByFold: false,
      handResults: [
        {
          playerId: 'p0',
          holeCards: [c('A', 'spades'), c('K', 'spades')],
          handName: 'Royal Flush',
          handDescription: '',
          bestFiveCards: [],
        },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 2000, winnerIds: ['p0'], payouts: { p0: 2000 } },
      ],
      totalPayouts: { p0: 2000 },
    };

    vi.spyOn(tableStore, 'useTableStore').mockImplementation(((
      selector: (s: unknown) => unknown
    ) =>
      selector({
        gameState: makeState({
          secondBoard: [
            c('A', 'clubs'),
            c('K', 'diamonds'),
            c('3', 'hearts'),
            c('4', 'spades'),
            c('5', 'clubs'),
          ],
          showdownResult,
          secondShowdownResult: showdownResult,
        }),
        dealSeq: 1,
        localPlayerId: 'p0',
        mode: 'solo',
        hostOffline: false,
        connectionPhase: null,
        activeEmotes: {},
        turnDeadlineAt: null,
        runItTwiceDeadlineAt: null,
        submitRunItTwiceVote: vi.fn(),
      })) as typeof tableStore.useTableStore);

    const html = renderToStaticMarkup(
      React.createElement(
        TableChoreographyContext.Provider,
        { value: makeChoreography() },
        React.createElement(PlayerList)
      )
    );
    expect(html).toContain('Pot');
    expect(html).toContain('Royal Flush');
    expect(html).toContain('Board 1');
    expect(html).toContain('Board 2');
    expect(CJK_RE.test(html)).toBe(false);
  });

  it('uses compact English RIT labels (Multi, Split, Tot) to prevent 214px capsule overflow', () => {
    setLocale('en', { persist: false });
    const players = [
      makePlayer({ id: 'p0', name: 'ABCDEFGHIJKLMNOP', seatIndex: 0 }),
      makePlayer({ id: 'p1', name: 'Villain', seatIndex: 1 }),
      makePlayer({ id: 'p2', name: 'Carol', seatIndex: 2 }),
    ];
    const multiPotResult: ShowdownResult = {
      endedByFold: false,
      handResults: [
        { playerId: 'p0', holeCards: [c('A', 'spades'), c('K', 'spades')], handName: 'Royal Flush', handDescription: '', bestFiveCards: [] },
        { playerId: 'p1', holeCards: [c('Q', 'spades'), c('J', 'spades')], handName: 'Straight Flush', handDescription: '', bestFiveCards: [] },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 5_000_000, winnerIds: ['p0'], payouts: { p0: 5_000_000 } },
        { potId: 'side-1', potAmount: 4_999_999, winnerIds: ['p1'], payouts: { p1: 4_999_999 } },
      ],
      totalPayouts: { p0: 5_000_000, p1: 4_999_999 },
    };
    const oddSplitResult: ShowdownResult = {
      endedByFold: false,
      handResults: [
        { playerId: 'p0', holeCards: [c('A', 'spades'), c('K', 'spades')], handName: 'Straight Flush', handDescription: '', bestFiveCards: [] },
        { playerId: 'p1', holeCards: [c('Q', 'hearts'), c('J', 'hearts')], handName: 'Straight Flush', handDescription: '', bestFiveCards: [] },
      ],
      potPayouts: [
        { potId: 'main', potAmount: 9_999_999, winnerIds: ['p0', 'p1'], payouts: { p0: 5_000_000, p1: 4_999_999 } },
      ],
      totalPayouts: { p0: 5_000_000, p1: 4_999_999 },
    };

    const summary = buildWinnerSummary(multiPotResult, players, 'en');
    expect(summary?.names).toBe('Multi');
    expect(summary?.handNameZh).toBe('Royal Flush+');

    vi.spyOn(tableStore, 'useTableStore').mockImplementation(((
      selector: (s: unknown) => unknown
    ) =>
      selector({
        gameState: makeState({
          players,
          secondBoard: [
            c('A', 'clubs'),
            c('K', 'diamonds'),
            c('3', 'hearts'),
            c('4', 'spades'),
            c('5', 'clubs'),
          ],
          showdownResult: multiPotResult,
          secondShowdownResult: oddSplitResult,
        }),
        dealSeq: 1,
        localPlayerId: 'p0',
        mode: 'solo',
        hostOffline: false,
        connectionPhase: null,
        activeEmotes: {},
        turnDeadlineAt: null,
        runItTwiceDeadlineAt: null,
        submitRunItTwiceVote: vi.fn(),
      })) as typeof tableStore.useTableStore);

    const html = renderToStaticMarkup(
      React.createElement(
        TableChoreographyContext.Provider,
        { value: makeChoreography() },
        React.createElement(PlayerList)
      )
    );
    expect(html).toContain('B1 Multi');
    expect(html).toContain('Royal Flush+');
    expect(html).toContain('B2 Split');
    expect(html).toContain('Tot 9,999,999');
    expect(html).toContain('text-[10px]');
    expect(CJK_RE.test(html)).toBe(false);
  });

  it('localizes AI Coach advice cleanly in English with zero CJK leakage', () => {
    const preflopAdvice = {
      recommendedAction: { type: 'raise' as const, amount: 60 },
      actionLabel: '加注至 60',
      equityPercent: 68,
      handLabel: '同花 A 高牌',
      reason: '持有同花 A 高牌，在后位胜率领先（约 68%），主动加注可夺取底池主动权。',
    };
    const enPreflop = localizeCoachAdvice(preflopAdvice, 'en');
    expect(enPreflop.actionLabel).toBe('Raise 60');
    expect(enPreflop.handLabel).toBe('Suited Ace-High');
    expect(enPreflop.reason).toContain('Suited Ace-High');
    expect(enPreflop.reason).toContain('68%');
    expect(CJK_RE.test(JSON.stringify(enPreflop))).toBe(false);

    const postflopAdvice = {
      recommendedAction: { type: 'call' as const },
      actionLabel: '跟注 120',
      equityPercent: 54,
      handLabel: '顶对+同花听牌',
      reason: '持有顶对+同花听牌胜率约 54%且带强力听牌，跟注 120 符合底池赔率。',
    };
    const enPostflop = localizeCoachAdvice(postflopAdvice, 'en');
    expect(enPostflop.actionLabel).toBe('Call 120');
    expect(enPostflop.handLabel).toBe('Top Pair + Flush Draw');
    expect(enPostflop.reason).toContain('strong draw');
    expect(CJK_RE.test(JSON.stringify(enPostflop))).toBe(false);

    // Chinese mode keeps original advice unchanged
    expect(localizeCoachAdvice(preflopAdvice, 'zh-CN')).toBe(preflopAdvice);
  });

  it('syncs document.documentElement.lang when setLocale and hydrateLocale run', async () => {
    const originalDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const mockDoc = { documentElement: { lang: 'zh-CN' } };
    Object.defineProperty(globalThis, 'document', {
      value: mockDoc,
      configurable: true,
      writable: true,
    });
    const lsMap = new Map<string, string>();
    Reflect.deleteProperty(globalThis, 'chrome');
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => lsMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          lsMap.set(k, v);
        },
      },
      configurable: true,
      writable: true,
    });

    try {
      setLocale('en');
      expect(mockDoc.documentElement.lang).toBe('en');

      setLocale('zh-CN', { persist: false });
      expect(mockDoc.documentElement.lang).toBe('zh-CN');

      await hydrateLocale();
      expect(mockDoc.documentElement.lang).toBe('en');
    } finally {
      if (originalDoc) {
        Object.defineProperty(globalThis, 'document', originalDoc);
      } else {
        Reflect.deleteProperty(globalThis, 'document');
      }
    }
  });
});
