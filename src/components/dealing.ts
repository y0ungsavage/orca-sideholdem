import type { Card, GamePhase, PlayerState } from '../engine/types';

export interface DealStep {
  playerId: string;
  seatIndex: number;
  cardIndex: 0 | 1;
  orderIndex: number;
  delayMs: number;
}

export interface HoleDealPlan {
  steps: DealStep[];
  flightDurationMs: number;
  totalDurationMs: number;
}

export const HOLE_CARD_FLIGHT_MS = 720;
export const FLOP_TOTAL_MS = 2460;
export const FLOP_WITHOUT_KNOCK_MS = 1980;
export const TURN_TOTAL_MS = 1380;
export const RIVER_TOTAL_MS = 1980;
export const ALL_IN_RUNOUT_SUSPENSE_MS = 450;

export function getHoleCardStaggerMs(totalCards: number): number {
  return totalCards <= 12
    ? 180
    : Math.max(108, Math.floor(1860 / Math.max(1, totalCards - 1)));
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Computes the authentic Texas Hold'em clockwise dealing order starting from
 * the Small Blind seat (consistent with `src/engine/game.ts`) for 2 rounds.
 */
export function computeHoleDealOrder(
  players: readonly Pick<
    PlayerState,
    'id' | 'seatIndex' | 'status' | 'isSmallBlind' | 'isDealer'
  >[],
  maxPlayers: number,
  smallBlindSeatIndex: number | null,
  dealerSeatIndex: number | null
): HoleDealPlan {
  const safeMax = Math.max(2, maxPlayers);
  const eligible = players.filter(
    (p) => p.status === 'active' || p.status === 'all_in'
  );

  if (eligible.length === 0) {
    return { steps: [], flightDurationMs: HOLE_CARD_FLIGHT_MS, totalDurationMs: 0 };
  }

  let startSeat = smallBlindSeatIndex;
  if (startSeat === null) {
    const sb = eligible.find((p) => p.isSmallBlind);
    if (sb) {
      startSeat = sb.seatIndex;
    } else if (dealerSeatIndex !== null) {
      startSeat = (dealerSeatIndex + 1) % safeMax;
    } else {
      startSeat = Math.min(...eligible.map((p) => p.seatIndex));
    }
  }

  const bySeat = new Map<number, (typeof eligible)[number]>();
  for (const p of eligible) {
    bySeat.set(p.seatIndex, p);
  }

  const clockwisePlayers: (typeof eligible)[number][] = [];
  for (let i = 0; i < safeMax; i++) {
    const seat = (startSeat + i) % safeMax;
    const player = bySeat.get(seat);
    if (player) {
      clockwisePlayers.push(player);
    }
  }

  const totalCards = clockwisePlayers.length * 2;
  const staggerMs = getHoleCardStaggerMs(totalCards);

  const steps: DealStep[] = [];
  let orderIndex = 0;

  // Round 1: 1st hole card to each active seat clockwise
  for (const p of clockwisePlayers) {
    steps.push({
      playerId: p.id,
      seatIndex: p.seatIndex,
      cardIndex: 0,
      orderIndex,
      delayMs: orderIndex * staggerMs,
    });
    orderIndex += 1;
  }

  // Round 2: 2nd hole card to each active seat clockwise
  for (const p of clockwisePlayers) {
    steps.push({
      playerId: p.id,
      seatIndex: p.seatIndex,
      cardIndex: 1,
      orderIndex,
      delayMs: orderIndex * staggerMs,
    });
    orderIndex += 1;
  }

  const lastDelay = steps.length > 0 ? steps[steps.length - 1].delayMs : 0;
  return {
    steps,
    flightDurationMs: HOLE_CARD_FLIGHT_MS,
    totalDurationMs: lastDelay + HOLE_CARD_FLIGHT_MS,
  };
}

export interface TransitionSnapshot {
  handNumber: number;
  phase: GamePhase;
  communityCardsCount: number;
  secondCommunityCardsCount?: number; // CHANGED
  activePlayersCount: number;
  eligiblePlayersCount: number;
}

function getBoardAnimationDurationMs( // CHANGED
  fromCount: number,
  toCount: number,
  flopMs: number,
  runoutBonus: number
): number {
  return (fromCount < 3 && toCount >= 3 ? flopMs : 0)
    + (fromCount < 4 && toCount >= 4 ? TURN_TOTAL_MS + runoutBonus : 0)
    + (fromCount < 5 && toCount >= 5 ? RIVER_TOTAL_MS + runoutBonus : 0);
}

/**
 * Returns how long (in ms) the current state transition's card-dealing or
 * community-reveal animation takes, so single-player AI actions can wait for
 * animations to finish before executing.
 */
export function getTransitionAnimationDurationMs(
  prev: TransitionSnapshot | null,
  next: TransitionSnapshot,
  reducedMotion = false
): number {
  if (reducedMotion) return 0;

  const sameHand = prev?.handNumber === next.handNumber; // CHANGED
  let holeMs = 0;
  if (!sameHand && next.handNumber > 0 && next.eligiblePlayersCount > 0) {
    const totalCards = next.eligiblePlayersCount * 2;
    const staggerMs = getHoleCardStaggerMs(totalCards);
    holeMs = (totalCards - 1) * staggerMs + HOLE_CARD_FLIGHT_MS;
  }

  const isAllInRunout = next.activePlayersCount <= 1;
  const runoutBonus = isAllInRunout ? ALL_IN_RUNOUT_SUSPENSE_MS : 0;

  const primaryMs = getBoardAnimationDurationMs(
    sameHand ? prev.communityCardsCount : 0,
    next.communityCardsCount,
    FLOP_TOTAL_MS,
    runoutBonus
  );
  const secondMs = getBoardAnimationDurationMs(
    sameHand ? prev.secondCommunityCardsCount ?? 0 : 0,
    next.secondCommunityCardsCount ?? 0,
    primaryMs > 0 ? FLOP_WITHOUT_KNOCK_MS : FLOP_TOTAL_MS,
    runoutBonus
  );
  return holeMs + primaryMs + secondMs;
}

/**
 * Counts how many leading community cards on Board 2 match Board 1
 * (0 for preflop all-in, 3 for flop all-in, 4 for turn all-in).
 */
export function getSharedPrefixCount(
  board1: readonly Card[],
  board2: readonly Card[] | null | undefined
): number {
  if (!board2 || board2.length === 0) return 0;
  const limit = Math.min(board1.length, board2.length);
  let count = 0;
  for (let i = 0; i < limit; i++) {
    if (board1[i].rank === board2[i].rank && board1[i].suit === board2[i].suit) {
      count++;
    } else {
      break;
    }
  }
  return count;
}
