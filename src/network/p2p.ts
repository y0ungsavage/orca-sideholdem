import {
  getRelaySockets,
  joinRoom,
  selfId as trysteroSelfId,
  type BaseRoomConfig,
  type RelayConfig,
  type TurnConfig,
} from 'trystero/nostr';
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

export type ConnectionPhase =
  | 'connecting_relay'
  | 'waiting_for_host'
  | 'connected'
  | 'error'
  | 'disconnected';

export type NetworkErrorCode =
  | 'relay_unreachable'
  | 'join_timeout'
  | 'handshake_timeout'
  | 'ice_failed'
  | 'host_disconnected';

export interface NetworkErrorInfo {
  code: NetworkErrorCode;
  title: string;
  message: string;
  canRetry: boolean;
  roomCode?: string;
}

/**
 * Curated active public Nostr relays for deterministic signaling overlap.
 * Using an explicit list avoids `trystero/nostr` picking disjoint random subsets
 * of obscure/slow relays across peers behind different networks or VPNs.
 */
export const DEFAULT_NOSTR_RELAY_URLS: readonly string[] = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://relay.nostr.band',
] as const;

/**
 * Public STUN servers for WebRTC ICE candidate discovery across NATs and VPNs.
 */
export const DEFAULT_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

export function buildNetworkError(
  code: NetworkErrorCode,
  roomCode?: string,
  detail?: string
): NetworkErrorInfo {
  const normalizedCode = roomCode ? normalizeRoomCode(roomCode) : undefined;
  switch (code) {
    case 'relay_unreachable':
      return {
        code,
        title: '无法连接信令节点',
        message: detail
          ? `无法连接公共信令节点（常见于受限网络或 VPN 规则）。详情：${detail}`
          : '无法连接公共信令节点（常见于受限网络或 VPN 规则）。请检查网络连接或切换 VPN 节点后重试。',
        canRetry: Boolean(normalizedCode),
        roomCode: normalizedCode,
      };
    case 'join_timeout':
      return {
        code,
        title: '未找到房主或连接超时',
        message:
          '未能在规定时间内发现该房间的房主。请确认房间号是否正确、房主仍在房间内，或检查 VPN / 防火墙是否拦截了 P2P 发现。',
        canRetry: Boolean(normalizedCode),
        roomCode: normalizedCode,
      };
    case 'handshake_timeout':
      return {
        code,
        title: 'P2P 直连握手超时',
        message:
          '已发现房间但未能完成牌桌同步，通常是 WebRTC 直连被对称型 NAT VPN 或严格防火墙阻断。建议关闭 VPN 或切换支持 UDP 的节点后重试。',
        canRetry: Boolean(normalizedCode),
        roomCode: normalizedCode,
      };
    case 'ice_failed':
      return {
        code,
        title: 'WebRTC 直连失败',
        message: detail
          ? `WebRTC P2P 直连建立失败（常见于对称型 NAT VPN 或严格防火墙）。建议关闭 VPN 或切换支持 UDP 的节点后重试。详情：${detail}`
          : 'WebRTC P2P 直连建立失败（常见于对称型 NAT VPN 或严格防火墙）。建议关闭 VPN 或切换支持 UDP 的节点后重试。',
        canRetry: Boolean(normalizedCode),
        roomCode: normalizedCode,
      };
    case 'host_disconnected':
      return {
        code,
        title: '房主已断开连接',
        message: '房主已离开房间或网络连接中断，当前牌局已结束。你可以尝试重新加入或返回大厅。',
        canRetry: Boolean(normalizedCode),
        roomCode: normalizedCode,
      };
  }
}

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

export interface RelaySocketLike {
  readyState: number;
}

export interface P2PRoomOptions {
  roomCode: string;
  appId?: string;
  password?: string;
  relayUrls?: string[];
  relayRedundancy?: number;
  rtcConfig?: RTCConfiguration;
  roomFactory?: TrysteroRoomFactory;
  relaySocketsGetter?: () => Record<string, RelaySocketLike | undefined>;
  selfId?: string;
}

export interface P2PTransport {
  readonly roomCode: string;
  readonly namespace: string;
  readonly selfId: string;
  getState: () => P2PConnectionState;
  getPeers: () => string[];
  getOpenRelayCount?: () => number | null;
  onStateChange: (cb: (state: P2PConnectionState, error?: string | null) => void) => () => void;
  onPeerJoin: (cb: (peerId: string) => void) => () => void;
  onPeerLeave: (cb: (peerId: string) => void) => () => void;
  onMessage: (cb: (message: ProtocolMessage, peerId: string) => void) => () => void;
  sendToPeer: (peerId: string, message: ProtocolMessage) => Promise<void>;
  broadcast: (message: ProtocolMessage) => Promise<void>;
  leave: () => Promise<void> | void;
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
  const relaySocketsGetter =
    options.relaySocketsGetter ??
    (options.roomFactory
      ? undefined
      : () => getRelaySockets() as Record<string, RelaySocketLike | undefined>);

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
  let resolvedRelayUrls: string[] = [];

  try {
    resolvedRelayUrls = options.relayUrls ? [...options.relayUrls] : [...DEFAULT_NOSTR_RELAY_URLS];
    const resolvedRelayRedundancy =
      options.relayRedundancy !== undefined
        ? options.relayRedundancy
        : resolvedRelayUrls.length;
    const config: BaseRoomConfig & RelayConfig & TurnConfig = {
      appId: options.appId ?? DEFAULT_APP_ID,
      ...(options.password ? { password: options.password } : {}),
      relayUrls: resolvedRelayUrls,
      relayRedundancy: resolvedRelayRedundancy,
      rtcConfig: options.rtcConfig ?? DEFAULT_RTC_CONFIG,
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
    getPeers: () => Array.from(peers),
    getOpenRelayCount: () => {
      if (!relaySocketsGetter) return null;
      const sockets = relaySocketsGetter();
      let openCount = 0;
      for (const url of resolvedRelayUrls) {
        if (sockets[url]?.readyState === 1) {
          openCount++;
        }
      }
      return openCount;
    },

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

    leave: () => {
      if (hasLeft) return;
      hasLeft = true;
      peers.clear();
      try {
        setState('disconnected', null);
      } catch {
        // Ignore throwing state listeners so underlying room.leave() always runs
      } finally {
        stateListeners.clear();
        peerJoinListeners.clear();
        peerLeaveListeners.clear();
        messageListeners.clear();
      }
      const result = room.leave();
      if (result && typeof (result as Promise<void>).then === 'function') {
        return result as Promise<void>;
      }
      return undefined;
    },
  };
}
