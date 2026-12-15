import type { CSSProperties } from 'react';
import type { PlayerState } from '../engine/types';
import { useTableStore } from '../store/useTableStore';
import { AllInTableVfxOverlay, useAllInTableVfx } from './AllInVfx';
import { CardView } from './CardView';
import { ChipStack, TableRoleChip } from './ChipStack';

interface SeatPosition {
  left: number;
  top: number;
  betOffsetX: number;
  betOffsetY: number;
}

/**
 * Tuned clockwise wrap-around coordinates (in % of the table container)
 * for 1..8 opponents, keeping Hero anchored at 6 o'clock and leaving the
 * center community-card channel completely unobstructed at 360px width.
 */
const OPPONENT_LAYOUTS: Record<number, SeatPosition[]> = {
  1: [{ left: 50, top: 10, betOffsetX: 0, betOffsetY: 36 }],
  2: [
    { left: 17, top: 18, betOffsetX: 28, betOffsetY: 30 },
    { left: 83, top: 18, betOffsetX: -28, betOffsetY: 30 },
  ],
  3: [
    { left: 13, top: 33, betOffsetX: 14, betOffsetY: 38 },
    { left: 50, top: 9, betOffsetX: 0, betOffsetY: 36 },
    { left: 87, top: 33, betOffsetX: -14, betOffsetY: 38 },
  ],
  4: [
    { left: 14, top: 68, betOffsetX: 42, betOffsetY: -18 },
    { left: 17, top: 18, betOffsetX: 30, betOffsetY: 28 },
    { left: 83, top: 18, betOffsetX: -30, betOffsetY: 28 },
    { left: 86, top: 68, betOffsetX: -42, betOffsetY: -18 },
  ],
  5: [
    { left: 14, top: 68, betOffsetX: 42, betOffsetY: -18 },
    { left: 14, top: 23, betOffsetX: 40, betOffsetY: 18 },
    { left: 50, top: 8, betOffsetX: 0, betOffsetY: 36 },
    { left: 86, top: 23, betOffsetX: -40, betOffsetY: 18 },
    { left: 86, top: 68, betOffsetX: -42, betOffsetY: -18 },
  ],
  6: [
    { left: 13, top: 69, betOffsetX: 42, betOffsetY: -18 },
    { left: 13, top: 26, betOffsetX: 42, betOffsetY: 16 },
    { left: 33, top: 9, betOffsetX: 14, betOffsetY: 34 },
    { left: 67, top: 9, betOffsetX: -14, betOffsetY: 34 },
    { left: 87, top: 26, betOffsetX: -42, betOffsetY: 16 },
    { left: 87, top: 69, betOffsetX: -42, betOffsetY: -18 },
  ],
  7: [
    { left: 13, top: 70, betOffsetX: 42, betOffsetY: -18 },
    { left: 13, top: 28, betOffsetX: 42, betOffsetY: 16 },
    { left: 25, top: 10, betOffsetX: 24, betOffsetY: 32 },
    { left: 50, top: 7, betOffsetX: 0, betOffsetY: 36 },
    { left: 75, top: 10, betOffsetX: -24, betOffsetY: 32 },
    { left: 87, top: 28, betOffsetX: -42, betOffsetY: 16 },
    { left: 87, top: 70, betOffsetX: -42, betOffsetY: -18 },
  ],
  8: [
    { left: 15, top: 74, betOffsetX: 40, betOffsetY: -20 },
    { left: 11, top: 48, betOffsetX: 10, betOffsetY: -42 },
    { left: 15, top: 22, betOffsetX: 40, betOffsetY: 20 },
    { left: 35, top: 8, betOffsetX: 14, betOffsetY: 35 },
    { left: 65, top: 8, betOffsetX: -14, betOffsetY: 35 },
    { left: 85, top: 22, betOffsetX: -40, betOffsetY: 20 },
    { left: 89, top: 48, betOffsetX: -10, betOffsetY: -42 },
    { left: 85, top: 74, betOffsetX: -40, betOffsetY: -20 },
  ],
};

const PHASE_LABELS: Record<string, string> = {
  waiting: '等待',
  preflop: '翻前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  showdown: '摊牌',
};

function getCompactStatus(player: PlayerState): { label: string; className: string } | null {
  switch (player.status) {
    case 'folded':
      return { label: '弃牌', className: 'bg-slate-800/90 text-slate-400 border-slate-700' };
    case 'all_in':
      return { label: 'All-in', className: 'bg-amber-500/20 text-amber-300 border-amber-400/50' };
    case 'busted':
      return { label: '归零', className: 'bg-rose-500/20 text-rose-300 border-rose-400/40' };
    case 'sitting_out':
      return { label: '暂离', className: 'bg-slate-800 text-slate-400 border-slate-700' };
    default:
      return null;
  }
}

export function PlayerList() {
  const gameState = useTableStore((s) => s.gameState);
  const localPlayerId = useTableStore((s) => s.localPlayerId);
  const mode = useTableStore((s) => s.mode);
  const hostOffline = useTableStore((s) => s.hostOffline);
  const activeAllInVfx = useAllInTableVfx(gameState?.lastAction, gameState?.handNumber);

  if (!gameState) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center bg-slate-950 px-4 text-center">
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

  const sortedPlayers = [...gameState.players].sort((a, b) => a.seatIndex - b.seatIndex);
  const heroIdx = Math.max(
    0,
    sortedPlayers.findIndex((p) => p.id === localPlayerId)
  );
  const rotated = [
    ...sortedPlayers.slice(heroIdx),
    ...sortedPlayers.slice(0, heroIdx),
  ];

  const hero = rotated[0] ?? null;
  const opponents = rotated.slice(1);
  const positions = OPPONENT_LAYOUTS[opponents.length] ?? OPPONENT_LAYOUTS[8];

  const totalPot = gameState.pots.reduce((sum, pot) => sum + pot.amount, 0);
  const sidePotCount = Math.max(0, gameState.pots.length - 1);
  const showdown = gameState.showdownResult;
  const isShortDeck = gameState.config.variant === 'short_deck';
  const squidEnabled = gameState.config.squidGameEnabled;
  const zeroSquidCount = squidEnabled
    ? gameState.players.filter(
        (p) =>
          p.stack > 0 &&
          p.status !== 'busted' &&
          p.status !== 'sitting_out' &&
          p.squidCount === 0
      ).length
    : 0;
  const squidSettlement = squidEnabled ? gameState.lastSquidSettlement : null;

  // Build compact winner summary for the center banner at showdown
  let winnerBanner: { names: string; handName: string | null; amount: number } | null = null;
  if (gameState.phase === 'showdown' && showdown) {
    const entries = Object.entries(showdown.totalPayouts).filter(([, amt]) => amt > 0);
    if (entries.length > 0) {
      const winnerNames = entries
        .map(([pid]) => gameState.players.find((p) => p.id === pid)?.name ?? '玩家')
        .join(' & ');
      const topAmount = Math.max(...entries.map(([, amt]) => amt));
      const topPid = entries.find(([, amt]) => amt === topAmount)?.[0];
      const topHand = showdown.handResults.find((hr) => hr.playerId === topPid);
      winnerBanner = {
        names: winnerNames,
        handName: topHand?.handName ?? null,
        amount: topAmount,
      };
    }
  }

  const heroIsTurn = Boolean(hero && gameState.activePlayerId === hero.id);
  const heroPayout = hero ? (showdown?.totalPayouts[hero.id] ?? 0) : 0;
  const heroIsWinner = heroPayout > 0;
  const heroStatus = hero ? getCompactStatus(hero) : null;
  const handActive = gameState.phase !== 'waiting' && gameState.phase !== 'showdown';

  const allInActor = activeAllInVfx
    ? gameState.players.find((p) => p.id === activeAllInVfx.playerId) ?? null
    : null;
  let allInOrigin = { left: 50, top: 92 };
  if (allInActor && allInActor.id !== hero?.id) {
    const oppIdx = opponents.findIndex((p) => p.id === allInActor.id);
    if (oppIdx >= 0) {
      const oppPos = positions[oppIdx] ?? positions[positions.length - 1];
      allInOrigin = { left: oppPos.left, top: oppPos.top };
    }
  }

  return (
    <div className="relative flex min-h-0 flex-1 w-full items-center justify-center overflow-hidden bg-slate-950 px-2 py-1.5">
      {/* Vertical Oval Casino Table */}
      <div className="relative h-full min-h-[300px] w-full max-w-[396px]">
        {/* Outer Leather/Mahogany Rail */}
        <div
          className={`h-full w-full rounded-[116px] border border-amber-900/40 bg-gradient-to-b from-stone-800 via-neutral-900 to-stone-950 p-[7px] shadow-[0_10px_28px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.12)] ${
            activeAllInVfx ? 'animate-table-rail-allin' : ''
          }`}
        >
          {/* Inner Golden-Emerald Trim */}
          <div className="h-full w-full rounded-[109px] border border-amber-400/25 p-[2.5px]">
            {/* Deep Emerald Casino Felt */}
            <div
              className="relative h-full w-full overflow-hidden rounded-[106px]"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 45%, #136047 0%, #0d4a36 48%, #072d20 82%, #041b13 100%)',
              }}
            >
              {/* Subtle Inner Felt Betting Line */}
              <div className="pointer-events-none absolute inset-4 rounded-[92px] border border-emerald-200/10" />

              {/* Center Felt: Watermark + Phase + Pot + 5 Community Cards + Showdown Banner */}
              <div className="pointer-events-none absolute left-1/2 top-[47%] z-10 flex w-[184px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[8px] font-bold uppercase tracking-[0.14em] text-emerald-200/35">
                    {isShortDeck ? 'SIDEHOLDEM · 6+ 短牌' : 'SIDEHOLDEM · 标准长牌'}
                  </span>
                  <span className="rounded bg-slate-950/50 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200/90">
                    {PHASE_LABELS[gameState.phase] ?? gameState.phase}
                  </span>
                </div>

                {/* Pot Chip Stack */}
                <div className="flex flex-wrap items-center justify-center gap-1">
                  <ChipStack amount={totalPot} variant="pot" />
                  {sidePotCount > 0 && (
                    <span className="rounded-full border border-amber-400/35 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                      +{sidePotCount}边池
                    </span>
                  )}
                </div>

                {/* 5 Community Cards */}
                <div className="flex items-center justify-center gap-[3px]">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <CardView
                      key={idx}
                      card={gameState.communityCards[idx] ?? null}
                      size="sm"
                    />
                  ))}
                </div>

                {/* Showdown Winner Banner */}
                {winnerBanner && (
                  <div className="mt-0.5 max-w-[178px] truncate rounded-full border border-amber-400/50 bg-slate-950/85 px-2.5 py-0.5 text-center text-[10px] font-bold text-amber-300 shadow-md">
                    {winnerBanner.names}
                    {winnerBanner.handName ? ` · ${winnerBanner.handName}` : ''} +
                    {winnerBanner.amount.toLocaleString('en-US')}
                  </div>
                )}

                {/* Squid Game Settlement Line */}
                {squidSettlement && (
                  <div className="max-w-[178px] truncate rounded-full border border-emerald-400/45 bg-emerald-950/90 px-2.5 py-0.5 text-center text-[9px] font-bold text-amber-200 shadow-md">
                    🦑 {squidSettlement.loserName} 赔付{' '}
                    {squidSettlement.totalPaid.toLocaleString('en-US')} 分
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Wrap-around Opponent Seats */}
        {opponents.map((player, idx) => {
          const pos = positions[idx] ?? positions[positions.length - 1];
          const isActiveTurn = gameState.activePlayerId === player.id;
          const isFolded = player.status === 'folded';
          const isDimmed = isFolded || player.status === 'busted' || player.status === 'sitting_out';
          const payout = showdown?.totalPayouts[player.id] ?? 0;
          const isWinner = payout > 0;
          const statusBadge = getCompactStatus(player);
          const showHoleCards = player.holeCards !== null;
          const showCardBacks = !showHoleCards && player.holeCardCount > 0;

          return (
            <div
              key={player.id}
              style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
            >
              {/* Opponent Seat Pill */}
              <div
                className={`relative w-[78px] rounded-xl border px-1.5 py-1 backdrop-blur-md transition ${
                  isWinner
                    ? 'border-amber-400 bg-amber-950/80 shadow-[0_0_12px_rgba(251,191,36,0.45)]'
                    : player.status === 'all_in' && handActive
                      ? 'animate-seat-allin-pulse border-amber-400/90 bg-slate-900/95'
                      : isActiveTurn
                        ? 'border-emerald-400 bg-slate-900/95 ring-2 ring-emerald-400/50 shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                        : isDimmed
                          ? 'border-slate-700/70 bg-slate-950/70 opacity-65'
                          : 'border-slate-700/90 bg-slate-950/85 shadow-md'
                }`}
              >
                {/* Role Chip (D / SB / BB) */}
                {(player.isDealer || player.isSmallBlind || player.isBigBlind) && (
                  <div className="absolute -right-1.5 -top-1.5 z-10 flex items-center gap-0.5">
                    {player.isDealer && <TableRoleChip role="D" />}
                    {player.isSmallBlind && <TableRoleChip role="SB" />}
                    {player.isBigBlind && <TableRoleChip role="BB" />}
                  </div>
                )}

                {/* Name + Squid Badge + AI Tag */}
                <div className="flex items-center justify-between gap-0.5">
                  <span
                    title={player.name}
                    className="min-w-0 truncate text-[10px] font-semibold text-slate-100"
                  >
                    {player.name}
                  </span>
                  {squidEnabled && player.squidCount > 0 ? (
                    <span
                      title={`已获 ${player.squidCount} 枚鱿鱼`}
                      className="shrink-0 text-[9px] font-bold leading-none text-amber-300"
                    >
                      {player.squidCount > 1 ? `🦑×${player.squidCount}` : '🦑'}
                    </span>
                  ) : squidEnabled &&
                    player.squidCount === 0 &&
                    player.stack > 0 &&
                    player.status !== 'busted' &&
                    player.status !== 'sitting_out' &&
                    zeroSquidCount <= 2 ? (
                    <span
                      title="尚未获得鱿鱼（危险）"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                    />
                  ) : null}
                  {player.isBot && (
                    <span className="shrink-0 rounded bg-slate-800 px-1 text-[8px] font-medium text-slate-400">
                      AI
                    </span>
                  )}
                </div>

                {/* Stack + Cards Row */}
                <div className="mt-0.5 flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-bold tabular-nums text-emerald-300">
                    {player.stack.toLocaleString('en-US')}
                  </span>

                  <div className="flex shrink-0 items-center gap-[1.5px]">
                    {showHoleCards && player.holeCards ? (
                      <>
                        <CardView
                          card={player.holeCards[0]}
                          size="xs"
                          highlighted={isWinner}
                          dimmed={isFolded}
                        />
                        <CardView
                          card={player.holeCards[1]}
                          size="xs"
                          highlighted={isWinner}
                          dimmed={isFolded}
                        />
                      </>
                    ) : showCardBacks ? (
                      <>
                        <CardView hidden size="xs" dimmed={isFolded} />
                        <CardView hidden size="xs" dimmed={isFolded} />
                      </>
                    ) : null}
                  </div>
                </div>

                {/* Status / Winner Payout Badge */}
                {isWinner ? (
                  <div className="mt-0.5 truncate rounded bg-amber-400/20 px-1 text-center font-mono text-[9px] font-bold text-amber-300">
                    +{payout.toLocaleString('en-US')}
                  </div>
                ) : statusBadge ? (
                  <div
                    className={`mt-0.5 truncate rounded border px-1 text-center text-[8px] font-semibold ${statusBadge.className}`}
                  >
                    {statusBadge.label}
                  </div>
                ) : null}
              </div>

              {/* In-Table Bet Chip pushed inward */}
              {player.currentBet > 0 && (
                <div
                  style={{
                    transform: `translate(calc(-50% + ${pos.betOffsetX}px), calc(-50% + ${pos.betOffsetY}px))`,
                  }}
                  className="pointer-events-none absolute left-1/2 top-1/2 z-30"
                >
                  <div
                    key={`${gameState.handNumber}-${gameState.phase}-${player.id}-${player.currentBet}`}
                    style={
                      {
                        '--push-from-x': `${-pos.betOffsetX}px`,
                        '--push-from-y': `${-pos.betOffsetY}px`,
                      } as CSSProperties
                    }
                    className="animate-chip-push-out relative"
                  >
                    <span
                      aria-hidden="true"
                      className="animate-chip-push-ring pointer-events-none absolute -inset-0.5 rounded-full border border-amber-300/60 shadow-[0_0_8px_rgba(16,185,129,0.45)]"
                    />
                    <ChipStack amount={player.currentBet} variant="bet" />
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Hero Seat at 6 o'clock Rail Edge */}
        {hero && (
          <div className="absolute bottom-1 left-1/2 z-20 -translate-x-1/2">
            {/* Hero's In-Table Bet Chip pushed onto lower felt */}
            {hero.currentBet > 0 && (
              <div className="pointer-events-none absolute -top-6 left-1/2 z-30 -translate-x-1/2">
                <div
                  key={`${gameState.handNumber}-${gameState.phase}-${hero.id}-${hero.currentBet}`}
                  style={
                    {
                      '--push-from-x': '0px',
                      '--push-from-y': '34px',
                    } as CSSProperties
                  }
                  className="animate-chip-push-out relative"
                >
                  <span
                    aria-hidden="true"
                    className="animate-chip-push-ring pointer-events-none absolute -inset-0.5 rounded-full border border-amber-300/60 shadow-[0_0_8px_rgba(16,185,129,0.45)]"
                  />
                  <ChipStack amount={hero.currentBet} variant="bet" />
                </div>
              </div>
            )}

            <div
              className={`relative flex items-center gap-1.5 rounded-full border px-3 py-1 backdrop-blur-md transition ${
                heroIsWinner
                  ? 'border-amber-400 bg-amber-950/85 shadow-[0_0_14px_rgba(251,191,36,0.45)]'
                  : hero.status === 'all_in' && handActive
                    ? 'animate-seat-allin-pulse border-amber-400/90 bg-slate-900/95'
                    : heroIsTurn
                      ? 'border-emerald-400 bg-slate-900/95 ring-2 ring-emerald-400/50 shadow-[0_0_12px_rgba(16,185,129,0.45)]'
                      : 'border-slate-700/90 bg-slate-950/90 shadow-lg'
              }`}
            >
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                你
              </span>
              <span className="max-w-[72px] truncate text-[11px] font-semibold text-slate-100">
                {hero.name}
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums text-amber-300">
                {hero.stack.toLocaleString('en-US')}
              </span>

              {squidEnabled && hero.squidCount > 0 ? (
                <span
                  title={`你已获 ${hero.squidCount} 枚鱿鱼`}
                  className="shrink-0 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-1 text-[9px] font-bold leading-tight text-amber-200"
                >
                  {hero.squidCount > 1 ? `🦑×${hero.squidCount}` : '🦑'}
                </span>
              ) : squidEnabled &&
                hero.squidCount === 0 &&
                hero.stack > 0 &&
                hero.status !== 'busted' &&
                hero.status !== 'sitting_out' &&
                zeroSquidCount <= 2 ? (
                <span
                  title="你尚未获得鱿鱼（危险）"
                  className="h-2 w-2 shrink-0 rounded-full bg-amber-400"
                />
              ) : null}

              {(hero.isDealer || hero.isSmallBlind || hero.isBigBlind) && (
                <div className="flex items-center gap-0.5">
                  {hero.isDealer && <TableRoleChip role="D" />}
                  {hero.isSmallBlind && <TableRoleChip role="SB" />}
                  {hero.isBigBlind && <TableRoleChip role="BB" />}
                </div>
              )}

              {heroIsWinner ? (
                <span className="font-mono text-[10px] font-bold text-amber-300">
                  +{heroPayout.toLocaleString('en-US')}
                </span>
              ) : heroStatus ? (
                <span
                  className={`rounded border px-1 text-[9px] font-semibold ${heroStatus.className}`}
                >
                  {heroStatus.label}
                </span>
              ) : null}
            </div>
          </div>
        )}

        {/* Non-blocking 1.4-second All-in Table VFX */}
        {activeAllInVfx && allInActor && (
          <AllInTableVfxOverlay
            vfxKey={activeAllInVfx.key}
            playerName={allInActor.name}
            amount={activeAllInVfx.amount}
            originLeftPct={allInOrigin.left}
            originTopPct={allInOrigin.top}
          />
        )}
      </div>
    </div>
  );
}
