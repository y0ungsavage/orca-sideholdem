import { useId } from 'react';

export type SquidTokenSize = 'xs' | 'sm' | 'md';

interface SquidTokenProps {
  size?: SquidTokenSize;
  count?: number;
  title?: string;
  animate?: boolean;
  className?: string;
}

const SIZE_DIMENSIONS: Record<SquidTokenSize, { width: number; height: number }> = {
  xs: { width: 13, height: 15 },
  sm: { width: 18, height: 20 },
  md: { width: 22, height: 24 },
};

/**
 * Tactile physical 3D ceramic/silicone "Stand-Up Squid" poker table token.
 * Pure inline SVG with coral-rose 3D shading, specular highlight, pointed mantle fin,
 * expressive eyes, curled tentacles, and felt drop shadow.
 */
export function SquidToken({
  size = 'sm',
  count,
  title,
  animate = true,
  className = '',
}: SquidTokenProps) {
  const uid = useId().replace(/:/g, '');
  const dims = SIZE_DIMENSIONS[size];
  const bodyGradId = `${uid}-body`;
  const finGradId = `${uid}-fin`;
  const tentacleGradId = `${uid}-tentacle`;
  const rimGradId = `${uid}-rim`;

  return (
    <span
      key={animate && count !== undefined ? count : undefined}
      title={title}
      className={`inline-flex shrink-0 items-center ${animate ? 'animate-squid-pop' : ''} ${className}`}
    >
      <svg
        width={dims.width}
        height={dims.height}
        viewBox="0 0 28 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0 overflow-visible"
      >
        <defs>
          <radialGradient id={bodyGradId} cx="36%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#fecdd3" />
            <stop offset="28%" stopColor="#fb7185" />
            <stop offset="68%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#9f1239" />
          </radialGradient>

          <linearGradient id={finGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fda4af" />
            <stop offset="55%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#9f1239" />
          </linearGradient>

          <linearGradient id={tentacleGradId} x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="#f43f5e" />
            <stop offset="65%" stopColor="#e11d48" />
            <stop offset="100%" stopColor="#9f1239" />
          </linearGradient>

          <linearGradient id={rimGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffe4e6" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#881337" stopOpacity="0.7" />
          </linearGradient>
        </defs>

        {/* Soft oval felt drop shadow */}
        <ellipse cx="14" cy="29.4" rx="9.2" ry="2.2" fill="rgba(0,0,0,0.55)" />

        {/* 5 curved tactile tentacles curled at the base */}
        <g stroke="#881337" strokeWidth="0.55" strokeLinecap="round" strokeLinejoin="round">
          {/* Outer left tentacle */}
          <path
            d="M 8.6 19.5 C 6.2 21.8, 4.4 24.4, 5.6 26.8 C 6.4 28.2, 8.2 27.6, 8.3 25.8 C 8.4 24.2, 9.2 22.4, 10.2 20.8 Z"
            fill={`url(#${tentacleGradId})`}
          />
          {/* Inner left tentacle */}
          <path
            d="M 10.6 20.5 C 9.4 23.0, 8.6 25.8, 9.8 27.6 C 10.7 28.8, 12.2 28.0, 12.1 26.1 C 12.0 24.3, 12.2 22.4, 12.6 21.0 Z"
            fill={`url(#${tentacleGradId})`}
          />
          {/* Center tentacle */}
          <path
            d="M 12.9 21.0 C 12.8 23.6, 13.0 26.5, 14.0 28.2 C 14.8 29.2, 16.0 28.4, 15.8 26.5 C 15.6 24.5, 15.2 22.6, 15.1 21.0 Z"
            fill={`url(#${tentacleGradId})`}
          />
          {/* Inner right tentacle */}
          <path
            d="M 15.4 21.0 C 15.8 22.4, 16.0 24.3, 15.9 26.1 C 15.8 28.0, 17.3 28.8, 18.2 27.6 C 19.4 25.8, 18.6 23.0, 17.4 20.5 Z"
            fill={`url(#${tentacleGradId})`}
          />
          {/* Outer right tentacle */}
          <path
            d="M 17.8 20.8 C 18.8 22.4, 19.6 24.2, 19.7 25.8 C 19.8 27.6, 21.6 28.2, 22.4 26.8 C 23.6 24.4, 21.8 21.8, 19.4 19.5 Z"
            fill={`url(#${tentacleGradId})`}
          />
        </g>

        {/* Underside rim collar shadow */}
        <ellipse cx="14" cy="20.4" rx="6.6" ry="2.2" fill="#9f1239" />

        {/* Classic pointed squid mantle fins */}
        <path
          d="M 14 1.6 L 23.2 10.6 C 21.2 12.0, 18.8 12.2, 14 11.4 C 9.2 12.2, 6.8 12.0, 4.8 10.6 Z"
          fill={`url(#${finGradId})`}
          stroke="#881337"
          strokeWidth="0.6"
          strokeLinejoin="round"
        />

        {/* 3D Molded Bulbous Mantle / Head */}
        <path
          d="M 14 3.2 C 18.8 3.2, 21.4 8.6, 21.2 15.4 C 21.0 19.4, 18.2 21.4, 14 21.4 C 9.8 21.4, 7.0 19.4, 6.8 15.4 C 6.6 8.6, 9.2 3.2, 14 3.2 Z"
          fill={`url(#${bodyGradId})`}
          stroke={`url(#${rimGradId})`}
          strokeWidth="0.7"
        />

        {/* Glossy specular top highlight */}
        <ellipse
          cx="11.4"
          cy="8.4"
          rx="2.3"
          ry="4.2"
          transform="rotate(-18 11.4 8.4)"
          fill="#fecdd3"
          fillOpacity="0.68"
        />
        <circle cx="10.2" cy="5.6" r="1.05" fill="#fff1f2" fillOpacity="0.88" />

        {/* Cute crisp expressive eyes */}
        <g>
          {/* Left eye */}
          <circle cx="11.1" cy="15.4" r="2.05" fill="#0f172a" />
          <circle cx="10.5" cy="14.7" r="0.75" fill="#ffffff" />
          <circle cx="11.8" cy="16.1" r="0.35" fill="#ffe4e6" fillOpacity="0.8" />

          {/* Right eye */}
          <circle cx="16.9" cy="15.4" r="2.05" fill="#0f172a" />
          <circle cx="16.3" cy="14.7" r="0.75" fill="#ffffff" />
          <circle cx="17.6" cy="16.1" r="0.35" fill="#ffe4e6" fillOpacity="0.8" />
        </g>

        {/* Subtle warm cheek blush */}
        <ellipse cx="9.1" cy="17.6" rx="1.2" ry="0.6" fill="#fda4af" fillOpacity="0.45" />
        <ellipse cx="18.9" cy="17.6" rx="1.2" ry="0.6" fill="#fda4af" fillOpacity="0.45" />
      </svg>

      {count !== undefined && count > 1 && (
        <span className="-ml-1 rounded-full border border-rose-300/60 bg-slate-950/90 px-1 py-[0.5px] font-mono text-[8px] font-extrabold leading-tight text-rose-200 shadow-sm">
          ×{count}
        </span>
      )}
    </span>
  );
}
