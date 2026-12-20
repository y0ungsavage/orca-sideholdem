import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  playCardFlip,
  playDeal,
  playDealerKnock,
  playElimination,
  playPotAward,
  playRiverSettle,
} from '../audio/soundEngine';
import type { GamePhase, PlayerState, SanitizedGameState } from '../engine/types';
import {
  ALL_IN_RUNOUT_SUSPENSE_MS,
  computeHoleDealOrder,
  FLOP_TOTAL_MS, // CHANGED
  FLOP_WITHOUT_KNOCK_MS,
  getSharedPrefixCount,
  prefersReducedMotion,
  RIVER_TOTAL_MS,
  TURN_TOTAL_MS,
} from './dealing';

export type CommunitySlotVisual = 'empty' | 'back' | 'faceup';
type RiverBoard = 'primary' | 'second'; // CHANGED
type CompleteRiverFlip = (board: RiverBoard, handNumber: number, dealSeq: number) => void;

export interface EliminationBannerState {
  key: string;
  playerIds: readonly string[];
  playerNames: readonly string[];
  displayText: string;
}

export interface PotAwardTarget {
  playerId: string;
  amount: number;
  delayMs: number;
}

type SquidPlayer = Pick<PlayerState, 'id' | 'squidCount' | 'stack' | 'status'>; // CHANGED

export interface TableChoreographyState {
  /** Keyed by `${playerId}:${cardIndex}` -> true once the card has been dealt */
  dealtHoleKeys: ReadonlySet<string>;
  /** True while hole cards are actively being dealt this hand */
  isDealingHoleCards: boolean;
  /** Visual state for each of the 5 Board 1 community card slots */
  communitySlots: readonly CommunitySlotVisual[];
  /** Visual state for each of the 5 Run It Twice Board 2 community card slots */
  secondCommunitySlots: readonly CommunitySlotVisual[];
  /** True during Board 1 River card's subtle settle highlight */
  riverSettled: boolean;
  /** True during Board 2 River card's subtle settle highlight */
  secondRiverSettled: boolean;
  completeRiverFlip?: CompleteRiverFlip; // CHANGED
  /** True while cards are actively flying from the Deck Stack */
  deckActive: boolean;
  /** Player IDs currently playing the newly-eliminated slash + stamp animation */
  newlyEliminatedIds: ReadonlySet<string>;
  /** Active top frosted-glass KO banner, or null when hidden */
  eliminationBanner: EliminationBannerState | null;
  /** True while the local human player bust-out edge vignette is pulsing */
  localEliminatedVignette: boolean;
  /** False while an all-in runout's community cards are still flipping; true once settled/revealed */
  settlementRevealed: boolean;
  /** True once Board 1 finishes flipping in Run It Twice (or non-RIT settled); false during Board 1 runout */
  board1WinnerRevealed: boolean;
  /** True once Board 2 finishes flipping in Run It Twice (or non-RIT settled); false during Board 2 runout */
  board2WinnerRevealed: boolean;
  /** CHANGED: Player stats from the last active snapshot of this hand, before Squid settlement. */
  squidSnapshot: { dealSeq: number; handNumber: number; players: readonly SquidPlayer[] } | null;
  /** Unique key for the active pot-to-winner chip flight animation, or null when idle */
  potAwardKey: string | null;
  /** Winning players receiving animated 3D chip stacks from the center pot */
  potAwardTargets: readonly PotAwardTarget[];
  /** True once the pot award has launched for the current settled hand */
  potAwarded: boolean;
}

const INITIAL_SLOTS: readonly CommunitySlotVisual[] = [
  'empty',
  'empty',
  'empty',
  'empty',
  'empty',
];
const EMPTY_HOLE_KEYS: ReadonlySet<string> = new Set();
const EMPTY_ELIM_IDS: ReadonlySet<string> = new Set();
const EMPTY_POT_AWARD_TARGETS: readonly PotAwardTarget[] = [];

// CHANGED: Recognize settled joins consistently before and after the controller starts.
function isSettledJoinPhase(phase: string): boolean {
  return phase === 'showdown' || phase === 'hand_end';
}

function getSettledBoardSlots(cardCount: number): CommunitySlotVisual[] { // CHANGED
  return INITIAL_SLOTS.map((_, idx) => (idx < cardCount ? 'faceup' : 'empty'));
}

export const ELIMINATION_BANNER_MS = 1400;
export const ELIMINATION_VIGNETTE_MS = 950;
export const POT_AWARD_FLIGHT_MS = 800;
export const POT_AWARD_STAGGER_MS = 80;
export const POT_AWARD_RUNOUT_BEAT_MS = 160;
export const RIVER_FLIP_DURATION_MS = 1080;
/** Buffer for planned flip deadlines and the rendered card's fallback. */ // CHANGED
export const RIVER_FLIP_SETTLE_MARGIN_MS = 60;
export const RIT_BOARD1_WINNER_BEAT_MS = 400;
export const RIT_BOARD2_POP_BEAT_MS = 380;

export function getPlayerPayout(
  gameState: Pick<SanitizedGameState, 'showdownResult' | 'secondShowdownResult'>,
  playerId: string
): number {
  return (
    (gameState.showdownResult?.totalPayouts[playerId] ?? 0) +
    (gameState.secondShowdownResult?.totalPayouts[playerId] ?? 0)
  );
}

export function getSquidNetDelta(
  gameState: Pick<SanitizedGameState, 'lastSquidSettlement'>,
  playerId: string
): number {
  const squid = gameState.lastSquidSettlement;
  if (!squid) return 0;
  if (squid.loserId === playerId) {
    return -squid.totalPaid;
  }
  return squid.payouts[playerId] ?? 0;
}

export function getDisplayStack(
  player: Pick<PlayerState, 'id' | 'stack'>,
  gameState: Pick<
    SanitizedGameState,
    'phase' | 'showdownResult' | 'secondShowdownResult' | 'lastSquidSettlement'
  >,
  settlementRevealed: boolean
): number {
  if (settlementRevealed || gameState.phase !== 'showdown') {
    return player.stack;
  }
  const pokerPayout = getPlayerPayout(gameState, player.id);
  const squidDelta = getSquidNetDelta(gameState, player.id);
  return Math.max(0, player.stack - pokerPayout - squidDelta);
}

// CHANGED: Use only a same-hand snapshot during runout, including when joining mid-showdown.
export function getDisplayedSquidPlayers(
  gameState: Pick<SanitizedGameState, 'phase' | 'handNumber' | 'players'>,
  dealSeq: number,
  { settlementRevealed, squidSnapshot }: TableChoreographyState
): readonly SquidPlayer[] {
  if (settlementRevealed || gameState.phase !== 'showdown') return gameState.players;
  return squidSnapshot?.handNumber === gameState.handNumber && squidSnapshot.dealSeq === dealSeq
    ? squidSnapshot.players
    : [];
}

export function aggregatePotAwards(
  gameState: Pick<SanitizedGameState, 'players' | 'showdownResult' | 'secondShowdownResult'>
): PotAwardTarget[] {
  const totals = new Map<string, number>();
  const addPayouts = (payouts: Record<string, number> | undefined) => {
    if (!payouts) return;
    for (const [playerId, amount] of Object.entries(payouts)) {
      if (amount > 0) {
        totals.set(playerId, (totals.get(playerId) ?? 0) + amount);
      }
    }
  };

  addPayouts(gameState.showdownResult?.totalPayouts);
  addPayouts(gameState.secondShowdownResult?.totalPayouts);

  if (totals.size === 0) return [];

  const orderedIds: string[] = [];
  for (const player of gameState.players) {
    if (totals.has(player.id)) {
      orderedIds.push(player.id);
    }
  }
  for (const playerId of totals.keys()) {
    if (!orderedIds.includes(playerId)) {
      orderedIds.push(playerId);
    }
  }

  return orderedIds.map((playerId, idx) => ({
    playerId,
    amount: totals.get(playerId) ?? 0,
    delayMs: idx * POT_AWARD_STAGGER_MS,
  }));
}

export function isPlayerEliminated(
  player: Pick<PlayerState, 'status' | 'stack'>,
  phase: GamePhase
): boolean {
  if (player.status === 'busted') return true;
  if (
    (phase === 'showdown' || phase === 'waiting') &&
    player.stack <= 0 &&
    player.status !== 'sitting_out'
  ) {
    return true;
  }
  return false;
}

export function formatEliminationNames(names: readonly string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return names.join(', ');
}

function createInitialState(): TableChoreographyState {
  return {
    dealtHoleKeys: new Set(),
    isDealingHoleCards: false,
    communitySlots: [...INITIAL_SLOTS],
    secondCommunitySlots: [...INITIAL_SLOTS],
    riverSettled: false,
    secondRiverSettled: false,
    deckActive: false,
    newlyEliminatedIds: new Set(),
    eliminationBanner: null,
    localEliminatedVignette: false,
    settlementRevealed: true,
    board1WinnerRevealed: true,
    board2WinnerRevealed: true,
    squidSnapshot: null, // CHANGED
    potAwardKey: null,
    potAwardTargets: EMPTY_POT_AWARD_TARGETS,
    potAwarded: false,
  };
}

export interface ChoreographyController {
  getState: () => TableChoreographyState;
  completeRiverFlip: CompleteRiverFlip; // CHANGED
  update: (
    gameState: SanitizedGameState | null,
    activeMode: string,
    dealSeq?: number,
    localPlayerId?: string
  ) => void;
  dispose: () => void;
}

/**
 * Choreography controller with a monotonic timeline queue // CHANGED
 * (`timelineEndAt`) so rapid P2P bursts or all-in runouts never flip Turn/River
 * before earlier cards finish dealing and flipping.
 */
export function createChoreographyController(
  onChange: (next: TableChoreographyState) => void,
  isReducedMotion: () => boolean = prefersReducedMotion,
  waitForRenderedRiver = false // CHANGED: The mounted React table supplies flip completion.
): ChoreographyController {
  let state: TableChoreographyState = createInitialState();
  let prevHandNumber = 0;
  let prevDealSeq = 0;
  let prevCommunityCount = 0;
  let prevSecondCount = 0;
  let timelineEndAt = 0;
  let board1RiverFlipEndAt = 0;
  let board2RiverFlipEndAt = 0;
  const pendingRiverFlips = new Set<RiverBoard>(); // CHANGED
  let advanceReveal: (() => void) | null = null;
  let timers: Array<ReturnType<typeof setTimeout>> = [];
  let knownPlayerEliminated = new Map<string, boolean>();
  let elimTimers: Array<ReturnType<typeof setTimeout>> = [];
  let pendingElimPlayers: Array<{ id: string; name: string }> = [];
  let deferredEliminationFx: (() => void) | null = null; // CHANGED
  let settlementTimers: Array<ReturnType<typeof setTimeout>> = [];
  let settlementTimelineEndAt: number | null = null; // CHANGED
  let revealedHandKey: string | null = null;
  let awardedHandKey: string | null = null;

  const emit = (patch: Partial<TableChoreographyState>) => {
    state = { ...state, ...patch };
    onChange(state);
    if (patch.settlementRevealed === true) deferredEliminationFx?.(); // CHANGED
  };

  const clearAllTimers = () => {
    for (const id of timers) {
      clearTimeout(id);
    }
    timers = [];
  };

  const clearElimTimers = () => {
    for (const id of elimTimers) {
      clearTimeout(id);
    }
    elimTimers = [];
    pendingElimPlayers = [];
    deferredEliminationFx = null; // CHANGED
  };

  const clearSettlementTimers = () => {
    for (const id of settlementTimers) {
      clearTimeout(id);
    }
    settlementTimers = [];
    settlementTimelineEndAt = null; // CHANGED
    advanceReveal = null; // CHANGED
  };

  const schedule = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, Math.max(0, ms));
    timers.push(id);
  };

  const scheduleElim = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, Math.max(0, ms));
    elimTimers.push(id);
  };

  const scheduleSettlement = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, Math.max(0, ms));
    settlementTimers.push(id);
  };

  const setSlot = (
    board: 'primary' | 'second',
    slotIdx: number,
    visual: CommunitySlotVisual
  ) => {
    const current =
      board === 'primary' ? state.communitySlots : state.secondCommunitySlots;
    const copy = [...current];
    copy[slotIdx] = visual;
    if (board === 'primary') {
      emit({ communitySlots: copy });
    } else {
      emit({ secondCommunitySlots: copy });
    }
  };

  const reset = () => {
    clearAllTimers();
    clearElimTimers();
    clearSettlementTimers();
    prevHandNumber = 0;
    prevDealSeq = 0;
    prevCommunityCount = 0;
    prevSecondCount = 0;
    timelineEndAt = 0;
    pendingRiverFlips.clear(); // CHANGED
    knownPlayerEliminated = new Map();
    revealedHandKey = null;
    awardedHandKey = null;
    state = createInitialState();
    onChange(state);
  };

  const pruneReboughtEliminationFx = (
    reboughtSet: ReadonlySet<string>,
    localPlayerId: string
  ) => {
    if (pendingElimPlayers.length > 0) {
      pendingElimPlayers = pendingElimPlayers.filter((p) => !reboughtSet.has(p.id));
      if (pendingElimPlayers.length === 0) {
        clearElimTimers();
      }
    }

    const hasActiveIds = Array.from(state.newlyEliminatedIds).some((id) =>
      reboughtSet.has(id)
    );
    const hasBannerMatch = Boolean(
      state.eliminationBanner?.playerIds.some((id) => reboughtSet.has(id))
    );
    const clearLocalVignette = Boolean(
      state.localEliminatedVignette && localPlayerId && reboughtSet.has(localPlayerId)
    );

    if (!hasActiveIds && !hasBannerMatch && !clearLocalVignette) {
      return;
    }

    const nextIds = new Set(
      Array.from(state.newlyEliminatedIds).filter((id) => !reboughtSet.has(id))
    );

    let nextBanner = state.eliminationBanner;
    if (nextBanner && hasBannerMatch) {
      const remainingIds: string[] = [];
      const remainingNames: string[] = [];
      nextBanner.playerIds.forEach((id, idx) => {
        if (!reboughtSet.has(id)) {
          remainingIds.push(id);
          remainingNames.push(nextBanner!.playerNames[idx] ?? '');
        }
      });
      nextBanner =
        remainingIds.length > 0
          ? {
              key: nextBanner.key,
              playerIds: remainingIds,
              playerNames: remainingNames,
              displayText: formatEliminationNames(remainingNames),
            }
          : null;
    }

    const nextVignette = clearLocalVignette ? false : state.localEliminatedVignette;

    if (nextIds.size === 0 && nextBanner === null && !nextVignette) {
      clearElimTimers();
    }

    emit({
      newlyEliminatedIds: nextIds,
      eliminationBanner: nextBanner,
      localEliminatedVignette: nextVignette,
    });
  };

  const processEliminations = (
    gameState: SanitizedGameState,
    localPlayerId: string,
    reduced: boolean
  ) => {
    const nextKnown = new Map<string, boolean>();
    const newlyEliminated: Array<{ id: string; name: string }> = [];
    const reboughtIds = new Set<string>();

    for (const p of gameState.players) {
      const isElim = isPlayerEliminated(p, gameState.phase);
      const prevElim = knownPlayerEliminated.get(p.id);
      nextKnown.set(p.id, isElim);

      // Only trigger when a previously tracked active/non-busted seat transitions to eliminated
      if (prevElim === false && isElim) {
        newlyEliminated.push({ id: p.id, name: p.name });
      } else if (prevElim === true && !isElim) {
        reboughtIds.add(p.id);
      }
    }

    knownPlayerEliminated = nextKnown;

    if (reboughtIds.size > 0) {
      pruneReboughtEliminationFx(reboughtIds, localPlayerId);
    }

    if (newlyEliminated.length === 0) {
      return;
    }

    clearElimTimers();
    pendingElimPlayers = newlyEliminated;

    const triggerEliminationFx = () => {
      if (!state.settlementRevealed) { // CHANGED: Wait for the reveal even if the board timeline timer has fired.
        deferredEliminationFx = triggerEliminationFx;
        return;
      }
      deferredEliminationFx = null; // CHANGED
      const targets = pendingElimPlayers;
      pendingElimPlayers = [];
      if (targets.length === 0) {
        return;
      }

      playElimination();
      if (isReducedMotion()) {
        return;
      }

      const elimIds = new Set(targets.map((p) => p.id));
      const hasLocal = Boolean(localPlayerId && elimIds.has(localPlayerId));
      const ids = targets.map((p) => p.id);
      const names = targets.map((p) => p.name);
      const bannerKey = `elim-${gameState.handNumber}-${ids.join(',')}`;

      emit({
        newlyEliminatedIds: elimIds,
        eliminationBanner: {
          key: bannerKey,
          playerIds: ids,
          playerNames: names,
          displayText: formatEliminationNames(names),
        },
        localEliminatedVignette: hasLocal,
      });

      if (hasLocal) {
        scheduleElim(() => {
          emit({ localEliminatedVignette: false });
        }, ELIMINATION_VIGNETTE_MS);
      }

      scheduleElim(() => {
        emit({
          newlyEliminatedIds: new Set(),
          eliminationBanner: null,
          localEliminatedVignette: false,
        });
      }, ELIMINATION_BANNER_MS);
    };

    const revealDelayMs = reduced ? 0 : Math.max(0, timelineEndAt - Date.now());
    if (revealDelayMs <= 0) {
      triggerEliminationFx();
    } else {
      scheduleElim(triggerEliminationFx, revealDelayMs);
    }
  };

  const updateBoardAndDeal = (
    gameState: SanitizedGameState,
    dealSeq: number,
    reduced: boolean,
    isInitialShowdownJoin: boolean
  ) => {
    const isInitialMidHandJoin =
      prevHandNumber === 0 &&
      gameState.handNumber > 0 &&
      (gameState.phase !== 'preflop' ||
        gameState.communityCards.length > 0 ||
        gameState.lastAction !== null);
    const handChanged =
      gameState.handNumber !== prevHandNumber ||
      (gameState.handNumber > 0 && dealSeq !== prevDealSeq);

    if (handChanged) {
      clearAllTimers();
      clearElimTimers();
      clearSettlementTimers();
      prevHandNumber = gameState.handNumber;
      prevDealSeq = dealSeq;
      prevCommunityCount = 0;
      prevSecondCount = 0;
      timelineEndAt = 0;
      board1RiverFlipEndAt = 0;
      board2RiverFlipEndAt = 0;
      pendingRiverFlips.clear(); // CHANGED
      revealedHandKey = null;
      awardedHandKey = null;
      emit({
        communitySlots: [...INITIAL_SLOTS],
        secondCommunitySlots: [...INITIAL_SLOTS],
        riverSettled: false,
        secondRiverSettled: false,
        newlyEliminatedIds: new Set(),
        eliminationBanner: null,
        localEliminatedVignette: false,
        settlementRevealed: true,
        board1WinnerRevealed: true,
        board2WinnerRevealed: true,
        potAwardKey: null,
        potAwardTargets: EMPTY_POT_AWARD_TARGETS,
        potAwarded: false,
      });

      if (gameState.handNumber > 0) {
        const plan = computeHoleDealOrder(
          gameState.players,
          gameState.config.maxPlayers,
          gameState.smallBlindSeatIndex,
          gameState.dealerSeatIndex
        );

        if (reduced || isInitialMidHandJoin || plan.steps.length === 0) {
          const allKeys = new Set<string>();
          for (const step of plan.steps) {
            allKeys.add(`${step.playerId}:${step.cardIndex}`);
          }
          emit({
            dealtHoleKeys: allKeys,
            isDealingHoleCards: false,
            deckActive: false,
          });
          if (plan.steps.length > 0 && !isInitialShowdownJoin) {
            playDeal();
          }
        } else {
          const now = Date.now();
          timelineEndAt = now + plan.totalDurationMs;
          emit({
            dealtHoleKeys: new Set(),
            isDealingHoleCards: true,
            deckActive: true,
          });

          for (const step of plan.steps) {
            schedule(() => {
              playDeal();
              const nextKeys = new Set(state.dealtHoleKeys);
              nextKeys.add(`${step.playerId}:${step.cardIndex}`);
              emit({ dealtHoleKeys: nextKeys });
            }, step.delayMs);
          }

          schedule(() => {
            emit({
              isDealingHoleCards: false,
              deckActive: Date.now() < timelineEndAt - 10,
            });
          }, plan.totalDurationMs);
        }
      } else {
        emit({
          dealtHoleKeys: new Set(),
          isDealingHoleCards: false,
          deckActive: false,
        });
      }
    }

    const nextCount = gameState.communityCards.length;
    const nextSecondCount = gameState.secondBoard?.length ?? 0;

    if (nextCount === 0 && nextSecondCount === 0) {
      if (prevCommunityCount !== 0 || prevSecondCount !== 0) {
        prevCommunityCount = 0;
        prevSecondCount = 0;
        emit({
          communitySlots: [...INITIAL_SLOTS],
          secondCommunitySlots: [...INITIAL_SLOTS],
          riverSettled: false,
          secondRiverSettled: false,
        });
      }
      return;
    }

    const hasPrimaryDelta = nextCount > prevCommunityCount;
    const hasSecondDelta = nextSecondCount > prevSecondCount;
    if (!hasPrimaryDelta && !hasSecondDelta) {
      return;
    }

    const prevCount = prevCommunityCount;
    const prevSec = prevSecondCount;
    prevCommunityCount = Math.max(prevCommunityCount, nextCount);
    prevSecondCount = Math.max(prevSecondCount, nextSecondCount);

    if (reduced || isInitialShowdownJoin) {
      timelineEndAt = 0;
      board1RiverFlipEndAt = 0;
      board2RiverFlipEndAt = 0;
      pendingRiverFlips.clear(); // CHANGED
      emit({
        communitySlots: getSettledBoardSlots(nextCount), // CHANGED
        secondCommunitySlots: getSettledBoardSlots(nextSecondCount), // CHANGED
        deckActive: false,
        board1WinnerRevealed: true,
        board2WinnerRevealed: true,
        settlementRevealed: true,
      });
      if (!isInitialShowdownJoin) {
        if ((prevCount < 5 && nextCount >= 5) || (prevSec < 5 && nextSecondCount >= 5)) {
          playRiverSettle();
        } else {
          playCardFlip();
        }
      }
      return;
    }

    const now = Date.now();
    // Monotonic queue: never overlap or overtake previously scheduled hole/street animations
    let cursorMs = Math.max(0, timelineEndAt - now);

    const activePlayersCount = gameState.players.filter(
      (p) => p.status === 'active'
    ).length;
    const runoutSuspense =
      activePlayersCount <= 1 ? ALL_IN_RUNOUT_SUSPENSE_MS : 0;

    const scheduleStreetSet = (
      board: 'primary' | 'second',
      fromCount: number,
      toCount: number,
      withDealerKnock: boolean
    ) => {
      // Flop (slots 0, 1, 2)
      if (fromCount < 3 && toCount >= 3) {
        const flopStart = cursorMs;
        if (withDealerKnock) {
          schedule(() => playDealerKnock(), flopStart);
        }
        const slideOffset = withDealerKnock ? 600 : 180;
        const flipOffset = withDealerKnock ? 1080 : 660;

        [0, 1, 2].forEach((slotIdx, i) => {
          schedule(() => {
            if (i === 0) playDeal();
            setSlot(board, slotIdx, 'back');
          }, flopStart + slideOffset + i * 120);
        });

        [0, 1, 2].forEach((slotIdx, i) => {
          schedule(() => {
            playCardFlip();
            setSlot(board, slotIdx, 'faceup');
          }, flopStart + flipOffset + i * 270);
        });

        cursorMs = flopStart + (withDealerKnock ? FLOP_TOTAL_MS : FLOP_WITHOUT_KNOCK_MS); // CHANGED
      }

      // Turn (slot 3)
      if (fromCount <= 3 && toCount >= 4) {
        const turnStart = cursorMs + runoutSuspense;
        schedule(() => {
          playDeal();
          setSlot(board, 3, 'back');
        }, turnStart);

        schedule(() => {
          playCardFlip();
          setSlot(board, 3, 'faceup');
        }, turnStart + 480);

        cursorMs = turnStart + TURN_TOTAL_MS; // CHANGED
      }

      // River (slot 4)
      if (fromCount <= 4 && toCount >= 5) {
        if (waitForRenderedRiver) pendingRiverFlips.add(board); // CHANGED
        const riverStart = cursorMs;
        const dramaticBeat = 360 + runoutSuspense;
        const flipMs = riverStart + 480 + dramaticBeat;
        const flipEndMs = flipMs + RIVER_FLIP_DURATION_MS + RIVER_FLIP_SETTLE_MARGIN_MS;
        if (board === 'primary') {
          board1RiverFlipEndAt = now + flipEndMs;
        } else {
          board2RiverFlipEndAt = now + flipEndMs;
        }

        schedule(() => {
          playDeal();
          setSlot(board, 4, 'back');
        }, riverStart);

        schedule(() => {
          playRiverSettle();
          setSlot(board, 4, 'faceup');
          if (board === 'primary') {
            emit({ riverSettled: true });
          } else {
            emit({ secondRiverSettled: true });
          }
        }, flipMs);

        cursorMs = riverStart + RIVER_TOTAL_MS + runoutSuspense; // CHANGED
      }
    };

    emit({ deckActive: true });

    if (hasPrimaryDelta) {
      scheduleStreetSet('primary', prevCount, nextCount, true);
    }
    if (hasSecondDelta) {
      const sharedPrefixCount = getSharedPrefixCount(
        gameState.communityCards,
        gameState.secondBoard
      );
      if (sharedPrefixCount > 0) {
        const nextSecond = [...state.secondCommunitySlots];
        for (let i = 0; i < sharedPrefixCount; i++) {
          nextSecond[i] = 'faceup';
        }
        emit({ secondCommunitySlots: nextSecond });
      }
      if (hasPrimaryDelta) {
        cursorMs += RIT_BOARD1_WINNER_BEAT_MS;
      }
      scheduleStreetSet(
        'second',
        Math.max(prevSec, sharedPrefixCount),
        nextSecondCount,
        !hasPrimaryDelta
      );
      if (board2RiverFlipEndAt > now) {
        cursorMs = Math.max(
          cursorMs,
          board2RiverFlipEndAt - now + RIT_BOARD2_POP_BEAT_MS
        );
      }
    }

    timelineEndAt = now + cursorMs;
    schedule(() => {
      if (Date.now() >= timelineEndAt - 10) {
        emit({ deckActive: false });
      }
    }, cursorMs);
  };

  const processSettlementAndPotAward = (
    gameState: SanitizedGameState,
    dealSeq: number,
    reduced: boolean,
    isInitialShowdownJoin: boolean
  ) => {
    const handKey = `${dealSeq}:${gameState.handNumber}`;

    if (gameState.phase !== 'showdown') {
      advanceReveal = null; // CHANGED
      if (!state.settlementRevealed || !state.board1WinnerRevealed || !state.board2WinnerRevealed) {
        emit({
          settlementRevealed: true,
          board1WinnerRevealed: true,
          board2WinnerRevealed: true,
        });
      }
      return;
    }

    const endedByFold = gameState.showdownResult?.endedByFold === true;
    const pendingBoardMs =
      reduced || endedByFold ? 0 : Math.max(0, timelineEndAt - Date.now());

    const launchPotAward = (delayBeforeLaunchMs: number) => {
      if (awardedHandKey === handKey) {
        return;
      }
      const targets = aggregatePotAwards(gameState);
      awardedHandKey = handKey;
      if (targets.length === 0) {
        return;
      }
      if (isInitialShowdownJoin) {
        emit({ potAwarded: true });
        return;
      }
      if (reduced) {
        playPotAward();
        emit({
          potAwardKey: null,
          potAwardTargets: EMPTY_POT_AWARD_TARGETS,
          potAwarded: true,
        });
        return;
      }

      const startFlight = () => {
        playPotAward();
        emit({
          potAwardKey: `award-${handKey}`,
          potAwardTargets: targets,
          potAwarded: true,
        });
        const maxDelay = targets[targets.length - 1]?.delayMs ?? 0;
        scheduleSettlement(() => {
          emit({
            potAwardKey: null,
            potAwardTargets: EMPTY_POT_AWARD_TARGETS,
          });
        }, maxDelay + POT_AWARD_FLIGHT_MS + 80);
      };

      if (delayBeforeLaunchMs <= 0) {
        startFlight();
      } else {
        scheduleSettlement(startFlight, delayBeforeLaunchMs);
      }
    };

    if (revealedHandKey === handKey) {
      if (!state.settlementRevealed || !state.board1WinnerRevealed || !state.board2WinnerRevealed) {
        emit({
          settlementRevealed: true,
          board1WinnerRevealed: true,
          board2WinnerRevealed: true,
        });
      }
      launchPotAward(0);
      return;
    }

    const isRunItTwice = gameState.secondBoard !== null; // CHANGED
    // CHANGED: Preserve a pending reveal across duplicate snapshots.
    const animateShowdown = !reduced && !endedByFold;
    if (animateShowdown && advanceReveal && settlementTimelineEndAt === timelineEndAt) return;

    if (pendingBoardMs > 0 || (animateShowdown && pendingRiverFlips.size > 0)) {
      const nowMs = Date.now();
      const board1DelayMs = isRunItTwice
        ? Math.max(0, board1RiverFlipEndAt - nowMs)
        : pendingBoardMs;
      const board2DelayMs = isRunItTwice
        ? Math.max(0, board2RiverFlipEndAt - nowMs)
        : pendingBoardMs;
      let board1DeadlinePassed = board1DelayMs === 0; // CHANGED
      let board2DeadlinePassed = board2DelayMs === 0;
      let timelineFinished = pendingBoardMs === 0;
      let board2PopFinished = !isRunItTwice;

      emit({
        settlementRevealed: false,
        board1WinnerRevealed: false, // CHANGED
        board2WinnerRevealed: false,
      });
      clearSettlementTimers();
      settlementTimelineEndAt = timelineEndAt; // CHANGED
      const advance = () => {
        if (advanceReveal !== advance) return;
        if (isRunItTwice && !state.board1WinnerRevealed &&
            board1DeadlinePassed && !pendingRiverFlips.has('primary')) {
          emit({ board1WinnerRevealed: true });
        }
        if (isRunItTwice && state.board1WinnerRevealed && !state.board2WinnerRevealed &&
            board2DeadlinePassed && !pendingRiverFlips.has('second')) {
          emit({ board2WinnerRevealed: true });
          scheduleSettlement(() => {
            board2PopFinished = true;
            advance();
          }, RIT_BOARD2_POP_BEAT_MS);
        }
        if (!timelineFinished || !board2PopFinished || pendingRiverFlips.size > 0) return;
        advanceReveal = null;
        settlementTimelineEndAt = null;
        revealedHandKey = handKey;
        emit({
          settlementRevealed: true,
          board1WinnerRevealed: true,
          board2WinnerRevealed: true,
        });
        launchPotAward(POT_AWARD_RUNOUT_BEAT_MS);
      };
      advanceReveal = advance;
      const advanceAfter = (delay: number, markReady: () => void) => {
        if (delay > 0) scheduleSettlement(() => {
          markReady();
          advance();
        }, delay);
      };
      if (isRunItTwice) {
        advanceAfter(board1DelayMs, () => { board1DeadlinePassed = true; });
        advanceAfter(board2DelayMs, () => { board2DeadlinePassed = true; });
      }
      advanceAfter(pendingBoardMs, () => { timelineFinished = true; });
      advance();
      return;
    }

    clearSettlementTimers();
    revealedHandKey = handKey;
    if (!state.settlementRevealed || !state.board1WinnerRevealed || !state.board2WinnerRevealed) {
      emit({
        settlementRevealed: true,
        board1WinnerRevealed: true,
        board2WinnerRevealed: true,
      });
    }
    launchPotAward(0);
  };

  const update = (
    gameState: SanitizedGameState | null,
    activeMode: string,
    dealSeq = 0,
    localPlayerId = ''
  ) => {
    if (!gameState || activeMode === 'lobby') {
      reset();
      return;
    }

    const isInitialShowdownJoin =
      prevHandNumber === 0 &&
      gameState.handNumber > 0 &&
      isSettledJoinPhase(gameState.phase); // CHANGED
    // CHANGED: A settled state may have added tokens or reset the whole Squid round.
    if (gameState.config.squidGameEnabled && gameState.phase !== 'showdown') {
      emit({
        squidSnapshot: { dealSeq, handNumber: gameState.handNumber, players: gameState.players },
      });
    }
    const reduced = isReducedMotion();
    updateBoardAndDeal(gameState, dealSeq, reduced, isInitialShowdownJoin);
    if (!isInitialShowdownJoin) {
      processEliminations(gameState, localPlayerId, reduced);
    }
    processSettlementAndPotAward(
      gameState,
      dealSeq,
      reduced,
      isInitialShowdownJoin
    );
  };

  return {
    getState: () => state,
    completeRiverFlip: (board, handNumber, dealSeq) => { // CHANGED
      if (handNumber !== prevHandNumber || dealSeq !== prevDealSeq) return;
      const slots = board === 'primary' ? state.communitySlots : state.secondCommunitySlots;
      if (slots[4] === 'faceup' && pendingRiverFlips.delete(board)) advanceReveal?.();
    },
    update,
    dispose: () => {
      clearAllTimers();
      clearElimTimers();
      clearSettlementTimers();
      pendingRiverFlips.clear(); // CHANGED
      timelineEndAt = 0;
      prevHandNumber = 0; // CHANGED: Restart the current deal if React replays the effects.
    },
  };
}

export const TableChoreographyContext =
  createContext<TableChoreographyState | null>(null);

export function useTableChoreography(
  gameState: SanitizedGameState | null,
  activeMode: string,
  dealSeq = 0,
  localPlayerId = ''
): TableChoreographyState {
  const shared = useContext(TableChoreographyContext);
  const [state, setState] = useState<TableChoreographyState>(createInitialState);
  const controllerRef = useRef<ChoreographyController | null>(null);
  const renderedDealKeyRef = useRef<string | null>(null);

  if (!shared && !controllerRef.current) {
    controllerRef.current = createChoreographyController((next) => {
      setState({ ...next, completeRiverFlip: controllerRef.current?.completeRiverFlip }); // CHANGED
    }, prefersReducedMotion, true);
  }

  const currentDealKey =
    gameState && activeMode !== 'lobby' && gameState.handNumber > 0
      ? `${dealSeq}:${gameState.handNumber}`
      : null;

  useEffect(() => {
    return () => {
      controllerRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (shared) return;
    renderedDealKeyRef.current = currentDealKey;
    controllerRef.current?.update(gameState, activeMode, dealSeq, localPlayerId);
  }, [shared, gameState, activeMode, dealSeq, localPlayerId, currentDealKey]);

  if (shared) {
    return shared;
  }

  // CHANGED: Expose settled dual boards on the initial render, before the controller effect.
  if (
    renderedDealKeyRef.current === null &&
    currentDealKey !== null &&
    gameState?.secondBoard &&
    isSettledJoinPhase(gameState.phase)
  ) {
    return {
      ...state,
      communitySlots: getSettledBoardSlots(gameState.communityCards.length),
      secondCommunitySlots: getSettledBoardSlots(gameState.secondBoard.length),
      board1WinnerRevealed: true,
      board2WinnerRevealed: true,
      settlementRevealed: true,
    };
  }

  const isFreshPreflopPending = Boolean(
    currentDealKey !== null &&
      currentDealKey !== renderedDealKeyRef.current &&
      gameState &&
      gameState.phase === 'preflop' &&
      gameState.communityCards.length === 0 &&
      gameState.lastAction === null &&
      !prefersReducedMotion() &&
      gameState.players.some((p) => p.status === 'active' || p.status === 'all_in')
  );

  if (isFreshPreflopPending) {
    return {
      dealtHoleKeys: EMPTY_HOLE_KEYS,
      isDealingHoleCards: true,
      communitySlots: INITIAL_SLOTS,
      secondCommunitySlots: INITIAL_SLOTS,
      riverSettled: false,
      secondRiverSettled: false,
      deckActive: true,
      newlyEliminatedIds: EMPTY_ELIM_IDS,
      eliminationBanner: null,
      localEliminatedVignette: false,
      settlementRevealed: true,
      board1WinnerRevealed: true,
      board2WinnerRevealed: true,
      squidSnapshot: null, // CHANGED
      potAwardKey: null,
      potAwardTargets: EMPTY_POT_AWARD_TARGETS,
      potAwarded: false,
    };
  }

  const hasUnrevealedRunoutCards = Boolean(
    gameState &&
      (gameState.communityCards.some(
        (_, idx) => (state.communitySlots[idx] ?? 'empty') !== 'faceup'
      ) ||
        gameState.secondBoard?.some(
          (_, idx) => (state.secondCommunitySlots[idx] ?? 'empty') !== 'faceup'
        ))
  );

  const isShowdownRunoutPending = Boolean(
    currentDealKey !== null &&
      gameState &&
      gameState.phase === 'showdown' &&
      gameState.showdownResult?.endedByFold !== true &&
      !prefersReducedMotion() &&
      hasUnrevealedRunoutCards
  );

  if (isShowdownRunoutPending && (state.settlementRevealed || state.board2WinnerRevealed)) {
    const board1Complete = gameState!.communityCards.every(
      (_, idx) => (state.communitySlots[idx] ?? 'empty') === 'faceup'
    );
    return {
      ...state,
      board1WinnerRevealed: board1Complete ? state.board1WinnerRevealed : false,
      board2WinnerRevealed: false,
      settlementRevealed: false,
    };
  }

  return state;
}
