interface PixelChipTier {
  body: string;
  side: string;
  notch: string;
  highlight: string;
  inlay: string;
  inlayCore: string;
}

const PIXEL_CHIP_TIERS: readonly { min: number; tier: PixelChipTier }[] = [
  {
    // 5,000+: Apple Obsidian (#1e293b) + Amber Gold (#fbbf24)
    min: 5000,
    tier: {
      body: '#1e293b',
      side: '#0f172a',
      notch: '#fbbf24',
      highlight: '#475569',
      inlay: '#fef3c7',
      inlayCore: '#f59e0b',
    },
  },
  {
    // 1,000–4,999: Apple Emerald (#10b981) + Gold (#fde047)
    min: 1000,
    tier: {
      body: '#10b981',
      side: '#047857',
      notch: '#fde047',
      highlight: '#6ee7b7',
      inlay: '#ecfdf5',
      inlayCore: '#fde047',
    },
  },
  {
    // 250–999: Apple Cobalt Blue (#3b82f6) + Ice (#e0f2fe)
    min: 250,
    tier: {
      body: '#3b82f6',
      side: '#1d4ed8',
      notch: '#e0f2fe',
      highlight: '#93c5fd',
      inlay: '#eff6ff',
      inlayCore: '#60a5fa',
    },
  },
  {
    // 50–249: Apple Coral Red (#f43f5e) + Warm Cream (#fef3c7)
    min: 50,
    tier: {
      body: '#f43f5e',
      side: '#be123c',
      notch: '#fef3c7',
      highlight: '#fda4af',
      inlay: '#fff1f2',
      inlayCore: '#fbbf24',
    },
  },
  {
    // 10–49: Ivory White (#f8fafc) + Apple Sky (#38bdf8)
    min: 0,
    tier: {
      body: '#f8fafc',
      side: '#94a3b8',
      notch: '#38bdf8',
      highlight: '#ffffff',
      inlay: '#e0f2fe',
      inlayCore: '#0284c7',
    },
  },
];

function getPixelChipTier(amount: number): PixelChipTier {
  for (const entry of PIXEL_CHIP_TIERS) {
    if (amount >= entry.min) {
      return entry.tier;
    }
  }
  return PIXEL_CHIP_TIERS[PIXEL_CHIP_TIERS.length - 1].tier;
}

interface PixelChipStackSvgProps {
  tiers: PixelChipTier[];
  size: 'pot' | 'bet';
}

/**
 * Renders an 8-bit micro-pixel stacked poker chip column as crisp inline SVG.
 * Uses integer pixel coordinates with shapeRendering="crispEdges".
 */
function PixelChipStackSvg({ tiers, size }: PixelChipStackSvgProps) {
  const chipCount = Math.max(1, tiers.length);

  if (size === 'bet') {
    const w = 12;
    const stepY = 2;
    const topFaceH = 5;
    const sideH = 2;
    const h = (chipCount - 1) * stepY + topFaceH + sideH + 1;
    const bottomSideY = (chipCount - 1) * stepY + topFaceH;

    return (
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="block shrink-0"
      >
        {/* Crisp pixel shadow under bottom disc */}
        <rect x={2} y={bottomSideY + sideH} width={8} height={1} fill="rgba(0,0,0,0.5)" />

        {tiers.map((tier, idx) => {
          const isTop = idx === chipCount - 1;
          const baseY = (chipCount - 1 - idx) * stepY;
          const sideY = baseY + topFaceH - 1;

          return (
            <g key={idx}>
              {/* 2px stepped side lip */}
              <rect x={1} y={sideY} width={10} height={2} fill={tier.side} />
              <rect x={3} y={sideY + 2} width={6} height={1} fill={tier.side} />
              <rect x={2} y={sideY + 1} width={2} height={1} fill={tier.notch} />
              <rect x={8} y={sideY + 1} width={2} height={1} fill={tier.notch} />

              {/* 12x5 stepped octagonal top face */}
              <rect x={3} y={baseY} width={6} height={5} fill={tier.body} />
              <rect x={1} y={baseY + 1} width={10} height={3} fill={tier.body} />
              {/* Inner highlight facet */}
              <rect x={3} y={baseY} width={6} height={1} fill={tier.highlight} />
              {/* Pixel notches */}
              <rect x={1} y={baseY + 2} width={2} height={1} fill={tier.notch} />
              <rect x={9} y={baseY + 2} width={2} height={1} fill={tier.notch} />
              <rect x={5} y={baseY} width={2} height={1} fill={tier.notch} />

              {isTop && (
                <rect x={4} y={baseY + 2} width={4} height={1} fill={tier.inlay} />
              )}
            </g>
          );
        })}
      </svg>
    );
  }

  // Pot size: 16px wide discs, 7px octagonal top face + 3px shaded pixel lip
  const w = 16;
  const stepY = 3;
  const topFaceH = 7;
  const sideH = 3;
  const h = (chipCount - 1) * stepY + topFaceH + sideH + 1;
  const bottomBaseY = (chipCount - 1) * stepY;

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block shrink-0"
    >
      {/* Crisp felt pixel shadow */}
      <rect x={2} y={bottomBaseY + topFaceH + sideH - 1} width={12} height={1} fill="rgba(0,0,0,0.5)" />
      <rect x={4} y={bottomBaseY + topFaceH + sideH} width={8} height={1} fill="rgba(0,0,0,0.4)" />

      {tiers.map((tier, idx) => {
        const isTop = idx === chipCount - 1;
        const baseY = (chipCount - 1 - idx) * stepY;
        const sideY = baseY + topFaceH - 1;

        return (
          <g key={idx}>
            {/* 3px stepped cylindrical pixel lip */}
            <rect x={1} y={sideY} width={14} height={2} fill={tier.side} />
            <rect x={2} y={sideY + 2} width={12} height={1} fill={tier.side} />
            <rect x={4} y={sideY + 2} width={8} height={1} fill="rgba(0,0,0,0.28)" />
            {/* Side stripe pixel notches */}
            <rect x={3} y={sideY + 1} width={2} height={2} fill={tier.notch} />
            <rect x={7} y={sideY + 1} width={2} height={2} fill={tier.notch} />
            <rect x={11} y={sideY + 1} width={2} height={2} fill={tier.notch} />

            {/* 16x7 stepped octagonal top face */}
            <rect x={4} y={baseY} width={8} height={7} fill={tier.body} />
            <rect x={2} y={baseY + 1} width={12} height={5} fill={tier.body} />
            <rect x={1} y={baseY + 2} width={14} height={3} fill={tier.body} />

            {/* Inner pixel highlight facet */}
            <rect x={4} y={baseY} width={8} height={1} fill={tier.highlight} />
            <rect x={2} y={baseY + 1} width={2} height={1} fill={tier.highlight} />
            <rect x={12} y={baseY + 1} width={2} height={1} fill={tier.highlight} />

            {/* Cardinal rim pixel notches */}
            <rect x={1} y={baseY + 3} width={2} height={1} fill={tier.notch} />
            <rect x={13} y={baseY + 3} width={2} height={1} fill={tier.notch} />
            <rect x={7} y={baseY} width={2} height={1} fill={tier.notch} />
            <rect x={7} y={baseY + 6} width={2} height={1} fill={tier.notch} />

            {/* Recessed pixel center inlay on top disc */}
            {isTop && (
              <>
                <rect x={5} y={baseY + 2} width={6} height={3} fill={tier.inlay} />
                <rect x={6} y={baseY + 3} width={4} height={1} fill={tier.inlayCore} />
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function buildStackColumns(amount: number, variant: 'pot' | 'bet'): PixelChipTier[][] {
  if (amount <= 0) {
    return [[getPixelChipTier(10)]];
  }

  const primary = getPixelChipTier(amount);
  const mid = getPixelChipTier(Math.max(10, Math.floor(amount / 4)));
  const low = getPixelChipTier(Math.max(10, Math.floor(amount / 12)));

  if (variant === 'bet') {
    const count = amount >= 1000 ? 3 : amount >= 100 ? 2 : 1;
    const stack: PixelChipTier[] = [];
    for (let i = 0; i < count; i++) {
      stack.push(i % 2 === 0 ? primary : mid);
    }
    return [stack];
  }

  // Pot variant: 1–3 tidy micro-pixel stacks
  if (amount < 100) {
    return [[low, primary]];
  }
  if (amount < 1000) {
    return [
      [low, mid],
      [mid, primary, primary],
    ];
  }
  return [
    [low, mid],
    [mid, primary, mid, primary],
    [low, primary, mid],
  ];
}

export interface ChipStackProps {
  amount: number;
  variant: 'pot' | 'bet';
  label?: string;
}

export function ChipStack({ amount, variant, label }: ChipStackProps) {
  if (amount <= 0 && variant === 'bet') return null;

  const formatted = amount.toLocaleString('en-US');
  const columns = buildStackColumns(amount, variant);

  if (variant === 'pot') {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/75 px-2.5 py-0.5 shadow-md backdrop-blur-md">
        <div className="flex items-end -space-x-1.5" aria-hidden="true">
          {columns.map((col, idx) => (
            <div key={idx} className={idx === 1 ? 'z-10' : 'z-0'}>
              <PixelChipStackSvg tiers={col} size="pot" />
            </div>
          ))}
        </div>
        <span className="font-mono text-[11px] font-bold tabular-nums text-amber-200">
          {label ?? `底池 ${formatted} 分`}
        </span>
      </div>
    );
  }

  return (
    <div className="inline-flex h-[18px] items-center gap-1 rounded-full border border-white/15 bg-slate-950/80 px-1.5 shadow-sm backdrop-blur-sm">
      <div className="flex items-end" aria-hidden="true">
        <PixelChipStackSvg tiers={columns[0]} size="bet" />
      </div>
      <span className="font-mono text-[10px] font-bold leading-none tabular-nums text-amber-300">
        {formatted}
      </span>
    </div>
  );
}

export type TableRoleType = 'D' | 'SB' | 'BB';

const ROLE_BITMAPS: Record<'D' | 'S' | 'B', readonly string[]> = {
  D: [
    '111100',
    '110010',
    '110011',
    '110011',
    '110011',
    '110011',
    '110010',
    '111100',
  ],
  S: [
    '0111',
    '1000',
    '1000',
    '0110',
    '0001',
    '0001',
    '1110',
  ],
  B: [
    '1110',
    '1001',
    '1001',
    '1110',
    '1001',
    '1001',
    '1110',
  ],
};

function renderPixelGlyph(
  rows: readonly string[],
  offsetX: number,
  offsetY: number,
  fill: string
) {
  const rects: JSX.Element[] = [];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '1') {
        rects.push(
          <rect
            key={`${offsetX}-${offsetY}-${x}-${y}`}
            x={offsetX + x}
            y={offsetY + y}
            width={1}
            height={1}
            fill={fill}
          />
        );
      }
    }
  }
  return rects;
}

const ROLE_PIXEL_PALETTE: Record<
  TableRoleType,
  { border: string; body: string; highlight: string; text: string }
> = {
  D: {
    border: '#f59e0b',
    body: '#fefce8',
    highlight: '#fde047',
    text: '#78350f',
  },
  SB: {
    border: '#38bdf8',
    body: '#0284c7',
    highlight: '#7dd3fc',
    text: '#f0f9ff',
  },
  BB: {
    border: '#fde047',
    body: '#d97706',
    highlight: '#fbbf24',
    text: '#fefce8',
  },
};

export function TableRoleChip({ role }: { role: TableRoleType }) {
  const palette = ROLE_PIXEL_PALETTE[role];
  return (
    <span
      className="inline-flex h-[17px] w-[17px] shrink-0 items-center justify-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
      title={role === 'D' ? '庄家 (D)' : role === 'SB' ? '小盲 (SB)' : '大盲 (BB)'}
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 16 16"
        shapeRendering="crispEdges"
        aria-label={role}
      >
        {/* Stepped 16x16 pixel octagon border */}
        <rect x={4} y={0} width={8} height={16} fill={palette.border} />
        <rect x={2} y={1} width={12} height={14} fill={palette.border} />
        <rect x={1} y={2} width={14} height={12} fill={palette.border} />
        <rect x={0} y={4} width={16} height={8} fill={palette.border} />

        {/* Inner pixel body */}
        <rect x={4} y={1} width={8} height={14} fill={palette.body} />
        <rect x={2} y={2} width={12} height={12} fill={palette.body} />
        <rect x={1} y={4} width={14} height={8} fill={palette.body} />

        {/* Subtle top-edge pixel highlight */}
        <rect x={4} y={1} width={8} height={1} fill={palette.highlight} fillOpacity={0.75} />

        {role === 'D' ? (
          renderPixelGlyph(ROLE_BITMAPS.D, 5, 4, palette.text)
        ) : role === 'SB' ? (
          <>
            {renderPixelGlyph(ROLE_BITMAPS.S, 3, 5, palette.text)}
            {renderPixelGlyph(ROLE_BITMAPS.B, 9, 5, palette.text)}
          </>
        ) : (
          <>
            {renderPixelGlyph(ROLE_BITMAPS.B, 3, 5, palette.text)}
            {renderPixelGlyph(ROLE_BITMAPS.B, 9, 5, palette.text)}
          </>
        )}
      </svg>
    </span>
  );
}
