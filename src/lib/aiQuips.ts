import { evaluateBestHand } from '../engine/evaluator';
import type { BotStyle, GameState, PlayerActionInput } from '../engine/types';
import { getLocale, type Locale } from '../i18n';

export const MAX_QUIPS_PER_HAND = 2;
export const QUIP_AUTO_DISMISS_MS = 1600;

export type AiQuipReason = 'anti_exploit' | 'trap_value' | 'big_pot_win' | 'forced_fold';

export interface AiTableQuip {
  id: string;
  playerId: string;
  reason: AiQuipReason;
  text: string;
  handNumber: number;
  timestamp: number;
}

interface QuipLine {
  en: string;
  zh: string;
}

const ANTI_EXPLOIT_LINES: readonly QuipLine[] = [
  { en: 'Again? Call.', zh: '又来？接了。' },
  { en: 'Nice try.', zh: '想偷盲？' },
  { en: 'Read you.', zh: '看穿你了。' },
];

const TRAP_VALUE_LINES: readonly QuipLine[] = [
  { en: 'Gotcha.', zh: '上钩了。' },
  { en: 'Too strong.', zh: '牌太大了。' },
  { en: 'Pay up.', zh: '给钱吧。' },
];

const FORCED_FOLD_LINES: readonly QuipLine[] = [
  { en: 'Yours.', zh: '让给你。' },
  { en: 'Respect.', zh: '算你狠。' },
  { en: 'Next one.', zh: '下把再战。' },
];

const PERSONA_WIN_LINES: Record<BotStyle, readonly QuipLine[]> = {
  'tight-aggressive': [
    { en: 'Clean.', zh: '稳稳拿下。' },
    { en: 'By the book.', zh: '教科书。' },
  ],
  'loose-aggressive': [
    { en: 'Too easy.', zh: '轻松拿捏。' },
    { en: 'Ship it.', zh: '全收了。' },
  ],
  'calling-station': [
    { en: 'Lucky me!', zh: '运气不错！' },
    { en: 'Knew it!', zh: '我就知道！' },
  ],
  nit: [
    { en: 'Had it.', zh: '确实有牌。' },
    { en: 'Solid.', zh: '稳健。' },
  ],
  balanced: [
    { en: 'Nice hand.', zh: '好局。' },
    { en: 'Good pot.', zh: '好池。' },
  ],
  aggressive: [
    { en: 'Pressure wins.', zh: '压制奏效。' },
    { en: 'All mine.', zh: '全归我了。' },
  ],
  'loose-passive': [
    { en: 'Sweet!', zh: '舒服！' },
    { en: 'Nice one.', zh: '不错哦。' },
  ],
};

const STRONG_HAND_CATEGORIES = new Set([
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
  'Royal Flush',
]);

function pickLine(lines: readonly QuipLine[], locale: Locale, rng: () => number): string {
  const idx = Math.min(lines.length - 1, Math.floor(rng() * lines.length));
  const picked = lines[Math.max(0, idx)];
  return locale === 'zh-CN' ? picked.zh : picked.en;
}

function isAggressorShoveSpamming(state: GameState, aggressorId: string | null): boolean {
  if (!aggressorId) return false;
  const history = state.playerHistory?.[aggressorId];
  if (!history || history.length < 2) return false;
  const shoves = history.filter((h) => h.preflopShove || h.postflopShove).length;
  const overbets = history.filter((h) => h.overbet).length;
  return shoves >= 2 || shoves / history.length >= 0.25 || overbets >= 3;
}

export interface EvaluateActionQuipParams {
  stateBefore: GameState;
  botId: string;
  action: PlayerActionInput;
  quipsThisHand: number;
  enabled: boolean;
  locale?: Locale;
  rng?: () => number;
}

/**
 * Evaluates whether an acting AI bot should emit a restrained micro-bubble.
 * Strictly capped at MAX_QUIPS_PER_HAND per hand and triggers only on meaningful moments.
 */
export function evaluateActionQuip({
  stateBefore,
  botId,
  action,
  quipsThisHand,
  enabled,
  locale = getLocale(),
  rng = Math.random,
}: EvaluateActionQuipParams): AiTableQuip | null {
  if (!enabled || quipsThisHand >= MAX_QUIPS_PER_HAND) return null;

  const bot = stateBefore.players.find((p) => p.id === botId);
  if (!bot || !bot.isBot) return null;

  const totalPot = stateBefore.pots.reduce((sum, p) => sum + p.amount, 0);
  const toCall = Math.max(0, stateBefore.currentHighestBet - bot.currentBet);
  const aggressorId = stateBefore.lastAggressorId;
  const aggressor = aggressorId
    ? stateBefore.players.find((p) => p.id === aggressorId) ?? null
    : null;

  // 1. Anti-Exploit / Shove-Spam Catch
  if (
    aggressor &&
    !aggressor.isBot &&
    (action.type === 'call' || action.type === 'raise' || action.type === 'all_in') &&
    toCall >= stateBefore.config.bigBlind * 4 &&
    isAggressorShoveSpamming(stateBefore, aggressor.id)
  ) {
    if (rng() < 0.72) {
      return {
        id: `quip-${stateBefore.handNumber}-${botId}-${Date.now()}`,
        playerId: botId,
        reason: 'anti_exploit',
        text: pickLine(ANTI_EXPLOIT_LINES, locale, rng),
        handNumber: stateBefore.handNumber,
        timestamp: Date.now(),
      };
    }
  }

  // 2. Trap / Strong Value (postflop two-pair+ firing value or check-raising)
  if (
    stateBefore.phase !== 'preflop' &&
    stateBefore.phase !== 'waiting' &&
    stateBefore.phase !== 'showdown' &&
    (action.type === 'bet' || action.type === 'raise' || action.type === 'all_in') &&
    bot.holeCards &&
    stateBefore.communityCards.length >= 3
  ) {
    try {
      const evaluated = evaluateBestHand(
        bot.holeCards,
        stateBefore.communityCards,
        stateBefore.config.variant
      );
      if (STRONG_HAND_CATEGORIES.has(evaluated.handName)) {
        const wasCheckRaise =
          action.type === 'raise' &&
          (stateBefore.handActions ?? []).some(
            (rec) =>
              rec.playerId === botId && rec.street === stateBefore.phase && rec.type === 'check'
          );
        const chance = wasCheckRaise ? 0.8 : 0.32;
        if (rng() < chance) {
          return {
            id: `quip-${stateBefore.handNumber}-${botId}-${Date.now()}`,
            playerId: botId,
            reason: 'trap_value',
            text: pickLine(TRAP_VALUE_LINES, locale, rng),
            handNumber: stateBefore.handNumber,
            timestamp: Date.now(),
          };
        }
      }
    } catch {
      // Ignore evaluation issues
    }
  }

  // 4. Forced Fold to Huge Bet (occasional short reaction)
  if (
    action.type === 'fold' &&
    totalPot > 0 &&
    toCall >= Math.max(stateBefore.config.bigBlind * 8, Math.floor(totalPot * 0.9))
  ) {
    if (rng() < 0.35) {
      return {
        id: `quip-${stateBefore.handNumber}-${botId}-${Date.now()}`,
        playerId: botId,
        reason: 'forced_fold',
        text: pickLine(FORCED_FOLD_LINES, locale, rng),
        handNumber: stateBefore.handNumber,
        timestamp: Date.now(),
      };
    }
  }

  return null;
}

export interface EvaluateShowdownQuipParams {
  stateAfter: GameState;
  quipsThisHand: number;
  enabled: boolean;
  locale?: Locale;
  rng?: () => number;
}

/**
 * Evaluates a restrained persona-flavored quip when a bot wins a big pot at showdown.
 */
export function evaluateShowdownQuip({
  stateAfter,
  quipsThisHand,
  enabled,
  locale = getLocale(),
  rng = Math.random,
}: EvaluateShowdownQuipParams): AiTableQuip | null {
  if (!enabled || quipsThisHand >= MAX_QUIPS_PER_HAND) return null;
  if (stateAfter.phase !== 'showdown' || !stateAfter.showdownResult) return null;

  const bigPotThreshold = stateAfter.config.bigBlind * 10;
  const payouts = Object.entries(stateAfter.showdownResult.totalPayouts)
    .filter(([, amt]) => amt >= bigPotThreshold)
    .sort((a, b) => b[1] - a[1]);

  if (payouts.length === 0) return null;

  const [winnerId] = payouts[0];
  const winner = stateAfter.players.find((p) => p.id === winnerId);
  if (!winner || !winner.isBot) return null;

  if (rng() >= 0.45) return null;

  const style: BotStyle = winner.botStyle ?? 'balanced';
  const lines = PERSONA_WIN_LINES[style] ?? PERSONA_WIN_LINES.balanced;

  return {
    id: `quip-win-${stateAfter.handNumber}-${winnerId}-${Date.now()}`,
    playerId: winnerId,
    reason: 'big_pot_win',
    text: pickLine(lines, locale, rng),
    handNumber: stateAfter.handNumber,
    timestamp: Date.now(),
  };
}
