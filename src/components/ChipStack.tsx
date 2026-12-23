import { useId } from 'react';
import { t } from '../i18n';

interface ClayChipTier {
  body: string;
  lip: string;
  spot: string;
  ring: string;
  inlayText: string;
  label: string;
}

const CLAY_TIERS: { min: number; tier: Omit<ClayChipTier, 'label'> }[] = [
  {
    min: 5000,
    tier: {
      body: '#18181b',
      lip: '#09090b',
      spot: '#f59e0b',
      ring: '#fbbf24',
      inlayText: '#18181b',
    },
  },
  {
    min: 1000,
    tier: {
      body: '#059669',
      lip: '#064e3b',
      spot: '#fde047',
      ring: '#fef08a',
      inlayText: '#065f46',
    },
  },
  {
    min: 250,
    tier: {
      body: '#1d4ed8',
      lip: '#1e3a8a',
      spot: '#bae6fd',
      ring: '#e0f2fe',
      inlayText: '#1e3a8a',
    },
  },
  {
    min: 50,
    tier: {
      body: '#dc2626',
      lip: '#7f1d1d',
      spot: '#fef3c7',
      ring: '#fde68a',
      inlayText: '#991b1b',
    },
  },
  {
    min: 0,
    tier: {
      body: '#f8fafc',
      lip: '#94a3b8',
      spot: '#2563eb',
      ring: '#3b82f6',
      inlayText: '#1e293b',
    },
  },
];

function getDenomLabel(amount: number): string {
  if (amount >= 5000) return '5K';
  if (amount >= 1000) return '1K';
  if (amount >= 500) return '500';
  if (amount >= 100) return '100';
  if (amount >= 25) return '25';
  return '10';
}

function getClayChipTier(amount: number): ClayChipTier {
  const label = getDenomLabel(amount);
  const { tier } = CLAY_TIERS.find((entry) => amount >= entry.min) ?? CLAY_TIERS[CLAY_TIERS.length - 1];
  return { ...tier, label };
}

interface ClayChipStackSvgProps {
  tiers: ClayChipTier[];
  size: 'pot' | 'bet';
  showDenomOnTop?: boolean;
}

/**
 * Renders a 3D stacked column of molded casino clay chips as pure inline SVG.
 * Each chip has a cylindrical 3D lip with edge-stripe notches, 8 alternating
 * radial rim spots, an inner dashed ring, and a recessed ivory center inlay.
 */
function ClayChipStackSvg({ tiers, size, showDenomOnTop = true }: ClayChipStackSvgProps) {
  const uid = useId().replace(/:/g, '');
  const chipCount = Math.max(1, tiers.length);

  // Dimensions tuned so 'bet' stays <= 20px tall (zero overlap on 360px felt)
  const w = size === 'pot' ? 24 : 18;
  const rx = size === 'pot' ? 10.5 : 8;
  const ry = size === 'pot' ? 5.6 : 4.2;
  const thickness = size === 'pot' ? 3.2 : 2.3;
  const stepY = size === 'pot' ? 3.4 : 2.5;
  const cx = w / 2;
  const topPad = ry + 1.5;
  const h = Math.ceil(topPad + (chipCount - 1) * stepY + ry + thickness + 2);

  // 8 classic radial edge spot angles (in degrees)
  const spotAngles = [0, 45, 90, 135, 180, 225, 270, 315];

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      fill="none"
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      {/* Soft felt drop shadow under the bottom chip */}
      <ellipse
        cx={cx}
        cy={topPad + (chipCount - 1) * stepY + thickness + 1}
        rx={rx + 0.5}
        ry={ry + 0.4}
        fill="rgba(0,0,0,0.55)"
      />

      {/* Render from bottom chip (index 0) to top chip */}
      {tiers.map((tier, idx) => {
        const isTop = idx === chipCount - 1;
        const cy = topPad + (chipCount - 1 - idx) * stepY;
        const clipId = `${uid}-c-${idx}`;

        return (
          <g key={idx}>
            <defs>
              <clipPath id={clipId}>
                <ellipse cx={cx} cy={cy} rx={rx} ry={ry} />
              </clipPath>
            </defs>

            {/* 3D Cylindrical Side Lip */}
            <path
              d={`M ${cx - rx} ${cy} L ${cx - rx} ${cy + thickness} A ${rx} ${ry} 0 0 0 ${cx + rx} ${cy + thickness} L ${cx + rx} ${cy} Z`}
              fill={tier.lip}
            />
            {/* Front edge-stripe notches on the 3D lip */}
            {[0.22, 0.5, 0.78].map((t, nIdx) => {
              const angle = Math.PI * t;
              const nx = cx - Math.cos(angle) * rx;
              const ny = cy + Math.sin(angle) * ry;
              return (
                <rect
                  key={nIdx}
                  x={nx - 1.1}
                  y={ny - 0.3}
                  width={2.2}
                  height={thickness}
                  rx={0.4}
                  fill={tier.spot}
                  opacity={0.9}
                />
              );
            })}

            {/* Top Molded Clay Face */}
            <ellipse
              cx={cx}
              cy={cy}
              rx={rx}
              ry={ry}
              fill={tier.body}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={0.5}
            />

            {/* 8 Alternating Rim Edge Spots clipped to top face */}
            <g clipPath={`url(#${clipId})`}>
              {spotAngles.map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const sx = cx + Math.cos(rad) * (rx * 0.88);
                const sy = cy + Math.sin(rad) * (ry * 0.88);
                return (
                  <ellipse
                    key={deg}
                    cx={sx}
                    cy={sy}
                    rx={size === 'pot' ? 2.1 : 1.5}
                    ry={size === 'pot' ? 1.25 : 0.9}
                    transform={`rotate(${deg} ${sx} ${sy})`}
                    fill={tier.spot}
                  />
                );
              })}
            </g>

            {/* Inner Dashed Decorative Ring */}
            <ellipse
              cx={cx}
              cy={cy}
              rx={rx * 0.68}
              ry={ry * 0.68}
              stroke={tier.ring}
              strokeWidth={0.65}
              strokeDasharray={size === 'pot' ? '1.8 1.4' : '1.4 1.1'}
              opacity={0.85}
            />

            {/* Recessed Light Ivory Center Inlay (full detail on top chip) */}
            {isTop && (
              <>
                <ellipse
                  cx={cx}
                  cy={cy}
                  rx={rx * 0.48}
                  ry={ry * 0.48}
                  fill="#fefce8"
                  stroke="rgba(15,23,42,0.28)"
                  strokeWidth={0.5}
                />
                {showDenomOnTop && size === 'pot' && (
                  <text
                    x={cx}
                    y={cy + 1.4}
                    textAnchor="middle"
                    fill={tier.inlayText}
                    fontSize={tier.label.length >= 3 ? '3.8' : '4.3'}
                    fontWeight="800"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {tier.label}
                  </text>
                )}
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function buildStackColumns(amount: number, variant: 'pot' | 'bet'): ClayChipTier[][] {
  if (amount <= 0) {
    return [[getClayChipTier(10)]];
  }

  const primary = getClayChipTier(amount);
  const mid = getClayChipTier(Math.max(10, Math.floor(amount / 4)));
  const low = getClayChipTier(Math.max(10, Math.floor(amount / 12)));

  if (variant === 'bet') {
    const count = amount >= 1000 ? 3 : amount >= 100 ? 2 : 1;
    const stack: ClayChipTier[] = [];
    for (let i = 0; i < count; i++) {
      stack.push(i % 2 === 0 ? primary : mid);
    }
    return [stack];
  }

  // Pot variant: 1-3 staggered stacks
  if (amount < 100) {
    return [[primary, low]];
  }
  if (amount < 1000) {
    return [
      [mid, low],
      [primary, mid, primary],
    ];
  }
  return [
    [low, mid],
    [primary, mid, primary, primary],
    [mid, primary, mid],
  ];
}

export interface ChipStackProps {
  amount: number;
  variant: 'pot' | 'bet';
}

/**
 * Bare 3D clay chip stack visual (reusing the pot pill's SVG stacks)
 * for flying pot-to-winner award animations.
 */
export function AwardChipStack({ amount }: { amount: number }) {
  const columns = buildStackColumns(amount, 'pot');
  return (
    <div className="flex items-end -space-x-2 drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)]" aria-hidden="true">
      {columns.map((col, idx) => (
        <div key={idx} className={idx === 1 ? 'z-10' : 'z-0'}>
          <ClayChipStackSvg tiers={col} size="pot" />
        </div>
      ))}
    </div>
  );
}

export function ChipStack({ amount, variant }: ChipStackProps) {
  if (amount <= 0 && variant === 'bet') return null;

  const formatted = amount.toLocaleString('en-US');
  const columns = buildStackColumns(amount, variant);

  if (variant === 'pot') {
    return (
      <div
        data-testid="pot-capsule"
        className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/55 px-2.5 py-0.5 shadow-[0_4px_14px_rgba(0,0,0,0.55)] backdrop-blur-md"
      >
        <div className="flex items-end -space-x-2" aria-hidden="true">
          {columns.map((col, idx) => (
            <div key={idx} className={idx === 1 ? 'z-10' : 'z-0'}>
              <ClayChipStackSvg tiers={col} size="pot" />
            </div>
          ))}
        </div>
        <span className="inline-flex items-baseline gap-1 font-mono tabular-nums">
          <span className="text-[11px] font-semibold text-white/95">{t('table.pot')}</span>
          <span className="text-[12px] font-extrabold text-amber-300">{formatted}</span>
          <span className="text-[10px] font-medium text-white/85">{t('common.pointsUnit')}</span>
        </span>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-slate-950/85 px-1.5 py-[1px] shadow-sm">
      <div className="flex items-end" aria-hidden="true">
        <ClayChipStackSvg tiers={columns[0]} size="bet" showDenomOnTop={false} />
      </div>
      <span className="font-mono text-[10px] font-bold tabular-nums text-amber-300">
        {formatted}
      </span>
    </div>
  );
}

export type TableRoleType = 'D' | 'SB' | 'BB';

const ROLE_PUCK_STYLES: Record<
  TableRoleType,
  { outer: string; inner: string; ring: string; text: string }
> = {
  D: {
    outer: '#f59e0b',
    inner: '#fefce8',
    ring: '#d97706',
    text: '#78350f',
  },
  SB: {
    outer: '#0284c7',
    inner: '#e0f2fe',
    ring: '#0369a1',
    text: '#0c4a6e',
  },
  BB: {
    outer: '#d97706',
    inner: '#fef3c7',
    ring: '#b45309',
    text: '#78350f',
  },
};

export function TableRoleChip({ role }: { role: TableRoleType }) {
  const palette = ROLE_PUCK_STYLES[role];
  const label = role;
  return (
    <span
      className="inline-flex h-[17px] w-[17px] shrink-0 items-center justify-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]"
      title={
        role === 'D' ? t('table.roleD') : role === 'SB' ? t('table.roleSB') : t('table.roleBB')
      }
    >
      <svg width="17" height="17" viewBox="0 0 18 18" fill="none" aria-label={role}>
        <circle cx="9" cy="9" r="8.5" fill={palette.outer} stroke="rgba(255,255,255,0.45)" strokeWidth="0.7" />
        <circle cx="9" cy="9" r="6.4" fill={palette.inner} stroke={palette.ring} strokeWidth="0.7" strokeDasharray="1.8 1.2" />
        <text
          x="9"
          y={role === 'D' ? '11.4' : '11.1'}
          textAnchor="middle"
          fill={palette.text}
          fontSize={role === 'D' ? '7.5' : '6.1'}
          fontWeight="900"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
        >
          {label}
        </text>
      </svg>
    </span>
  );
}
