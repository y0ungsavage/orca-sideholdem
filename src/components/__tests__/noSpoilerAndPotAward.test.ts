import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_LOCALE, setLocale } from '../../i18n';
import { App } from '../../App'; // CHANGED
import * as soundEngine from '../../audio/soundEngine';
import type { Card, PlayerState, SanitizedGameState } from '../../engine/types';
import * as tableStore from '../../store/useTableStore';
import { ActionBar } from '../ActionBar';
import { PlayerList } from '../PlayerList';
import {
  POT_AWARD_FLIGHT_MS,
  POT_AWARD_RUNOUT_BEAT_MS,
  POT_AWARD_STAGGER_MS,
  TableChoreographyContext,
  aggregatePotAwards,
  createChoreographyController,
  getDisplayStack,
  useTableChoreography,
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
    stack: 2000,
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
      startingStack: 2000,
      rebuyAmount: 2000,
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
    pots: [{ id: 'main', amount: 4000, eligiblePlayerIds: ['p0', 'p1'], isMain: true }],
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

const FIVE_CARDS: Card[] = [
  makeCard('2', 'clubs'),
  makeCard('7', 'diamonds'),
  makeCard('9', 'hearts'),
  makeCard('J', 'spades'),
  makeCard('Q', 'clubs'),
];

const SECOND_FIVE_CARDS: Card[] = [
  makeCard('3', 'hearts'),
  makeCard('5', 'clubs'),
  makeCard('8', 'spades'),
  makeCard('T', 'diamonds'),
  makeCard('K', 'hearts'),
];

// CHANGED: Render the live App tree against the controller's current reveal state.
function renderRunoutApp(controller: ReturnType<typeof createChoreographyController>) {
  return renderToStaticMarkup(
    React.createElement(
      TableChoreographyContext.Provider,
      { value: controller.getState() },
      React.createElement(App)
    )
  );
}

describe('Zero-spoiler all-in runout & pot-to-winner award choreography', () => {
  beforeEach(() => {
    setLocale('zh-CN', { persist: false });
    vi.useFakeTimers();
  });

  afterEach(() => {
    setLocale(DEFAULT_LOCALE, { persist: false });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('masks settlement, freezes stacks, and defers elimination + pot award until final River flip completes', () => {
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {});
    const playAwardSpy = vi.spyOn(soundEngine, 'playPotAward').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    try {
      // Hand 1 preflop
      controller.update(makeState({ handNumber: 1, phase: 'preflop' }), 'solo', 1, 'p0');
      vi.advanceTimersByTime(1500);
      expect(controller.getState().settlementRevealed).toBe(true);

      // All-in preflop -> engine jumps straight to showdown with 5 community cards
      // Hero (p0) wins 4000, Alice (p1) busts (0 chips)
      const showdownState = makeState({
        handNumber: 1,
        phase: 'showdown',
        communityCards: FIVE_CARDS,
        players: [
          makePlayer({
            id: 'p0',
            name: 'Hero',
            seatIndex: 0,
            stack: 4000,
            totalCommitted: 2000,
            status: 'all_in',
            isDealer: true,
          }),
          makePlayer({
            id: 'p1',
            name: 'Alice',
            seatIndex: 1,
            isBot: true,
            stack: 0,
            totalCommitted: 2000,
            status: 'busted',
            holeCards: [makeCard('K', 'hearts'), makeCard('Q', 'hearts')],
            isSmallBlind: true,
          }),
          makePlayer({
            id: 'p2',
            name: 'Bob',
            seatIndex: 2,
            isBot: true,
            stack: 2000,
            status: 'folded',
            holeCards: null,
            isBigBlind: true,
          }),
        ],
        showdownResult: {
          endedByFold: false,
          handResults: [
            {
              playerId: 'p0',
              holeCards: [makeCard('A'), makeCard('K')],
              handName: '高牌 A',
              handDescription: '高牌 A',
              bestFiveCards: FIVE_CARDS,
            },
          ],
          potPayouts: [
            {
              potId: 'main',
              potAmount: 4000,
              winnerIds: ['p0'],
              payouts: { p0: 4000 },
            },
          ],
          totalPayouts: { p0: 4000 },
        },
      });

      controller.update(showdownState, 'solo', 1, 'p0');

      // Immediately after transition: Flop/Turn/River are still running -> masked!
      const masked = controller.getState();
      expect(masked.settlementRevealed).toBe(false);
      expect(masked.potAwardKey).toBeNull();
      expect(masked.potAwarded).toBe(false);
      expect(masked.newlyEliminatedIds.size).toBe(0);
      expect(playElimSpy).not.toHaveBeenCalled();
      expect(playAwardSpy).not.toHaveBeenCalled();

      // Verify UI components respect the mask (no spoilers in PlayerList or ActionBar)
      const initialStore = tableStore.useTableStore.getState();
      const storeSpy = vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
        select({
          ...initialStore,
          mode: 'solo',
          localPlayerId: 'p0',
          dealSeq: 1,
          gameState: showdownState,
        })
      );

      const maskedHtml = renderToStaticMarkup(
        React.createElement(
          TableChoreographyContext.Provider,
          { value: masked },
          React.createElement(
            React.Fragment,
            null,
            React.createElement(PlayerList),
            React.createElement(ActionBar)
          )
        )
      );

      expect(maskedHtml).toContain('跑马发牌中…');
      expect(maskedHtml).not.toContain('摊牌结算完成');
      expect(maskedHtml).not.toContain('下一手');
      expect(maskedHtml).not.toContain('+4,000');
      expect(maskedHtml).not.toContain('ELIMINATED');
      expect(maskedHtml).not.toContain('>出局<');
      // Hero's pre-settlement stack was 0 (all-in), NOT 4,000
      expect(maskedHtml).toContain('你的积分: <span class="font-semibold text-amber-300">0</span>');
      expect(maskedHtml).not.toContain('你的积分: <span class="font-semibold text-amber-300">4,000</span>');

      // Advance halfway (during Turn/River) -> still masked
      vi.advanceTimersByTime(4000);
      expect(controller.getState().settlementRevealed).toBe(false);
      expect(playElimSpy).not.toHaveBeenCalled();
      expect(playAwardSpy).not.toHaveBeenCalled();

      // Advance to exact River settle (120ms remaining hole deal + 6720ms runout = 6840ms)
      vi.advanceTimersByTime(2840);
      const revealed = controller.getState();
      expect(revealed.settlementRevealed).toBe(true);
      expect(playElimSpy).toHaveBeenCalledTimes(1);
      expect(revealed.newlyEliminatedIds.has('p1')).toBe(true);
      expect(revealed.eliminationBanner?.playerIds).toEqual(['p1']);
      expect(playAwardSpy).not.toHaveBeenCalled();

      // Pot award fires after POT_AWARD_RUNOUT_BEAT_MS
      vi.advanceTimersByTime(POT_AWARD_RUNOUT_BEAT_MS);
      const awarding = controller.getState();
      expect(playAwardSpy).toHaveBeenCalledTimes(1);
      expect(awarding.potAwardKey).toBe('award-1:1');
      expect(awarding.potAwardTargets).toEqual([
        { playerId: 'p0', amount: 4000, delayMs: 0 },
      ]);
      expect(awarding.potAwarded).toBe(true);

      // Rendered UI after reveal shows winner banner, stack, and 下一手
      const revealedHtml = renderToStaticMarkup(
        React.createElement(
          TableChoreographyContext.Provider,
          { value: awarding },
          React.createElement(
            React.Fragment,
            null,
            React.createElement(PlayerList),
            React.createElement(ActionBar)
          )
        )
      );
      expect(revealedHtml).toContain('摊牌结算完成');
      expect(revealedHtml).toContain('下一手');
      expect(revealedHtml).toContain('+4,000');
      expect(revealedHtml).toContain('出局');
      expect(revealedHtml).not.toContain('ELIMINATED');
      storeSpy.mockRestore();

      // Cleanup after flight duration
      vi.advanceTimersByTime(POT_AWARD_FLIGHT_MS + 100);
      expect(controller.getState().potAwardKey).toBeNull();
      expect(controller.getState().potAwardTargets).toEqual([]);
      expect(controller.getState().potAwarded).toBe(true);
    } finally {
      controller.dispose();
    }
  });

  it('holds settlementRevealed=false until Board 2 River completes in Run It Twice', () => {
    const playAwardSpy = vi.spyOn(soundEngine, 'playPotAward').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    try {
      controller.update(makeState({ handNumber: 1, phase: 'preflop' }), 'solo', 1, 'p0');
      vi.advanceTimersByTime(1500);

      const ritShowdown = makeState({
        handNumber: 1,
        phase: 'showdown',
        communityCards: FIVE_CARDS,
        secondBoard: SECOND_FIVE_CARDS,
        players: [
          makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 4000, status: 'all_in' }),
          makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, stack: 2000, status: 'all_in' }),
        ],
        showdownResult: {
          endedByFold: false,
          handResults: [],
          potPayouts: [],
          totalPayouts: { p0: 2000 },
        },
        secondShowdownResult: {
          endedByFold: false,
          handResults: [],
          potPayouts: [],
          totalPayouts: { p1: 2000 },
        },
      });

      controller.update(ritShowdown, 'solo', 1, 'p0');
      expect(controller.getState().settlementRevealed).toBe(false);
      expect(controller.getState().board1WinnerRevealed).toBe(false);
      expect(controller.getState().board2WinnerRevealed).toBe(false);

      // At Board 1 River flip START (6420ms), Board 1 winner must NOT be revealed yet
      vi.advanceTimersByTime(6450);
      expect(controller.getState().board1WinnerRevealed).toBe(false);
      expect(controller.getState().board2WinnerRevealed).toBe(false);
      expect(controller.getState().settlementRevealed).toBe(false);

      // After Board 1 River 1080ms flip finishes (7500ms total), Board 1 winner reveals
      vi.advanceTimersByTime(1100);
      expect(controller.getState().board1WinnerRevealed).toBe(true);
      expect(controller.getState().board2WinnerRevealed).toBe(false);
      expect(controller.getState().settlementRevealed).toBe(false);
      expect(playAwardSpy).not.toHaveBeenCalled();

      // After Board 2 River 1080ms flip finishes (13420ms total), Board 2 winner pops BEFORE settlementRevealed
      vi.advanceTimersByTime(6000);
      expect(controller.getState().board1WinnerRevealed).toBe(true);
      expect(controller.getState().board2WinnerRevealed).toBe(true);
      expect(controller.getState().settlementRevealed).toBe(false);
      expect(playAwardSpy).not.toHaveBeenCalled();

      // After ~380ms Board 2 pop beat (13800ms total), settlement reveals & multi-winner pot award fires
      vi.advanceTimersByTime(350);
      expect(controller.getState().board1WinnerRevealed).toBe(true);
      expect(controller.getState().board2WinnerRevealed).toBe(true);
      expect(controller.getState().settlementRevealed).toBe(true);
      expect(playAwardSpy).not.toHaveBeenCalled();

      vi.advanceTimersByTime(POT_AWARD_RUNOUT_BEAT_MS);
      expect(playAwardSpy).toHaveBeenCalledTimes(1);
      expect(controller.getState().potAwardTargets).toEqual([
        { playerId: 'p0', amount: 2000, delayMs: 0 },
        { playerId: 'p1', amount: 2000, delayMs: POT_AWARD_STAGGER_MS },
      ]);
    } finally {
      controller.dispose();
    }
  });

  // CHANGED: Observe the settlement flag at the instant the elimination sound fires.
  it('keeps the original dual-board settlement beat and eliminates only after reveal on duplicate snapshots', () => {
    const controller = createChoreographyController(() => {}, () => false);
    const playElimSpy = vi.spyOn(soundEngine, 'playElimination').mockImplementation(() => {
      expect(controller.getState().settlementRevealed).toBe(true);
    });
    const before = makeState();
    const winner = { endedByFold: false, handResults: [], potPayouts: [], totalPayouts: { p0: 2000 } };
    const showdown = makeState({
      phase: 'showdown',
      communityCards: FIVE_CARDS,
      secondBoard: SECOND_FIVE_CARDS,
      showdownResult: winner,
      secondShowdownResult: winner,
      players: before.players.map((player) =>
        player.id === 'p1' ? { ...player, stack: 0, status: 'busted' } : player
      ),
    });

    try {
      controller.update(before, 'guest', 1, 'p1');
      controller.update(showdown, 'guest', 1, 'p1');
      while (!controller.getState().board2WinnerRevealed && vi.getTimerCount() > 0) {
        vi.advanceTimersToNextTimer();
      }
      expect(controller.getState().board2WinnerRevealed).toBe(true);
      expect(controller.getState().settlementRevealed).toBe(false);

      vi.advanceTimersByTime(200);
      controller.update(showdown, 'guest', 1, 'p1');
      vi.advanceTimersByTime(179); // 1 ms before the original 380 ms reveal.
      expect(controller.getState().settlementRevealed).toBe(false);
      expect(controller.getState().eliminationBanner).toBeNull();
      expect(playElimSpy).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(controller.getState().settlementRevealed).toBe(true);
      expect(controller.getState().eliminationBanner?.playerIds).toEqual(['p1']);
      expect(playElimSpy).toHaveBeenCalledTimes(1);
      controller.update(showdown, 'guest', 1, 'p1');
      vi.runAllTimers();
      expect(controller.getState().settlementRevealed).toBe(true);
      expect(playElimSpy).toHaveBeenCalledTimes(1);
    } finally {
      controller.dispose();
    }
  });

  // CHANGED: Static rendering runs the hook without flushing its effects.
  it.each(['showdown', 'hand_end'])('renders a settled dual-board %s join face-up before effects', (phase) => {
    const settled = makeState({
      phase: phase as SanitizedGameState['phase'],
      communityCards: FIVE_CARDS,
      secondBoard: SECOND_FIVE_CARDS,
    });

    function InitialJoin() {
      const state = useTableChoreography(settled, 'guest', 1, 'p0');
      expect(state.communitySlots).toEqual(Array(5).fill('faceup'));
      expect(state.secondCommunitySlots).toEqual(Array(5).fill('faceup'));
      expect(state.board1WinnerRevealed).toBe(true);
      expect(state.board2WinnerRevealed).toBe(true);
      expect(state.settlementRevealed).toBe(true);
      return null;
    }

    renderToStaticMarkup(React.createElement(InitialJoin));
    expect(vi.getTimerCount()).toBe(0);
  });

  // CHANGED: The controller must preserve both boards when the initial effect runs.
  it.each(['showdown', 'hand_end'])('keeps a settled dual-board %s join visible after initialization', (phase) => {
    const controller = createChoreographyController(() => {}, () => false);
    try {
      const settledDualShowdown = makeState({
        handNumber: 3,
        phase: phase as SanitizedGameState['phase'], // CHANGED
        communityCards: FIVE_CARDS,
        secondBoard: SECOND_FIVE_CARDS,
        players: [
          makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 4000, status: 'all_in' }),
          makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, stack: 0, status: 'busted' }),
        ],
        showdownResult: {
          endedByFold: false,
          handResults: [],
          potPayouts: [],
          totalPayouts: { p0: 2000 },
        },
        secondShowdownResult: {
          endedByFold: false,
          handResults: [],
          potPayouts: [],
          totalPayouts: { p0: 2000 },
        },
      });

      controller.update(settledDualShowdown, 'guest', 1, 'p0');
      const s = controller.getState();
      expect(s.communitySlots).toEqual(['faceup', 'faceup', 'faceup', 'faceup', 'faceup']);
      expect(s.secondCommunitySlots).toEqual(['faceup', 'faceup', 'faceup', 'faceup', 'faceup']);
      expect(s.board1WinnerRevealed).toBe(true);
      expect(s.board2WinnerRevealed).toBe(true);
      expect(s.settlementRevealed).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      controller.dispose();
    }
  });

  it('reveals immediately on fold-out win and under prefers-reduced-motion with zero lingering timers', () => {
    const playAwardSpy = vi.spyOn(soundEngine, 'playPotAward').mockImplementation(() => {});

    // 1. Fold-out win (normal motion)
    const controller = createChoreographyController(() => {}, () => false);
    try {
      controller.update(makeState({ handNumber: 1, phase: 'preflop' }), 'solo', 1, 'p0');
      vi.advanceTimersByTime(1500);

      const foldWin = makeState({
        handNumber: 1,
        phase: 'showdown',
        communityCards: [],
        showdownResult: {
          endedByFold: true,
          handResults: [],
          potPayouts: [],
          totalPayouts: { p0: 60 },
        },
      });
      controller.update(foldWin, 'solo', 1, 'p0');

      expect(controller.getState().settlementRevealed).toBe(true);
      expect(controller.getState().potAwardKey).toBe('award-1:1');
      expect(controller.getState().potAwardTargets).toEqual([
        { playerId: 'p0', amount: 60, delayMs: 0 },
      ]);
      expect(playAwardSpy).toHaveBeenCalledTimes(1);

      // Re-rendering / calling update again must NOT re-trigger pot award
      controller.update({ ...foldWin }, 'solo', 1, 'p0');
      expect(playAwardSpy).toHaveBeenCalledTimes(1);
    } finally {
      controller.dispose();
    }

    // 2. prefers-reduced-motion: immediate reveal, no flight state, zero timers
    playAwardSpy.mockClear();
    const reducedController = createChoreographyController(() => {}, () => true);
    try {
      reducedController.update(makeState({ handNumber: 2, phase: 'preflop' }), 'solo', 1, 'p0');
      reducedController.update(
        makeState({
          handNumber: 2,
          phase: 'showdown',
          communityCards: FIVE_CARDS,
          showdownResult: {
            endedByFold: false,
            handResults: [],
            potPayouts: [],
            totalPayouts: { p0: 4000 },
          },
        }),
        'solo',
        1,
        'p0'
      );

      expect(reducedController.getState().settlementRevealed).toBe(true);
      expect(reducedController.getState().potAwardKey).toBeNull();
      expect(reducedController.getState().potAwardTargets).toEqual([]);
      expect(reducedController.getState().potAwarded).toBe(true);
      expect(playAwardSpy).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      reducedController.dispose();
    }
  });

  it('does not trigger pot award on mid-hand join of an already-settled hand and cleans up timers on new hand / dispose', () => {
    const playAwardSpy = vi.spyOn(soundEngine, 'playPotAward').mockImplementation(() => {});
    const controller = createChoreographyController(() => {}, () => false);

    try {
      // Guest joins directly at showdown (already settled hand)
      const alreadySettled = makeState({
        handNumber: 3,
        phase: 'showdown',
        communityCards: FIVE_CARDS,
        showdownResult: {
          endedByFold: true,
          handResults: [],
          potPayouts: [],
          totalPayouts: { p1: 500 },
        },
      });
      controller.update(alreadySettled, 'guest', 1, 'p0');
      expect(playAwardSpy).not.toHaveBeenCalled();
      expect(controller.getState().potAwardKey).toBeNull();
      expect(controller.getState().potAwarded).toBe(true);

      // Start Hand 4 -> resets potAwarded cleanly, then fold-win starts a flight, then dispose clears timers
      controller.update(makeState({ handNumber: 4, phase: 'preflop' }), 'guest', 1, 'p0');
      vi.advanceTimersByTime(1500);
      expect(controller.getState().potAwarded).toBe(false);

      controller.update(
        makeState({
          handNumber: 4,
          phase: 'showdown',
          showdownResult: {
            endedByFold: true,
            handResults: [],
            potPayouts: [],
            totalPayouts: { p0: 120 },
          },
        }),
        'guest',
        1,
        'p0'
      );
      expect(playAwardSpy).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBeGreaterThan(0);

      controller.dispose();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      controller.dispose();
    }
  });

  it('freezes pre-settlement stacks accurately without going negative and aggregates multi-board payouts', () => {
    const state = makeState({
      phase: 'showdown',
      players: [
        makePlayer({ id: 'p0', stack: 4000 }),
        makePlayer({ id: 'p1', stack: 1500 }),
        makePlayer({ id: 'p2', stack: 100 }),
      ],
      showdownResult: {
        endedByFold: false,
        handResults: [],
        potPayouts: [],
        totalPayouts: { p0: 2000, p2: 500 },
      },
      secondShowdownResult: {
        endedByFold: false,
        handResults: [],
        potPayouts: [],
        totalPayouts: { p0: 1000, p1: 1500 },
      },
    });

    // Masked (settlementRevealed = false)
    expect(getDisplayStack(state.players[0], state, false)).toBe(1000);
    expect(getDisplayStack(state.players[1], state, false)).toBe(0);
    // Clamped to 0 if payout > stack
    expect(getDisplayStack(state.players[2], state, false)).toBe(0);

    // Revealed (settlementRevealed = true)
    expect(getDisplayStack(state.players[0], state, true)).toBe(4000);
    expect(getDisplayStack(state.players[1], state, true)).toBe(1500);

    // Aggregated pot awards across both boards
    expect(aggregatePotAwards(state)).toEqual([
      { playerId: 'p0', amount: 3000, delayMs: 0 },
      { playerId: 'p1', amount: 1500, delayMs: POT_AWARD_STAGGER_MS },
      { playerId: 'p2', amount: 500, delayMs: POT_AWARD_STAGGER_MS * 2 },
    ]);
  });

  it('returns settlementRevealed=false synchronously on first render transitioning into a runout showdown before effects flush', () => {
    const showdownState = makeState({
      handNumber: 1,
      phase: 'showdown',
      communityCards: FIVE_CARDS,
      players: [
        makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 4000, status: 'all_in', isDealer: true }),
        makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, stack: 0, status: 'busted', isSmallBlind: true, holeCards: null }),
        makePlayer({ id: 'p2', name: 'Bob', seatIndex: 2, stack: 2000, status: 'folded', isBigBlind: true, holeCards: null }),
      ],
      showdownResult: {
        endedByFold: false,
        handResults: [],
        potPayouts: [],
        totalPayouts: { p0: 4000 },
      },
    });

    const initialStore = tableStore.useTableStore.getState();
    const storeSpy = vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
      select({
        ...initialStore,
        mode: 'solo',
        localPlayerId: 'p0',
        dealSeq: 1,
        gameState: showdownState,
      })
    );

    let capturedRevealed: boolean | null = null;
    function SyncShowdownWrapper() {
      const state = useTableChoreography(showdownState, 'solo', 1, 'p0');
      capturedRevealed = state.settlementRevealed;
      return React.createElement(
        TableChoreographyContext.Provider,
        { value: state },
        React.createElement(
          React.Fragment,
          null,
          React.createElement(PlayerList),
          React.createElement(ActionBar)
        )
      );
    }

    try {
      // renderToStaticMarkup runs synchronous render only (no useEffect)
      const html = renderToStaticMarkup(React.createElement(SyncShowdownWrapper));
      expect(capturedRevealed).toBe(false);
      expect(html).toContain('跑马发牌中…');
      expect(html).not.toContain('摊牌结算完成');
      expect(html).not.toContain('下一手');
      expect(html).not.toContain('+4,000');

      // Under prefers-reduced-motion, synchronous render reveals immediately
      vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
      const reducedHtml = renderToStaticMarkup(React.createElement(SyncShowdownWrapper));
      expect(capturedRevealed).toBe(true);
      expect(reducedHtml).toContain('摊牌结算完成');
      expect(reducedHtml).toContain('下一手');
    } finally {
      vi.unstubAllGlobals();
      storeSpy.mockRestore();
    }
  });

  // CHANGED: Keep both the earned badges and the remaining count stable through the runout.
  it('reveals newly earned Squid badges only after the runout', () => {
    const before = makeState({
      config: { ...makeState().config, mode: 'cash', squidGameEnabled: true },
      players: [
        makePlayer(),
        makePlayer({ id: 'p1', seatIndex: 1, squidCount: 1 }),
        makePlayer({ id: 'p2', seatIndex: 2 }),
        makePlayer({ id: 'p3', seatIndex: 3 }),
      ],
    });
    const showdown = {
      ...before,
      phase: 'showdown' as const,
      communityCards: FIVE_CARDS,
      players: before.players.map((player, index) => ({
        ...player,
        squidCount: [1, 2, 0, 0][index],
      })),
    };
    const initialStore = tableStore.useTableStore.getState();
    vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
      select({ ...initialStore, mode: 'solo', dealSeq: 1, localPlayerId: 'p0', gameState: showdown })
    );
    const controller = createChoreographyController(() => {}, () => false);
    controller.update(before, 'solo', 1, 'p0');
    controller.update(showdown, 'solo', 1, 'p0');

    expect(controller.getState().settlementRevealed).toBe(false);
    const masked = renderRunoutApp(controller);
    expect(masked).toContain('title="已获 1 枚鱿鱼"');
    expect(masked).not.toContain('title="已获 2 枚鱿鱼"');
    expect(masked).not.toContain('title="你已获 1 枚鱿鱼"');
    expect(masked).toContain('剩 3');
    expect(masked).not.toContain('尚未获得鱿鱼（危险）');

    vi.runAllTimers();
    expect(controller.getState().settlementRevealed).toBe(true);
    const revealed = renderRunoutApp(controller);
    expect(revealed).toContain('title="已获 2 枚鱿鱼"');
    expect(revealed).toContain('title="你已获 1 枚鱿鱼"');
    expect(revealed).toContain('剩 2');
    expect(revealed).toContain('尚未获得鱿鱼（危险）');
    controller.dispose();
  });

  // CHANGED: The same queued notice remains available when the reveal timer completes.
  it('renders the Squid settlement toast once the runout is revealed', () => {
    const before = makeState();
    const showdown = { ...before, phase: 'showdown' as const, communityCards: FIVE_CARDS };
    const squidNotice = {
      id: 'squid',
      level: 'info' as const,
      timestamp: Date.now(),
      message: '🦑 第 1 轮鱿鱼结算！Alice 未获鱿鱼，共赔付 40 分',
      squidSettlementHandNumber: showdown.handNumber,
    };
    const normalNotice = { id: 'normal', level: 'warning' as const, timestamp: Date.now(), message: '连接提示' };
    const initialStore = tableStore.useTableStore.getState();
    vi.spyOn(tableStore, 'useTableStore').mockImplementation((select) =>
      select({
        ...initialStore,
        mode: 'solo',
        dealSeq: 1,
        gameState: showdown,
        notices: [normalNotice, squidNotice],
      })
    );
    const controller = createChoreographyController(() => {}, () => false);
    controller.update(before, 'solo', 1);
    controller.update(showdown, 'solo', 1);

    const masked = renderRunoutApp(controller);
    expect(masked).toContain('跑马发牌中…');
    expect(masked).toContain(normalNotice.message);
    expect(masked).not.toContain(squidNotice.message);

    vi.runAllTimers();
    const revealed = renderRunoutApp(controller);
    expect(revealed).toContain('摊牌结算完成');
    expect(revealed).toContain(squidNotice.message);
    controller.dispose();
  });

  it('masks Squid Game net transfers alongside poker pot payouts during runout until settlementRevealed=true', () => {
    const squidShowdown = makeState({
      phase: 'showdown',
      config: {
        ...makeState().config,
        mode: 'cash',
        squidGameEnabled: true,
      },
      players: [
        // Hero went all-in (0 left), won 4000 poker pot + 40 Squid transfer -> stack 4040
        makePlayer({ id: 'p0', name: 'Hero', seatIndex: 0, stack: 4040, totalCommitted: 2000, status: 'all_in' }),
        // Alice lost -40 Squid transfer from 500 remaining -> stack 460
        makePlayer({ id: 'p1', name: 'Alice', seatIndex: 1, stack: 460, totalCommitted: 0, status: 'folded', holeCards: null }),
      ],
      showdownResult: {
        endedByFold: false,
        handResults: [],
        potPayouts: [],
        totalPayouts: { p0: 4000 },
      },
      lastSquidSettlement: {
        round: 1,
        loserId: 'p1',
        loserName: 'Alice',
        penaltyPerWinner: 40,
        payouts: { p0: 40 },
        totalPaid: 40,
      },
    });

    // While settlementRevealed === false: both poker payout and Squid transfer are masked
    expect(getDisplayStack(squidShowdown.players[0], squidShowdown, false)).toBe(0);
    expect(getDisplayStack(squidShowdown.players[1], squidShowdown, false)).toBe(500);

    // Once settlementRevealed === true: full post-Squid stacks are revealed
    expect(getDisplayStack(squidShowdown.players[0], squidShowdown, true)).toBe(4040);
    expect(getDisplayStack(squidShowdown.players[1], squidShowdown, true)).toBe(460);
  });
});
