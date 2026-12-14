import type { PlayerState, Pot } from './types';

/**
 * Computes main pot and any side pots from players' totalCommitted chips.
 * Folded players contribute dead money into the pots up to their commitment level
 * without being eligible to win them.
 */
export function calculatePots(players: readonly PlayerState[]): Pot[] {
  const nonFolded = players.filter(
    (p) => (p.status === 'active' || p.status === 'all_in') && p.totalCommitted > 0
  );

  const totalCommittedAll = players.reduce((sum, p) => sum + p.totalCommitted, 0);
  if (totalCommittedAll === 0 || nonFolded.length === 0) {
    return [];
  }

  const distinctLevels = Array.from(new Set(nonFolded.map((p) => p.totalCommitted))).sort(
    (a, b) => a - b
  );

  const pots: Pot[] = [];
  let prevLevel = 0;

  for (const level of distinctLevels) {
    let sliceAmount = 0;
    for (const p of players) {
      if (p.totalCommitted > prevLevel) {
        sliceAmount += Math.min(p.totalCommitted, level) - prevLevel;
      }
    }

    const eligiblePlayerIds = nonFolded
      .filter((p) => p.totalCommitted >= level)
      .map((p) => p.id);

    if (sliceAmount > 0 && eligiblePlayerIds.length > 0) {
      pots.push({
        id: pots.length === 0 ? 'main' : `side-${pots.length}`,
        amount: sliceAmount,
        eligiblePlayerIds,
        isMain: pots.length === 0,
      });
    }

    prevLevel = level;
  }

  // Defensive: if any folded player committed more than the highest non-folded level,
  // attach that dead money to the final pot.
  let leftoverFolded = 0;
  for (const p of players) {
    if (p.status === 'folded' && p.totalCommitted > prevLevel) {
      leftoverFolded += p.totalCommitted - prevLevel;
    }
  }
  if (leftoverFolded > 0 && pots.length > 0) {
    pots[pots.length - 1] = {
      ...pots[pots.length - 1],
      amount: pots[pots.length - 1].amount + leftoverFolded,
    };
  }

  return pots;
}

/**
 * Orders winning player IDs clockwise starting from the seat immediately left of the dealer,
 * so odd chips in split pots are awarded deterministically per standard Hold'em rules.
 */
export function distributePotPayout(
  potAmount: number,
  winnerIds: readonly string[],
  players: readonly PlayerState[],
  dealerSeatIndex: number,
  maxPlayers: number
): Record<string, number> {
  if (!Number.isSafeInteger(potAmount) || potAmount < 0) {
    throw new Error(`potAmount must be a non-negative safe integer (got ${potAmount})`);
  }
  if (potAmount === 0 || winnerIds.length === 0) {
    return {};
  }

  const seatById = new Map<string, number>();
  for (const p of players) {
    seatById.set(p.id, p.seatIndex);
  }

  const orderedWinners = [...winnerIds].sort((a, b) => {
    const seatA = seatById.get(a) ?? 0;
    const seatB = seatById.get(b) ?? 0;
    const distA = (seatA - dealerSeatIndex - 1 + maxPlayers * 2) % maxPlayers;
    const distB = (seatB - dealerSeatIndex - 1 + maxPlayers * 2) % maxPlayers;
    return distA - distB;
  });

  const baseShare = Math.floor(potAmount / orderedWinners.length);
  let remainder = potAmount % orderedWinners.length;

  const payouts: Record<string, number> = {};
  for (const id of orderedWinners) {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder--;
    payouts[id] = baseShare + extra;
  }
  return payouts;
}
