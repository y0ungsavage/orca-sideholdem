import { useEffect, useState } from 'react';
import { P2P_TURN_TIMEOUT_MS } from '../store/useTableStore';

export interface TurnCountdownState {
  remainingSec: number;
  progressPct: number;
  barColorClass: string;
  textColorClass: string;
}

// CHANGED: A guest's conservative RIT deadline is measured on a monotonic clock.
export function useTurnCountdown(
  turnDeadlineAt: number | null,
  readNow = Date.now,
  roundDown = false,
): TurnCountdownState | null {
  const [, setNow] = useState<number>(() => readNow());

  useEffect(() => {
    if (turnDeadlineAt === null) return;
    setNow(readNow());
    const id = setInterval(() => {
      const current = readNow();
      setNow(current);
      if (current >= turnDeadlineAt) {
        clearInterval(id);
      }
    }, 250);
    return () => clearInterval(id);
  }, [turnDeadlineAt, readNow]);

  if (turnDeadlineAt === null) return null;

  const remainingMs = Math.max(0, turnDeadlineAt - readNow());
  const remainingSec = roundDown ? Math.floor(remainingMs / 1000) : Math.ceil(remainingMs / 1000);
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
