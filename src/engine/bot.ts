import { estimatePostflopStrength, estimatePreflopStrength } from './evaluator';
import { getLegalActions } from './game';
import type { BotStyle, GameState, PlayerActionInput, Rng } from './types';

function clampBetAmount(amount: number, min: number, max: number, step: number): number {
  const rounded = Math.round(amount / Math.max(1, step)) * Math.max(1, step);
  return Math.max(min, Math.min(max, rounded));
}

/**
 * Returns a realistic bot thinking delay in milliseconds within [600, 1400].
 */
export function getBotThinkingDelayMs(style: BotStyle = 'balanced', rng: Rng = Math.random): number {
  const ranges: Record<BotStyle, [number, number]> = {
    'tight-aggressive': [600, 1100],
    balanced: [750, 1300],
    'loose-passive': [800, 1400],
  };
  const [minMs, maxMs] = ranges[style];
  const raw = minMs + rng() * (maxMs - minMs);
  return Math.max(600, Math.min(1400, Math.round(raw)));
}

/**
 * Chooses a legal action for a bot player using hand strength, pot odds, and play style.
 */
export function chooseBotAction(
  state: GameState,
  botPlayerId: string,
  rng: Rng = Math.random
): PlayerActionInput {
  const legal = getLegalActions(state, botPlayerId);
  if (legal.allowedActions.length === 0) {
    throw new Error(`No legal actions available for bot ${botPlayerId}`);
  }

  const player = state.players.find((p) => p.id === botPlayerId);
  if (!player || !player.holeCards) {
    // Fallback to safest legal passive action
    if (legal.canCheck) return { type: 'check' };
    if (legal.canFold) return { type: 'fold' };
    return { type: legal.allowedActions[0] };
  }

  const style: BotStyle = player.botStyle ?? 'balanced';
  const baseStrength =
    state.communityCards.length < 3
      ? estimatePreflopStrength(player.holeCards)
      : estimatePostflopStrength(player.holeCards, state.communityCards);

  const totalPot = Math.max(
    state.config.bigBlind,
    state.pots.reduce((sum, pot) => sum + pot.amount, 0)
  );
  const toCall = legal.canCall ? legal.callAmount : 0;
  const potOdds = toCall > 0 ? toCall / (totalPot + toCall) : 0;

  // Style parameters: playThreshold (fold/continue), aggroThreshold (bet/raise), bluffRate
  const styleCfg: Record<
    BotStyle,
    { foldSlack: number; aggroThreshold: number; raiseScale: number; bluffRate: number }
  > = {
    'tight-aggressive': { foldSlack: -0.06, aggroThreshold: 0.56, raiseScale: 0.72, bluffRate: 0.08 },
    'loose-passive': { foldSlack: 0.14, aggroThreshold: 0.78, raiseScale: 0.45, bluffRate: 0.03 },
    balanced: { foldSlack: 0.04, aggroThreshold: 0.63, raiseScale: 0.6, bluffRate: 0.12 },
  };
  const cfg = styleCfg[style];
  const jitter = (rng() - 0.5) * 0.08;
  const effectiveStrength = Math.max(0, Math.min(1, baseStrength + jitter));

  // Facing no bet (can check or bet)
  if (legal.canCheck) {
    const wantsBet =
      effectiveStrength >= cfg.aggroThreshold ||
      (rng() < cfg.bluffRate && legal.canBet);

    if (wantsBet && legal.canBet) {
      const targetPotFraction =
        effectiveStrength >= 0.8 ? 0.75 * cfg.raiseScale + 0.25 : 0.45 * cfg.raiseScale + 0.15;
      const desired = Math.max(legal.minBet, totalPot * targetPotFraction);
      const amount = clampBetAmount(
        desired,
        legal.minBet,
        legal.maxBet,
        state.config.smallBlind
      );
      if (amount === legal.maxBet && player.stack <= state.config.bigBlind * 2) {
        return { type: 'all_in' };
      }
      return { type: 'bet', amount };
    }

    return { type: 'check' };
  }

  // Facing a bet (cannot check)
  const continueThreshold = Math.max(0.18, potOdds + 0.16 - cfg.foldSlack);

  if (effectiveStrength < continueThreshold && legal.canFold) {
    return { type: 'fold' };
  }

  // Strong hand or semi-bluff raise
  const wantsRaise =
    legal.canRaise &&
    (effectiveStrength >= cfg.aggroThreshold + 0.06 ||
      (effectiveStrength >= continueThreshold + 0.12 && rng() < cfg.bluffRate));

  if (wantsRaise) {
    const desired =
      state.currentHighestBet +
      Math.max(state.minRaiseIncrement, totalPot * (0.4 + 0.5 * cfg.raiseScale));
    const amount = clampBetAmount(
      desired,
      legal.minRaiseTo,
      legal.maxRaiseTo,
      state.config.smallBlind
    );
    if (amount >= legal.maxRaiseTo && effectiveStrength < 0.85 && legal.canCall) {
      return { type: 'call' };
    }
    return { type: 'raise', amount };
  }

  if (legal.canCall) {
    return { type: 'call' };
  }
  if (legal.canAllIn && effectiveStrength >= continueThreshold) {
    return { type: 'all_in' };
  }
  return { type: 'fold' };
}
