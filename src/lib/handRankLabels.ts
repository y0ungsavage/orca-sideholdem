import type { PlayerState, ShowdownResult } from '../engine/types';

export const HAND_NAME_ZH: Record<string, string> = {
  'Royal Flush': '皇家同花顺',
  'Straight Flush': '同花顺',
  'Four of a Kind': '四条',
  'Full House': '葫芦',
  Flush: '同花',
  Straight: '顺子',
  'Three of a Kind': '三条',
  'Two Pair': '两对',
  Pair: '一对',
  'One Pair': '一对',
  'High Card': '高牌',
};

/**
 * Translates an engine hand category name (English) into its unified Chinese label.
 * Keeps `src/engine/` and P2P protocol payloads 100% backward-compatible.
 */
export function translateHandName(handName: string): string {
  return HAND_NAME_ZH[handName] ?? handName;
}

const COMPACT_CHIP_THRESHOLD = 10_000_000;
const COMPACT_SUFFIXES: ReadonlyArray<readonly [number, string]> = [
  [1e15, 'Q'],
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
];

/**
 * Formats chip payouts for winner banners:
 * - Normal amounts (< 10,000,000) keep exact comma-separated digits (e.g. `12,000`, `9,999,999`).
 * - Large/extreme amounts (>= 10,000,000) format compactly (e.g. `10.0M`, `1.0B`, `4.0Q`, `9.0Q`)
 *   so banners never clip horizontally at 360px/420px side-panel widths.
 */
export function formatCompactChipAmount(amount: number): string {
  const abs = Math.abs(amount);
  if (!Number.isFinite(amount) || abs < COMPACT_CHIP_THRESHOLD) {
    return amount.toLocaleString('en-US');
  }
  const sign = amount < 0 ? '-' : '';
  for (let i = 0; i < COMPACT_SUFFIXES.length; i += 1) {
    const [unit, suffix] = COMPACT_SUFFIXES[i];
    if (abs >= unit) {
      const scaled = abs / unit;
      if (scaled >= 999.95 && i > 0) {
        const [nextUnit, nextSuffix] = COMPACT_SUFFIXES[i - 1];
        return `${sign}${(abs / nextUnit).toFixed(1)}${nextSuffix}`;
      }
      return `${sign}${scaled.toFixed(1)}${suffix}`;
    }
  }
  return amount.toLocaleString('en-US');
}

export interface WinnerBannerSummary {
  names: string;
  handNameZh: string | null;
  amount: number;
  isSplitPot: boolean;
  isMultiPotSplit: boolean;
  isOddChipSplit?: boolean; // CHANGED
}

/**
 * Builds a compact, single-line winner summary for either a single-board showdown
 * or one board of a Run It Twice (RIT) showdown.
 *
 * - Fold wins omit the hand rank (`handNameZh: null`).
 * - Single winners display their truncated name, Chinese hand rank, and payout.
 * - Pure single-pot splits display `平分` with the shared rank and the equal share or odd-chip pot total. // CHANGED
 * - Multi-pot distinct winner sets display `多池` with the main-pot rank (plus `等` when ranks differ)
 *   and the total awarded payout so no side-pot payout is hidden.
 */
export function buildWinnerSummary(
  result: ShowdownResult | null,
  players: PlayerState[]
): WinnerBannerSummary | null {
  if (!result) return null;
  const entries = Object.entries(result.totalPayouts).filter(([, amt]) => amt > 0);
  if (entries.length === 0) return null;

  const getPlayerName = (pid: string) => players.find((p) => p.id === pid)?.name ?? '玩家';
  const topAmount = Math.max(...entries.map(([, amt]) => amt));
  const winnerIds = entries.map(([pid]) => pid);
  const winnerNames = winnerIds.map(getPlayerName).join(' & ');

  // Fold wins (no showdown): never display a hand rank name.
  if (result.endedByFold) {
    return {
      names: winnerNames,
      handNameZh: null,
      amount: topAmount,
      isSplitPot: false,
      isMultiPotSplit: false,
    };
  }

  const allPotWinnerIds = new Set(result.potPayouts.flatMap((pp) => pp.winnerIds));
  const splitParticipantIds = new Set([...winnerIds, ...allPotWinnerIds]);
  const hasUnequalShares = [...splitParticipantIds].some(
    (pid) => (result.totalPayouts[pid] ?? 0) !== topAmount
  );
  const totalAwarded = entries.reduce((sum, [, amt]) => sum + amt, 0);

  // Single winner on this board
  if (entries.length === 1 && !hasUnequalShares) {
    const [topPid] = entries[0];
    const topHand = result.handResults.find((hr) => hr.playerId === topPid);
    return {
      names: getPlayerName(topPid),
      handNameZh: topHand ? translateHandName(topHand.handName) : null,
      amount: topAmount,
      isSplitPot: false,
      isMultiPotSplit: false,
    };
  }

  // Multiple payout recipients: distinguish tied split pot vs multi-pot distinct winner sets.
  const mainPot =
    result.potPayouts.find((pp) => pp.potId === 'main' && pp.winnerIds.length > 0) ??
    result.potPayouts.find((pp) => pp.winnerIds.length > 0);
  const hasMultipleDistinctWinners =
    result.potPayouts.length > 1 &&
    new Set(result.potPayouts.map((pp) => [...pp.winnerIds].sort().join(','))).size > 1;

  const mainWinnerIds =
    mainPot && mainPot.winnerIds.length > 0 ? mainPot.winnerIds : winnerIds;
  const mainWinnerHands = mainWinnerIds
    .map((pid) => result.handResults.find((hr) => hr.playerId === pid)?.handName)
    .filter((name): name is string => Boolean(name));
  const uniqueMainHands = new Set(mainWinnerHands);

  if (hasMultipleDistinctWinners) {
    const allWinningHandNames = winnerIds
      .map((pid) => result.handResults.find((hr) => hr.playerId === pid)?.handName)
      .filter((name): name is string => Boolean(name));
    const uniqueAllHands = new Set(allWinningHandNames);
    const sharedMainHand = uniqueMainHands.size === 1 ? mainWinnerHands[0] : null;
    const allShareSameRank = uniqueAllHands.size === 1 && sharedMainHand !== null;

    return {
      names: '多池',
      handNameZh: sharedMainHand
        ? `${translateHandName(sharedMainHand)}${allShareSameRank ? '' : ' 等'}`
        : null,
      amount: totalAwarded > 0 ? totalAwarded : topAmount,
      isSplitPot: false,
      isMultiPotSplit: true,
    };
  }

  const sharedHand = uniqueMainHands.size === 1 ? mainWinnerHands[0] : null;
  return {
    names: '平分',
    handNameZh: sharedHand ? translateHandName(sharedHand) : null,
    amount: hasUnequalShares ? (totalAwarded > 0 ? totalAwarded : topAmount) : topAmount,
    isSplitPot: true,
    isMultiPotSplit: false,
    isOddChipSplit: hasUnequalShares,
  };
}
