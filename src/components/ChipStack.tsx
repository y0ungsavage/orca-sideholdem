import type { CSSProperties } from 'react';

interface ChipTier {
  main: string;
  edge: string;
  inner: string;
}

const CHIP_TIERS: { min: number; tier: ChipTier }[] = [
  {
    min: 2000,
    tier: {
      main: 'bg-amber-400 border-purple-700',
      edge: 'border-purple-200/80',
      inner: 'bg-purple-900/40',
    },
  },
  {
    min: 500,
    tier: {
      main: 'bg-blue-600 border-blue-200',
      edge: 'border-white/75',
      inner: 'bg-blue-900/50',
    },
  },
  {
    min: 100,
    tier: {
      main: 'bg-emerald-600 border-emerald-200',
      edge: 'border-white/75',
      inner: 'bg-emerald-950/50',
    },
  },
  {
    min: 25,
    tier: {
      main: 'bg-rose-600 border-rose-200',
      edge: 'border-white/75',
      inner: 'bg-rose-950/50',
    },
  },
  {
    min: 0,
    tier: {
      main: 'bg-slate-200 border-slate-600',
      edge: 'border-slate-700/70',
      inner: 'bg-slate-400/40',
    },
  },
];

function getChipTier(amount: number): ChipTier {
  for (const entry of CHIP_TIERS) {
    if (amount >= entry.min) return entry.tier;
  }
  return CHIP_TIERS[CHIP_TIERS.length - 1].tier;
}

function getChipStackLayers(amount: number, maxCount: number): ChipTier[] {
  if (amount <= 0) return [];
  const count =
    amount >= 2000
      ? Math.min(maxCount, 5)
      : amount >= 500
        ? Math.min(maxCount, 4)
        : amount >= 100
          ? Math.min(maxCount, 3)
          : amount >= 25
            ? Math.min(maxCount, 2)
            : 1;

  const primary = getChipTier(amount);
  const secondary = amount >= 100 ? getChipTier(Math.floor(amount / 4)) : primary;

  const layers: ChipTier[] = [];
  for (let i = 0; i < count; i++) {
    layers.push(i % 2 === 0 ? primary : secondary);
  }
  return layers;
}

interface ChipDiscProps {
  tier: ChipTier;
  size: 'sm' | 'md';
  style?: CSSProperties;
}

function ChipDisc({ tier, size, style }: ChipDiscProps) {
  const dim = size === 'md' ? 'h-3.5 w-5' : 'h-2.5 w-4';
  return (
    <div
      style={style}
      className={`${dim} ${tier.main} relative rounded-full border-[1.5px] shadow-[0_1.5px_2px_rgba(0,0,0,0.65)]`}
    >
      <div
        className={`absolute inset-[2px] rounded-full border border-dashed ${tier.edge} ${tier.inner}`}
      />
    </div>
  );
}

export interface ChipStackProps {
  amount: number;
  variant: 'pot' | 'bet';
  label?: string;
}

export function ChipStack({ amount, variant, label }: ChipStackProps) {
  if (amount <= 0 && variant === 'bet') return null;

  const formatted = amount.toLocaleString('en-US');

  if (variant === 'pot') {
    const layers = amount > 0 ? getChipStackLayers(amount, 5) : [CHIP_TIERS[4].tier];
    return (
      <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-slate-950/75 px-2.5 py-0.5 shadow-md backdrop-blur-sm">
        <div
          className="relative flex h-4 w-5 shrink-0 items-end justify-center"
          aria-hidden="true"
        >
          {layers.map((tier, idx) => (
            <ChipDisc
              key={idx}
              tier={tier}
              size="md"
              style={{
                position: 'absolute',
                bottom: `${idx * 2.5}px`,
                zIndex: idx + 1,
              }}
            />
          ))}
        </div>
        <span className="font-mono text-[11px] font-bold tabular-nums text-amber-200">
          {label ?? `底池 ${formatted} 分`}
        </span>
      </div>
    );
  }

  const layers = getChipStackLayers(amount, 3);
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-slate-950/80 px-1.5 py-0.5 shadow-sm">
      <div
        className="relative flex h-3 w-4 shrink-0 items-end justify-center"
        aria-hidden="true"
      >
        {layers.map((tier, idx) => (
          <ChipDisc
            key={idx}
            tier={tier}
            size="sm"
            style={{
              position: 'absolute',
              bottom: `${idx * 2}px`,
              zIndex: idx + 1,
            }}
          />
        ))}
      </div>
      <span className="font-mono text-[10px] font-bold tabular-nums text-amber-300">
        {formatted}
      </span>
    </div>
  );
}

export type TableRoleType = 'D' | 'SB' | 'BB';

const ROLE_STYLES: Record<TableRoleType, string> = {
  D: 'border-amber-200 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 text-slate-950 shadow-[0_1px_3px_rgba(0,0,0,0.7)]',
  SB: 'border-sky-200/80 bg-gradient-to-b from-sky-400 to-sky-600 text-white shadow-[0_1px_3px_rgba(0,0,0,0.65)]',
  BB: 'border-indigo-200/80 bg-gradient-to-b from-indigo-400 to-indigo-700 text-white shadow-[0_1px_3px_rgba(0,0,0,0.65)]',
};

export function TableRoleChip({ role }: { role: TableRoleType }) {
  return (
    <span
      className={`inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full border px-1 text-[9px] font-extrabold leading-none tracking-tight ${ROLE_STYLES[role]}`}
    >
      {role}
    </span>
  );
}
