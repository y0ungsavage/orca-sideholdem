import type { GamePhase } from '../engine/types';

export const PHASE_LABELS: Record<GamePhase, string> = {
  waiting: '等待',
  preflop: '翻前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  showdown: '摊牌',
};
