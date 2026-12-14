import { useState } from 'react';
import { Bot, ShieldCheck, Spade, Users, Wifi } from 'lucide-react';
import { ROOM_CODE_LENGTH, isValidRoomCode, normalizeRoomCode } from '../network';
import { TABLE_PRESETS, useTableStore } from '../store/useTableStore';

const SEAT_OPTIONS = [5, 6, 7, 8, 9] as const;

export function Lobby() {
  const settings = useTableStore((s) => s.settings);
  const updateSettings = useTableStore((s) => s.updateSettings);
  const startSoloGame = useTableStore((s) => s.startSoloGame);
  const createHostRoom = useTableStore((s) => s.createHostRoom);
  const joinGuestRoom = useTableStore((s) => s.joinGuestRoom);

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

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[420px] flex-col gap-3 px-3 py-4 text-slate-100">
      {/* Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
            <Spade className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-50">SideHoldem</h1>
            <p className="text-[11px] text-slate-400">零服务器 P2P 侧边栏德州扑克</p>
          </div>
        </div>
      </header>

      {/* Prominent Play-Money Compliance Badge */}
      <div className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-950/50 px-3 py-1.5 text-xs font-medium text-emerald-300">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
        <span>纯积分娱乐，无金钱交易</span>
      </div>

      {/* Table Settings */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 shadow-sm">
        <div className="space-y-3">
          <div>
            <label htmlFor="nickname-input" className="mb-1 block text-xs font-medium text-slate-300">
              玩家昵称
            </label>
            <input
              id="nickname-input"
              type="text"
              maxLength={16}
              value={settings.nickname}
              onChange={(e) => updateSettings({ nickname: e.target.value })}
              placeholder="输入昵称"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-300">牌桌人数</span>
            <div className="grid grid-cols-5 gap-1.5">
              {SEAT_OPTIONS.map((count) => {
                const active = settings.maxPlayers === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => updateSettings({ maxPlayers: count })}
                    className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-700 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                    }`}
                  >
                    {count} 人
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-300">盲注与初始积分</span>
            <div className="grid grid-cols-3 gap-1.5">
              {TABLE_PRESETS.map((preset) => {
                const active = settings.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateSettings({ presetId: preset.id })}
                    className={`rounded-lg border px-1.5 py-2 text-center text-[11px] font-medium transition ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-700 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Mode 1: Solo */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
              <Bot className="h-4 w-4 text-emerald-400" />
              单机开桌
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">本地离线对局，不同风格 AI 陪练</p>
          </div>
          <button
            type="button"
            onClick={() => startSoloGame()}
            className="shrink-0 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 active:scale-[0.98]"
          >
            立即开局
          </button>
        </div>
      </section>

      {/* Mode 2: P2P Host */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
              <Wifi className="h-4 w-4 text-sky-400" />
              创建好友房
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">房主权威发牌，生成 4 位房间号</p>
          </div>
          <button
            type="button"
            onClick={() => createHostRoom()}
            className="shrink-0 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-sky-500 active:scale-[0.98]"
          >
            创建房间
          </button>
        </div>
        <label className="mt-2.5 flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-xs text-slate-300">
          <span>空位由人机补齐</span>
          <input
            type="checkbox"
            checked={settings.fillBotsInHost}
            onChange={(e) => updateSettings({ fillBotsInHost: e.target.checked })}
            className="h-4 w-4 accent-emerald-500"
          />
        </label>
      </section>

      {/* Mode 3: P2P Guest */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
          <Users className="h-4 w-4 text-amber-400" />
          加入好友房
        </h2>
        <form onSubmit={handleJoinSubmit} className="mt-2 flex gap-2">
          <input
            type="text"
            maxLength={ROOM_CODE_LENGTH}
            value={joinCode}
            onChange={(e) => {
              setJoinCode(e.target.value.toUpperCase());
              if (joinError) setJoinError(null);
            }}
            placeholder="输入 4 位房间号"
            aria-label="房间号"
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-center font-mono text-sm font-bold tracking-widest text-slate-100 uppercase placeholder-slate-500 outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            className="shrink-0 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-amber-500 active:scale-[0.98]"
          >
            加入
          </button>
        </form>
        {joinError && <p className="mt-1.5 text-[11px] text-rose-400">{joinError}</p>}
      </section>
    </div>
  );
}
