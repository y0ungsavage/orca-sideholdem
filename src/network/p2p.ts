import { joinRoom, selfId as trysteroSelfId, type BaseRoomConfig, type RelayConfig, type TurnConfig } from 'trystero/nostr';
import { isProtocolMessage, toRoomNamespace, type ProtocolMessage } from './protocol';

/**
 * Signaling strategy: `trystero/nostr`
 * - Pure browser ESM (`@noble/secp256k1` + native WebSocket + WebCrypto), requiring zero Node.js polyfills or `eval`.
 * - Bundles cleanly in Vite for MV3 Chrome/Edge Side Panel CSP compliance.
 */
export const DEFAULT_APP_ID = 'side-holdem-p2p-v1' as const;
export const DEFAULT_ACTION_NAMESPACE = 'sh-msg-v1' as const;

/**
 * 32-character uppercase alphanumeric alphabet excluding ambiguous characters (`0`, `O`, `1`, `I`).
 */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ' as const;
export const ROOM_CODE_LENGTH = 4 as const;

export type P2PConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error';

export type TrysteroActionSender<T> = (data: T, targetPeers?: string | string[] | null) => Promise<void[]> | void;
export type TrysteroActionReceiver<T> = (receiver: (data: T, peerId: string) => void) => void;

export interface TrysteroRoomLike {
  makeAction: <T>(namespace: string) => [TrysteroActionSender<T>, TrysteroActionReceiver<T>, unknown?];
  onPeerJoin: (fn: (peerId: string) => void) => void;
  onPeerLeave: (fn: (peerId: string) => void) => void;
  leave: () => Promise<void> | void;
  getPeers?: () => Record<string, unknown>;
}

export type TrysteroRoomFactory = (
  config: BaseRoomConfig & RelayConfig & TurnConfig,
  roomId: string
) => TrysteroRoomLike;

export interface P2PRoomOptions {
  roomCode: string;
  appId?: string;
  password?: string;
  relayUrls?: string[];
  relayRedundancy?: number;
  rtcConfig?: RTCConfiguration;
  roomFactory?: TrysteroRoomFactory;
  selfId?: string;
}

export interface P2PTransport {
  readonly roomCode: string;
  readonly namespace: string;
  readonly selfId: string;
  getState: () => P2PConnectionState;
  getLastError: () => string | null;
  getPeers: () => string[];
  onStateChange: (cb: (state: P2PConnectionState, error?: string | null) => void) => () => void;
  onPeerJoin: (cb: (peerId: string) => void) => () => void;
  onPeerLeave: (cb: (peerId: string) => void) => () => void;
  onMessage: (cb: (message: ProtocolMessage, peerId: string) => void) => () => void;
  sendToPeer: (peerId: string, message: ProtocolMessage) => Promise<void>;
  broadcast: (message: ProtocolMessage) => Promise<void>;
  leave: () => Promise<void>;
}

/**
 * Generates a 4-character uppercase room code excluding ambiguous characters (`0, O, 1, I`).
 */
export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const idx = Math.floor(rng() * ROOM_CODE_ALPHABET.length);
    const clamped = Math.max(0, Math.min(ROOM_CODE_ALPHABET.length - 1, idx));
    code += ROOM_CODE_ALPHABET[clamped];
  }
  return code;
}

export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase();
}

export function isValidRoomCode(code: string): boolean {
  const normalized = normalizeRoomCode(code);
  if (normalized.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of normalized) {
    if (!ROOM_CODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

export function createP2PRoomSession(options: P2PRoomOptions): P2PTransport {
  const roomCode = normalizeRoomCode(options.roomCode);
  const namespace = toRoomNamespace(roomCode);
  const resolvedSelfId = options.selfId ?? trysteroSelfId;
  const factory: TrysteroRoomFactory =
    options.roomFactory ?? ((cfg, id) => joinRoom(cfg, id) as unknown as TrysteroRoomLike);

  let state: P2PConnectionState = 'connecting';
  let lastError: string | null = null;
  let hasLeft = false;

  const peers = new Set<string>();
  const stateListeners = new Set<(nextState: P2PConnectionState, error?: string | null) => void>();
  const peerJoinListeners = new Set<(peerId: string) => void>();
  const peerLeaveListeners = new Set<(peerId: string) => void>();
  const messageListeners = new Set<(message: ProtocolMessage, peerId: string) => void>();

  const setState = (nextState: P2PConnectionState, error: string | null = null) => {
    if (state === nextState && lastError === error) return;
    state = nextState;
    lastError = error;
    for (const cb of stateListeners) {
      cb(state, lastError);
    }
  };

  let room: TrysteroRoomLike;
  let sendAction: TrysteroActionSender<unknown>;

  try {
    const config: BaseRoomConfig & RelayConfig & TurnConfig = {
      appId: options.appId ?? DEFAULT_APP_ID,
      ...(options.password ? { password: options.password } : {}),
      ...(options.relayUrls ? { relayUrls: options.relayUrls } : {}),
      ...(options.relayRedundancy !== undefined ? { relayRedundancy: options.relayRedundancy } : {}),
      ...(options.rtcConfig ? { rtcConfig: options.rtcConfig } : {}),
    };

    room = factory(config, namespace);

    const [sender, receiver] = room.makeAction<unknown>(DEFAULT_ACTION_NAMESPACE);
    sendAction = sender;

    room.onPeerJoin((peerId) => {
      if (hasLeft) return;
      peers.add(peerId);
      for (const cb of peerJoinListeners) {
        cb(peerId);
      }
    });

    room.onPeerLeave((peerId) => {
      if (hasLeft) return;
      peers.delete(peerId);
      for (const cb of peerLeaveListeners) {
        cb(peerId);
      }
    });

    receiver((payload, peerId) => {
      if (hasLeft) return;
      if (!isProtocolMessage(payload)) {
        return;
      }
      for (const cb of messageListeners) {
        cb(payload, peerId);
      }
    });

    if (state === 'connecting') {
      setState('connected', null);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to join P2P room';
    setState('error', message);
    throw err;
  }

  return {
    roomCode,
    namespace,
    selfId: resolvedSelfId,

    getState: () => state,
    getLastError: () => lastError,
    getPeers: () => Array.from(peers),

    onStateChange: (cb) => {
      stateListeners.add(cb);
      return () => {
        stateListeners.delete(cb);
      };
    },

    onPeerJoin: (cb) => {
      peerJoinListeners.add(cb);
      return () => {
        peerJoinListeners.delete(cb);
      };
    },

    onPeerLeave: (cb) => {
      peerLeaveListeners.add(cb);
      return () => {
        peerLeaveListeners.delete(cb);
      };
    },

    onMessage: (cb) => {
      messageListeners.add(cb);
      return () => {
        messageListeners.delete(cb);
      };
    },

    sendToPeer: async (peerId, message) => {
      if (hasLeft) return;
      await Promise.resolve(sendAction(message, peerId));
    },

    broadcast: async (message) => {
      if (hasLeft) return;
      await Promise.resolve(sendAction(message));
    },

    leave: async () => {
      if (hasLeft) return;
      hasLeft = true;
      peers.clear();
      setState('disconnected', null);
      await Promise.resolve(room.leave());
    },
  };
}
