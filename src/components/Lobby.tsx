import { useState } from 'react';
import { ArrowLeft, BookOpen, Play, ShieldCheck, Sparkles, Users } from 'lucide-react';
import type { GameVariant } from '../engine/types';
import { ROOM_CODE_LENGTH, isValidRoomCode, normalizeRoomCode } from '../network';
import {
  STACK_DEPTH_OPTIONS,
  TABLE_PRESETS,
  getEffectivePresetStacks,
  useTableStore,
} from '../store/useTableStore';
import { PixelCardRain } from './PixelCardRain';
import { TutorialView } from './TutorialView';

type LobbySubview = 'menu' | 'solo_setup' | 'p2p' | 'tutorial';
type P2PTab = 'create' | 'join';

const STANDARD_SEATS = [5, 6, 7, 8, 9] as const;
const SHORT_DECK_SEATS = [3, 4, 5, 6, 7, 8, 9] as const;

/** Refined 16x16 pixel-art spade + casino chip micro-badge for the main menu */
function PixelSpadeBadge() {
  return (
    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/20 bg-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.35)] backdrop-blur-md">
      <svg
        viewBox="0 0 16 16"
        width={34}
        height={34}
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        {/* Pixel gold chip rim */}
        <rect x={4} y={0} width={8} height={1} fill="#fbbf24" />
        <rect x={2} y={1} width={2} height={1} fill="#fbbf24" />
        <rect x={12} y={1} width={2} height={1} fill="#fbbf24" />
        <rect x={1} y={2} width={1} height={2} fill="#fbbf24" />
        <rect x={14} y={2} width={1} height={2} fill="#fbbf24" />
        <rect x={0} y={4} width={1} height={8} fill="#fbbf24" />
        <rect x={15} y={4} width={1} height={8} fill="#fbbf24" />
        <rect x={1} y={12} width={1} height={2} fill="#fbbf24" />
        <rect x={14} y={12} width={1} height={2} fill="#fbbf24" />
        <rect x={2} y={14} width={2} height={1} fill="#fbbf24" />
        <rect x={12} y={14} width={2} height={1} fill="#fbbf24" />
        <rect x={4} y={15} width={8} height={1} fill="#fbbf24" />
        {/* Emerald chip body */}
        <rect x={4} y={1} width={8} height={14} fill="#064e3b" />
        <rect x={2} y={2} width={12} height={12} fill="#064e3b" />
        <rect x={1} y={4} width={14} height={8} fill="#064e3b" />
        {/* Crisp white pixel spade */}
        <rect x={7} y={3} width={2} height={1} fill="#f8fafc" />
        <rect x={6} y={4} width={4} height={1} fill="#f8fafc" />
        <rect x={5} y={5} width={6} height={1} fill="#f8fafc" />
        <rect x={4} y={6} width={8} height={3} fill="#f8fafc" />
        <rect x={4} y={9} width={3} height={1} fill="#f8fafc" />
        <rect x={9} y={9} width={3} height={1} fill="#f8fafc" />
        <rect x={7} y={9} width={2} height={2} fill="#f8fafc" />
        <rect x={6} y={11} width={4} height={1} fill="#f8fafc" />
      </svg>
    </div>
  );
}

interface GameConfigFieldsProps {
  idPrefix: string;
}

function GameConfigFields({ idPrefix }: GameConfigFieldsProps) {
  const settings = useTableStore((s) => s.settings);
  const updateSettings = useTableStore((s) => s.updateSettings);

  const isShortDeck = settings.variant === 'short_deck';
  const isTournament = settings.mode === 'tournament';
  const seatOptions = isShortDeck ? SHORT_DECK_SEATS : STANDARD_SEATS;

  const handleVariantChange = (variant: GameVariant) => {
    updateSettings({ variant });
  };

  return (
    <div className="space-y-3">
      {/* Nickname */}
      <div>
        <label
          htmlFor={`${idPrefix}-nickname`}
          className="mb-1 block text-xs font-medium text-slate-200"
        >
          昵称
        </label>
        <input
          id={`${idPrefix}-nickname`}
          type="text"
          maxLength={16}
          value={settings.nickname}
          onChange={(e) => updateSettings({ nickname: e.target.value })}
          placeholder="输入昵称"
          className="w-full rounded-xl border border-white/15 bg-slate-950/75 px-3 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-400/70"
        />
      </div>

      {/* Variant */}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-slate-200">玩法</span>
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 p-1">
          <button
            type="button"
            onClick={() => handleVariantChange('standard')}
            className={`rounded-lg px-2 py-2 text-left transition ${
              !isShortDeck
                ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">标准长牌</div>
            <div className="mt-0.5 text-[10px] opacity-80">52张 · 5-9人</div>
          </button>

          <button
            type="button"
            onClick={() => handleVariantChange('short_deck')}
            className={`rounded-lg px-2 py-2 text-left transition ${
              isShortDeck
                ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="flex items-center gap-1 text-xs font-bold">
              <span>短牌 6+</span>
              <Sparkles className="h-3 w-3 text-amber-400" />
            </div>
            <div className="mt-0.5 text-[10px] opacity-80">36张 · 3人开局</div>
          </button>
        </div>

        {isShortDeck && (
          <p className="mt-1.5 rounded-lg border border-amber-400/25 bg-amber-950/35 px-2.5 py-1 text-[10px] leading-snug text-amber-200/90">
            移除 2–5 共 16 张牌，A-6-7-8-9 成顺，且同花大于葫芦。
          </p>
        )}
      </div>

      {/* Table Mode */}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-slate-200">赛制</span>
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 p-1">
          <button
            type="button"
            onClick={() => updateSettings({ mode: 'tournament' })}
            className={`rounded-lg px-2 py-2 text-left transition ${
              isTournament
                ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">锦标赛模式</div>
            <div className="mt-0.5 text-[10px] leading-tight opacity-85">
              每10手升盲 · 淘汰决冠
            </div>
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ mode: 'cash' })}
            className={`rounded-lg px-2 py-2 text-left transition ${
              !isTournament
                ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">正常模式</div>
            <div className="mt-0.5 text-[10px] leading-tight opacity-85">
              自由积分桌 · 可补码
            </div>
          </button>
        </div>
      </div>

      {/* Seat Count */}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-slate-200">
          人数（{isShortDeck ? '3-9人' : '5-9人'}）
        </span>
        <div className={`grid gap-1 ${isShortDeck ? 'grid-cols-7' : 'grid-cols-5'}`}>
          {seatOptions.map((count) => {
            const active = settings.maxPlayers === count;
            return (
              <button
                key={count}
                type="button"
                onClick={() => updateSettings({ maxPlayers: count })}
                className={`rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? isShortDeck
                      ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                      : 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                    : 'border-white/10 bg-slate-950/60 text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                {count}人
              </button>
            );
          })}
        </div>
      </div>

      {/* Stack Depth & Blind Tier */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-200">筹码深度与盲注</span>
          <span className="text-[10px] text-slate-400">纯积分 · 无金钱</span>
        </div>

        {/* Stack Depth BB Selector */}
        <div className="grid grid-cols-3 gap-1.5">
          {STACK_DEPTH_OPTIONS.map((depth) => {
            const active = settings.stackDepthBB === depth;
            return (
              <button
                key={depth}
                type="button"
                onClick={() => updateSettings({ stackDepthBB: depth })}
                className={`rounded-xl border py-1.5 text-xs font-bold transition ${
                  active
                    ? 'border-amber-400/70 bg-amber-400/20 text-amber-200'
                    : 'border-white/10 bg-slate-950/60 text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                {depth}BB
              </button>
            );
          })}
        </div>

        {/* Blind Tier Selector displaying effective starting stack */}
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {TABLE_PRESETS.map((preset) => {
            const active = settings.presetId === preset.id;
            const { startingStack } = getEffectivePresetStacks(
              preset.id,
              settings.stackDepthBB
            );
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => updateSettings({ presetId: preset.id })}
                className={`rounded-xl border px-1.5 py-2 text-center transition ${
                  active
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/10 bg-slate-950/60 text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <div className="font-mono text-[11px] font-bold">
                  {preset.smallBlind}/{preset.bigBlind}
                </div>
                <div className="mt-0.5 font-mono text-[10px] tabular-nums opacity-85">
                  {startingStack.toLocaleString('en-US')}分
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Squid Game iOS Pill Toggle */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white">🦑 鱿鱼游戏</div>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
            赢主池获 🦑，最后未得者向每位安全玩家赔付 2×大盲
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.squidGameEnabled}
          aria-label="鱿鱼游戏开关"
          onClick={() => updateSettings({ squidGameEnabled: !settings.squidGameEnabled })}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
            settings.squidGameEnabled
              ? 'border-emerald-400 bg-emerald-500'
              : 'border-white/15 bg-slate-700'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
              settings.squidGameEnabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Run It Twice iOS Pill Toggle */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white">All-in 发两次 (Run It Twice)</div>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
            全下跑牌发两套公共牌，底池对半结算
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.runItTwiceEnabled}
          aria-label="All-in 发两次开关"
          onClick={() => updateSettings({ runItTwiceEnabled: !settings.runItTwiceEnabled })}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
            settings.runItTwiceEnabled
              ? 'border-emerald-400 bg-emerald-500'
              : 'border-white/15 bg-slate-700'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
              settings.runItTwiceEnabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>
    </div>
  );
}

export function Lobby() {
  const settings = useTableStore((s) => s.settings);
  const updateSettings = useTableStore((s) => s.updateSettings);
  const startSoloGame = useTableStore((s) => s.startSoloGame);
  const createHostRoom = useTableStore((s) => s.createHostRoom);
  const joinGuestRoom = useTableStore((s) => s.joinGuestRoom);

  const [subview, setSubview] = useState<LobbySubview>('menu');
  const [p2pTab, setP2PTab] = useState<P2PTab>('create');
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeRoomCode(joinCode);
    if (!isValidRoomCode(normalized)) {
      setJoinError(`请输入 ${ROOM_CODE_LENGTH} 位有效房间号（不含 0/O/1/I）`);
      return;
    }
    setJoinError(null);
    joinGuestRoom(normalized);
  };

  if (subview === 'tutorial') {
    return (
      <TutorialView
        onBack={() => setSubview('menu')}
        onStartGame={() => startSoloGame()}
      />
    );
  }

  if (subview === 'solo_setup') {
    return (
      <div className="relative flex min-h-full w-full flex-col bg-gradient-to-b from-emerald-950/60 via-slate-950 to-slate-950 px-3 py-3 text-slate-100">
        <header className="flex items-center justify-between gap-2 pb-3">
          <button
            type="button"
            onClick={() => setSubview('menu')}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-100 backdrop-blur-md transition hover:bg-white/15 active:scale-[0.98]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回</span>
          </button>
          <h1 className="text-sm font-bold tracking-tight text-white">单机开局设置</h1>
          <span className="w-12" />
        </header>

        <section className="flex-1 rounded-2xl border border-white/15 bg-white/[0.06] p-3.5 shadow-xl backdrop-blur-md">
          <GameConfigFields idPrefix="solo" />
        </section>

        <div className="mt-3">
          <button
            type="button"
            onClick={() => startSoloGame()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>开始对局</span>
          </button>
        </div>
      </div>
    );
  }

  if (subview === 'p2p') {
    return (
      <div className="relative flex min-h-full w-full flex-col bg-gradient-to-b from-emerald-950/60 via-slate-950 to-slate-950 px-3 py-3 text-slate-100">
        <header className="flex items-center justify-between gap-2 pb-3">
          <button
            type="button"
            onClick={() => setSubview('menu')}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-100 backdrop-blur-md transition hover:bg-white/15 active:scale-[0.98]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回</span>
          </button>
          <h1 className="text-sm font-bold tracking-tight text-white">好友 P2P 对战</h1>
          <span className="w-12" />
        </header>

        {/* Segmented Control */}
        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/5 p-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setP2PTab('create')}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              p2pTab === 'create'
                ? 'bg-white/15 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            创建房间
          </button>
          <button
            type="button"
            onClick={() => setP2PTab('join')}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              p2pTab === 'join'
                ? 'bg-white/15 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            加入房间
          </button>
        </div>

        {p2pTab === 'create' ? (
          <>
            <section className="flex-1 rounded-2xl border border-white/15 bg-white/[0.06] p-3.5 shadow-xl backdrop-blur-md">
              <GameConfigFields idPrefix="p2p-create" />

              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2">
                <span className="text-xs font-medium text-slate-200">空位由鲨鱼 AI 补齐</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.fillBotsInHost}
                  aria-label="空位由鲨鱼 AI 补齐"
                  onClick={() => updateSettings({ fillBotsInHost: !settings.fillBotsInHost })}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    settings.fillBotsInHost
                      ? 'border-emerald-400 bg-emerald-500'
                      : 'border-white/15 bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      settings.fillBotsInHost ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </section>

            <div className="mt-3">
              <button
                type="button"
                onClick={() => createHostRoom()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
              >
                <span>创建房间</span>
              </button>
            </div>
          </>
        ) : (
          <section className="rounded-2xl border border-white/15 bg-white/[0.06] p-4 shadow-xl backdrop-blur-md">
            <form onSubmit={handleJoinSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="p2p-join-nickname"
                  className="mb-1 block text-xs font-medium text-slate-200"
                >
                  昵称
                </label>
                <input
                  id="p2p-join-nickname"
                  type="text"
                  maxLength={16}
                  value={settings.nickname}
                  onChange={(e) => updateSettings({ nickname: e.target.value })}
                  placeholder="输入昵称"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/75 px-3 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-400/70"
                />
              </div>

              <div>
                <label
                  htmlFor="p2p-room-code"
                  className="mb-1 block text-xs font-medium text-slate-200"
                >
                  房间号（4 位）
                </label>
                <input
                  id="p2p-room-code"
                  type="text"
                  maxLength={ROOM_CODE_LENGTH}
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="输入 4 位房间号"
                  aria-label="房间号"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/75 px-3 py-2.5 text-center font-mono text-base font-bold uppercase tracking-[0.25em] text-white placeholder-slate-500 outline-none focus:border-amber-400/70"
                />
                {joinError && <p className="mt-1.5 text-[11px] text-rose-400">{joinError}</p>}
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
              >
                <span>加入房间</span>
              </button>
            </form>
          </section>
        )}
      </div>
    );
  }

  // Default Main Menu ('menu')
  return (
    <div className="relative flex min-h-full w-full flex-col justify-between overflow-hidden px-5 py-7 text-slate-100">
      <PixelCardRain />

      {/* Top Spacer / Compliance Pill */}
      <div className="relative z-10 flex justify-center">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-emerald-200 backdrop-blur-md">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
          <span>纯积分娱乐，无金钱交易</span>
        </div>
      </div>

      {/* Center Hero Title + 3 Clean Apple-Style Action Buttons */}
      <div className="relative z-10 my-auto flex flex-col items-center py-6">
        <PixelSpadeBadge />

        <h1 className="mt-4 text-center text-3xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]">
          SideHoldem
        </h1>
        <p className="mt-1.5 text-center text-xs font-medium tracking-wide text-emerald-100/75">
          侧边栏德州扑克 · 零服务器
        </p>

        <div className="mt-8 flex w-full max-w-[300px] flex-col gap-3">
          <button
            type="button"
            onClick={() => setSubview('solo_setup')}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>开始游戏</span>
          </button>

          <button
            type="button"
            onClick={() => setSubview('p2p')}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/15 active:scale-[0.99]"
          >
            <Users className="h-4 w-4 text-emerald-300" />
            <span>与其他玩家对战</span>
          </button>

          <button
            type="button"
            onClick={() => setSubview('tutorial')}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/15 active:scale-[0.99]"
          >
            <BookOpen className="h-4 w-4 text-amber-300" />
            <span>教程</span>
          </button>
        </div>
      </div>

      {/* Bottom Disclaimer */}
      <footer className="relative z-10 text-center">
        <p className="text-[11px] font-medium tracking-wide text-emerald-100/70">
          仅娱乐，没有金钱参与
        </p>
      </footer>
    </div>
  );
}
