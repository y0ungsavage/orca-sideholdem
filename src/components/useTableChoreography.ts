import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  playCardFlip,
  playDeal,
  playDealerKnock,
  playRiverSettle,
} from '../audio/soundEngine';
import type { SanitizedGameState } from '../engine/types';
import {
  ALL_IN_RUNOUT_SUSPENSE_MS,
  computeHoleDealOrder,
  FLOP_TOTAL_MS, // CHANGED
  FLOP_WITHOUT_KNOCK_MS,
  prefersReducedMotion,
  RIVER_TOTAL_MS,
  TURN_TOTAL_MS,
} from './dealing';

export type CommunitySlotVisual = 'empty' | 'back' | 'faceup';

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
  /** True while cards are actively flying from the Deck Stack */
  deckActive: boolean;
}

const INITIAL_SLOTS: readonly CommunitySlotVisual[] = [
  'empty',
  'empty',
  'empty',
  'empty',
  'empty',
];
const EMPTY_HOLE_KEYS: ReadonlySet<string> = new Set();

function createInitialState(): TableChoreographyState {
  return {
    dealtHoleKeys: new Set(),
    isDealingHoleCards: false,
    communitySlots: [...INITIAL_SLOTS],
    secondCommunitySlots: [...INITIAL_SLOTS],
    riverSettled: false,
    secondRiverSettled: false,
    deckActive: false,
  };
}

export interface ChoreographyController {
  getState: () => TableChoreographyState;
  update: (gameState: SanitizedGameState | null, activeMode: string, dealSeq?: number) => void;
  dispose: () => void;
}

/**
 * Pure timer-driven choreography controller with a monotonic timeline queue
 * (`timelineEndAt`) so rapid P2P bursts or all-in runouts never flip Turn/River
 * before earlier cards finish dealing and flipping.
 */
export function createChoreographyController(
  onChange: (next: TableChoreographyState) => void,
  isReducedMotion: () => boolean = prefersReducedMotion
): ChoreographyController {
  let state: TableChoreographyState = createInitialState();
  let prevHandNumber = 0;
  let prevDealSeq = 0;
  let prevCommunityCount = 0;
  let prevSecondCount = 0;
  let timelineEndAt = 0;
  let timers: Array<ReturnType<typeof setTimeout>> = [];

  const emit = (patch: Partial<TableChoreographyState>) => {
    state = { ...state, ...patch };
    onChange(state);
  };

  const clearAllTimers = () => {
    for (const id of timers) {
      clearTimeout(id);
    }
    timers = [];
  };

  const schedule = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, Math.max(0, ms));
    timers.push(id);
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
    prevHandNumber = 0;
    prevDealSeq = 0;
    prevCommunityCount = 0;
    prevSecondCount = 0;
    timelineEndAt = 0;
    state = createInitialState();
    onChange(state);
  };

  const update = (
    gameState: SanitizedGameState | null,
    activeMode: string,
    dealSeq = 0
  ) => {
    if (!gameState || activeMode === 'lobby') {
      reset();
      return;
    }

    const reduced = isReducedMotion();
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
      prevHandNumber = gameState.handNumber;
      prevDealSeq = dealSeq;
      prevCommunityCount = 0;
      prevSecondCount = 0;
      timelineEndAt = 0;
      emit({
        communitySlots: [...INITIAL_SLOTS],
        secondCommunitySlots: [...INITIAL_SLOTS],
        riverSettled: false,
        secondRiverSettled: false,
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
          if (plan.steps.length > 0) {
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

    if (reduced) {
      timelineEndAt = 0;
      emit({
        communitySlots: [0, 1, 2, 3, 4].map((idx) =>
          idx < nextCount ? 'faceup' : 'empty'
        ),
        secondCommunitySlots: [0, 1, 2, 3, 4].map((idx) =>
          idx < nextSecondCount ? 'faceup' : 'empty'
        ),
        deckActive: false,
      });
      if ((prevCount < 5 && nextCount >= 5) || (prevSec < 5 && nextSecondCount >= 5)) {
        playRiverSettle();
      } else {
        playCardFlip();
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
        const riverStart = cursorMs;
        const dramaticBeat = 360 + runoutSuspense;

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
        }, riverStart + 480 + dramaticBeat);

        cursorMs = riverStart + RIVER_TOTAL_MS + runoutSuspense; // CHANGED
      }
    };

    emit({ deckActive: true });

    if (hasPrimaryDelta) {
      scheduleStreetSet('primary', prevCount, nextCount, true);
    }
    if (hasSecondDelta) {
      scheduleStreetSet('second', prevSec, nextSecondCount, !hasPrimaryDelta);
    }

    timelineEndAt = now + cursorMs;
    schedule(() => {
      if (Date.now() >= timelineEndAt - 10) {
        emit({ deckActive: false });
      }
    }, cursorMs);
  };

  return {
    getState: () => state,
    update,
    dispose: () => {
      clearAllTimers();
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
  dealSeq = 0
): TableChoreographyState {
  const shared = useContext(TableChoreographyContext);
  const [state, setState] = useState<TableChoreographyState>(createInitialState);
  const controllerRef = useRef<ChoreographyController | null>(null);
  const renderedDealKeyRef = useRef<string | null>(null);

  if (!shared && !controllerRef.current) {
    controllerRef.current = createChoreographyController((next) => {
      setState(next);
    });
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
    controllerRef.current?.update(gameState, activeMode, dealSeq);
  }, [shared, gameState, activeMode, dealSeq, currentDealKey]);

  if (shared) {
    return shared;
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
    };
  }

  return state;
}
