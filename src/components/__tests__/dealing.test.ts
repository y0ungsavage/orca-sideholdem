import { describe, expect, it } from 'vitest';
import {
  ALL_IN_RUNOUT_SUSPENSE_MS,
  FLOP_TOTAL_MS,
  HOLE_CARD_FLIGHT_MS,
  RIVER_TOTAL_MS,
  TURN_TOTAL_MS,
  computeHoleDealOrder,
  getTransitionAnimationDurationMs,
} from '../dealing';

describe('computeHoleDealOrder', () => {
  it('deals 2 rounds clockwise starting from Small Blind and skips busted/sitting_out seats', () => {
    const players = [
      { id: 'p0', seatIndex: 0, status: 'active' as const, isSmallBlind: false, isDealer: true },
      { id: 'p1', seatIndex: 1, status: 'busted' as const, isSmallBlind: false, isDealer: false },
      { id: 'p2', seatIndex: 2, status: 'active' as const, isSmallBlind: true, isDealer: false },
      { id: 'p3', seatIndex: 3, status: 'sitting_out' as const, isSmallBlind: false, isDealer: false },
      { id: 'p4', seatIndex: 4, status: 'active' as const, isSmallBlind: false, isDealer: false },
    ];

    const plan = computeHoleDealOrder(players, 5, 2, 0);

    expect(plan.steps).toHaveLength(6);
    // Round 1: seat 2 (SB) -> seat 4 -> seat 0 (BTN)
    expect(plan.steps.slice(0, 3).map((s) => [s.playerId, s.cardIndex])).toEqual([
      ['p2', 0],
      ['p4', 0],
      ['p0', 0],
    ]);
    // Round 2: seat 2 (SB) -> seat 4 -> seat 0 (BTN)
    expect(plan.steps.slice(3, 6).map((s) => [s.playerId, s.cardIndex])).toEqual([
      ['p2', 1],
      ['p4', 1],
      ['p0', 1],
    ]);
    expect(plan.totalDurationMs).toBeGreaterThanOrEqual(HOLE_CARD_FLIGHT_MS);
    expect(plan.totalDurationMs).toBeLessThanOrEqual(950);
  });

  it('handles heads-up where dealer is Small Blind', () => {
    const players = [
      { id: 'btn', seatIndex: 0, status: 'active' as const, isSmallBlind: true, isDealer: true },
      { id: 'bb', seatIndex: 1, status: 'active' as const, isSmallBlind: false, isDealer: false },
    ];

    const plan = computeHoleDealOrder(players, 2, 0, 0);

    expect(plan.steps.map((s) => `${s.playerId}:${s.cardIndex}`)).toEqual([
      'btn:0',
      'bb:0',
      'btn:1',
      'bb:1',
    ]);
  });

  it('caps total deal duration under ~900ms even at 9-handed tables', () => {
    const players = Array.from({ length: 9 }, (_, i) => ({
      id: `p${i}`,
      seatIndex: i,
      status: 'active' as const,
      isSmallBlind: i === 1,
      isDealer: i === 0,
    }));

    const plan = computeHoleDealOrder(players, 9, 1, 0);
    expect(plan.steps).toHaveLength(18);
    expect(plan.totalDurationMs).toBeLessThanOrEqual(900);
  });
});

describe('getTransitionAnimationDurationMs', () => {
  it('returns hole deal duration on new hand and street durations on Flop/Turn/River', () => {
    const holeMs = getTransitionAnimationDurationMs(null, {
      handNumber: 1,
      phase: 'preflop',
      communityCardsCount: 0,
      activePlayersCount: 5,
      eligiblePlayersCount: 5,
    });
    expect(holeMs).toBeGreaterThan(500);
    expect(holeMs).toBeLessThanOrEqual(900);

    const flopMs = getTransitionAnimationDurationMs(
      { handNumber: 1, phase: 'preflop', communityCardsCount: 0, activePlayersCount: 3, eligiblePlayersCount: 5 },
      { handNumber: 1, phase: 'flop', communityCardsCount: 3, activePlayersCount: 3, eligiblePlayersCount: 5 }
    );
    expect(flopMs).toBe(FLOP_TOTAL_MS);

    const turnMs = getTransitionAnimationDurationMs(
      { handNumber: 1, phase: 'flop', communityCardsCount: 3, activePlayersCount: 2, eligiblePlayersCount: 5 },
      { handNumber: 1, phase: 'turn', communityCardsCount: 4, activePlayersCount: 2, eligiblePlayersCount: 5 }
    );
    expect(turnMs).toBe(TURN_TOTAL_MS);

    const riverRunoutMs = getTransitionAnimationDurationMs(
      { handNumber: 1, phase: 'turn', communityCardsCount: 4, activePlayersCount: 1, eligiblePlayersCount: 5 },
      { handNumber: 1, phase: 'river', communityCardsCount: 5, activePlayersCount: 1, eligiblePlayersCount: 5 }
    );
    expect(riverRunoutMs).toBe(RIVER_TOTAL_MS + ALL_IN_RUNOUT_SUSPENSE_MS);
  });

  it('returns 0 when prefers-reduced-motion is enabled', () => {
    const ms = getTransitionAnimationDurationMs(
      { handNumber: 1, phase: 'preflop', communityCardsCount: 0, activePlayersCount: 3, eligiblePlayersCount: 5 },
      { handNumber: 1, phase: 'flop', communityCardsCount: 3, activePlayersCount: 3, eligiblePlayersCount: 5 },
      true
    );
    expect(ms).toBe(0);
  });
});
