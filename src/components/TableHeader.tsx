import { useState } from 'react';
import { Check, Copy, LogOut } from 'lucide-react';
import { useTableStore } from '../store/useTableStore';
import { CardView } from './CardView';

const PHASE_LABELS: Record<string, string> = {
  waiting: '等待发牌',
  preflop: '翻牌前',
  flop: '翻牌圈',
  turn: '转牌圈',
  river: '河牌圈',
  showdown: '摊牌结算',
};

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

  const totalPot = gameState
    ? gameState.pots.reduce((sum, pot) => sum + pot.amount, 0)
    : 0;
  const sidePotCount = gameState ? Math.max(0, gameState.pots.length - 1) : 0;

  return (
    <header className="shrink-0 border-b border-slate-800 bg-slate-900/95 px-2.5 py-2">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {mode === 'solo' ? (
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
              单机局
            </span>
          ) : (
            <button
              type="button"
              onClick={handleCopyCode}
              title="点击复制房间号"
              className="flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-300 transition hover:bg-sky-500/25"
            >
              <span>房 {roomCode}</span>
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            </button>
          )}
          {mode !== 'solo' && (
            <span className="text-[10px] text-slate-400">在线 {peerCount + 1}</span>
          )}
          {gameState && (
            <span className="truncate text-[11px] text-slate-400">
              第{gameState.handNumber}手 · 盲注 {gameState.config.smallBlind}/{gameState.config.bigBlind}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={leaveTable}
          className="flex shrink-0 items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-slate-600 hover:text-white"
        >
          <LogOut className="h-3 w-3" />
          <span>退出</span>
        </button>
      </div>

      {/* Felt Community Area */}
      <div className="mt-2 rounded-xl border border-emerald-500/25 bg-emerald-950/35 px-2.5 py-2">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-emerald-300">
              底池 {totalPot.toLocaleString('en-US')} 分
            </span>
            {sidePotCount > 0 && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                含 {sidePotCount} 边池
              </span>
            )}
          </div>
          <span className="text-[11px] font-medium text-slate-300">
            {gameState ? PHASE_LABELS[gameState.phase] ?? gameState.phase : '连接中...'}
          </span>
        </div>

        <div className="flex items-center justify-center gap-1.5">
          {[0, 1, 2, 3, 4].map((idx) => (
            <CardView
              key={idx}
              card={gameState?.communityCards[idx] ?? null}
              size="md"
            />
          ))}
        </div>
      </div>

      {/* Subtle Play-Money Disclaimer */}
      <p className="mt-1 text-center text-[10px] text-slate-500">
        纯积分娱乐，无金钱交易
      </p>
    </header>
  );
}
