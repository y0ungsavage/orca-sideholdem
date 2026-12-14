import { createDeck, getRanksForVariant, rankToValue } from './deck';
import { estimatePreflopStrength, evaluateCardsFast } from './evaluator';
import { getLegalActions } from './game';
import type {
  BotStyle,
  Card,
  GameState,
  GameVariant,
  LegalActions,
  PlayerActionInput,
  PlayerState,
  Rng,
  Suit,
} from './types';

export const LEGENDARY_BOT_PROFILES: ReadonlyArray<{ name: string; style: BotStyle }> = [
  { name: 'Phil Ivey', style: 'balanced' },
  { name: 'Tom Dwan', style: 'loose-passive' },
  { name: 'Daniel Negreanu', style: 'balanced' },
  { name: 'Phil Hellmuth', style: 'tight-aggressive' },
  { name: 'Doyle Brunson', style: 'balanced' },
  { name: 'Patrik Antonius', style: 'tight-aggressive' },
  { name: 'Fedor Holz', style: 'balanced' },
  { name: 'Stu Ungar', style: 'loose-passive' },
];

type SeatPosition = 'early' | 'middle' | 'late' | 'sb' | 'bb';

interface DrawTextureInfo {
  hasFlushDraw: boolean;
  hasNutFlushDraw: boolean;
  hasOesd: boolean;
  hasGutshot: boolean;
  isWetBoard: boolean;
  isDryBoard: boolean;
}

interface PersonaTuning {
  preflopTightness: number;
  threeBetBluffRate: number;
  cbetFreq: number;
  semiBluffFreq: number;
  riverBluffFreq: number;
  slowplayMonsterRate: number;
  callMarginOffset: number;
  sizingScale: number;
}

const PERSONA_CONFIG: Record<BotStyle, PersonaTuning> = {
  'tight-aggressive': {
    preflopTightness: 0.03,
    threeBetBluffRate: 0.12,
    cbetFreq: 0.72,
    semiBluffFreq: 0.42,
    riverBluffFreq: 0.1,
    slowplayMonsterRate: 0.08,
    callMarginOffset: 0.02,
    sizingScale: 1.08,
  },
  // Upgraded from naive loose-passive to tricky-calling / slowplay Shark
  'loose-passive': {
    preflopTightness: -0.03,
    threeBetBluffRate: 0.08,
    cbetFreq: 0.56,
    semiBluffFreq: 0.28,
    riverBluffFreq: 0.07,
    slowplayMonsterRate: 0.34,
    callMarginOffset: -0.02,
    sizingScale: 0.94,
  },
  balanced: {
    preflopTightness: 0,
    threeBetBluffRate: 0.18,
    cbetFreq: 0.68,
    semiBluffFreq: 0.48,
    riverBluffFreq: 0.14,
    slowplayMonsterRate: 0.16,
    callMarginOffset: 0,
    sizingScale: 1,
  },
};

interface SquidAwareness {
  desperateZeroSquid: boolean;
  safeVsDesperate: boolean;
}

function getSquidAwareness(state: GameState, player: PlayerState): SquidAwareness {
  if (!state.config.squidGameEnabled) {
    return { desperateZeroSquid: false, safeVsDesperate: false };
  }
  const alive = state.players.filter((p) => p.stack > 0 && p.status !== 'sitting_out');
  const zeroSquidCount = alive.filter((p) => p.squidCount === 0).length;
  if (zeroSquidCount > 2) {
    return { desperateZeroSquid: false, safeVsDesperate: false };
  }
  if (player.squidCount === 0) {
    return { desperateZeroSquid: true, safeVsDesperate: false };
  }
  return { desperateZeroSquid: false, safeVsDesperate: true };
}

function getEffectiveTuning(base: PersonaTuning, squid: SquidAwareness): PersonaTuning {
  if (squid.desperateZeroSquid) {
    return {
      ...base,
      preflopTightness: base.preflopTightness - 0.06,
      threeBetBluffRate: Math.min(0.45, base.threeBetBluffRate + 0.12),
      cbetFreq: Math.min(0.92, base.cbetFreq + 0.14),
      semiBluffFreq: Math.min(0.85, base.semiBluffFreq + 0.14),
      riverBluffFreq: Math.min(0.32, base.riverBluffFreq + 0.08),
    };
  }
  if (squid.safeVsDesperate) {
    return {
      ...base,
      threeBetBluffRate: base.threeBetBluffRate * 0.45,
      cbetFreq: base.cbetFreq * 0.85,
      semiBluffFreq: base.semiBluffFreq * 0.75,
      riverBluffFreq: base.riverBluffFreq * 0.35,
    };
  }
  return base;
}

function clampAmount(amount: number, min: number, max: number, step: number): number {
  if (min >= max) return min;
  const safeStep = Math.max(1, step);
  const rounded = Math.round(amount / safeStep) * safeStep;
  return Math.max(min, Math.min(max, rounded));
}

function makeBetAction(
  legal: LegalActions,
  desired: number,
  step: number,
  playerStack: number
): PlayerActionInput {
  if (legal.canBet) {
    const amount = clampAmount(desired, legal.minBet, legal.maxBet, step);
    if (amount >= legal.maxBet && legal.canAllIn && playerStack <= amount * 1.15) {
      return { type: 'all_in' };
    }
    return { type: 'bet', amount };
  }
  if (legal.canAllIn) return { type: 'all_in' };
  if (legal.canCheck) return { type: 'check' };
  return { type: legal.allowedActions[0] };
}

function makeRaiseAction(
  legal: LegalActions,
  desired: number,
  step: number,
  playerStack: number,
  currentBet: number
): PlayerActionInput {
  if (legal.canRaise) {
    const amount = clampAmount(desired, legal.minRaiseTo, legal.maxRaiseTo, step);
    const totalCommit = currentBet + playerStack;
    if (
      legal.canAllIn &&
      (amount >= legal.maxRaiseTo || amount - currentBet >= playerStack * 0.72 || totalCommit <= amount)
    ) {
      return { type: 'all_in' };
    }
    return { type: 'raise', amount };
  }
  if (legal.canCall) return { type: 'call' };
  if (legal.canAllIn) return { type: 'all_in' };
  return { type: 'fold' };
}

function ensureLegalAction(action: PlayerActionInput, legal: LegalActions): PlayerActionInput {
  if (legal.allowedActions.includes(action.type)) {
    return action;
  }
  if (legal.canCheck) return { type: 'check' };
  if (legal.canCall) return { type: 'call' };
  if (legal.canAllIn) return { type: 'all_in' };
  if (legal.canFold) return { type: 'fold' };
  return { type: legal.allowedActions[0] };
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

function getSeatPosition(state: GameState, player: PlayerState): SeatPosition {
  if (player.isBigBlind) return 'bb';
  if (player.isSmallBlind) {
    const contenders = state.players.filter((p) => p.status === 'active' || p.status === 'all_in');
    return contenders.length === 2 ? 'late' : 'sb';
  }

  const ordered = state.players
    .filter((p) => p.status === 'active' || p.status === 'all_in')
    .sort((a, b) => {
      const da = (a.seatIndex - state.dealerSeatIndex - 1 + state.config.maxPlayers * 2) % state.config.maxPlayers;
      const db = (b.seatIndex - state.dealerSeatIndex - 1 + state.config.maxPlayers * 2) % state.config.maxPlayers;
      return da - db;
    });

  // In non-HU games: [0]=SB, [1]=BB, [2..n-3]=early/middle, [n-2]=CO, [n-1]=BTN
  const idx = ordered.findIndex((p) => p.id === player.id);
  const n = ordered.length;
  if (idx === -1) return 'middle';
  if (idx >= n - 2) return 'late';
  if (idx <= 2 || (n >= 7 && idx === 3)) return 'early';
  return 'middle';
}

function analyzeDrawsAndTexture(
  holeCards: readonly [Card, Card],
  communityCards: readonly Card[],
  variant: GameVariant
): DrawTextureInfo {
  const allCards = [...holeCards, ...communityCards];
  const suitCounts: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  for (const c of allCards) {
    suitCounts[c.suit]++;
  }

  let hasFlushDraw = false;
  let hasNutFlushDraw = false;
  if (communityCards.length < 5) {
    for (const suit of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      if (suitCounts[suit] === 4 && holeCards.some((h) => h.suit === suit)) {
        hasFlushDraw = true;
        if (holeCards.some((h) => h.suit === suit && h.rank === 'A')) {
          hasNutFlushDraw = true;
        }
      }
    }
  }

  // Exact straight-draw out detection using variant's valid ranks
  let hasOesd = false;
  let hasGutshot = false;
  if (communityCards.length < 5) {
    const usedKeys = new Set(allCards.map((c) => `${c.rank}:${c.suit}`));
    const validRanks = getRanksForVariant(variant);
    let completingRanks = 0;

    const currentVals = new Set(allCards.map((c) => rankToValue(c.rank)));
    const hasStraightAlready = hasStraightInValues(currentVals, variant);

    if (!hasStraightAlready) {
      for (const r of validRanks) {
        // Only count if at least one card of rank r remains unseen
        const hasUnused = (['spades', 'hearts', 'diamonds', 'clubs'] as const).some(
          (s) => !usedKeys.has(`${r}:${s}`)
        );
        if (!hasUnused) continue;
        const testVals = new Set(currentVals);
        testVals.add(rankToValue(r));
        if (hasStraightInValues(testVals, variant)) {
          completingRanks++;
        }
      }
      if (completingRanks >= 2) {
        hasOesd = true;
      } else if (completingRanks === 1) {
        hasGutshot = true;
      }
    }
  }

  // Board texture
  const boardSuits: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  const boardRankSet = new Set<number>();
  for (const c of communityCards) {
    boardSuits[c.suit]++;
    boardRankSet.add(rankToValue(c.rank));
  }
  const maxBoardSuit = Math.max(boardSuits.spades, boardSuits.hearts, boardSuits.diamonds, boardSuits.clubs);
  const boardHasPair = boardRankSet.size < communityCards.length;
  const boardVals = Array.from(boardRankSet).sort((a, b) => a - b);
  let closeBoardCards = 0;
  for (let i = 1; i < boardVals.length; i++) {
    if (boardVals[i] - boardVals[i - 1] <= 2) {
      closeBoardCards++;
    }
  }
  const isWetBoard = maxBoardSuit >= 3 || (maxBoardSuit >= 2 && closeBoardCards >= 1) || closeBoardCards >= 2;
  const isDryBoard = !isWetBoard && (boardHasPair || closeBoardCards === 0);

  return {
    hasFlushDraw,
    hasNutFlushDraw,
    hasOesd,
    hasGutshot,
    isWetBoard,
    isDryBoard,
  };
}

function hasStraightInValues(values: ReadonlySet<number>, variant: GameVariant): boolean {
  const minRunStart = variant === 'short_deck' ? 6 : 2;
  for (let start = minRunStart; start <= 10; start++) {
    if (
      values.has(start) &&
      values.has(start + 1) &&
      values.has(start + 2) &&
      values.has(start + 3) &&
      values.has(start + 4)
    ) {
      return true;
    }
  }
  if (variant === 'short_deck') {
    return (
      values.has(14) &&
      values.has(6) &&
      values.has(7) &&
      values.has(8) &&
      values.has(9)
    );
  }
  return (
    values.has(14) &&
    values.has(2) &&
    values.has(3) &&
    values.has(4) &&
    values.has(5)
  );
}

/**
 * Fast Monte Carlo equity estimator using only public board cards and the bot's own hole cards.
 * Never accesses opponents' hole cards or state.deck.
 */
function estimateMonteCarloEquity(
  holeCards: readonly [Card, Card],
  communityCards: readonly Card[],
  numOpponents: number,
  variant: GameVariant,
  rng: Rng
): number {
  const fullDeck = createDeck(variant);
  const knownKeys = new Set<string>();
  knownKeys.add(`${holeCards[0].rank}:${holeCards[0].suit}`);
  knownKeys.add(`${holeCards[1].rank}:${holeCards[1].suit}`);
  for (const c of communityCards) {
    knownKeys.add(`${c.rank}:${c.suit}`);
  }

  const remaining = fullDeck.filter((c) => !knownKeys.has(`${c.rank}:${c.suit}`));
  const boardNeed = Math.max(0, 5 - communityCards.length);
  const oppCount = Math.max(1, Math.min(numOpponents, Math.floor((remaining.length - boardNeed) / 2)));
  const sampleCount = boardNeed + oppCount * 2;
  const rollouts = oppCount <= 2 ? 200 : 160;

  const heroHand: Card[] = [holeCards[0], holeCards[1], ...communityCards];
  const oppHand: Card[] = new Array(7);
  for (let i = 0; i < communityCards.length; i++) {
    oppHand[2 + i] = communityCards[i];
  }

  const fixedHeroScore =
    boardNeed === 0 ? evaluateCardsFast(heroHand, variant) : 0;

  let equitySum = 0;
  const n = remaining.length;

  for (let r = 0; r < rollouts; r++) {
    // Partial Fisher-Yates for sampleCount cards
    for (let i = 0; i < sampleCount; i++) {
      const j = i + Math.floor(rng() * (n - i));
      const tmp = remaining[i];
      remaining[i] = remaining[j];
      remaining[j] = tmp;
    }

    for (let b = 0; b < boardNeed; b++) {
      const bc = remaining[b];
      heroHand[2 + communityCards.length + b] = bc;
      oppHand[2 + communityCards.length + b] = bc;
    }

    const heroScore = boardNeed === 0 ? fixedHeroScore : evaluateCardsFast(heroHand, variant);

    let lost = false;
    let ties = 1;
    for (let o = 0; o < oppCount; o++) {
      const base = boardNeed + o * 2;
      oppHand[0] = remaining[base];
      oppHand[1] = remaining[base + 1];
      const oppScore = evaluateCardsFast(oppHand, variant);
      if (oppScore > heroScore) {
        lost = true;
        break;
      }
      if (oppScore === heroScore) {
        ties++;
      }
    }

    if (!lost) {
      equitySum += 1 / ties;
    }
  }

  return equitySum / rollouts;
}

function decidePreflopAction(
  state: GameState,
  player: PlayerState,
  legal: LegalActions,
  tuning: PersonaTuning,
  squid: SquidAwareness,
  rng: Rng
): PlayerActionInput {
  const variant: GameVariant = state.config.variant ?? 'standard';
  const bb = state.config.bigBlind;
  const totalPot = Math.max(bb, state.pots.reduce((sum, pot) => sum + pot.amount, 0));
  const position = getSeatPosition(state, player);
  const strength = estimatePreflopStrength(player.holeCards!, variant);
  const totalStack = player.stack + player.currentBet;
  const stackBB = totalStack / bb;
  const toCall = legal.canCall ? legal.callAmount : 0;
  const potOdds = toCall > 0 ? toCall / (totalPot + toCall) : 0;

  const posBonusMap: Record<SeatPosition, number> = {
    early: -0.05,
    middle: 0,
    late: 0.07,
    sb: 0.03,
    bb: 0.02,
  };
  const posAdjusted = Math.max(0, Math.min(1, strength + posBonusMap[position] - tuning.preflopTightness));

  // Short-stack Push/Fold strategy (<= 11 BB)
  if (stackBB <= 11) {
    const facingRaise = state.currentHighestBet > bb;
    if (!facingRaise) {
      const shoveThreshold = position === 'late' || position === 'sb' ? 0.5 : 0.6;
      if (posAdjusted >= shoveThreshold && legal.canAllIn) {
        return { type: 'all_in' };
      }
      if (legal.canCheck) return { type: 'check' };
      if (legal.canCall && (potOdds <= 0.28 || posAdjusted >= 0.44)) {
        return { type: 'call' };
      }
      return { type: 'fold' };
    } else {
      const callAllInThreshold = Math.min(0.8, 0.58 + Math.max(0, (state.currentHighestBet / bb - 2) * 0.025));
      if (posAdjusted >= callAllInThreshold) {
        if (legal.canAllIn) return { type: 'all_in' };
        if (legal.canCall) return { type: 'call' };
      }
      if (legal.canCall && potOdds <= 0.25 && strength >= 0.46) {
        return { type: 'call' };
      }
      return legal.canCheck ? { type: 'check' } : { type: 'fold' };
    }
  }

  // Deep / Standard stack preflop logic
  const facingUnopened = state.currentHighestBet <= bb;
  const facingSingleOpen = state.currentHighestBet > bb && state.currentHighestBet <= bb * 4.5;

  // 1. Facing check option in BB (limped pot)
  if (legal.canCheck) {
    if (posAdjusted >= 0.64 && legal.canRaise) {
      const limpers = Math.max(1, Math.round(totalPot / bb) - 1);
      const target = Math.round((3 + limpers * 0.8) * bb * tuning.sizingScale);
      return makeRaiseAction(legal, target, state.config.smallBlind, player.stack, player.currentBet);
    }
    return { type: 'check' };
  }

  // 2. Unopened or limped pot (facing 1 BB)
  if (facingUnopened) {
    const openThresholdByPos: Record<SeatPosition, number> = {
      early: 0.57,
      middle: 0.50,
      late: 0.42,
      sb: 0.44,
      bb: 0.55,
    };
    const openThreshold = openThresholdByPos[position] + tuning.preflopTightness;

    if (strength >= openThreshold && legal.canRaise) {
      const limpers = Math.max(0, Math.round((totalPot - 1.5 * bb) / bb));
      const openMult = (position === 'sb' ? 3 : 2.5) + limpers;
      const desired = Math.round(openMult * bb * tuning.sizingScale);
      return makeRaiseAction(legal, desired, state.config.smallBlind, player.stack, player.currentBet);
    }

    const squidCallBonus = squid.desperateZeroSquid ? 0.04 : 0;

    // Complete SB with playable speculative hands when getting great odds
    if (
      position === 'sb' &&
      legal.canCall &&
      strength >= 0.38 - tuning.callMarginOffset - squidCallBonus &&
      potOdds <= (squid.desperateZeroSquid ? 0.34 : 0.3)
    ) {
      return { type: 'call' };
    }

    // Call a limp in late position with suited/connected speculative hands
    if (
      legal.canCall &&
      toCall <= bb &&
      totalPot >= bb * 2.5 &&
      posAdjusted >= 0.43 - tuning.callMarginOffset - squidCallBonus
    ) {
      return { type: 'call' };
    }

    return { type: 'fold' };
  }

  // 3. Facing a single open-raise
  if (facingSingleOpen) {
    const value3BetThreshold = 0.77 + tuning.preflopTightness;
    const polarBluffCandidate =
      position === 'late' && strength >= 0.55 && strength < 0.64 && rng() < tuning.threeBetBluffRate;

    if ((strength >= value3BetThreshold || polarBluffCandidate) && legal.canRaise) {
      const multiplier = position === 'late' ? 3 : 3.5;
      const desired = Math.round(state.currentHighestBet * multiplier * tuning.sizingScale);
      return makeRaiseAction(legal, desired, state.config.smallBlind, player.stack, player.currentBet);
    }

    const callThreshold = (position === 'bb' ? 0.49 : position === 'late' ? 0.51 : 0.58) + tuning.preflopTightness;
    const affordable = toCall <= totalStack * 0.22;
    if (strength >= callThreshold && affordable && potOdds <= 0.38) {
      if (legal.canCall) return { type: 'call' };
      if (legal.canAllIn) return { type: 'all_in' };
    }

    return { type: 'fold' };
  }

  // 4. Facing a 3-bet+ (> 4.5 BB)
  const fourBetThreshold = 0.87 + tuning.preflopTightness;
  if (strength >= fourBetThreshold) {
    if (legal.canRaise) {
      const desired = Math.round(state.currentHighestBet * 2.4 * tuning.sizingScale);
      return makeRaiseAction(legal, desired, state.config.smallBlind, player.stack, player.currentBet);
    }
    if (legal.canAllIn) return { type: 'all_in' };
    if (legal.canCall) return { type: 'call' };
  }

  const call3BetThreshold = (position === 'late' ? 0.67 : 0.72) + tuning.preflopTightness;
  if (strength >= call3BetThreshold && potOdds <= 0.34 && toCall <= totalStack * 0.35) {
    if (legal.canCall) return { type: 'call' };
    if (legal.canAllIn) return { type: 'all_in' };
  }

  return { type: 'fold' };
}

function decidePostflopAction(
  state: GameState,
  player: PlayerState,
  legal: LegalActions,
  tuning: PersonaTuning,
  squid: SquidAwareness,
  rng: Rng
): PlayerActionInput {
  const variant: GameVariant = state.config.variant ?? 'standard';
  const bb = state.config.bigBlind;
  const totalPot = Math.max(bb, state.pots.reduce((sum, pot) => sum + pot.amount, 0));
  const toCall = legal.canCall ? legal.callAmount : 0;
  const potOdds = toCall > 0 ? toCall / (totalPot + toCall) : 0;
  const spr = player.stack / totalPot;

  const opponents = state.players.filter(
    (p) => p.id !== player.id && (p.status === 'active' || p.status === 'all_in')
  ).length;

  const equity = estimateMonteCarloEquity(
    player.holeCards!,
    state.communityCards,
    opponents,
    variant,
    rng
  );
  const texture = analyzeDrawsAndTexture(player.holeCards!, state.communityCards, variant);
  const isRiver = state.phase === 'river';
  const isFlop = state.phase === 'flop';

  // Estimate draw equity buffer on flop/turn when facing a bet
  let drawBonus = 0;
  if (!isRiver) {
    if (texture.hasFlushDraw) drawBonus += texture.hasNutFlushDraw ? 0.08 : 0.06;
    if (texture.hasOesd) drawBonus += 0.06;
    else if (texture.hasGutshot) drawBonus += 0.025;
  }

  // Has initiative if preflop aggressor (committed > 1 BB into flop) or aggressor on current street
  const hasInitiative =
    state.lastAggressorId === player.id ||
    (isFlop && player.totalCommitted > bb) ||
    (state.lastAction?.playerId === player.id &&
      (state.lastAction.type === 'bet' || state.lastAction.type === 'raise'));

  // 1. Facing no bet (can check or bet)
  if (legal.canCheck) {
    // Trap / slowplay monsters occasionally on dry flop/turn
    if (!isRiver && equity >= 0.86 && texture.isDryBoard && rng() < tuning.slowplayMonsterRate) {
      return { type: 'check' };
    }

    // Value bet strong made hands
    const baseValueThreshold = isRiver
      ? opponents <= 1 ? 0.56 : 0.64
      : opponents <= 1 ? 0.58 : 0.65;
    const valueBetThreshold = baseValueThreshold - (squid.desperateZeroSquid ? 0.04 : 0);

    if (equity >= valueBetThreshold && legal.canBet) {
      if (spr <= 1.25 && legal.canAllIn && equity >= 0.72) {
        return { type: 'all_in' };
      }
      const potFraction = (texture.isWetBoard ? 0.68 : 0.54) * tuning.sizingScale;
      const desired = Math.max(legal.minBet, totalPot * potFraction);
      return makeBetAction(legal, desired, state.config.smallBlind, player.stack);
    }

    // Continuation bet with initiative on favorable textures
    if (!isRiver && hasInitiative && legal.canBet) {
      const cbetChance = texture.isDryBoard ? tuning.cbetFreq : tuning.cbetFreq * 0.72;
      if (equity >= 0.42 || rng() < cbetChance) {
        const desired = Math.max(legal.minBet, totalPot * (texture.isDryBoard ? 0.42 : 0.56));
        return makeBetAction(legal, desired, state.config.smallBlind, player.stack);
      }
    }

    // Semi-bluff strong draws on flop/turn
    if (!isRiver && (texture.hasFlushDraw || texture.hasOesd) && legal.canBet) {
      if (rng() < tuning.semiBluffFreq) {
        const desired = Math.max(legal.minBet, totalPot * 0.58 * tuning.sizingScale);
        return makeBetAction(legal, desired, state.config.smallBlind, player.stack);
      }
    }

    // Balanced polarized river bluff when holding air (low showdown value)
    if (isRiver && opponents <= 2 && equity < 0.24 && legal.canBet && rng() < tuning.riverBluffFreq) {
      const desired = Math.max(legal.minBet, totalPot * 0.66 * tuning.sizingScale);
      return makeBetAction(legal, desired, state.config.smallBlind, player.stack);
    }

    return { type: 'check' };
  }

  // 2. Facing a bet (cannot check)
  // Facing large bets (>= 65% pot) narrows villain's range toward polarized value/strong draws
  const betToPotRatio = toCall / totalPot;
  const rangeDiscount =
    equity >= 0.74
      ? 0
      : betToPotRatio >= 0.9
        ? 0.09
        : betToPotRatio >= 0.55
          ? 0.05
          : 0.02;

  const adjustedEquity = Math.max(0, equity - rangeDiscount);
  const scaledDrawBonus = betToPotRatio >= 1.1 ? drawBonus * 0.4 : drawBonus;
  const squidCallDiscount = squid.desperateZeroSquid ? 0.05 : 0;
  const requiredEquity = potOdds + 0.03 + tuning.callMarginOffset - squidCallDiscount;

  // Hard fold on trash facing meaningful bets
  if (adjustedEquity + scaledDrawBonus < requiredEquity) {
    if (legal.canFold) return { type: 'fold' };
  }

  // Value raise strong hands
  const valueRaiseThreshold = isRiver ? 0.8 : 0.75;
  if (equity >= valueRaiseThreshold && legal.canRaise) {
    const slowplay = !isRiver && equity >= 0.86 && texture.isDryBoard && rng() < tuning.slowplayMonsterRate;
    if (!slowplay) {
      if (spr <= 1.5 && legal.canAllIn) {
        return { type: 'all_in' };
      }
      const desired =
        state.currentHighestBet +
        Math.max(state.minRaiseIncrement, (totalPot + toCall) * 0.58 * tuning.sizingScale);
      return makeRaiseAction(legal, desired, state.config.smallBlind, player.stack, player.currentBet);
    }
  }

  // Semi-bluff raise with monster draws on flop/turn
  if (
    !isRiver &&
    (texture.hasFlushDraw || texture.hasOesd) &&
    equity >= 0.35 &&
    spr >= 1.8 &&
    legal.canRaise &&
    rng() < tuning.semiBluffFreq * 0.42
  ) {
    const desired =
      state.currentHighestBet + Math.max(state.minRaiseIncrement, (totalPot + toCall) * 0.55);
    return makeRaiseAction(legal, desired, state.config.smallBlind, player.stack, player.currentBet);
  }

  if (legal.canCall) {
    return { type: 'call' };
  }
  if (legal.canAllIn && adjustedEquity + scaledDrawBonus >= requiredEquity) {
    return { type: 'all_in' };
  }
  return legal.canFold ? { type: 'fold' } : { type: legal.allowedActions[0] };
}

/**
 * Shark-level AI decision engine for Standard & Short Deck (6+) Hold'em.
 * Uses positional awareness, variant-aware hand strength, fast Monte Carlo equity rollouts,
 * draw/texture analysis, pot odds, and tactical personas. Never peeks at hidden cards or state.deck.
 */
export function decideBotAction(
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
    if (legal.canCheck) return { type: 'check' };
    if (legal.canFold) return { type: 'fold' };
    return { type: legal.allowedActions[0] };
  }

  const style: BotStyle = player.botStyle ?? 'balanced';
  const baseTuning = PERSONA_CONFIG[style] ?? PERSONA_CONFIG.balanced;
  const squid = getSquidAwareness(state, player);
  const tuning = getEffectiveTuning(baseTuning, squid);

  const rawAction =
    state.communityCards.length < 3
      ? decidePreflopAction(state, player, legal, tuning, squid, rng)
      : decidePostflopAction(state, player, legal, tuning, squid, rng);

  return ensureLegalAction(rawAction, legal);
}

/**
 * Backwards-compatible alias for decideBotAction.
 */
export function chooseBotAction(
  state: GameState,
  botPlayerId: string,
  rng: Rng = Math.random
): PlayerActionInput {
  return decideBotAction(state, botPlayerId, rng);
}
