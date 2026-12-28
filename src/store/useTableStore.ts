import { create } from 'zustand';
import {
  applyAction,
  chooseBotAction,
  createTable,
  getLegalActions,
  rabbitHunt,
  rebuyPlayer,
  startHand,
  submitRunItTwiceVote,
  type ActionType,
  type AiDifficulty,
  type GameState,
  type GameVariant,
  type LegalActions,
  type PlayerActionInput,
  type Rng,
  type SanitizedGameState,
  type TableConfig,
  type TableMode,
} from '../engine';
import { getLocale, t } from '../i18n';
import {
  evaluateActionQuip,
  evaluateShowdownQuip,
  QUIP_AUTO_DISMISS_MS,
  type AiTableQuip,
} from '../lib/aiQuips';
import {
  createEmptyCareerStats,
  loadCareerStats,
  recordCompletedHand,
  resetCareerStatsStorage,
  saveCareerStats,
  type CareerStats,
} from '../lib/careerStats';
import { getPhaseLabel } from '../lib/phaseLabels';
import { sanitizeStateForPlayer } from '../lib/sanitizeState';
import { deleteStored, readStored, writeStored } from '../lib/storage';
import {
  getTransitionAnimationDurationMs,
  prefersReducedMotion,
  type TransitionSnapshot,
} from '../components/dealing';

export type GameMode = 'lobby' | 'solo';
export type RoomNoticeLevel = 'info' | 'warning' | 'error';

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

const MAX_HAND_LOG_ENTRIES = 150;

export type PreActionMode = 'check_fold' | 'call_any' | null;

export interface HandLogEntry {
  id: string;
  handNumber: number;
  text: string;
  timestamp: number;
  kind: 'hand' | 'action' | 'showdown' | 'squid' | 'system';
}

export interface LedgerEntry {
  playerId: string;
  name: string;
  initialStack: number;
  totalRebuys: number;
  currentStack: number;
  netPoints: number;
}

export interface LobbySettings {
  nickname: string;
  variant: GameVariant;
  mode: TableMode;
  aiDifficulty: AiDifficulty;
  maxPlayers: number;
  presetId: string;
  stackDepthBB: StackDepthBB;
  squidGameEnabled: boolean;
  soundEnabled: boolean;
  aiQuipsEnabled: boolean;
}

export interface NoticeItem {
  id: string;
  level: RoomNoticeLevel;
  message: string;
  timestamp: number;
  squidSettlementHandNumber?: number;
}

export interface StartGameOptions {
  botDelayMs?: number;
}

interface PersistedSoloSession {
  version: 1;
  localPlayerId: string;
  authoritativeState: GameState;
  handLog: HandLogEntry[];
  ledger: LedgerEntry[];
  dealSeq: number;
}

export const SETTINGS_STORAGE_KEY = 'side_holdem_settings_v1';
export const ACTIVE_TABLE_STORAGE_KEY = 'side_holdem_active_table_v1';

const DEFAULT_SETTINGS: LobbySettings = {
  nickname: 'Player',
  variant: 'standard',
  mode: 'tournament',
  aiDifficulty: 'shark',
  maxPlayers: 6,
  presetId: TABLE_PRESETS[0].id,
  stackDepthBB: 250,
  squidGameEnabled: false,
  soundEnabled: true,
  aiQuipsEnabled: true,
};

export const BOT_FOLD_DELAY_MS: readonly [number, number] = [1150, 1250];
export const BOT_ACTION_DELAY_MS: readonly [number, number] = [1850, 2000];

/**
 * Tiered AI action pacing (Scheme B):
 * - Pure folds: ~1200ms (1150-1250ms) so consecutive folds stay crisp yet readable.
 * - Check / Call / Bet / Raise / All-in: 1850-2000ms so every check badge and chip bet is effortless to follow.
 */
export function getTieredBotActionDelayMs(
  actionType: ActionType,
  rng: Rng = Math.random
): number {
  const [minMs, maxMs] = actionType === 'fold' ? BOT_FOLD_DELAY_MS : BOT_ACTION_DELAY_MS;
  const clampedRng = Math.max(0, Math.min(1, rng()));
  return Math.round(minMs + clampedRng * (maxMs - minMs));
}

/**
 * Returns a new ledger array sorted descending by net profit/loss (`netPoints`),
 * breaking ties by `currentStack` descending and then preserving original order
 * (stable sort, keeping Hero ahead of tied bots at seat 0). Does not mutate input.
 */
export function sortLedgerDescending(ledger: readonly LedgerEntry[]): LedgerEntry[] {
  return [...ledger].sort((a, b) => {
    const netDiff = b.netPoints - a.netPoints;
    if (netDiff !== 0) return netDiff;
    const stackDiff = b.currentStack - a.currentStack;
    if (stackDiff !== 0) return stackDiff;
    return 0;
  });
}

export function formatLedgerSummary(ledger: readonly LedgerEntry[]): string {
  if (ledger.length === 0) {
    return t('ledger.emptySummary');
  }
  const lines = [t('ledger.summaryTitle')];
  for (const entry of sortLedgerDescending(ledger)) {
    const netLabel = entry.netPoints > 0 ? `+${entry.netPoints}` : `${entry.netPoints}`;
    lines.push(
      t('ledger.summaryRow', {
        name: entry.name,
        initial: entry.initialStack,
        rebuy: entry.totalRebuys,
        current: entry.currentStack,
        net: netLabel,
      })
    );
  }
  return lines.join('\n');
}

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

async function loadPersistedSettings(): Promise<Partial<LobbySettings> | null> {
  const raw = await readStored<unknown>(SETTINGS_STORAGE_KEY);
  return raw && typeof raw === 'object' ? (raw as Partial<LobbySettings>) : null;
}

async function savePersistedSettings(settings: LobbySettings): Promise<void> {
  await writeStored(SETTINGS_STORAGE_KEY, settings);
}

function isValidPersistedSession(raw: unknown): raw is PersistedSoloSession {
  if (!raw || typeof raw !== 'object') return false;
  const record = raw as Partial<PersistedSoloSession>;
  if (record.version !== 1) return false;
  if (typeof record.localPlayerId !== 'string' || !record.localPlayerId.trim()) return false;
  const auth = record.authoritativeState as Partial<GameState> | undefined;
  if (!auth || typeof auth !== 'object') return false;
  if (!Array.isArray(auth.players) || !Array.isArray(auth.deck) || !Array.isArray(auth.communityCards)) {
    return false;
  }
  if (!auth.players.some((p) => p && typeof p.id === 'string' && p.id === record.localPlayerId)) {
    return false;
  }
  return true;
}

interface RuntimeContext {
  authoritativeState: GameState | null;
  botTimerId: ReturnType<typeof setTimeout> | null;
  quipTimerId: ReturnType<typeof setTimeout> | null;
  botDelayOverrideMs: number | null;
  animationLockUntil: number;
  lastLoggedActionKey: string | null;
  quipsThisHand: number;
  quipsHandNumber: number;
  handHadWorkingAgent: boolean;
  lastRecordedCareerHandKey: string | null;
}

const runtime: RuntimeContext = {
  authoritativeState: null,
  botTimerId: null,
  quipTimerId: null,
  botDelayOverrideMs: null,
  animationLockUntil: 0,
  lastLoggedActionKey: null,
  quipsThisHand: 0,
  quipsHandNumber: 0,
  handHadWorkingAgent: false,
  lastRecordedCareerHandKey: null,
};

function clearBotTimer(): void {
  if (runtime.botTimerId !== null) {
    clearTimeout(runtime.botTimerId);
    runtime.botTimerId = null;
  }
}

function clearQuipTimer(): void {
  if (runtime.quipTimerId !== null) {
    clearTimeout(runtime.quipTimerId);
    runtime.quipTimerId = null;
  }
}

function cleanupRuntime(): void {
  clearBotTimer();
  clearQuipTimer();
  runtime.animationLockUntil = 0;
  runtime.authoritativeState = null;
  runtime.botDelayOverrideMs = null;
  runtime.lastLoggedActionKey = null;
  runtime.quipsThisHand = 0;
  runtime.quipsHandNumber = 0;
  runtime.handHadWorkingAgent = false;
  runtime.lastRecordedCareerHandKey = null;
}

export interface TableStoreState {
  mode: GameMode;
  settings: LobbySettings;
  settingsLoaded: boolean;
  localPlayerId: string;
  gameState: SanitizedGameState | null;
  notices: NoticeItem[];
  handLog: HandLogEntry[];
  ledger: LedgerEntry[];
  preAction: PreActionMode;
  preActionCallSnapshot: number | null;
  dealSeq: number;
  careerStats: CareerStats;
  careerStatsLoaded: boolean;
  agentWorkingNow: boolean;
  activeQuip: AiTableQuip | null;

  initSettings: () => Promise<void>;
  initCareerStats: () => Promise<void>;
  resetCareerStats: () => Promise<void>;
  setAgentWorkingNow: (working: boolean) => void;
  clearActiveQuip: () => void;
  hydrateSession: () => Promise<boolean>;
  suspendSession: () => void;
  updateSettings: (patch: Partial<LobbySettings>) => void;
  addNotice: (level: RoomNoticeLevel, message: string) => void;
  dismissNotice: (id: string) => void;

  startSoloGame: (options?: StartGameOptions) => void;
  restartTable: () => void;
  leaveTable: () => void;

  startNextHand: () => void;
  performAction: (action: PlayerActionInput) => void;
  requestRebuy: () => void;
  requestRabbitHunt: () => void;
  setPreAction: (mode: PreActionMode) => void;
  getMyLegalActions: () => LegalActions | null;
}

function createNotice(
  level: RoomNoticeLevel,
  message: string,
  squidSettlementHandNumber?: number
): NoticeItem {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    level,
    message,
    timestamp: Date.now(),
    squidSettlementHandNumber,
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
    runItTwiceEnabled: false,
    aiDifficulty: 'shark',
  };
}

function createLogEntry(
  handNumber: number,
  kind: HandLogEntry['kind'],
  text: string,
  timestamp = Date.now()
): HandLogEntry {
  return {
    id: `${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
    handNumber,
    text,
    timestamp,
    kind,
  };
}

function formatActionLogText(
  playerName: string,
  action: NonNullable<SanitizedGameState['lastAction']>
): string {
  const street = getPhaseLabel(action.street, getLocale());
  switch (action.type) {
    case 'fold':
      return t('log.actionFold', { street, name: playerName });
    case 'check':
      return t('log.actionCheck', { street, name: playerName });
    case 'call':
      return t('log.actionCall', { street, name: playerName, amount: action.amount });
    case 'bet':
      return t('log.actionBet', { street, name: playerName, amount: action.amount });
    case 'raise':
      return t('log.actionRaise', { street, name: playerName, amount: action.amount });
    case 'all_in':
      return t('log.actionAllIn', { street, name: playerName, amount: action.amount });
  }
}

function reconcileLedger(
  prevLedger: readonly LedgerEntry[],
  state: Pick<SanitizedGameState, 'phase' | 'players' | 'config'>
): LedgerEntry[] {
  const byId = new Map<string, LedgerEntry>();
  for (const entry of prevLedger) {
    byId.set(entry.playerId, { ...entry });
  }

  const isSettledOrWaiting = state.phase === 'waiting' || state.phase === 'showdown';
  const rebuyUnit = state.config.rebuyAmount;

  for (const player of state.players) {
    const totalRebuys = player.rebuyCount * rebuyUnit;
    const existing = byId.get(player.id);
    if (!existing) {
      const initialStack = state.phase === 'waiting' ? player.stack : state.config.startingStack;
      const currentStack = isSettledOrWaiting ? player.stack : initialStack;
      byId.set(player.id, {
        playerId: player.id,
        name: player.name,
        initialStack,
        totalRebuys,
        currentStack,
        netPoints: currentStack - initialStack - totalRebuys,
      });
    } else {
      existing.name = player.name;
      if (isSettledOrWaiting) {
        existing.totalRebuys = totalRebuys;
        existing.currentStack = player.stack;
        existing.netPoints = player.stack - existing.initialStack - totalRebuys;
      }
    }
  }

  return Array.from(byId.values());
}

function resolveEffectiveNickname(raw: string): string {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    (trimmed === '玩家' && getLocale() === 'en') ||
    (trimmed === 'Player' && getLocale() === 'zh-CN')
  ) {
    return t('common.player');
  }
  return trimmed;
}

function autoResolveRunItTwiceOnce(state: GameState): GameState {
  let next = state;
  if (next.runItTwicePrompt && next.runItTwicePrompt.resolvedRuns === undefined) {
    for (const id of next.runItTwicePrompt.eligiblePlayerIds) {
      if (next.runItTwicePrompt && next.runItTwicePrompt.votes[id] === undefined) {
        next = submitRunItTwiceVote(next, id, 1);
      }
    }
  }
  return next;
}

export const useTableStore = create<TableStoreState>((set, get) => {
  const pushNotice = (
    level: RoomNoticeLevel,
    message: string,
    squidSettlementHandNumber?: number
  ) => {
    set((s) => ({
      notices: [...s.notices.slice(-3), createNotice(level, message, squidSettlementHandNumber)],
    }));
  };

  const notifyBlindLevelUpIfNeeded = (
    prevState: { blindLevel: number } | null,
    nextState: { blindLevel: number; config: { smallBlind: number; bigBlind: number } }
  ) => {
    if (prevState && nextState.blindLevel > prevState.blindLevel) {
      pushNotice(
        'info',
        t('notice.blindUp', {
          level: nextState.blindLevel,
          sb: nextState.config.smallBlind,
          bb: nextState.config.bigBlind,
        })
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
      t('notice.squidSettle', {
        round: settlement.round,
        name: settlement.loserName,
        amount: settlement.totalPaid,
      }),
      nextState.handNumber
    );
  };

  const recordTransitionLogsAndLedger = (
    prevState: SanitizedGameState | null,
    nextState: SanitizedGameState
  ) => {
    const now = Date.now();
    const newEntries: HandLogEntry[] = [];
    const nameOf = (id: string) =>
      nextState.players.find((p) => p.id === id)?.name ??
      prevState?.players.find((p) => p.id === id)?.name ??
      id;

    if (nextState.handNumber > (prevState?.handNumber ?? 0)) {
      newEntries.push(
        createLogEntry(
          nextState.handNumber,
          'hand',
          t('log.handStart', {
            hand: nextState.handNumber,
            sb: nextState.config.smallBlind,
            bb: nextState.config.bigBlind,
          }),
          now
        )
      );
      if (prevState && nextState.blindLevel > prevState.blindLevel) {
        newEntries.push(
          createLogEntry(
            nextState.handNumber,
            'system',
            t('log.blindUp', {
              level: nextState.blindLevel,
              sb: nextState.config.smallBlind,
              bb: nextState.config.bigBlind,
            }),
            now
          )
        );
      }
    }

    if (nextState.lastAction) {
      const actionKey = `${nextState.handNumber}:${nextState.lastAction.street}:${nextState.lastAction.playerId}:${nextState.lastAction.type}:${nextState.lastAction.amount}`;
      const sameAsPrev =
        prevState !== null &&
        prevState.handNumber === nextState.handNumber &&
        prevState.lastAction !== null &&
        prevState.lastAction.street === nextState.lastAction.street &&
        prevState.lastAction.playerId === nextState.lastAction.playerId &&
        prevState.lastAction.type === nextState.lastAction.type &&
        prevState.lastAction.amount === nextState.lastAction.amount;

      if (!sameAsPrev && runtime.lastLoggedActionKey !== actionKey) {
        runtime.lastLoggedActionKey = actionKey;
        newEntries.push(
          createLogEntry(
            nextState.handNumber,
            'action',
            formatActionLogText(nameOf(nextState.lastAction.playerId), nextState.lastAction),
            now
          )
        );
      }
    }

    if (nextState.phase === 'waiting' || nextState.phase === 'showdown') {
      for (const p of nextState.players) {
        const prevPlayer = prevState?.players.find((pl) => pl.id === p.id);
        if (prevPlayer && p.rebuyCount > prevPlayer.rebuyCount) {
          newEntries.push(
            createLogEntry(
              nextState.handNumber,
              'system',
              t('log.rebuy', { name: p.name, amount: nextState.config.rebuyAmount }),
              now
            )
          );
        }
      }
    }

    if (
      nextState.phase === 'showdown' &&
      nextState.showdownResult &&
      prevState?.phase !== 'showdown'
    ) {
      const winnerEntries = Object.entries(nextState.showdownResult.totalPayouts)
        .filter(([, amt]) => amt > 0)
        .map(([id, amt]) => `${nameOf(id)} +${amt}`);

      if (nextState.showdownResult.endedByFold) {
        newEntries.push(
          createLogEntry(
            nextState.handNumber,
            'showdown',
            t('log.foldWin', { winners: winnerEntries.join(', ') }),
            now
          )
        );
      } else {
        newEntries.push(
          createLogEntry(
            nextState.handNumber,
            'showdown',
            t('log.showdownSettle', { winners: winnerEntries.join(', ') }),
            now
          )
        );
      }
    }

    if (nextState.rabbitCards.length > 0 && (prevState?.rabbitCards.length ?? 0) === 0) {
      newEntries.push(
        createLogEntry(nextState.handNumber, 'system', t('log.rabbitHunt'), now)
      );
    }

    if (nextState.lastSquidSettlement) {
      const s = nextState.lastSquidSettlement;
      const alreadyLogged =
        prevState?.lastSquidSettlement !== null &&
        prevState?.lastSquidSettlement !== undefined &&
        prevState.handNumber === nextState.handNumber &&
        prevState.lastSquidSettlement.round === s.round;
      if (!alreadyLogged) {
        newEntries.push(
          createLogEntry(
            nextState.handNumber,
            'squid',
            t('log.squidSettle', { round: s.round, name: s.loserName, amount: s.totalPaid }),
            now
          )
        );
      }
    }

    set((s) => ({
      ledger: reconcileLedger(s.ledger, nextState),
      handLog:
        newEntries.length > 0
          ? [...s.handLog, ...newEntries].slice(-MAX_HAND_LOG_ENTRIES)
          : s.handLog,
    }));
  };

  const maybeExecutePreAction = (
    prevState: SanitizedGameState | null,
    nextState: SanitizedGameState
  ) => {
    const { localPlayerId, preAction, preActionCallSnapshot } = get();
    if (nextState.phase === 'waiting' || nextState.phase === 'showdown') {
      if (preAction !== null) {
        set({ preAction: null, preActionCallSnapshot: null });
      }
      return;
    }

    if (prevState && nextState.handNumber !== prevState.handNumber) {
      if (preAction !== null) {
        set({ preAction: null, preActionCallSnapshot: null });
      }
      return;
    }

    if (preAction === null || nextState.activePlayerId !== localPlayerId) {
      return;
    }

    const legal = getLegalActions(nextState as unknown as GameState, localPlayerId);
    set({ preAction: null, preActionCallSnapshot: null });

    if (preAction === 'check_fold') {
      if (legal.canCheck) {
        get().performAction({ type: 'check' });
      } else if (legal.canFold) {
        get().performAction({ type: 'fold' });
      }
      return;
    }

    if (preAction === 'call_any') {
      if (legal.canCheck) {
        get().performAction({ type: 'check' });
      } else if (legal.canCall && legal.callAmount <= (preActionCallSnapshot ?? 0)) {
        get().performAction({ type: 'call' });
      }
    }
  };

  const toTransitionSnapshot = (s: {
    handNumber: number;
    phase: GameState['phase'];
    communityCards: readonly unknown[];
    secondBoard: readonly unknown[] | null;
    players: readonly { status: string; stack: number }[];
  }): TransitionSnapshot => ({
    handNumber: s.handNumber,
    phase: s.phase,
    communityCardsCount: s.communityCards.length,
    secondCommunityCardsCount: s.secondBoard?.length ?? 0,
    activePlayersCount: s.players.filter((p) => p.status === 'active').length,
    eligiblePlayersCount: s.players.filter(
      (p) => p.status === 'active' || p.status === 'all_in'
    ).length,
  });

  const persistCurrentSession = () => {
    const authState = runtime.authoritativeState;
    const { mode, localPlayerId, handLog, ledger, dealSeq } = get();
    if (mode !== 'solo' || !authState) return;
    const payload: PersistedSoloSession = {
      version: 1,
      localPlayerId,
      authoritativeState: authState,
      handLog,
      ledger,
      dealSeq,
    };
    void writeStored(ACTIVE_TABLE_STORAGE_KEY, payload);
  };

  const showQuip = (quip: AiTableQuip | null) => {
    if (!quip) return;
    clearQuipTimer();
    runtime.quipsThisHand += 1;
    set({ activeQuip: quip });
    runtime.quipTimerId = setTimeout(() => {
      runtime.quipTimerId = null;
      set((s) => (s.activeQuip?.id === quip.id ? { activeQuip: null } : s));
    }, QUIP_AUTO_DISMISS_MS);
  };

  const recordCareerHandIfNeeded = (
    prevState: SanitizedGameState | null,
    nextState: GameState
  ) => {
    if (
      nextState.phase !== 'showdown' ||
      !nextState.showdownResult ||
      prevState?.phase === 'showdown'
    ) {
      return;
    }

    const { localPlayerId, agentWorkingNow } = get();
    const handKey = `${localPlayerId}:${nextState.handNumber}`;
    if (runtime.lastRecordedCareerHandKey === handKey) return;
    runtime.lastRecordedCareerHandKey = handKey;

    const hero = nextState.players.find((p) => p.id === localPlayerId);
    if (!hero) return;

    const heroPayout = nextState.showdownResult.totalPayouts[localPlayerId] ?? 0;
    const netDelta = heroPayout - hero.totalCommitted;
    const heroHandResult = !nextState.showdownResult.endedByFold
      ? nextState.showdownResult.handResults.find((hr) => hr.playerId === localPlayerId)
      : undefined;

    const whileAgentWorking = runtime.handHadWorkingAgent || agentWorkingNow;

    set((s) => {
      const updated = recordCompletedHand(s.careerStats, {
        netDelta,
        whileAgentWorking,
        won: heroPayout > 0,
        potWon: heroPayout,
        bestRankCategory: heroHandResult?.handName ?? null,
      });
      void saveCareerStats(updated);
      return { careerStats: updated };
    });
  };

  const syncAuthoritativeState = (nextState: GameState) => {
    runtime.authoritativeState = nextState;
    const { localPlayerId, gameState: prevState, agentWorkingNow, settings } = get();
    const sanitizedForLocal = sanitizeStateForPlayer(nextState, localPlayerId);

    if (prevState?.handNumber !== nextState.handNumber) {
      runtime.quipsThisHand = 0;
      runtime.quipsHandNumber = nextState.handNumber;
      runtime.handHadWorkingAgent = agentWorkingNow;
      clearQuipTimer();
      set({ activeQuip: null });
    } else if (agentWorkingNow) {
      runtime.handHadWorkingAgent = true;
    }

    const reducedMotion = prefersReducedMotion();
    if (reducedMotion || prevState?.handNumber !== sanitizedForLocal.handNumber) {
      runtime.animationLockUntil = 0;
    }
    const animMs = getTransitionAnimationDurationMs(
      prevState ? toTransitionSnapshot(prevState) : null,
      toTransitionSnapshot(sanitizedForLocal),
      reducedMotion
    );
    if (animMs > 0) {
      runtime.animationLockUntil = Math.max(runtime.animationLockUntil, Date.now()) + animMs;
    }

    set({ gameState: sanitizedForLocal });
    recordTransitionLogsAndLedger(prevState, sanitizedForLocal);
    recordCareerHandIfNeeded(prevState, nextState);
    if (nextState.phase === 'showdown' && prevState?.phase !== 'showdown') {
      const winQuip = evaluateShowdownQuip({
        stateAfter: nextState,
        quipsThisHand: runtime.quipsThisHand,
        enabled: settings.aiQuipsEnabled,
      });
      showQuip(winQuip);
    }
    notifySquidSettlementIfNeeded(prevState, sanitizedForLocal);
    persistCurrentSession();
    maybeExecutePreAction(prevState, sanitizedForLocal);
  };

  const scheduleBotTurnIfNeeded = () => {
    clearBotTimer();
    const { mode } = get();
    if (mode !== 'solo') return;

    const authState = runtime.authoritativeState;
    if (!authState || authState.phase === 'waiting' || authState.phase === 'showdown') {
      return;
    }

    const activePlayer = authState.players.find((p) => p.id === authState.activePlayerId);
    if (!activePlayer || !activePlayer.isBot) {
      return;
    }

    let plannedAction: PlayerActionInput;
    try {
      plannedAction = chooseBotAction(authState, activePlayer.id);
    } catch (err) {
      pushNotice('error', err instanceof Error ? err.message : t('notice.botActionError'));
      return;
    }

    const baseDelayMs =
      runtime.botDelayOverrideMs !== null
        ? runtime.botDelayOverrideMs
        : getTieredBotActionDelayMs(plannedAction.type);
    const animRemainingMs =
      runtime.botDelayOverrideMs === null
        ? Math.max(0, runtime.animationLockUntil - Date.now())
        : 0;
    const delayMs = baseDelayMs + animRemainingMs;
    const expectedHandNumber = authState.handNumber;

    runtime.botTimerId = setTimeout(() => {
      runtime.botTimerId = null;
      const latest = runtime.authoritativeState;
      if (!latest || get().mode !== 'solo') return;
      if (latest.phase === 'waiting' || latest.phase === 'showdown') return;
      if (latest.handNumber !== expectedHandNumber || latest.activePlayerId !== activePlayer.id) {
        return;
      }

      try {
        const actionQuip = evaluateActionQuip({
          stateBefore: latest,
          botId: activePlayer.id,
          action: plannedAction,
          quipsThisHand: runtime.quipsThisHand,
          enabled: get().settings.aiQuipsEnabled,
        });
        const next = autoResolveRunItTwiceOnce(applyAction(latest, activePlayer.id, plannedAction));
        syncAuthoritativeState(next);
        showQuip(actionQuip);
        scheduleBotTurnIfNeeded();
      } catch (err) {
        pushNotice('error', err instanceof Error ? err.message : t('notice.botActionError'));
      }
    }, delayMs);
  };

  return {
    mode: 'lobby',
    settings: DEFAULT_SETTINGS,
    settingsLoaded: false,
    localPlayerId: makeLocalPlayerId(),
    gameState: null,
    notices: [],
    handLog: [],
    ledger: [],
    preAction: null,
    preActionCallSnapshot: null,
    dealSeq: 0,
    careerStats: createEmptyCareerStats(),
    careerStatsLoaded: false,
    agentWorkingNow: false,
    activeQuip: null,

    initCareerStats: async () => {
      const loaded = await loadCareerStats();
      set({ careerStats: loaded, careerStatsLoaded: true });
    },

    resetCareerStats: async () => {
      const empty = await resetCareerStatsStorage();
      set({ careerStats: empty });
    },

    setAgentWorkingNow: (working) => {
      if (working) {
        runtime.handHadWorkingAgent = true;
      }
      set({ agentWorkingNow: working });
    },

    clearActiveQuip: () => {
      clearQuipTimer();
      set({ activeQuip: null });
    },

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
          aiDifficulty: 'shark',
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
          soundEnabled:
            typeof loaded.soundEnabled === 'boolean'
              ? loaded.soundEnabled
              : DEFAULT_SETTINGS.soundEnabled,
          aiQuipsEnabled:
            typeof loaded.aiQuipsEnabled === 'boolean'
              ? loaded.aiQuipsEnabled
              : DEFAULT_SETTINGS.aiQuipsEnabled,
        };
        set({ settings: merged, settingsLoaded: true });
      } else {
        set({ settingsLoaded: true });
      }
    },

    hydrateSession: async () => {
      if (get().mode === 'solo' && runtime.authoritativeState) {
        return true;
      }
      const saved = await readStored<unknown>(ACTIVE_TABLE_STORAGE_KEY);
      if (!isValidPersistedSession(saved)) {
        return false;
      }
      cleanupRuntime();
      const restoredAuth: GameState = autoResolveRunItTwiceOnce({
        ...saved.authoritativeState,
        config: {
          ...saved.authoritativeState.config,
          runItTwiceEnabled: false,
          aiDifficulty: 'shark',
        },
      });
      runtime.authoritativeState = restoredAuth;
      const sanitized = sanitizeStateForPlayer(restoredAuth, saved.localPlayerId);
      set({
        mode: 'solo',
        localPlayerId: saved.localPlayerId,
        gameState: sanitized,
        handLog: Array.isArray(saved.handLog) ? saved.handLog.slice(-MAX_HAND_LOG_ENTRIES) : [],
        ledger: Array.isArray(saved.ledger)
          ? saved.ledger
          : reconcileLedger([], sanitized),
        dealSeq: typeof saved.dealSeq === 'number' && saved.dealSeq > 0 ? saved.dealSeq : 1,
        notices: [],
        preAction: null,
        preActionCallSnapshot: null,
      });
      scheduleBotTurnIfNeeded();
      return true;
    },

    suspendSession: () => {
      clearBotTimer();
      runtime.animationLockUntil = 0;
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
          aiDifficulty: 'shark',
          maxPlayers: clampSeats(patch.maxPlayers ?? state.settings.maxPlayers, nextVariant),
          stackDepthBB: normalizeStackDepthBB(patch.stackDepthBB ?? state.settings.stackDepthBB),
          squidGameEnabled:
            typeof patch.squidGameEnabled === 'boolean'
              ? patch.squidGameEnabled
              : Boolean(state.settings.squidGameEnabled),
          soundEnabled:
            typeof patch.soundEnabled === 'boolean'
              ? patch.soundEnabled
              : Boolean(state.settings.soundEnabled),
          aiQuipsEnabled:
            typeof patch.aiQuipsEnabled === 'boolean'
              ? patch.aiQuipsEnabled
              : Boolean(state.settings.aiQuipsEnabled),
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
      const nickname = resolveEffectiveNickname(settings.nickname);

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
      set((s) => ({
        mode: 'solo',
        gameState: null,
        notices: [],
        handLog: [],
        ledger: reconcileLedger([], initialTable),
        preAction: null,
        preActionCallSnapshot: null,
        dealSeq: s.dealSeq + 1,
      }));
      syncAuthoritativeState(started);
      scheduleBotTurnIfNeeded();
    },

    restartTable: () => {
      if (get().mode === 'solo') {
        get().startSoloGame();
      }
    },

    leaveTable: () => {
      cleanupRuntime();
      void deleteStored(ACTIVE_TABLE_STORAGE_KEY);
      set({
        mode: 'lobby',
        gameState: null,
        notices: [],
        handLog: [],
        ledger: [],
        preAction: null,
        preActionCallSnapshot: null,
        activeQuip: null,
      });
    },

    startNextHand: () => {
      const { gameState } = get();
      const authState = runtime.authoritativeState;
      if (!authState) return;
      if (gameState && gameState.phase !== 'waiting' && gameState.phase !== 'showdown') return;

      try {
        const next = startHand(authState);
        set((s) => ({ dealSeq: s.dealSeq + 1 }));
        syncAuthoritativeState(next);
        notifyBlindLevelUpIfNeeded(authState, next);
        scheduleBotTurnIfNeeded();
      } catch (err) {
        pushNotice('warning', err instanceof Error ? err.message : t('notice.cannotStartHand'));
      }
    },

    performAction: (action) => {
      const { gameState, localPlayerId } = get();
      if (!gameState) return;
      const authState = runtime.authoritativeState;
      if (!authState) return;

      try {
        const next = autoResolveRunItTwiceOnce(applyAction(authState, localPlayerId, action));
        syncAuthoritativeState(next);
        scheduleBotTurnIfNeeded();
      } catch (err) {
        pushNotice('warning', err instanceof Error ? err.message : t('notice.invalidAction'));
      }
    },

    requestRebuy: () => {
      const { gameState, localPlayerId } = get();
      if (gameState?.config.mode === 'tournament') {
        pushNotice('warning', t('notice.tournamentNoRebuy'));
        return;
      }

      const authState = runtime.authoritativeState;
      if (!authState) return;

      if (authState.config.mode === 'tournament') {
        pushNotice('warning', t('notice.tournamentNoRebuy'));
        return;
      }

      try {
        const next = rebuyPlayer(authState, localPlayerId);
        syncAuthoritativeState(next);
      } catch (err) {
        pushNotice('warning', err instanceof Error ? err.message : t('notice.cannotRebuy'));
      }
    },

    requestRabbitHunt: () => {
      const { gameState } = get();
      if (!gameState) return;
      const authState = runtime.authoritativeState;
      if (!authState) return;

      try {
        const next = rabbitHunt(authState);
        if (next !== authState) {
          syncAuthoritativeState(next);
        }
      } catch (err) {
        pushNotice('warning', err instanceof Error ? err.message : t('notice.cannotRabbitHunt'));
      }
    },

    setPreAction: (preActionMode) => {
      if (preActionMode === null) {
        set({ preAction: null, preActionCallSnapshot: null });
        return;
      }
      const { gameState, localPlayerId } = get();
      if (!gameState || gameState.phase === 'waiting' || gameState.phase === 'showdown') {
        set({ preAction: null, preActionCallSnapshot: null });
        return;
      }
      const me = gameState.players.find((p) => p.id === localPlayerId);
      if (!me || me.status !== 'active') {
        set({ preAction: null, preActionCallSnapshot: null });
        return;
      }

      if (preActionMode === 'check_fold') {
        set({ preAction: 'check_fold', preActionCallSnapshot: null });
        return;
      }

      const toCall = Math.max(0, gameState.currentHighestBet - me.currentBet);
      const snapshot = Math.min(toCall, me.stack);
      set({ preAction: 'call_any', preActionCallSnapshot: snapshot });
    },

    getMyLegalActions: () => {
      const { gameState, localPlayerId } = get();
      if (!gameState) return null;
      if (gameState.activePlayerId !== localPlayerId) return null;
      return getLegalActions(gameState as unknown as GameState, localPlayerId);
    },
  };
});
