import type {
  GameState,
  PlayerActionInput,
  PlayerState,
  SanitizedGameState,
} from '../engine/types';

export const PROTOCOL_VERSION = 'v1' as const;
export const ROOM_NAMESPACE_PREFIX = 'side-holdem-v1-' as const;

export interface JoinRequestMessage {
  type: 'JOIN_REQUEST';
  playerId: string;
  playerName: string;
  preferredSeat?: number;
}

export interface PlayerActionMessage {
  type: 'PLAYER_ACTION';
  playerId: string;
  handNumber: number;
  action: PlayerActionInput;
}

export interface RebuyRequestMessage {
  type: 'REBUY_REQUEST';
  playerId: string;
}

export interface StartHandMessage {
  type: 'START_HAND';
  requestedBy?: string;
}

export interface StateSnapshotMessage {
  type: 'STATE_SNAPSHOT';
  viewerPlayerId: string;
  state: SanitizedGameState;
  sentAt: number;
}

export type RoomNoticeLevel = 'info' | 'warning' | 'error';

export interface RoomNoticeMessage {
  type: 'ROOM_NOTICE';
  level: RoomNoticeLevel;
  code: string;
  message: string;
  timestamp: number;
}

export type ClientToHostMessage =
  | JoinRequestMessage
  | PlayerActionMessage
  | RebuyRequestMessage
  | StartHandMessage;

export type HostToClientMessage = StateSnapshotMessage | RoomNoticeMessage;

export type ProtocolMessage =
  | JoinRequestMessage
  | PlayerActionMessage
  | RebuyRequestMessage
  | StartHandMessage
  | StateSnapshotMessage
  | RoomNoticeMessage;

export type ProtocolMessageType = ProtocolMessage['type'];

/**
 * Converts a user-facing room code into a deterministic Trystero room namespace.
 */
export function toRoomNamespace(code: string): string {
  const normalized = code.trim().toUpperCase();
  if (!normalized) {
    throw new Error('Room code cannot be empty');
  }
  return `${ROOM_NAMESPACE_PREFIX}${normalized}`;
}

function cloneVisiblePlayer(player: PlayerState, revealHoleCards: boolean): PlayerState {
  return {
    ...player,
    holeCards:
      revealHoleCards && player.holeCards
        ? [{ ...player.holeCards[0] }, { ...player.holeCards[1] }]
        : null,
  };
}

/**
 * Anti-peek snapshot sanitizer:
 * - Strips the remaining deck so future community cards cannot be inspected.
 * - Always includes viewerPlayerId's own hole cards.
 * - Before showdown (or when a hand ends by fold), redacts all other players' hole cards to null.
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

  const players = state.players.map((player) => {
    const isSelf = player.id === viewerPlayerId;
    const isShowdownContender =
      isTrueShowdown &&
      player.status !== 'folded' &&
      showdownContenderIds.has(player.id);

    return cloneVisiblePlayer(player, isSelf || isShowdownContender);
  });

  const showdownResult = state.showdownResult
    ? {
        endedByFold: state.showdownResult.endedByFold,
        handResults: isTrueShowdown
          ? state.showdownResult.handResults
              .filter((hr) => {
                const p = state.players.find((pl) => pl.id === hr.playerId);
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
        potPayouts: state.showdownResult.potPayouts.map((pp) => ({
          ...pp,
          winnerIds: [...pp.winnerIds],
          payouts: { ...pp.payouts },
        })),
        totalPayouts: { ...state.showdownResult.totalPayouts },
      }
    : null;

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
  };
}

const VALID_TYPES = new Set<ProtocolMessageType>([
  'JOIN_REQUEST',
  'PLAYER_ACTION',
  'REBUY_REQUEST',
  'START_HAND',
  'STATE_SNAPSHOT',
  'ROOM_NOTICE',
]);

export function isProtocolMessage(value: unknown): value is ProtocolMessage {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.type !== 'string') return false;
  return VALID_TYPES.has(candidate.type as ProtocolMessageType);
}
