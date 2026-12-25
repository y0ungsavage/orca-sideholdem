import type {
  GameState,
  PlayerState,
  SanitizedGameState,
  ShowdownResult,
} from '../engine/types';

function cloneVisiblePlayer(player: PlayerState, revealHoleCards: boolean): PlayerState {
  return {
    ...player,
    holeCards:
      revealHoleCards && player.holeCards
        ? [{ ...player.holeCards[0] }, { ...player.holeCards[1] }]
        : null,
  };
}

function sanitizeShowdownResult(
  result: ShowdownResult | null,
  players: readonly PlayerState[],
  isTrueShowdown: boolean
): ShowdownResult | null {
  if (!result) return null;
  return {
    endedByFold: result.endedByFold,
    handResults: isTrueShowdown
      ? result.handResults
          .filter((hr) => {
            const p = players.find((pl) => pl.id === hr.playerId);
            return p !== undefined && p.status !== 'folded';
          })
          .map((hr) => ({
            ...hr,
            holeCards: [{ ...hr.holeCards[0] }, { ...hr.holeCards[1] }] as [
              typeof hr.holeCards[0],
              typeof hr.holeCards[1],
            ],
            bestFiveCards: hr.bestFiveCards.map((c) => ({ ...c })),
          }))
      : [],
    potPayouts: result.potPayouts.map((pp) => ({
      ...pp,
      winnerIds: [...pp.winnerIds],
      payouts: { ...pp.payouts },
    })),
    totalPayouts: { ...result.totalPayouts },
  };
}

/**
 * Snapshot sanitizer for UI consumption:
 * - Strips the remaining deck so future community cards are never exposed to the UI.
 * - Always includes viewerPlayerId's own hole cards.
 * - Before showdown (or when a hand ends by fold), redacts opponents' hole cards to null.
 * - At showdown (when not ended by fold), reveals hole cards ONLY for non-folded contenders.
 */
export function sanitizeStateForPlayer(
  state: GameState,
  viewerPlayerId: string
): SanitizedGameState {
  const { deck: _strippedDeck, ...stateWithoutDeck } = state;

  const isTrueShowdown =
    state.phase === 'showdown' &&
    state.showdownResult !== null &&
    !state.showdownResult.endedByFold;

  const showdownContenderIds = new Set<string>(
    isTrueShowdown && state.showdownResult
      ? state.showdownResult.handResults.map((hr) => hr.playerId)
      : []
  );
  const revealedIds = new Set<string>(state.revealedPlayerIds);

  const players = state.players.map((player) => {
    const isSelf = player.id === viewerPlayerId;
    const isShowdownContender =
      isTrueShowdown &&
      player.status !== 'folded' &&
      showdownContenderIds.has(player.id);
    const isVoluntarilyRevealed = revealedIds.has(player.id);

    return cloneVisiblePlayer(player, isSelf || isShowdownContender || isVoluntarilyRevealed);
  });

  const showdownResult = sanitizeShowdownResult(state.showdownResult, state.players, isTrueShowdown);
  const secondShowdownResult = sanitizeShowdownResult(
    state.secondShowdownResult,
    state.players,
    isTrueShowdown
  );

  return {
    ...stateWithoutDeck,
    config: { ...state.config },
    players,
    communityCards: state.communityCards.map((c) => ({ ...c })),
    pots: state.pots.map((pot) => ({
      ...pot,
      eligiblePlayerIds: [...pot.eligiblePlayerIds],
    })),
    lastAction: state.lastAction ? { ...state.lastAction } : null,
    showdownResult,
    lastSquidSettlement: state.lastSquidSettlement
      ? {
          ...state.lastSquidSettlement,
          payouts: { ...state.lastSquidSettlement.payouts },
        }
      : null,
    revealedPlayerIds: [...state.revealedPlayerIds],
    rabbitCards: state.rabbitCards.map((c) => ({ ...c })),
    secondBoard: state.secondBoard ? state.secondBoard.map((c) => ({ ...c })) : null,
    secondShowdownResult,
    runItTwicePrompt: null,
    playerHistory: state.playerHistory
      ? Object.fromEntries(
          Object.entries(state.playerHistory).map(([id, list]) => [
            id,
            list.map((obs) => ({ ...obs })),
          ])
        )
      : undefined,
    handActions: state.handActions ? state.handActions.map((a) => ({ ...a })) : undefined,
  };
}
