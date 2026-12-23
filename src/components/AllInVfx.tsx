import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { LastActionRecord } from '../engine/types';
import { t } from '../i18n';

interface HoverSparkSpec {
  leftPct: number;
  dxPx: number;
  delaySec: number;
  color: string;
  sizePx: number;
}

const BUTTON_HOVER_SPARKS: readonly HoverSparkSpec[] = [
  { leftPct: 12, dxPx: -4, delaySec: 0.0, color: '#fde047', sizePx: 3 },
  { leftPct: 26, dxPx: 3, delaySec: 0.22, color: '#f43f5e', sizePx: 4 },
  { leftPct: 40, dxPx: -2, delaySec: 0.44, color: '#fbbf24', sizePx: 3 },
  { leftPct: 54, dxPx: 4, delaySec: 0.12, color: '#fde047', sizePx: 4 },
  { leftPct: 68, dxPx: -3, delaySec: 0.36, color: '#fb7185', sizePx: 3 },
  { leftPct: 80, dxPx: 2, delaySec: 0.56, color: '#fbbf24', sizePx: 4 },
  { leftPct: 90, dxPx: 5, delaySec: 0.28, color: '#fde047', sizePx: 3 },
];

/**
 * 7 tiny 8-bit micro-pixel spark squares rising upward from a hovered All-in button.
 */
export function AllInHoverSparks() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 -top-1 bottom-0 overflow-visible"
    >
      {BUTTON_HOVER_SPARKS.map((spark, idx) => {
        const style: CSSProperties & Record<'--spark-dx', string> = {
          left: `${spark.leftPct}%`,
          top: '2px',
          width: `${spark.sizePx}px`,
          height: `${spark.sizePx}px`,
          backgroundColor: spark.color,
          animationDelay: `${spark.delaySec}s`,
          '--spark-dx': `${spark.dxPx}px`,
        };
        return (
          <span
            key={idx}
            style={style}
            className="animate-pixel-spark-rise absolute block shadow-[0_0_4px_rgba(251,191,36,0.85)]"
          />
        );
      })}
    </span>
  );
}

interface BurstSparkSpec {
  bx: number;
  by: number;
  delaySec: number;
  color: string;
  sizePx: number;
}

const BANNER_BURST_SPARKS: readonly BurstSparkSpec[] = [
  { bx: -78, by: -26, delaySec: 0.04, color: '#fde047', sizePx: 4 },
  { bx: -58, by: -38, delaySec: 0.08, color: '#f43f5e', sizePx: 4 },
  { bx: -24, by: -42, delaySec: 0.02, color: '#fbbf24', sizePx: 3 },
  { bx: 24, by: -42, delaySec: 0.06, color: '#fde047', sizePx: 4 },
  { bx: 60, by: -36, delaySec: 0.03, color: '#f43f5e', sizePx: 4 },
  { bx: 80, by: -22, delaySec: 0.1, color: '#fbbf24', sizePx: 3 },
  { bx: -84, by: 16, delaySec: 0.07, color: '#fb7185', sizePx: 4 },
  { bx: -56, by: 34, delaySec: 0.11, color: '#fde047', sizePx: 3 },
  { bx: -18, by: 38, delaySec: 0.05, color: '#f43f5e', sizePx: 4 },
  { bx: 22, by: 38, delaySec: 0.09, color: '#fbbf24', sizePx: 4 },
  { bx: 58, by: 32, delaySec: 0.04, color: '#fb7185', sizePx: 3 },
  { bx: 84, by: 16, delaySec: 0.08, color: '#fde047', sizePx: 4 },
];

export interface ActiveAllInVfx {
  key: string;
  playerId: string;
  amount: number;
}

/**
 * Watches gameState.lastAction and triggers a 1.4-second All-in VFX key
 * whenever a player executes 'all_in'.
 */
export function useAllInTableVfx(
  lastAction: LastActionRecord | null | undefined,
  handNumber: number | undefined
): ActiveAllInVfx | null {
  const [activeVfx, setActiveVfx] = useState<ActiveAllInVfx | null>(null);
  const lastTriggeredKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!lastAction || lastAction.type !== 'all_in' || handNumber === undefined) {
      return;
    }

    const vfxKey = `${handNumber}-${lastAction.street}-${lastAction.playerId}-${lastAction.amount}`;
    if (lastTriggeredKeyRef.current === vfxKey) {
      return;
    }
    lastTriggeredKeyRef.current = vfxKey;

    setActiveVfx({
      key: vfxKey,
      playerId: lastAction.playerId,
      amount: lastAction.amount,
    });

    const timer = window.setTimeout(() => {
      setActiveVfx((current) => (current?.key === vfxKey ? null : current));
    }, 1400);

    return () => {
      window.clearTimeout(timer);
    };
  }, [lastAction, handNumber]);

  return activeVfx;
}

export interface AllInTableVfxOverlayProps {
  vfxKey: string;
  playerName: string;
  amount: number;
  originLeftPct: number;
  originTopPct: number;
}

/**
 * Non-blocking 1.4-second All-in table VFX:
 * 1) Expanding golden pixel shockwave ring radiating from the All-in player's seat
 * 2) Frosted-glass + micro-pixel ALL-IN! dynamic banner over upper felt with 12 bursting sparks
 */
export function AllInTableVfxOverlay({
  vfxKey,
  playerName,
  amount,
  originLeftPct,
  originTopPct,
}: AllInTableVfxOverlayProps) {
  return (
    <div
      key={vfxKey}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-40 overflow-hidden"
    >
      {/* 1. Expanding golden pixel shockwave ring from All-in seat */}
      <div
        style={{ left: `${originLeftPct}%`, top: `${originTopPct}%` }}
        className="animate-allin-shockwave absolute h-20 w-20 rounded-full border-2 border-amber-300/95 shadow-[0_0_20px_rgba(251,191,36,0.85),inset_0_0_12px_rgba(244,63,94,0.5)]"
      >
        <div className="h-full w-full rounded-full border border-dashed border-rose-400/80" />
      </div>

      {/* 2. Centered upper-felt frosted-glass + micro-pixel ALL-IN! banner & bursting sparks */}
      <div className="animate-allin-banner-pop absolute left-1/2 top-[26%] z-40">
        {/* 12 bursting 8-bit micro-pixel sparks */}
        {BANNER_BURST_SPARKS.map((spark, idx) => {
          const style: CSSProperties & Record<'--bx' | '--by', string> = {
            left: '50%',
            top: '50%',
            width: `${spark.sizePx}px`,
            height: `${spark.sizePx}px`,
            backgroundColor: spark.color,
            animationDelay: `${spark.delaySec}s`,
            '--bx': `${spark.bx}px`,
            '--by': `${spark.by}px`,
          };
          return (
            <span
              key={idx}
              style={style}
              className="animate-pixel-spark-burst absolute block shadow-[0_0_6px_rgba(251,191,36,0.9)]"
            />
          );
        })}

        <div className="relative flex items-center gap-1.5 whitespace-nowrap rounded-2xl border border-amber-300/65 bg-slate-950/75 px-3 py-1.5 shadow-[0_0_24px_rgba(251,191,36,0.55)] backdrop-blur-md">
          {/* 8-bit pixel fire/bolt icon */}
          <svg
            width="14"
            height="14"
            viewBox="0 0 8 8"
            shapeRendering="crispEdges"
            className="shrink-0"
          >
            <rect x={4} y={0} width={2} height={2} fill="#fde047" />
            <rect x={3} y={2} width={2} height={2} fill="#fbbf24" />
            <rect x={2} y={3} width={4} height={2} fill="#f43f5e" />
            <rect x={3} y={5} width={2} height={2} fill="#fbbf24" />
            <rect x={2} y={7} width={2} height={1} fill="#fde047" />
          </svg>
          <span className="max-w-[96px] truncate text-[11px] font-bold text-white">
            {playerName}
          </span>
          <span className="rounded bg-gradient-to-r from-amber-400 to-rose-500 px-1.5 py-0.5 text-[10px] font-black tracking-wide text-slate-950">
            {t('table.allInBanner')}
          </span>
          <span className="font-mono text-[11px] font-bold tabular-nums text-amber-300">
            {t('table.allInAmount', { amount: amount.toLocaleString('en-US') })}
          </span>
        </div>
      </div>
    </div>
  );
}
