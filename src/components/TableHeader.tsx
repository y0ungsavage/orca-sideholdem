import { useState } from 'react';
import { Check, Copy, LogOut } from 'lucide-react';
import { useTableStore } from '../store/useTableStore';

export function TableHeader() {
  const mode = useTableStore((s) => s.mode);
  const roomCode = useTableStore((s) => s.roomCode);
  const peerCount = useTableStore((s) => s.peerCount);
  const gameState = useTableStore((s) => s.gameState);
  const leaveTable = useTableStore((s) => s.leaveTable);

  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable in some contexts
    }
  };

  const isShortDeck = gameState?.config.variant === 'short_deck';
  const squidEnabled = Boolean(gameState?.config.squidGameEnabled);
  const zeroSquidCount = squidEnabled && gameState
    ? gameState.players.filter(
        (p) =>
          p.stack > 0 &&
          p.status !== 'busted' &&
          p.status !== 'sitting_out' &&
          p.squidCount === 0
      ).length
    : 0;

  return (
    <header className="shrink-0 border-b border-slate-800/90 bg-slate-950/95 px-2.5 py-1.5 backdrop-blur">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1">
          {mode === 'solo' ? (
            <span className="shrink-0 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              单机 · 鲨鱼AI
            </span>
          ) : (
            <button
              type="button"
              onClick={handleCopyCode}
              title="点击复制房间号"
              className="flex shrink-0 items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300 transition hover:bg-sky-500/25"
            >
              <span>房 {roomCode}</span>
              {copied ? (
                <Check className="h-2.5 w-2.5 text-emerald-400" />
              ) : (
                <Copy className="h-2.5 w-2.5" />
              )}
              <span className="font-sans font-normal text-sky-200/75">
                · {peerCount + 1}人
              </span>
            </button>
          )}

          {gameState && (
            <span
              className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                isShortDeck
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300'
              }`}
            >
              {isShortDeck ? '短牌 6+' : '长牌'}
            </span>
          )}

          {squidEnabled && (
            <span
              title="尚未获得鱿鱼的存活玩家数"
              className="shrink-0 rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200"
            >
              🦑 剩 {zeroSquidCount}
            </span>
          )}

          {gameState && gameState.config.mode === 'tournament' ? (
            <span className="min-w-0 truncate rounded-md border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200">
              Lv.{gameState.blindLevel} · 盲注 {gameState.config.smallBlind}/
              {gameState.config.bigBlind}
              {gameState.handsUntilNextBlind !== null
                ? ` · ${gameState.handsUntilNextBlind}手升盲`
                : ''}
            </span>
          ) : gameState ? (
            <span className="min-w-0 truncate text-[10px] tabular-nums text-slate-400">
              第{gameState.handNumber}手 · 盲注{gameState.config.smallBlind}/
              {gameState.config.bigBlind}
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={leaveTable}
          className="flex shrink-0 items-center gap-1 rounded-md border border-slate-700/80 bg-slate-900 px-2 py-1 text-[10px] font-medium text-slate-300 transition hover:border-slate-600 hover:text-white"
        >
          <LogOut className="h-3 w-3" />
          <span>退出</span>
        </button>
      </div>

      <p className="mt-0.5 text-center text-[9px] tracking-wide text-slate-500">
        纯积分娱乐，无金钱交易
      </p>
    </header>
  );
}
