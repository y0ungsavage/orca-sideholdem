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

export interface WinnerBannerSummary {
  names: string;
  handNameZh: string | null;
  amount: number;
  isSplitPot: boolean;
  isMultiPotSplit: boolean;
}

/**
 * Builds a compact, single-line winner summary for either a single-board showdown
 * or one board of a Run It Twice (RIT) showdown.
 *
 * - Fold wins omit the hand rank (`handNameZh: null`).
 * - Single winners display their truncated name, Chinese hand rank, and payout.
 * - True split pots display `平分` with the shared Chinese hand rank.
 * - Multi-pot side-pot splits show the main pot winner(s) and never attach a wrong rank.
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

  // Single winner on this board
  if (entries.length === 1) {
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

  // Multiple payout recipients: distinguish tied split pot vs side-pot multi-winner.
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
    const primaryAmount =
      mainPot && mainPot.winnerIds.length > 0
        ? Math.max(...mainPot.winnerIds.map((pid) => mainPot.payouts[pid] ?? 0))
        : topAmount;
    const isMainPotSplit = mainWinnerIds.length > 1 && uniqueMainHands.size === 1;
    const sharedMainHand = uniqueMainHands.size === 1 ? mainWinnerHands[0] : null;
    const displayNames =
      mainWinnerIds.length === 1 ? getPlayerName(mainWinnerIds[0]) : winnerNames;

    return {
      names: isMainPotSplit ? '平分' : displayNames,
      handNameZh: sharedMainHand ? translateHandName(sharedMainHand) : null,
      amount: primaryAmount > 0 ? primaryAmount : topAmount,
      isSplitPot: isMainPotSplit,
      isMultiPotSplit: true,
    };
  }

  const sharedHand = uniqueMainHands.size === 1 ? mainWinnerHands[0] : null;
  return {
    names: '平分',
    handNameZh: sharedHand ? translateHandName(sharedHand) : null,
    amount: topAmount,
    isSplitPot: true,
    isMultiPotSplit: false,
  };
}
