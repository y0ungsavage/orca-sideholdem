import type { GamePhase } from '../engine/types';
import { getLocale, t, type Locale } from '../i18n';

export const PHASE_LABELS: Record<GamePhase, string> = {
  waiting: '等待',
  preflop: '翻前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  showdown: '摊牌',
};

const PHASE_LABEL_KEYS: Record<GamePhase, Parameters<typeof t>[0]> = {
  waiting: 'phase.waiting',
  preflop: 'phase.preflop',
  flop: 'phase.flop',
  turn: 'phase.turn',
  river: 'phase.river',
  showdown: 'phase.showdown',
};

export function getPhaseLabel(phase: GamePhase, locale: Locale = getLocale()): string {
  const key = PHASE_LABEL_KEYS[phase];
  return key ? t(key, undefined, locale) : phase;
}
