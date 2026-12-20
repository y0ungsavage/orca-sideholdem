import type { Card, GamePhase, ShowdownResult } from '../engine/types';

export function cardKey(card: Card): string {
  return `${card.rank}-${card.suit}`;
}

export function getShowdownWinnerIds(result: ShowdownResult | null | undefined): Set<string> {
  const winnerIds = new Set<string>();
  if (!result || result.endedByFold) {
    return winnerIds;
  }

  for (const potPayout of result.potPayouts) {
    for (const id of potPayout.winnerIds) {
      winnerIds.add(id);
    }
  }
  for (const [id, amount] of Object.entries(result.totalPayouts)) {
    if (amount > 0) {
      winnerIds.add(id);
    }
  }
  return winnerIds;
}

/**
 * Returns the union of best-5 card keys for all winning players in a ShowdownResult.
 * Returns an empty set for null, endedByFold, or empty handResults.
 */
export function getWinningBestFiveKeys(result: ShowdownResult | null | undefined): Set<string> {
  const keys = new Set<string>();
  if (!result || result.endedByFold) {
    return keys;
  }

  const winnerIds = getShowdownWinnerIds(result);
  for (const hr of result.handResults) {
    if (!winnerIds.has(hr.playerId)) continue;
    for (const card of hr.bestFiveCards) {
      keys.add(cardKey(card));
    }
  }
  return keys;
}

export interface ShowdownHighlightState {
  board1Active: boolean;
  board1WinningKeys: ReadonlySet<string>;
  board2Active: boolean;
  board2WinningKeys: ReadonlySet<string>;
  holeCardsActive: boolean;
  isRunItTwice: boolean;
  revealedWinnerIds: ReadonlySet<string>;
  revealedHoleWinningKeys: ReadonlySet<string>;
}

const EMPTY_KEYS: ReadonlySet<string> = new Set();

export function computeShowdownHighlights(params: {
  phase: GamePhase;
  isRunItTwice: boolean;
  showdownResult: ShowdownResult | null;
  secondShowdownResult: ShowdownResult | null;
  isBoard1WinnerRevealed: boolean;
  isBoard2WinnerRevealed: boolean;
}): ShowdownHighlightState {
  const {
    phase,
    isRunItTwice,
    showdownResult,
    secondShowdownResult,
    isBoard1WinnerRevealed,
    isBoard2WinnerRevealed,
  } = params;

  const isTrueShowdown =
    phase === 'showdown' &&
    showdownResult !== null &&
    !showdownResult.endedByFold &&
    showdownResult.handResults.length > 0;

  if (!isTrueShowdown) {
    return {
      board1Active: false,
      board1WinningKeys: EMPTY_KEYS,
      board2Active: false,
      board2WinningKeys: EMPTY_KEYS,
      holeCardsActive: false,
      isRunItTwice,
      revealedWinnerIds: EMPTY_KEYS,
      revealedHoleWinningKeys: EMPTY_KEYS,
    };
  }

  const board1Active = isBoard1WinnerRevealed;
  const board1WinningKeys = board1Active
    ? getWinningBestFiveKeys(showdownResult)
    : EMPTY_KEYS;
  const board1WinnerIds = board1Active
    ? getShowdownWinnerIds(showdownResult)
    : EMPTY_KEYS;

  const board2Active =
    isRunItTwice &&
    isBoard2WinnerRevealed &&
    secondShowdownResult !== null &&
    !secondShowdownResult.endedByFold &&
    secondShowdownResult.handResults.length > 0;
  const board2WinningKeys = board2Active
    ? getWinningBestFiveKeys(secondShowdownResult)
    : EMPTY_KEYS;
  const board2WinnerIds = board2Active
    ? getShowdownWinnerIds(secondShowdownResult)
    : EMPTY_KEYS;

  const holeCardsActive = board1Active || board2Active;
  const revealedWinnerIds = new Set<string>();
  const revealedHoleWinningKeys = new Set<string>();

  for (const id of board1WinnerIds) revealedWinnerIds.add(id);
  for (const id of board2WinnerIds) revealedWinnerIds.add(id);
  for (const key of board1WinningKeys) revealedHoleWinningKeys.add(key);
  for (const key of board2WinningKeys) revealedHoleWinningKeys.add(key);

  return {
    board1Active,
    board1WinningKeys,
    board2Active,
    board2WinningKeys,
    holeCardsActive,
    isRunItTwice,
    revealedWinnerIds,
    revealedHoleWinningKeys,
  };
}

export function getCommunityCardVisualState(
  card: Card,
  boardActive: boolean,
  winningKeys: ReadonlySet<string>
): { highlighted: boolean; dimmed: boolean } {
  if (!boardActive) {
    return { highlighted: false, dimmed: false };
  }
  const isWinning = winningKeys.has(cardKey(card));
  return { highlighted: isWinning, dimmed: !isWinning };
}

export function getHoleCardVisualState(
  card: Card,
  playerId: string,
  highlights: ShowdownHighlightState
): { highlighted: boolean; dimmed: boolean } {
  if (!highlights.holeCardsActive) {
    return { highlighted: false, dimmed: false };
  }
  const isWinner = highlights.revealedWinnerIds.has(playerId);
  if (isWinner) {
    const isWinningCard = highlights.revealedHoleWinningKeys.has(cardKey(card));
    return { highlighted: isWinningCard, dimmed: !isWinningCard };
  }
  // In staged RIT between Board 1 reveal and Board 2 reveal, do not dim
  // non-Board-1 winners yet since they may still win Board 2.
  if (highlights.isRunItTwice && !highlights.board2Active) {
    return { highlighted: false, dimmed: false };
  }
  return { highlighted: false, dimmed: true };
}
