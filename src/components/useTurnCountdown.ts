import { useEffect, useState } from 'react';
import { P2P_TURN_TIMEOUT_MS } from '../store/useTableStore';

export interface TurnCountdownState {
  remainingSec: number;
  progressPct: number;
  barColorClass: string;
  textColorClass: string;
}

export function useTurnCountdown(turnDeadlineAt: number | null): TurnCountdownState | null {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (turnDeadlineAt === null) return;
    setNow(Date.now());
    const id = setInterval(() => {
      setNow(Date.now());
    }, 100);
    return () => clearInterval(id);
  }, [turnDeadlineAt]);

  if (turnDeadlineAt === null) return null;

  const remainingMs = Math.max(0, turnDeadlineAt - now);
  const remainingSec = Math.ceil(remainingMs / 1000);
  const progressPct = Math.max(0, Math.min(100, (remainingMs / P2P_TURN_TIMEOUT_MS) * 100));

  const barColorClass =
    remainingSec <= 5
      ? 'bg-rose-500'
      : remainingSec <= 12
        ? 'bg-amber-400'
        : 'bg-emerald-400';

  const textColorClass =
    remainingSec <= 5
      ? 'text-rose-300'
      : remainingSec <= 12
        ? 'text-amber-300'
        : 'text-emerald-300';

  return {
    remainingSec,
    progressPct,
    barColorClass,
    textColorClass,
  };
}
