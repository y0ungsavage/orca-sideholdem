import { create } from 'zustand';
import {
  addPlayer,
  applyAction,
  chooseBotAction,
  createTable,
  getBotThinkingDelayMs,
  getLegalActions,
  rebuyPlayer,
  startHand,
  type GameState,
  type GameVariant,
  type LegalActions,
  type PlayerActionInput,
  type SanitizedGameState,
  type TableConfig,
  type TableMode,
} from '../engine';
import {
  createP2PRoomSession,
  generateRoomCode,
  normalizeRoomCode,
  sanitizeStateForPlayer,
  type P2PConnectionState,
  type P2PTransport,
  type ProtocolMessage,
  type RoomNoticeLevel,
  type TrysteroRoomFactory,
} from '../network';

export type GameMode = 'lobby' | 'solo' | 'host' | 'guest';

export interface TablePreset {
  id: string;
  label: string;
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
  rebuyAmount: number;
}

export const TABLE_PRESETS: readonly TablePreset[] = [
  {
    id: '10-20',
    label: '10/20 · 5,000分',
    smallBlind: 10,
    bigBlind: 20,
    startingStack: 5000,
    rebuyAmount: 5000,
  },
  {
    id: '25-50',
    label: '25/50 · 10,000分',
    smallBlind: 25,
    bigBlind: 50,
    startingStack: 10000,
    rebuyAmount: 10000,
  },
  {
    id: '50-100',
    label: '50/100 · 25,000分',
    smallBlind: 50,
    bigBlind: 100,
    startingStack: 25000,
    rebuyAmount: 25000,
  },
] as const;

export const STACK_DEPTH_OPTIONS = [100, 200, 250] as const;
export type StackDepthBB = (typeof STACK_DEPTH_OPTIONS)[number];

export interface LobbySettings {
  nickname: string;
  variant: GameVariant;
  mode: TableMode;
  maxPlayers: number;
  presetId: string;
  stackDepthBB: StackDepthBB;
  squidGameEnabled: boolean;
  fillBotsInHost: boolean;
}

export interface NoticeItem {
  id: string;
  level: RoomNoticeLevel;
  message: string;
  timestamp: number;
}

export interface StartGameOptions {
  roomFactory?: TrysteroRoomFactory;
  botDelayMs?: number;
  roomCode?: string;
}

const STORAGE_KEY = 'side_holdem_settings_v1';
const GUEST_JOIN_TIMEOUT_MS = 12_000;

const DEFAULT_SETTINGS: LobbySettings = {
  nickname: '玩家',
  variant: 'standard',
  mode: 'tournament',
  maxPlayers: 6,
  presetId: TABLE_PRESETS[0].id,
  stackDepthBB: 250,
  squidGameEnabled: false,
  fillBotsInHost: true,
};

function getPresetById(presetId: string): TablePreset {
  return TABLE_PRESETS.find((p) => p.id === presetId) ?? TABLE_PRESETS[0];
}

function normalizeStackDepthBB(value: unknown): StackDepthBB {
  return value === 100 || value === 200 || value === 250 ? value : 250;
}

export function getEffectivePresetStacks(
  presetId: string,
  stackDepthBB: StackDepthBB
): { startingStack: number; rebuyAmount: number } {
  const preset = getPresetById(presetId);
  const depth = normalizeStackDepthBB(stackDepthBB);
  const stack = preset.bigBlind * depth;
  return {
    startingStack: stack,
    rebuyAmount: stack,
  };
}

function normalizeVariant(variant: unknown): GameVariant {
  return variant === 'short_deck' ? 'short_deck' : 'standard';
}

function normalizeTableMode(mode: unknown): TableMode {
  return mode === 'cash' ? 'cash' : 'tournament';
}

function clampSeats(maxPlayers: number, variant: GameVariant = 'standard'): number {
  const minPlayers = variant === 'short_deck' ? 3 : 5;
  if (!Number.isFinite(maxPlayers)) return 6;
  return Math.max(minPlayers, Math.min(9, Math.round(maxPlayers)));
}

function makeLocalPlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `p-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `p-${Math.random().toString(36).slice(2, 10)}`;
}

interface ChromeRuntimeLike {
  storage?: {
    local?: {
      get: (key: string) => Promise<Record<string, unknown>>;
      set: (items: Record<string, unknown>) => Promise<void>;
    };
  };
}

function getChromeStorageLocal() {
  const g = globalThis as unknown as { chrome?: ChromeRuntimeLike };
  return g.chrome?.storage?.local ?? null;
}

async function loadPersistedSettings(): Promise<Partial<LobbySettings> | null> {
  try {
    const chromeLocal = getChromeStorageLocal();
    if (chromeLocal) {
      const result = await chromeLocal.get(STORAGE_KEY);
      const raw = result?.[STORAGE_KEY];
      if (raw && typeof raw === 'object') {
        return raw as Partial<LobbySettings>;
      }
      return null;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw) as Partial<LobbySettings>;
      }
    }
  } catch {
    // Ignore storage read failures
  }
  return null;
}

async function savePersistedSettings(settings: LobbySettings): Promise<void> {
  try {
    const chromeLocal = getChromeStorageLocal();
    if (chromeLocal) {
      await chromeLocal.set({ [STORAGE_KEY]: settings });
      return;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore storage write failures
  }
}

interface PendingJoinPeer {
  peerId: string;
  playerId: string;
  playerName: string;
  preferredSeat?: number;
}

interface RuntimeContext {
  authoritativeState: GameState | null;
  transport: P2PTransport | null;
  botTimerId: ReturnType<typeof setTimeout> | null;
  guestTimeoutId: ReturnType<typeof setTimeout> | null;
  botDelayOverrideMs: number | null;
  peerToPlayerId: Map<string, string>;
  playerIdToPeer: Map<string, string>;
  pendingJoins: Map<string, PendingJoinPeer>;
  disconnectedMidHandIds: Set<string>;
  hostPeerId: string | null;
  unsubscribers: Array<() => void>;
}

const runtime: RuntimeContext = {
  authoritativeState: null,
  transport: null,
  botTimerId: null,
  guestTimeoutId: null,
  botDelayOverrideMs: null,
  peerToPlayerId: new Map(),
  playerIdToPeer: new Map(),
  pendingJoins: new Map(),
  disconnectedMidHandIds: new Set(),
  hostPeerId: null,
  unsubscribers: [],
};

function clearBotTimer(): void {
  if (runtime.botTimerId !== null) {
    clearTimeout(runtime.botTimerId);
    runtime.botTimerId = null;
  }
}

function clearGuestTimeout(): void {
  if (runtime.guestTimeoutId !== null) {
    clearTimeout(runtime.guestTimeoutId);
    runtime.guestTimeoutId = null;
  }
}

function cleanupRuntime(): void {
  clearBotTimer();
  clearGuestTimeout();
  for (const unsub of runtime.unsubscribers) {
    try {
      unsub();
    } catch {
      // Ignore cleanup listener errors
    }
  }
  runtime.unsubscribers = [];
  if (runtime.transport) {
    const transport = runtime.transport;
    runtime.transport = null;
    void transport.leave().catch(() => {
      // Ignore leave errors
    });
  }
  runtime.authoritativeState = null;
  runtime.botDelayOverrideMs = null;
  runtime.peerToPlayerId.clear();
  runtime.playerIdToPeer.clear();
  runtime.pendingJoins.clear();
  runtime.disconnectedMidHandIds.clear();
  runtime.hostPeerId = null;
}

export interface TableStoreState {
  mode: GameMode;
  settings: LobbySettings;
  settingsLoaded: boolean;
  localPlayerId: string;
  roomCode: string | null;
  p2pState: P2PConnectionState | null;
  peerCount: number;
  hostOffline: boolean;
  gameState: SanitizedGameState | null;
  notices: NoticeItem[];

  initSettings: () => Promise<void>;
  updateSettings: (patch: Partial<LobbySettings>) => void;
  addNotice: (level: RoomNoticeLevel, message: string) => void;
  dismissNotice: (id: string) => void;

  startSoloGame: (options?: StartGameOptions) => void;
  createHostRoom: (options?: StartGameOptions) => void;
  joinGuestRoom: (code: string, options?: StartGameOptions) => void;
  leaveTable: () => void;

  startNextHand: () => void;
  performAction: (action: PlayerActionInput) => void;
  requestRebuy: () => void;
  getMyLegalActions: () => LegalActions | null;
}

function createNotice(level: RoomNoticeLevel, message: string): NoticeItem {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    level,
    message,
    timestamp: Date.now(),
  };
}

function buildConfigFromSettings(settings: LobbySettings): TableConfig {
  const preset = getPresetById(settings.presetId);
  const variant = normalizeVariant(settings.variant);
  const mode = normalizeTableMode(settings.mode);
  const { startingStack, rebuyAmount } = getEffectivePresetStacks(
    settings.presetId,
    settings.stackDepthBB
  );
  return {
    variant,
    mode,
    maxPlayers: clampSeats(settings.maxPlayers, variant),
    smallBlind: preset.smallBlind,
    bigBlind: preset.bigBlind,
    baseSmallBlind: preset.smallBlind,
    baseBigBlind: preset.bigBlind,
    startingStack,
    rebuyAmount,
    blindIntervalHands: mode === 'tournament' ? 10 : 0,
    squidGameEnabled: Boolean(settings.squidGameEnabled),
  };
}

function sanitizePlayerName(rawName: unknown, peerId: string): string {
  if (typeof rawName !== 'string') {
    return `玩家-${peerId.slice(0, 4)}`;
  }
  const cleaned = rawName.replace(/[\r\n\t]/g, ' ').trim().slice(0, 16);
  return cleaned || `玩家-${peerId.slice(0, 4)}`;
}

export const useTableStore = create<TableStoreState>((set, get) => {
  const pushNotice = (level: RoomNoticeLevel, message: string) => {
    set((s) => ({
      notices: [...s.notices.slice(-3), createNotice(level, message)],
    }));
  };

  const notifyBlindLevelUpIfNeeded = (
    prevState: { blindLevel: number } | null,
    nextState: { blindLevel: number; config: { smallBlind: number; bigBlind: number } }
  ) => {
    if (prevState && nextState.blindLevel > prevState.blindLevel) {
      pushNotice(
        'info',
        `盲注升级！当前 Lv.${nextState.blindLevel}（${nextState.config.smallBlind} / ${nextState.config.bigBlind}）`
      );
    }
  };

  const notifySquidSettlementIfNeeded = (
    prevState: Pick<SanitizedGameState, 'handNumber' | 'lastSquidSettlement'> | null,
    nextState: Pick<SanitizedGameState, 'handNumber' | 'lastSquidSettlement'>
  ) => {
    const settlement = nextState.lastSquidSettlement;
    if (!settlement) return;
    const alreadyNotified =
      prevState?.lastSquidSettlement !== null &&
      prevState?.lastSquidSettlement !== undefined &&
      prevState.handNumber === nextState.handNumber &&
      prevState.lastSquidSettlement.round === settlement.round;
    if (alreadyNotified) return;
    pushNotice(
      'info',
      `🦑 第 ${settlement.round} 轮鱿鱼结算！${settlement.loserName} 未获鱿鱼，共赔付 ${settlement.totalPaid} 分`
    );
  };

  const sendRoomNotice = (peerId: string, level: RoomNoticeLevel, code: string, message: string) => {
    const transport = runtime.transport;
    if (!transport) return;
    void transport.sendToPeer(peerId, {
      type: 'ROOM_NOTICE',
      level,
      code,
      message,
      timestamp: Date.now(),
    });
  };

  const syncAuthoritativeState = (nextState: GameState) => {
    runtime.authoritativeState = nextState;
    const { localPlayerId, mode, gameState: prevState } = get();
    const sanitizedForLocal = sanitizeStateForPlayer(nextState, localPlayerId);

    set({ gameState: sanitizedForLocal });
    notifySquidSettlementIfNeeded(prevState, sanitizedForLocal);

    if (mode === 'host' && runtime.transport) {
      const sentAt = Date.now();
      for (const [peerId, peerPlayerId] of runtime.peerToPlayerId.entries()) {
        const snapshot = sanitizeStateForPlayer(nextState, peerPlayerId);
        void runtime.transport.sendToPeer(peerId, {
          type: 'STATE_SNAPSHOT',
          viewerPlayerId: peerPlayerId,
          state: snapshot,
          sentAt,
        });
      }
    }
  };

  const reclaimDisconnectedSeats = (state: GameState): GameState => {
    if (state.phase !== 'waiting' && state.phase !== 'showdown') {
      return state;
    }
    const localId = get().localPlayerId;
    const toRemove = new Set<string>();
    for (const p of state.players) {
      if (p.id === localId) continue;
      if (p.status === 'sitting_out' || runtime.disconnectedMidHandIds.has(p.id)) {
        toRemove.add(p.id);
      }
    }
    if (toRemove.size === 0) {
      return state;
    }
    for (const id of toRemove) {
      runtime.disconnectedMidHandIds.delete(id);
    }
    return {
      ...state,
      players: state.players.filter((p) => !toRemove.has(p.id)),
    };
  };

  const seatPendingPeersIfPossible = (state: GameState): GameState => {
    if (state.phase !== 'waiting' && state.phase !== 'showdown') {
      return state;
    }
    let updated = reclaimDisconnectedSeats(state);
    if (runtime.pendingJoins.size === 0) {
      return updated;
    }

    for (const [peerId, pending] of Array.from(runtime.pendingJoins.entries())) {
      runtime.pendingJoins.delete(peerId);

      const existingPlayer = updated.players.find((p) => p.id === pending.playerId);
      const boundPeer = runtime.playerIdToPeer.get(pending.playerId);
      const existingPeerPlayer = runtime.peerToPlayerId.get(peerId);
      if (
        existingPlayer ||
        (boundPeer !== undefined && boundPeer !== peerId) ||
        (existingPeerPlayer !== undefined && existingPeerPlayer !== pending.playerId)
      ) {
        sendRoomNotice(peerId, 'error', 'DUPLICATE_PLAYER', '玩家标识冲突，无法入座');
        continue;
      }

      if (
        pending.preferredSeat !== undefined &&
        (!Number.isSafeInteger(pending.preferredSeat) ||
          pending.preferredSeat < 0 ||
          pending.preferredSeat >= updated.config.maxPlayers)
      ) {
        sendRoomNotice(peerId, 'error', 'INVALID_SEAT', '无效的座位号');
        continue;
      }

      try {
        if (updated.players.length < updated.config.maxPlayers) {
          updated = addPlayer(updated, {
            id: pending.playerId,
            name: pending.playerName,
            seatIndex: pending.preferredSeat,
            isBot: false,
          });
          runtime.peerToPlayerId.set(peerId, pending.playerId);
          runtime.playerIdToPeer.set(pending.playerId, peerId);
        } else {
          // Replace an AI bot seat if table is filled with bots
          const botToReplace =
            pending.preferredSeat !== undefined
              ? updated.players.find((p) => p.isBot && p.seatIndex === pending.preferredSeat)
              : updated.players.find((p) => p.isBot);
          if (botToReplace) {
            const replacedSeat = botToReplace.seatIndex;
            const withoutBot: GameState = {
              ...updated,
              players: updated.players.filter((p) => p.id !== botToReplace.id),
            };
            updated = addPlayer(withoutBot, {
              id: pending.playerId,
              name: pending.playerName,
              seatIndex: replacedSeat,
              isBot: false,
            });
            runtime.peerToPlayerId.set(peerId, pending.playerId);
            runtime.playerIdToPeer.set(pending.playerId, peerId);
          } else if (
            pending.preferredSeat !== undefined &&
            updated.players.some((p) => p.seatIndex === pending.preferredSeat && !p.isBot)
          ) {
            sendRoomNotice(peerId, 'error', 'SEAT_OCCUPIED', '目标座位已被占用');
          } else {
            sendRoomNotice(peerId, 'warning', 'ROOM_FULL', '房间已满，无法加入');
          }
        }
      } catch (err) {
        sendRoomNotice(
          peerId,
          'error',
          'JOIN_FAILED',
          err instanceof Error ? err.message : '加入房间失败'
        );
      }
    }
    return updated;
  };

  const scheduleBotTurnIfNeeded = () => {
    clearBotTimer();
    const { mode } = get();
    if (mode !== 'solo' && mode !== 'host') return;

    const authState = runtime.authoritativeState;
    if (!authState || authState.phase === 'waiting' || authState.phase === 'showdown') {
      return;
    }

    const activePlayer = authState.players.find((p) => p.id === authState.activePlayerId);
    if (!activePlayer || !activePlayer.isBot) {
      return;
    }

    const delayMs =
      runtime.botDelayOverrideMs !== null
        ? runtime.botDelayOverrideMs
        : getBotThinkingDelayMs(activePlayer.botStyle);

    runtime.botTimerId = setTimeout(() => {
      runtime.botTimerId = null;
      const latest = runtime.authoritativeState;
      const currentMode = get().mode;
      if (!latest || (currentMode !== 'solo' && currentMode !== 'host')) return;
      if (latest.phase === 'waiting' || latest.phase === 'showdown') return;
      if (latest.activePlayerId !== activePlayer.id) return;

      try {
        const botAction = chooseBotAction(latest, activePlayer.id);
        let next = applyAction(latest, activePlayer.id, botAction);
        next = seatPendingPeersIfPossible(next);
        syncAuthoritativeState(next);
        scheduleBotTurnIfNeeded();
      } catch (err) {
        pushNotice('error', err instanceof Error ? err.message : 'AI 行动异常');
      }
    }, delayMs);
  };

  const handleHostIncomingMessage = (msg: ProtocolMessage, peerId: string) => {
    const authState = runtime.authoritativeState;
    if (!authState) return;

    if (msg.type === 'JOIN_REQUEST') {
      if (
        typeof msg.playerId !== 'string' ||
        !msg.playerId.trim() ||
        typeof msg.playerName !== 'string'
      ) {
        sendRoomNotice(peerId, 'error', 'INVALID_JOIN', '加入请求格式无效');
        return;
      }

      const assignedPlayerId = msg.playerId.trim();
      const cleanName = sanitizePlayerName(msg.playerName, peerId);
      const mappedPlayerId = runtime.peerToPlayerId.get(peerId);

      // Re-sync if already seated with the same bound playerId
      if (mappedPlayerId) {
        if (assignedPlayerId !== mappedPlayerId) {
          sendRoomNotice(peerId, 'error', 'PLAYER_MISMATCH', '玩家标识与当前连接不匹配');
          return;
        }
        const snapshot = sanitizeStateForPlayer(authState, mappedPlayerId);
        void runtime.transport?.sendToPeer(peerId, {
          type: 'STATE_SNAPSHOT',
          viewerPlayerId: mappedPlayerId,
          state: snapshot,
          sentAt: Date.now(),
        });
        return;
      }

      const baseState =
        authState.phase === 'waiting' || authState.phase === 'showdown'
          ? reclaimDisconnectedSeats(authState)
          : authState;

      const boundPeer = runtime.playerIdToPeer.get(assignedPlayerId);
      const seatedConflict = baseState.players.some((p) => p.id === assignedPlayerId);
      const pendingByOther = Array.from(runtime.pendingJoins.values()).some(
        (p) => p.playerId === assignedPlayerId && p.peerId !== peerId
      );
      const existingPendingForPeer = runtime.pendingJoins.get(peerId);

      if (
        (boundPeer !== undefined && boundPeer !== peerId) ||
        seatedConflict ||
        pendingByOther ||
        (existingPendingForPeer && existingPendingForPeer.playerId !== assignedPlayerId)
      ) {
        sendRoomNotice(peerId, 'error', 'DUPLICATE_PLAYER', '玩家标识冲突，请重试');
        return;
      }

      if (
        msg.preferredSeat !== undefined &&
        (!Number.isSafeInteger(msg.preferredSeat) ||
          msg.preferredSeat < 0 ||
          msg.preferredSeat >= baseState.config.maxPlayers)
      ) {
        sendRoomNotice(peerId, 'error', 'INVALID_SEAT', '无效的座位号');
        return;
      }

      runtime.pendingJoins.set(peerId, {
        peerId,
        playerId: assignedPlayerId,
        playerName: cleanName,
        preferredSeat: msg.preferredSeat,
      });

      if (baseState.phase !== 'waiting' && baseState.phase !== 'showdown') {
        sendRoomNotice(peerId, 'info', 'QUEUED_FOR_NEXT_HAND', '牌局进行中，本手结束后将自动入座');
        return;
      }

      const next = seatPendingPeersIfPossible(baseState);
      if (runtime.peerToPlayerId.has(peerId)) {
        syncAuthoritativeState(next);
        pushNotice('info', `${cleanName} 加入了房间`);
      } else if (next !== authState) {
        syncAuthoritativeState(next);
      }
      return;
    }

    const mappedPlayerId = runtime.peerToPlayerId.get(peerId);
    if (!mappedPlayerId) {
      sendRoomNotice(peerId, 'error', 'UNAUTHORIZED', '尚未入座，无法执行操作');
      return;
    }

    if (msg.type === 'PLAYER_ACTION') {
      if (msg.playerId !== mappedPlayerId) {
        sendRoomNotice(peerId, 'error', 'PLAYER_MISMATCH', '玩家身份校验失败');
        return;
      }
      if (msg.handNumber !== authState.handNumber) {
        sendRoomNotice(peerId, 'warning', 'STALE_HAND', '手牌状态已更新，请按最新桌面操作');
        return;
      }
      try {
        let next = applyAction(authState, mappedPlayerId, msg.action);
        next = seatPendingPeersIfPossible(next);
        syncAuthoritativeState(next);
        scheduleBotTurnIfNeeded();
      } catch (err) {
        sendRoomNotice(
          peerId,
          'warning',
          'ILLEGAL_ACTION',
          err instanceof Error ? err.message : '非法操作'
        );
      }
      return;
    }

    if (msg.type === 'REBUY_REQUEST') {
      if (msg.playerId !== mappedPlayerId) {
        sendRoomNotice(peerId, 'error', 'PLAYER_MISMATCH', '玩家身份校验失败');
        return;
      }
      if (authState.config.mode === 'tournament') {
        sendRoomNotice(peerId, 'warning', 'REBUY_REJECTED', '锦标赛模式禁止补充积分');
        return;
      }
      try {
        const next = rebuyPlayer(authState, mappedPlayerId);
        syncAuthoritativeState(next);
      } catch (err) {
        sendRoomNotice(
          peerId,
          'warning',
          'REBUY_REJECTED',
          err instanceof Error ? err.message : '当前无法补充积分'
        );
      }
      return;
    }

    if (msg.type === 'START_HAND') {
      try {
        let next = seatPendingPeersIfPossible(authState);
        next = startHand(next);
        syncAuthoritativeState(next);
        notifyBlindLevelUpIfNeeded(authState, next);
        scheduleBotTurnIfNeeded();
      } catch (err) {
        sendRoomNotice(
          peerId,
          'warning',
          'START_HAND_FAILED',
          err instanceof Error ? err.message : '无法开始新一手'
        );
      }
    }
  };

  const handleHostPeerLeave = (peerId: string) => {
    runtime.pendingJoins.delete(peerId);
    const playerId = runtime.peerToPlayerId.get(peerId);
    if (!playerId) return;

    runtime.peerToPlayerId.delete(peerId);
    runtime.playerIdToPeer.delete(playerId);

    const authState = runtime.authoritativeState;
    if (!authState) return;

    const leavingPlayer = authState.players.find((p) => p.id === playerId);
    if (!leavingPlayer) return;

    pushNotice('warning', `${leavingPlayer.name} 已离线`);

    if (authState.phase !== 'waiting' && authState.phase !== 'showdown') {
      runtime.disconnectedMidHandIds.add(playerId);
      // Convert disconnected peer into AI-managed seat for the rest of the hand so game never deadlocks
      let next: GameState = {
        ...authState,
        players: authState.players.map((p) =>
          p.id === playerId
            ? {
                ...p,
                isBot: true,
                botStyle: 'balanced',
                name: p.name.endsWith('(离线)') ? p.name : `${p.name}(离线)`,
              }
            : p
        ),
      };

      if (next.activePlayerId === playerId) {
        const legal = getLegalActions(next, playerId);
        const fallbackAction: PlayerActionInput = legal.canCheck
          ? { type: 'check' }
          : { type: 'fold' };
        next = applyAction(next, playerId, fallbackAction);
        next = seatPendingPeersIfPossible(next);
      }

      syncAuthoritativeState(next);
      scheduleBotTurnIfNeeded();
    } else {
      runtime.disconnectedMidHandIds.delete(playerId);
      const next: GameState = {
        ...authState,
        players: authState.players.filter((p) => p.id !== playerId),
      };
      syncAuthoritativeState(next);
    }
  };

  return {
    mode: 'lobby',
    settings: DEFAULT_SETTINGS,
    settingsLoaded: false,
    localPlayerId: makeLocalPlayerId(),
    roomCode: null,
    p2pState: null,
    peerCount: 0,
    hostOffline: false,
    gameState: null,
    notices: [],

    initSettings: async () => {
      const loaded = await loadPersistedSettings();
      if (loaded) {
        const variant = normalizeVariant(loaded.variant);
        const mode = normalizeTableMode(loaded.mode);
        const merged: LobbySettings = {
          nickname:
            typeof loaded.nickname === 'string' && loaded.nickname.trim()
              ? loaded.nickname.trim().slice(0, 16)
              : DEFAULT_SETTINGS.nickname,
          variant,
          mode,
          maxPlayers: clampSeats(loaded.maxPlayers ?? DEFAULT_SETTINGS.maxPlayers, variant),
          presetId:
            typeof loaded.presetId === 'string' && TABLE_PRESETS.some((p) => p.id === loaded.presetId)
              ? loaded.presetId
              : DEFAULT_SETTINGS.presetId,
          stackDepthBB: normalizeStackDepthBB(loaded.stackDepthBB),
          squidGameEnabled:
            typeof loaded.squidGameEnabled === 'boolean'
              ? loaded.squidGameEnabled
              : DEFAULT_SETTINGS.squidGameEnabled,
          fillBotsInHost:
            typeof loaded.fillBotsInHost === 'boolean'
              ? loaded.fillBotsInHost
              : DEFAULT_SETTINGS.fillBotsInHost,
        };
        set({ settings: merged, settingsLoaded: true });
      } else {
        set({ settingsLoaded: true });
      }
    },

    updateSettings: (patch) => {
      set((state) => {
        const nextVariant = normalizeVariant(patch.variant ?? state.settings.variant);
        const nextMode = normalizeTableMode(patch.mode ?? state.settings.mode);
        const next: LobbySettings = {
          ...state.settings,
          ...patch,
          variant: nextVariant,
          mode: nextMode,
          maxPlayers: clampSeats(patch.maxPlayers ?? state.settings.maxPlayers, nextVariant),
          stackDepthBB: normalizeStackDepthBB(patch.stackDepthBB ?? state.settings.stackDepthBB),
          squidGameEnabled:
            typeof patch.squidGameEnabled === 'boolean'
              ? patch.squidGameEnabled
              : Boolean(state.settings.squidGameEnabled),
        };
        void savePersistedSettings(next);
        return { settings: next };
      });
    },

    addNotice: (level, message) => {
      pushNotice(level, message);
    },

    dismissNotice: (id) => {
      set((state) => ({
        notices: state.notices.filter((n) => n.id !== id),
      }));
    },

    startSoloGame: (options) => {
      cleanupRuntime();
      runtime.botDelayOverrideMs = options?.botDelayMs ?? null;

      const { settings, localPlayerId } = get();
      const config = buildConfigFromSettings(settings);
      const nickname = settings.nickname.trim() || '玩家';

      const initialTable = createTable({
        config,
        players: [
          {
            id: localPlayerId,
            name: nickname,
            seatIndex: 0,
            isBot: false,
          },
        ],
        fillBots: true,
      });

      const started = startHand(initialTable);
      set({
        mode: 'solo',
        roomCode: null,
        p2pState: null,
        peerCount: 0,
        hostOffline: false,
        notices: [],
      });
      syncAuthoritativeState(started);
      scheduleBotTurnIfNeeded();
    },

    createHostRoom: (options) => {
      cleanupRuntime();
      runtime.botDelayOverrideMs = options?.botDelayMs ?? null;

      const { settings, localPlayerId } = get();
      const config = buildConfigFromSettings(settings);
      const nickname = settings.nickname.trim() || '房主';
      const roomCode = normalizeRoomCode(options?.roomCode ?? generateRoomCode());

      const transport = createP2PRoomSession({
        roomCode,
        roomFactory: options?.roomFactory,
      });
      runtime.transport = transport;

      const initialTable = createTable({
        config,
        players: [
          {
            id: localPlayerId,
            name: nickname,
            seatIndex: 0,
            isBot: false,
          },
        ],
        fillBots: settings.fillBotsInHost,
      });

      runtime.unsubscribers.push(
        transport.onStateChange((p2pState, err) => {
          set({ p2pState });
          if (p2pState === 'error' && err) {
            pushNotice('error', err);
          }
        }),
        transport.onPeerJoin(() => {
          set({ peerCount: transport.getPeers().length });
        }),
        transport.onPeerLeave((peerId) => {
          set({ peerCount: transport.getPeers().length });
          handleHostPeerLeave(peerId);
        }),
        transport.onMessage((msg, peerId) => {
          handleHostIncomingMessage(msg, peerId);
        })
      );

      set({
        mode: 'host',
        roomCode,
        p2pState: transport.getState(),
        peerCount: transport.getPeers().length,
        hostOffline: false,
        notices: [],
      });
      syncAuthoritativeState(initialTable);
    },

    joinGuestRoom: (rawCode, options) => {
      const roomCode = normalizeRoomCode(rawCode);
      if (!roomCode) {
        pushNotice('warning', '请输入 4 位房间号');
        return;
      }

      cleanupRuntime();
      const { settings, localPlayerId } = get();
      const nickname = settings.nickname.trim() || '访客';

      const transport = createP2PRoomSession({
        roomCode,
        roomFactory: options?.roomFactory,
      });
      runtime.transport = transport;

      const sendJoin = (targetPeerId?: string) => {
        const joinMsg: ProtocolMessage = {
          type: 'JOIN_REQUEST',
          playerId: localPlayerId,
          playerName: nickname,
        };
        if (targetPeerId) {
          void transport.sendToPeer(targetPeerId, joinMsg);
        } else {
          void transport.broadcast(joinMsg);
        }
      };

      runtime.guestTimeoutId = setTimeout(() => {
        runtime.guestTimeoutId = null;
        if (get().mode === 'guest' && !get().gameState) {
          pushNotice('warning', '未找到房主或连接超时，请检查房间号');
        }
      }, GUEST_JOIN_TIMEOUT_MS);

      runtime.unsubscribers.push(
        transport.onStateChange((p2pState, err) => {
          set({ p2pState });
          if (p2pState === 'error' && err) {
            pushNotice('error', err);
          }
        }),
        transport.onPeerJoin((peerId) => {
          set({ peerCount: transport.getPeers().length });
          sendJoin(peerId);
        }),
        transport.onPeerLeave((peerId) => {
          const remaining = transport.getPeers().length;
          set({ peerCount: remaining });
          if (runtime.hostPeerId === peerId || (runtime.hostPeerId && remaining === 0)) {
            clearGuestTimeout();
            set({ hostOffline: true });
            pushNotice('error', '房主已离线，牌局结束');
          }
        }),
        transport.onMessage((msg, peerId) => {
          if (msg.type === 'STATE_SNAPSHOT') {
            // CHANGED: The transport validates the snapshot before dispatch.
            if (
              (runtime.hostPeerId !== null && peerId !== runtime.hostPeerId) ||
              msg.viewerPlayerId !== localPlayerId ||
              !msg.state.players.some((player) => player.id === localPlayerId)
            ) {
              return;
            }
            runtime.hostPeerId ??= peerId;
            clearGuestTimeout();
            const prevState = get().gameState;
            set({
              gameState: msg.state,
              hostOffline: false,
            });
            notifyBlindLevelUpIfNeeded(prevState, msg.state);
            notifySquidSettlementIfNeeded(prevState, msg.state);
          } else if (msg.type === 'ROOM_NOTICE' && peerId === runtime.hostPeerId) { // CHANGED
            pushNotice(msg.level, msg.message);
          }
        })
      );

      set({
        mode: 'guest',
        roomCode,
        p2pState: transport.getState(),
        peerCount: transport.getPeers().length,
        hostOffline: false,
        gameState: null,
        notices: [],
      });
    },

    leaveTable: () => {
      cleanupRuntime();
      set({
        mode: 'lobby',
        roomCode: null,
        p2pState: null,
        peerCount: 0,
        hostOffline: false,
        gameState: null,
        notices: [],
      });
    },

    startNextHand: () => {
      const { mode, gameState, localPlayerId } = get();
      if (mode === 'guest') {
        if (runtime.transport && runtime.hostPeerId) {
          void runtime.transport.sendToPeer(runtime.hostPeerId, {
            type: 'START_HAND',
            requestedBy: localPlayerId,
          });
        }
        return;
      }

      const authState = runtime.authoritativeState;
      if (!authState) return;
      if (gameState && gameState.phase !== 'waiting' && gameState.phase !== 'showdown') return;

      try {
        let next = seatPendingPeersIfPossible(authState);
        next = startHand(next);
        syncAuthoritativeState(next);
        notifyBlindLevelUpIfNeeded(authState, next);
        scheduleBotTurnIfNeeded();
      } catch (err) {
        pushNotice('warning', err instanceof Error ? err.message : '无法开始新一手');
      }
    },

    performAction: (action) => {
      const { mode, gameState, localPlayerId } = get();
      if (!gameState) return;

      if (mode === 'guest') {
        if (!runtime.transport || !runtime.hostPeerId) {
          pushNotice('error', '未连接到房主');
          return;
        }
        void runtime.transport.sendToPeer(runtime.hostPeerId, {
          type: 'PLAYER_ACTION',
          playerId: localPlayerId,
          handNumber: gameState.handNumber,
          action,
        });
        return;
      }

      const authState = runtime.authoritativeState;
      if (!authState) return;

      try {
        let next = applyAction(authState, localPlayerId, action);
        next = seatPendingPeersIfPossible(next);
        syncAuthoritativeState(next);
        scheduleBotTurnIfNeeded();
      } catch (err) {
        pushNotice('warning', err instanceof Error ? err.message : '操作无效');
      }
    },

    requestRebuy: () => {
      const { mode, gameState, localPlayerId } = get();
      if (gameState?.config.mode === 'tournament') {
        pushNotice('warning', '锦标赛模式禁止补充积分');
        return;
      }
      if (mode === 'guest') {
        if (!runtime.transport || !runtime.hostPeerId) {
          pushNotice('error', '未连接到房主');
          return;
        }
        void runtime.transport.sendToPeer(runtime.hostPeerId, {
          type: 'REBUY_REQUEST',
          playerId: localPlayerId,
        });
        return;
      }

      const authState = runtime.authoritativeState;
      if (!authState) return;

      if (authState.config.mode === 'tournament') {
        pushNotice('warning', '锦标赛模式禁止补充积分');
        return;
      }

      try {
        const next = rebuyPlayer(authState, localPlayerId);
        syncAuthoritativeState(next);
      } catch (err) {
        pushNotice('warning', err instanceof Error ? err.message : '当前无法补充积分');
      }
    },

    getMyLegalActions: () => {
      const { gameState, localPlayerId } = get();
      if (!gameState) return null;
      if (gameState.activePlayerId !== localPlayerId) return null;
      // Safe to call getLegalActions on SanitizedGameState cast to GameState since it only reads players/phase/bets
      return getLegalActions(gameState as unknown as GameState, localPlayerId);
    },
  };
});
