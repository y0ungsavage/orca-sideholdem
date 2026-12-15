import { useEffect, useState } from 'react';
import { Home, Play, RotateCcw } from 'lucide-react';
import { useTableStore } from '../store/useTableStore';
import { CardView } from './CardView';
import { AllInHoverSparks } from './AllInVfx';

export function ActionBar() {
  const mode = useTableStore((s) => s.mode);
  const gameState = useTableStore((s) => s.gameState);
  const localPlayerId = useTableStore((s) => s.localPlayerId);
  const hostOffline = useTableStore((s) => s.hostOffline);
  const performAction = useTableStore((s) => s.performAction);
  const startNextHand = useTableStore((s) => s.startNextHand);
  const requestRebuy = useTableStore((s) => s.requestRebuy);
  const startSoloGame = useTableStore((s) => s.startSoloGame);
  const createHostRoom = useTableStore((s) => s.createHostRoom);
  const getMyLegalActions = useTableStore((s) => s.getMyLegalActions);
  const leaveTable = useTableStore((s) => s.leaveTable);

  const legal = getMyLegalActions();
  const me = gameState?.players.find((p) => p.id === localPlayerId) ?? null;

  const canBetOrRaise = Boolean(legal && (legal.canBet || legal.canRaise));
  const minSlider = legal ? (legal.canBet ? legal.minBet : legal.minRaiseTo) : 0;
  const maxSlider = legal ? (legal.canBet ? legal.maxBet : legal.maxRaiseTo) : 0;
  const step = gameState?.config.smallBlind ?? 10;

  const [betTarget, setBetTarget] = useState<number>(minSlider);
  const [allInHovered, setAllInHovered] = useState(false);

  useEffect(() => {
    setBetTarget(minSlider);
    setAllInHovered(false);
  }, [minSlider, gameState?.handNumber, gameState?.phase, gameState?.activePlayerId]);

  if (!gameState) {
    return hostOffline ? (
      <footer className="shrink-0 border-t border-slate-800 bg-slate-950/95 px-3 py-3 backdrop-blur">
        <button
          type="button"
          onClick={leaveTable}
          className="w-full rounded-lg bg-slate-800 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
        >
          返回大厅
        </button>
      </footer>
    ) : null;
  }

  const isBetweenHands = gameState.phase === 'waiting' || gameState.phase === 'showdown';
  const isTournament = gameState.config.mode === 'tournament';
  const isBusted = Boolean(me && (me.status === 'busted' || me.stack <= 0) && isBetweenHands);
  const isTournamentEliminated =
    isTournament && isBusted && gameState.tournamentWinnerId !== localPlayerId;
  const survivorsCount = gameState.players.filter(
    (p) => p.stack > 0 && p.status !== 'busted'
  ).length;
  const eliminationRank = Math.max(2, survivorsCount + 1);
  const eligibleCount = gameState.players.filter(
    (p) => p.status !== 'sitting_out' && p.stack > 0
  ).length;
  const canStartHand =
    isBetweenHands && eligibleCount >= 2 && !hostOffline && !isTournamentEliminated;

  const handlePlayAgain = () => {
    if (mode === 'host') {
      createHostRoom();
    } else {
      startSoloGame();
    }
  };

  const totalPot = gameState.pots.reduce((sum, p) => sum + p.amount, 0);

  const clampTarget = (val: number): number => {
    if (!canBetOrRaise) return 0;
    const rounded = Math.round(val / Math.max(1, step)) * Math.max(1, step);
    return Math.max(minSlider, Math.min(maxSlider, rounded));
  };

  const handleSubmitBetOrRaise = () => {
    if (!legal) return;
    if (legal.canBet) {
      if (betTarget >= legal.maxBet && legal.canAllIn) {
        performAction({ type: 'all_in' });
      } else {
        performAction({ type: 'bet', amount: betTarget });
      }
    } else if (legal.canRaise) {
      if (betTarget >= legal.maxRaiseTo && legal.canAllIn) {
        performAction({ type: 'all_in' });
      } else {
        performAction({ type: 'raise', amount: betTarget });
      }
    }
  };

  const activePlayer = gameState.players.find((p) => p.id === gameState.activePlayerId);
  const statusText = hostOffline
    ? '房主已离线，牌局结束'
    : gameState.phase === 'waiting'
      ? eligibleCount < 2
        ? '等待至少 2 位有积分玩家入座'
        : '准备就绪，可以开始发牌'
      : gameState.phase === 'showdown'
        ? gameState.showdownResult?.endedByFold
          ? '其余玩家弃牌，本手结束'
          : '摊牌结算完成'
        : legal
          ? '轮到你行动'
          : activePlayer
            ? `等待 ${activePlayer.name} 行动...`
            : '等待中...';

  const isAllInChargeActive = allInHovered && Boolean(legal?.canAllIn);
  const holeAuraClass = isAllInChargeActive
    ? 'rounded-md ring-2 ring-amber-400/90 shadow-[0_0_16px_rgba(251,191,36,0.55)] transition-all duration-200'
    : 'rounded-md transition-all duration-200';

  return (
    <footer className="shrink-0 border-t border-emerald-900/40 bg-slate-950/95 px-2.5 py-2 backdrop-blur-md">
      {/* Top Strip: Own Hole Cards + Status + Between-hand Actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex shrink-0 items-center gap-1">
            {me?.holeCards ? (
              <>
                <div className={holeAuraClass}>
                  <CardView card={me.holeCards[0]} size="lg" />
                </div>
                <div className={holeAuraClass}>
                  <CardView card={me.holeCards[1]} size="lg" />
                </div>
              </>
            ) : (
              <>
                <CardView size="lg" />
                <CardView size="lg" />
              </>
            )}
          </div>
          <div className="min-w-0">
            <p
              className={`truncate text-xs font-semibold ${
                legal ? 'text-emerald-300' : 'text-slate-100'
              }`}
            >
              {statusText}
            </p>
            {me && (
              <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-slate-400">
                <span>
                  你的积分:{' '}
                  <span className="font-semibold text-amber-300">
                    {me.stack.toLocaleString('en-US')}
                  </span>
                </span>
                {gameState.config.squidGameEnabled && (
                  <span className="rounded border border-amber-400/35 bg-amber-500/15 px-1 text-[9px] font-semibold text-amber-200">
                    {me.squidCount > 0 ? `🦑×${me.squidCount}` : '未获🦑'}
                  </span>
                )}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-1.5">
          {isTournamentEliminated ? (
            <div className="flex flex-col items-end gap-1.5">
              <span className="rounded-md border border-rose-500/40 bg-rose-950/60 px-2 py-0.5 text-[11px] font-bold text-rose-200">
                已淘汰 · 第 {eliminationRank} 名
              </span>
              <div className="flex items-center gap-1.5">
                {mode !== 'guest' && (
                  <button
                    type="button"
                    onClick={handlePlayAgain}
                    className="flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 active:scale-[0.98]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>再来一局</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={leaveTable}
                  className="flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 active:scale-[0.98]"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span>返回大厅</span>
                </button>
              </div>
            </div>
          ) : (
            isBusted &&
            !isTournament && (
              <button
                type="button"
                onClick={requestRebuy}
                className="flex items-center justify-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-500 active:scale-[0.98]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>补充积分</span>
              </button>
            )
          )}
          {canStartHand && (mode !== 'guest' || gameState.phase === 'waiting') && (
            <button
              type="button"
              onClick={startNextHand}
              className="flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 active:scale-[0.98]"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{gameState.handNumber === 0 ? '开始发牌' : '下一手'}</span>
            </button>
          )}
          {hostOffline && (
            <button
              type="button"
              onClick={leaveTable}
              className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-600"
            >
              返回大厅
            </button>
          )}
        </div>
      </div>

      {/* Turn Action Controls */}
      {legal && !hostOffline && (
        <div className="mt-2 space-y-1.5 border-t border-slate-800/90 pt-2">
          {/* Primary Row: Fold / Check or Call / Submit Bet-Raise */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={!legal.canFold}
              onClick={() => performAction({ type: 'fold' })}
              className="rounded-lg border border-rose-500/40 bg-rose-950/50 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-900/60 active:scale-[0.98] disabled:opacity-40"
            >
              弃牌
            </button>

            {legal.canCheck ? (
              <button
                type="button"
                onClick={() => performAction({ type: 'check' })}
                className="rounded-lg border border-sky-500/40 bg-sky-950/50 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-900/60 active:scale-[0.98]"
              >
                过牌
              </button>
            ) : (
              <button
                type="button"
                disabled={!legal.canCall}
                onClick={() => performAction({ type: 'call' })}
                className="truncate rounded-lg border border-sky-500/40 bg-sky-950/50 px-1 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-900/60 active:scale-[0.98] disabled:opacity-40"
              >
                跟注 {legal.callAmount}
              </button>
            )}

            {canBetOrRaise ? (
              <button
                type="button"
                onClick={handleSubmitBetOrRaise}
                className="truncate rounded-lg bg-emerald-600 px-1 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 active:scale-[0.98]"
              >
                {legal.canBet ? `下注 ${betTarget}` : `加注至 ${betTarget}`}
              </button>
            ) : (
              <button
                type="button"
                disabled={!legal.canAllIn}
                onClick={() => performAction({ type: 'all_in' })}
                onMouseEnter={() => legal.canAllIn && setAllInHovered(true)}
                onMouseLeave={() => setAllInHovered(false)}
                onFocus={() => legal.canAllIn && setAllInHovered(true)}
                onBlur={() => setAllInHovered(false)}
                className={`relative overflow-visible rounded-lg border py-2 text-xs font-semibold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-40 ${
                  isAllInChargeActive
                    ? 'animate-allin-btn-charge border-amber-300 bg-gradient-to-r from-amber-600 via-rose-600 to-amber-500'
                    : 'border-amber-400/35 bg-amber-600 hover:bg-amber-500'
                }`}
              >
                {isAllInChargeActive && <AllInHoverSparks />}
                <span className="relative z-10">All-in</span>
              </button>
            )}
          </div>

          {/* Quick Raise Presets & Slider */}
          {canBetOrRaise && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-4 gap-1">
                <button
                  type="button"
                  onClick={() => setBetTarget(minSlider)}
                  className="rounded border border-slate-700/90 bg-slate-900 py-1 text-[11px] font-medium text-slate-200 hover:border-slate-500"
                >
                  最小
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBetTarget(
                      clampTarget(
                        (gameState.currentHighestBet || 0) +
                          Math.max(step, Math.round(totalPot * 0.5))
                      )
                    )
                  }
                  className="rounded border border-slate-700/90 bg-slate-900 py-1 text-[11px] font-medium text-slate-200 hover:border-slate-500"
                >
                  1/2池
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBetTarget(
                      clampTarget(
                        (gameState.currentHighestBet || 0) + Math.max(step, totalPot)
                      )
                    )
                  }
                  className="rounded border border-slate-700/90 bg-slate-900 py-1 text-[11px] font-medium text-slate-200 hover:border-slate-500"
                >
                  底池
                </button>
                <button
                  type="button"
                  onClick={() => setBetTarget(maxSlider)}
                  onMouseEnter={() => legal.canAllIn && setAllInHovered(true)}
                  onMouseLeave={() => setAllInHovered(false)}
                  onFocus={() => legal.canAllIn && setAllInHovered(true)}
                  onBlur={() => setAllInHovered(false)}
                  className={`relative overflow-visible rounded border py-1 text-[11px] font-semibold transition ${
                    isAllInChargeActive
                      ? 'animate-allin-btn-charge border-amber-300 bg-gradient-to-r from-amber-500/35 via-rose-500/35 to-amber-500/35 text-amber-100'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  }`}
                >
                  {isAllInChargeActive && <AllInHoverSparks />}
                  <span className="relative z-10">All-in</span>
                </button>
              </div>

              {maxSlider > minSlider && (
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={minSlider}
                    max={maxSlider}
                    step={Math.max(1, Math.min(step, maxSlider - minSlider))}
                    value={betTarget}
                    onChange={(e) => setBetTarget(Number(e.target.value))}
                    aria-label="加注金额"
                    className="h-1.5 min-w-0 flex-1 cursor-pointer accent-emerald-500"
                  />
                  <span className="w-14 shrink-0 text-right font-mono text-[11px] font-semibold tabular-nums text-emerald-300">
                    {betTarget}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </footer>
  );
}
