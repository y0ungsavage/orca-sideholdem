import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  playCardFlip,
  playDeal,
  playDealerKnock,
  playElimination,
  playRiverSettle,
} from '../audio/soundEngine';
import type { GamePhase, PlayerState, SanitizedGameState } from '../engine/types';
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

export interface EliminationBannerState {
  key: string;
  playerIds: readonly string[];
  playerNames: readonly string[];
  displayText: string;
}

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
  /** Player IDs currently playing the newly-eliminated slash + stamp animation */
  newlyEliminatedIds: ReadonlySet<string>;
  /** Active top frosted-glass KO banner, or null when hidden */
  eliminationBanner: EliminationBannerState | null;
  /** True while the local human player bust-out edge vignette is pulsing */
  localEliminatedVignette: boolean;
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

export const ELIMINATION_BANNER_MS = 1400;
export const ELIMINATION_VIGNETTE_MS = 950;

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
  };
}

export interface ChoreographyController {
  getState: () => TableChoreographyState;
  update: (
    gameState: SanitizedGameState | null,
    activeMode: string,
    dealSeq?: number,
    localPlayerId?: string
  ) => void;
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
  let knownPlayerEliminated = new Map<string, boolean>();
  let elimTimers: Array<ReturnType<typeof setTimeout>> = [];
  let pendingElimPlayers: Array<{ id: string; name: string }> = [];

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

  const clearElimTimers = () => {
    for (const id of elimTimers) {
      clearTimeout(id);
    }
    elimTimers = [];
    pendingElimPlayers = [];
  };

  const schedule = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, Math.max(0, ms));
    timers.push(id);
  };

  const scheduleElim = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, Math.max(0, ms));
    elimTimers.push(id);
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
    prevHandNumber = 0;
    prevDealSeq = 0;
    prevCommunityCount = 0;
    prevSecondCount = 0;
    timelineEndAt = 0;
    knownPlayerEliminated = new Map();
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
    reduced: boolean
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
        newlyEliminatedIds: new Set(),
        eliminationBanner: null,
        localEliminatedVignette: false,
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

    const reduced = isReducedMotion();
    updateBoardAndDeal(gameState, dealSeq, reduced);
    processEliminations(gameState, localPlayerId, reduced);
  };

  return {
    getState: () => state,
    update,
    dispose: () => {
      clearAllTimers();
      clearElimTimers();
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
    controllerRef.current?.update(gameState, activeMode, dealSeq, localPlayerId);
  }, [shared, gameState, activeMode, dealSeq, localPlayerId, currentDealKey]);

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
      newlyEliminatedIds: EMPTY_ELIM_IDS,
      eliminationBanner: null,
      localEliminatedVignette: false,
    };
  }

  return state;
}
