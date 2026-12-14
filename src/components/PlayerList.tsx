import type { PlayerState } from '../engine/types';
import { useTableStore } from '../store/useTableStore';
import { CardView } from './CardView';

function getStatusBadge(
  player: PlayerState,
  isActiveTurn: boolean
): { label: string; className: string } | null {
  if (isActiveTurn) {
    return {
      label: '行动中',
      className: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300',
    };
  }
  switch (player.status) {
    case 'folded':
      return { label: '已弃牌', className: 'border-slate-700 bg-slate-800/80 text-slate-400' };
    case 'all_in':
      return { label: 'All-in', className: 'border-amber-500/50 bg-amber-500/20 text-amber-300' };
    case 'busted':
      return { label: '积分归零', className: 'border-rose-500/40 bg-rose-500/15 text-rose-300' };
    case 'sitting_out':
      return { label: '暂离', className: 'border-slate-700 bg-slate-800 text-slate-400' };
    default:
      return null;
  }
}

export function PlayerList() {
  const gameState = useTableStore((s) => s.gameState);
  const localPlayerId = useTableStore((s) => s.localPlayerId);
  const mode = useTableStore((s) => s.mode);
  const hostOffline = useTableStore((s) => s.hostOffline);

  if (!gameState) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4 text-center">
        <p className="text-sm font-medium text-slate-300">
          {hostOffline
            ? '房主已离线，牌局结束'
            : mode === 'guest'
              ? '正在连接房主并同步牌桌...'
              : '正在初始化牌桌...'}
        </p>
      </div>
    );
  }

  const showdown = gameState.showdownResult;

  return (
    <div className="flex-1 overflow-y-auto px-2.5 py-2">
      <div className="flex flex-col gap-1.5">
        {gameState.players.map((player) => {
          const isSelf = player.id === localPlayerId;
          const isActiveTurn = gameState.activePlayerId === player.id;
          const statusBadge = getStatusBadge(player, isActiveTurn);

          const payout = showdown?.totalPayouts[player.id] ?? 0;
          const isWinner = payout > 0;
          const handResult = showdown?.handResults.find((hr) => hr.playerId === player.id);

          const showHoleCards = player.holeCards !== null;
          const showCardBacks = !showHoleCards && player.holeCardCount > 0;

          return (
            <div
              key={player.id}
              className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 transition ${
                isWinner
                  ? 'border-emerald-400/70 bg-emerald-950/45 shadow-sm'
                  : isActiveTurn
                    ? 'border-emerald-500/60 bg-slate-900 shadow-sm'
                    : player.status === 'folded' || player.status === 'busted'
                      ? 'border-slate-800/80 bg-slate-900/45 opacity-75'
                      : 'border-slate-800 bg-slate-900/90'
              }`}
            >
              {/* Left: Seat, Name, Role Pills, Stack */}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span className="truncate text-xs font-semibold text-slate-100">
                    {player.name}
                  </span>
                  {isSelf && (
                    <span className="shrink-0 rounded bg-emerald-500/20 px-1 py-0.5 text-[10px] font-semibold text-emerald-300">
                      你
                    </span>
                  )}
                  {player.isBot && (
                    <span className="shrink-0 rounded bg-slate-700/80 px-1 py-0.5 text-[10px] text-slate-300">
                      AI
                    </span>
                  )}
                  {player.isDealer && (
                    <span className="shrink-0 rounded-full bg-amber-400 px-1.5 py-0.2 text-[10px] font-bold text-slate-950">
                      D
                    </span>
                  )}
                  {player.isSmallBlind && (
                    <span className="shrink-0 rounded bg-sky-500/20 px-1 py-0.2 text-[10px] font-semibold text-sky-300">
                      SB
                    </span>
                  )}
                  {player.isBigBlind && (
                    <span className="shrink-0 rounded bg-indigo-500/20 px-1 py-0.2 text-[10px] font-semibold text-indigo-300">
                      BB
                    </span>
                  )}
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                  <span className="font-mono font-medium text-slate-200">
                    {player.stack.toLocaleString('en-US')} 分
                  </span>
                  {player.currentBet > 0 && (
                    <span className="font-mono text-amber-300">
                      下注 {player.currentBet.toLocaleString('en-US')}
                    </span>
                  )}
                  {isWinner && (
                    <span className="font-semibold text-emerald-300">
                      +{payout.toLocaleString('en-US')} 分
                      {handResult ? ` · ${handResult.handName}` : ''}
                    </span>
                  )}
                </div>
              </div>

              {/* Right: Status Badge + Compact Cards */}
              <div className="flex shrink-0 items-center gap-2">
                {statusBadge && (
                  <span
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${statusBadge.className}`}
                  >
                    {statusBadge.label}
                  </span>
                )}

                <div className="flex items-center gap-1">
                  {showHoleCards && player.holeCards ? (
                    <>
                      <CardView card={player.holeCards[0]} size="sm" highlighted={isWinner} />
                      <CardView card={player.holeCards[1]} size="sm" highlighted={isWinner} />
                    </>
                  ) : showCardBacks ? (
                    <>
                      <CardView hidden size="sm" />
                      <CardView hidden size="sm" />
                    </>
                  ) : (
                    <>
                      <CardView size="sm" />
                      <CardView size="sm" />
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
