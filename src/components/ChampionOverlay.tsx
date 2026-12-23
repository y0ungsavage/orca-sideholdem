import type { CSSProperties } from 'react';
import { RotateCcw, Home } from 'lucide-react';
import { useLocale } from '../i18n';
import { useTableStore } from '../store/useTableStore';

interface DollarBillSpec {
  id: number;
  leftPct: number;
  delaySec: number;
  durationSec: number;
  scale: number;
  fill: string;
  stroke: string;
}

const DOLLAR_BILLS: DollarBillSpec[] = [
  { id: 0, leftPct: 4, delaySec: 0.0, durationSec: 3.4, scale: 0.95, fill: '#bbf7d0', stroke: '#15803d' },
  { id: 1, leftPct: 11, delaySec: 1.2, durationSec: 3.9, scale: 0.82, fill: '#86efac', stroke: '#166534' },
  { id: 2, leftPct: 18, delaySec: 0.5, durationSec: 3.2, scale: 1.0, fill: '#4ade80', stroke: '#14532d' },
  { id: 3, leftPct: 24, delaySec: 2.1, durationSec: 4.1, scale: 0.88, fill: '#bbf7d0', stroke: '#15803d' },
  { id: 4, leftPct: 31, delaySec: 0.9, durationSec: 3.6, scale: 0.92, fill: '#86efac', stroke: '#166534' },
  { id: 5, leftPct: 38, delaySec: 2.6, durationSec: 3.5, scale: 0.85, fill: '#4ade80', stroke: '#14532d' },
  { id: 6, leftPct: 45, delaySec: 0.3, durationSec: 4.0, scale: 1.05, fill: '#bbf7d0', stroke: '#15803d' },
  { id: 7, leftPct: 52, delaySec: 1.7, durationSec: 3.3, scale: 0.9, fill: '#86efac', stroke: '#166534' },
  { id: 8, leftPct: 59, delaySec: 0.8, durationSec: 3.8, scale: 0.98, fill: '#4ade80', stroke: '#14532d' },
  { id: 9, leftPct: 66, delaySec: 2.4, durationSec: 3.4, scale: 0.84, fill: '#bbf7d0', stroke: '#15803d' },
  { id: 10, leftPct: 73, delaySec: 1.1, durationSec: 4.2, scale: 0.94, fill: '#86efac', stroke: '#166534' },
  { id: 11, leftPct: 80, delaySec: 0.2, durationSec: 3.5, scale: 1.0, fill: '#4ade80', stroke: '#14532d' },
  { id: 12, leftPct: 87, delaySec: 1.9, durationSec: 3.7, scale: 0.86, fill: '#bbf7d0', stroke: '#15803d' },
  { id: 13, leftPct: 93, delaySec: 0.6, durationSec: 4.0, scale: 0.9, fill: '#86efac', stroke: '#166534' },
  { id: 14, leftPct: 8, delaySec: 2.8, durationSec: 3.6, scale: 0.88, fill: '#4ade80', stroke: '#14532d' },
  { id: 15, leftPct: 16, delaySec: 3.1, durationSec: 4.3, scale: 0.96, fill: '#bbf7d0', stroke: '#15803d' },
  { id: 16, leftPct: 27, delaySec: 1.5, durationSec: 3.3, scale: 0.82, fill: '#86efac', stroke: '#166534' },
  { id: 17, leftPct: 35, delaySec: 2.9, durationSec: 3.9, scale: 1.02, fill: '#4ade80', stroke: '#14532d' },
  { id: 18, leftPct: 43, delaySec: 1.4, durationSec: 3.5, scale: 0.87, fill: '#bbf7d0', stroke: '#15803d' },
  { id: 19, leftPct: 55, delaySec: 2.2, durationSec: 4.1, scale: 0.93, fill: '#86efac', stroke: '#166534' },
  { id: 20, leftPct: 63, delaySec: 0.4, durationSec: 3.7, scale: 0.99, fill: '#4ade80', stroke: '#14532d' },
  { id: 21, leftPct: 71, delaySec: 3.0, durationSec: 3.4, scale: 0.85, fill: '#bbf7d0', stroke: '#15803d' },
  { id: 22, leftPct: 78, delaySec: 1.8, durationSec: 4.0, scale: 0.91, fill: '#86efac', stroke: '#166534' },
  { id: 23, leftPct: 85, delaySec: 2.5, durationSec: 3.6, scale: 0.95, fill: '#4ade80', stroke: '#14532d' },
  { id: 24, leftPct: 91, delaySec: 1.3, durationSec: 3.8, scale: 0.83, fill: '#bbf7d0', stroke: '#15803d' },
  { id: 25, leftPct: 49, delaySec: 3.3, durationSec: 3.5, scale: 0.92, fill: '#bbf7d0', stroke: '#15803d' },
];

export function ChampionOverlay() {
  const { t } = useLocale();
  const mode = useTableStore((s) => s.mode);
  const gameState = useTableStore((s) => s.gameState);
  const localPlayerId = useTableStore((s) => s.localPlayerId);
  const restartTable = useTableStore((s) => s.restartTable);
  const leaveTable = useTableStore((s) => s.leaveTable);

  if (
    !gameState ||
    gameState.config.mode !== 'tournament' ||
    !gameState.tournamentWinnerId ||
    gameState.tournamentWinnerId !== localPlayerId
  ) {
    return null;
  }

  const winner = gameState.players.find((p) => p.id === gameState.tournamentWinnerId);
  if (!winner) return null;

  const defeatedCount = Math.max(0, gameState.players.length - 1);

  const handlePlayAgain = () => {
    restartTable();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('champion.aria')}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-gradient-to-b from-emerald-950/95 via-slate-950/95 to-amber-950/90 px-3 py-4 backdrop-blur-md"
    >
      {/* Falling Light-Green Dollar-Bill Confetti Rain */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {DOLLAR_BILLS.map((bill) => {
          const style: CSSProperties = {
            left: `${bill.leftPct}%`,
            top: '-10%',
            animationDelay: `${bill.delaySec}s`,
            animationDuration: `${bill.durationSec}s`,
            transform: `scale(${bill.scale})`,
          };
          return (
            <div key={bill.id} style={style} className="animate-dollar-fall absolute">
              <svg width="32" height="17" viewBox="0 0 32 17" fill="none">
                <rect
                  x="0.75"
                  y="0.75"
                  width="30.5"
                  height="15.5"
                  rx="2.2"
                  fill={bill.fill}
                  stroke={bill.stroke}
                  strokeWidth="1.1"
                />
                <rect
                  x="2.8"
                  y="2.6"
                  width="26.4"
                  height="11.8"
                  rx="1.2"
                  stroke={bill.stroke}
                  strokeWidth="0.65"
                  strokeDasharray="2 1"
                  opacity="0.7"
                />
                <circle cx="16" cy="8.5" r="4.3" fill={bill.stroke} opacity="0.16" />
                <text
                  x="16"
                  y="11.4"
                  textAnchor="middle"
                  fill={bill.stroke}
                  fontSize="9"
                  fontWeight="900"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  $
                </text>
              </svg>
            </div>
          );
        })}
      </div>

      {/* Centered Celebratory Card (Fits 360px-420px cleanly) */}
      <div className="relative z-10 flex w-full max-w-[348px] flex-col items-center rounded-2xl border border-amber-400/50 bg-slate-950/88 px-3.5 py-4 shadow-[0_0_40px_rgba(251,191,36,0.28)] backdrop-blur-md">
        {/* Animated SVG Scene: Champion Jumping onto Poker Table Hoisting Golden Trophy */}
        <div className="w-full max-w-[292px]" aria-hidden="true">
          <svg viewBox="0 0 296 168" className="h-auto w-full overflow-visible" fill="none">
            <defs>
              <radialGradient id="champTableFelt" cx="50%" cy="45%" r="55%">
                <stop offset="0%" stopColor="#167958" />
                <stop offset="70%" stopColor="#0d4f39" />
                <stop offset="100%" stopColor="#062c1f" />
              </radialGradient>
              <linearGradient id="trophyGold" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="45%" stopColor="#facc15" />
                <stop offset="100%" stopColor="#d97706" />
              </linearGradient>
              <linearGradient id="walnutRail" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#57351e" />
                <stop offset="100%" stopColor="#261409" />
              </linearGradient>
            </defs>

            {/* Ambient Gold Spotlight */}
            <ellipse cx="148" cy="128" rx="120" ry="26" fill="rgba(251, 191, 36, 0.14)" />

            {/* Miniature Perspective Poker Table */}
            <ellipse cx="148" cy="136" rx="134" ry="28" fill="rgba(0,0,0,0.55)" />
            <ellipse
              cx="148"
              cy="128"
              rx="132"
              ry="27"
              fill="url(#walnutRail)"
              stroke="#fbbf24"
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />
            <ellipse
              cx="148"
              cy="126"
              rx="116"
              ry="20.5"
              fill="url(#champTableFelt)"
              stroke="#fde68a"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            <ellipse
              cx="148"
              cy="126"
              rx="102"
              ry="15.5"
              stroke="#a7f3d0"
              strokeOpacity="0.22"
              strokeWidth="0.8"
            />

            {/* Stacked Clay Chips on Table */}
            <g>
              {/* Left chip stack */}
              <ellipse cx="62" cy="128" rx="8" ry="3.5" fill="#1e3a8a" />
              <ellipse cx="62" cy="125.5" rx="8" ry="3.5" fill="#2563eb" stroke="#bae6fd" strokeWidth="0.7" />
              <ellipse cx="62" cy="123" rx="8" ry="3.5" fill="#059669" stroke="#fde047" strokeWidth="0.7" />
              {/* Right chip stack */}
              <ellipse cx="234" cy="128" rx="8" ry="3.5" fill="#7f1d1d" />
              <ellipse cx="234" cy="125.5" rx="8" ry="3.5" fill="#dc2626" stroke="#fef3c7" strokeWidth="0.7" />
              <ellipse cx="234" cy="123" rx="8" ry="3.5" fill="#18181b" stroke="#f59e0b" strokeWidth="0.8" />
            </g>

            {/* Jumping Champion Character + Golden Trophy */}
            <g className="animate-champion-jump">
              {/* Shadow on felt */}
              <ellipse cx="148" cy="128" rx="22" ry="5" fill="rgba(0,0,0,0.4)" />

              {/* Legs in celebratory jump */}
              <path d="M139 102 L131 121 L125 123" stroke="#1e293b" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M157 102 L165 121 L171 123" stroke="#1e293b" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
              {/* Shoes */}
              <ellipse cx="124" cy="123.5" rx="5.5" ry="2.8" fill="#fbbf24" />
              <ellipse cx="172" cy="123.5" rx="5.5" ry="2.8" fill="#fbbf24" />

              {/* Torso (Emerald Champion Jacket with Gold Trim) */}
              <rect x="134" y="75" width="28" height="30" rx="9" fill="#059669" stroke="#fde047" strokeWidth="1.4" />
              <path d="M148 77 L148 103" stroke="#fef08a" strokeWidth="1.2" opacity="0.85" />

              {/* Raised Arms Hoisting Trophy */}
              <path d="M135 81 Q121 67 132 51" stroke="#059669" strokeWidth="6.5" strokeLinecap="round" />
              <path d="M161 81 Q175 67 164 51" stroke="#059669" strokeWidth="6.5" strokeLinecap="round" />
              <circle cx="132" cy="50" r="3.8" fill="#fed7aa" />
              <circle cx="164" cy="50" r="3.8" fill="#fed7aa" />

              {/* Cheerful Head */}
              <circle cx="148" cy="64" r="11.5" fill="#fed7aa" stroke="#f59e0b" strokeWidth="1" />
              {/* Crown / Hair */}
              <path d="M137 60 Q148 48 159 60 Q154 54 148 55 Q142 54 137 60 Z" fill="#1e293b" />
              {/* Happy Eyes & Big Smile */}
              <circle cx="144" cy="63" r="1.4" fill="#0f172a" />
              <circle cx="152" cy="63" r="1.4" fill="#0f172a" />
              <path d="M143.5 67.5 Q148 72 152.5 67.5" stroke="#9a3412" strokeWidth="1.6" strokeLinecap="round" />

              {/* Gleaming Golden Championship Trophy Cup */}
              <g className="animate-trophy-shimmer">
                {/* Handles */}
                <path d="M136 27 C129 27 129 38 137 39" stroke="url(#trophyGold)" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M160 27 C167 27 167 38 159 39" stroke="url(#trophyGold)" strokeWidth="2.4" strokeLinecap="round" />
                {/* Cup Bowl */}
                <path
                  d="M135 22 H161 L157.5 39 C156.5 44 152.5 46.5 148 46.5 C143.5 46.5 139.5 44 138.5 39 Z"
                  fill="url(#trophyGold)"
                  stroke="#fef9c3"
                  strokeWidth="1"
                />
                {/* Stem & Base */}
                <rect x="145.5" y="46.5" width="5" height="6" fill="#eab308" />
                <rect x="139" y="51.5" width="18" height="4.5" rx="1.5" fill="#ca8a04" stroke="#fef08a" strokeWidth="0.7" />
                {/* Cup Highlight */}
                <path d="M140 25 L142 38" stroke="#fef9c3" strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
              </g>

              {/* Golden Sparkles around Trophy */}
              <g className="animate-sparkle-twinkle" style={{ transformOrigin: '122px 24px' }}>
                <path d="M122 18 L123.5 22.5 L128 24 L123.5 25.5 L122 30 L120.5 25.5 L116 24 L120.5 22.5 Z" fill="#fde047" />
              </g>
              <g className="animate-sparkle-twinkle" style={{ transformOrigin: '175px 20px', animationDelay: '0.5s' }}>
                <path d="M175 14 L176.5 18.5 L181 20 L176.5 21.5 L175 26 L173.5 21.5 L169 20 L173.5 18.5 Z" fill="#fde047" />
              </g>
              <g className="animate-sparkle-twinkle" style={{ transformOrigin: '148px 10px', animationDelay: '0.9s' }}>
                <path d="M148 5 L149.2 8.8 L153 10 L149.2 11.2 L148 15 L146.8 11.2 L143 10 L146.8 8.8 Z" fill="#fef08a" />
              </g>
            </g>
          </svg>
        </div>

        {/* Champion Settlement Header */}
        <h2 className="mt-1 text-center text-lg font-extrabold tracking-tight text-amber-300">
          🏆 {t('champion.title')}
        </h2>
        <p className="mt-0.5 max-w-full truncate text-sm font-bold text-emerald-200">
          {winner.name}
        </p>

        {/* Compact Stats Grid */}
        <div className="mt-3 grid w-full grid-cols-2 gap-2">
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/45 px-2.5 py-2 text-center">
            <div className="text-[10px] text-slate-400">{t('champion.totalHands')}</div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-100">
              {t('champion.handsValue', { count: gameState.handNumber })}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/25 bg-amber-950/35 px-2.5 py-2 text-center">
            <div className="text-[10px] text-slate-400">{t('champion.finalBlinds')}</div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-amber-300">
              Lv.{gameState.blindLevel} · {gameState.config.smallBlind}/{gameState.config.bigBlind}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/45 px-2.5 py-2 text-center">
            <div className="text-[10px] text-slate-400">{t('champion.finalStack')}</div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-300">
              {winner.stack.toLocaleString('en-US')}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/25 bg-amber-950/35 px-2.5 py-2 text-center">
            <div className="text-[10px] text-slate-400">{t('champion.defeated')}</div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-amber-200">
              {t('champion.defeatedValue', { count: defeatedCount })}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div
          className={`mt-3.5 grid w-full gap-2 ${
            mode === 'guest' ? 'grid-cols-1' : 'grid-cols-2'
          }`}
        >
          {mode !== 'guest' && (
            <button
              type="button"
              onClick={handlePlayAgain}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-emerald-500 active:scale-[0.98]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('common.playAgain')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={leaveTable}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-200 transition hover:border-slate-500 hover:text-white active:scale-[0.98]"
          >
            <Home className="h-3.5 w-3.5" />
            <span>{t('common.backToLobby')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
