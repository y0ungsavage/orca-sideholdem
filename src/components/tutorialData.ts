import {
  applyAction,
  createDeck,
  createTable,
  evaluateBestHand,
  startHand,
  type ActionType,
  type Card,
  type EvaluatedHand,
  type GamePhase,
  type GameState,
  type GameVariant,
  type PlayerActionInput,
  type Suit,
} from '../engine';
import { rankToValue } from '../engine/deck';
import { getLocale, t, type TranslationKey } from '../i18n';
import { translateHandName } from '../lib/handRankLabels';

export { translateHandName };

export const TUTORIAL_HERO_ID = 'tutorial-hero';
export const TUTORIAL_PHIL_ID = 'tutorial-phil';
export const TUTORIAL_TOM_ID = 'tutorial-tom';

export type LessonId = 1 | 2 | 3;

export function cardKey(c: Card): string {
  return `${c.rank}-${c.suit}`;
}

export interface LiveHeroEvaluation {
  evaluated: EvaluatedHand;
  handNameZh: string;
  strengthLabel: string;
  bestCardKeys: Set<string>;
}

/**
 * Evaluates Hero's live best-5-card hand and draw status whenever >= 3 community cards are dealt.
 */
export function evaluateHeroLiveHand(
  holeCards: readonly [Card, Card] | null,
  board: readonly Card[],
  variant: GameVariant = 'standard'
): LiveHeroEvaluation | null {
  if (!holeCards || board.length < 3) {
    return null;
  }

  const evaluated = evaluateBestHand(holeCards, board, variant);
  const handNameZh = translateHandName(evaluated.handName);
  const bestCardKeys = new Set(evaluated.bestFiveCards.map(cardKey));

  let baseLabel = handNameZh;
  if (evaluated.handName === 'Pair') {
    const pairRank = evaluated.bestFiveCards[0]?.rank;
    if (pairRank) {
      baseLabel = t('eval.pairWithRank', { rank: pairRank === 'T' ? '10' : pairRank });
    }
  } else if (evaluated.handName === 'Two Pair') {
    const r1 = evaluated.bestFiveCards[0]?.rank;
    const r2 = evaluated.bestFiveCards[2]?.rank;
    if (r1 && r2) {
      baseLabel = t('eval.twoPairWithRanks', {
        r1: r1 === 'T' ? '10' : r1,
        r2: r2 === 'T' ? '10' : r2,
      });
    }
  } else if (
    evaluated.handName === 'Flush' &&
    evaluated.bestFiveCards.some((c) => c.rank === 'A') &&
    holeCards.some((c) => c.rank === 'A' && c.suit === evaluated.bestFiveCards[0]?.suit)
  ) {
    baseLabel = t('hand.nutFlush');
  }

  let drawSuffix = '';
  if (board.length < 5 && evaluated.rankCategory < 5) {
    const allCards = [...holeCards, ...board];
    const suitCounts = new Map<Suit, number>();
    for (const c of allCards) {
      suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
    }
    const flushDrawSuit = Array.from(suitCounts.entries()).find(
      ([suit, count]) => count === 4 && holeCards.some((hc) => hc.suit === suit)
    )?.[0];

    if (flushDrawSuit) {
      drawSuffix = t('eval.flushDrawSuffix');
    } else {
      const uniqueVals = Array.from(new Set(allCards.map((c) => rankToValue(c.rank)))).sort(
        (a, b) => a - b
      );
      if (uniqueVals.includes(14)) {
        uniqueVals.unshift(variant === 'short_deck' ? 5 : 1);
      }
      let maxRun = 1;
      let curRun = 1;
      for (let i = 1; i < uniqueVals.length; i++) {
        if (uniqueVals[i] === uniqueVals[i - 1] + 1) {
          curRun++;
          if (curRun > maxRun) maxRun = curRun;
        } else {
          curRun = 1;
        }
      }
      if (maxRun >= 4) {
        drawSuffix = t('eval.straightDrawSuffix');
      }
    }
  }

  return {
    evaluated,
    handNameZh,
    strengthLabel: `${baseLabel}${drawSuffix}`,
    bestCardKeys,
  };
}

// ============================================================================
// Stage 2: 4-Scenario Lightning Quiz ("哪边赢？")
// ============================================================================

export interface QuizQuestion {
  id: string;
  variant: GameVariant;
  badge: string;
  badgeKey: TranslationKey;
  title: string;
  titleKey: TranslationKey;
  board: readonly Card[];
  leftHand: readonly [Card, Card];
  rightHand: readonly [Card, Card];
  expectedWinner: 'left' | 'right';
  oneLineReason: string;
  oneLineReasonKey: TranslationKey;
}

export const QUIZ_QUESTIONS: readonly QuizQuestion[] = [
  {
    id: 'q1-seven-pick-five',
    variant: 'standard',
    badge: '7选5凑牌',
    badgeKey: 'quiz.q1.badge',
    title: '一定要用两张手牌吗？',
    titleKey: 'quiz.q1.title',
    board: [
      { rank: 'A', suit: 'hearts' },
      { rank: 'J', suit: 'hearts' },
      { rank: '8', suit: 'hearts' },
      { rank: '4', suit: 'hearts' },
      { rank: '2', suit: 'clubs' },
    ],
    leftHand: [
      { rank: '9', suit: 'hearts' },
      { rank: '3', suit: 'clubs' },
    ],
    rightHand: [
      { rank: 'A', suit: 'spades' },
      { rank: 'A', suit: 'diamonds' },
    ],
    expectedWinner: 'left',
    oneLineReason: '只需用1张手牌9♥与公共牌4张红桃凑成同花，胜过三条A（不必两张手牌都用上）。',
    oneLineReasonKey: 'quiz.q1.reason',
  },
  {
    id: 'q2-kicker',
    variant: 'standard',
    badge: '踢脚比大小',
    badgeKey: 'quiz.q2.badge',
    title: '同样击中顶对 A，谁赢？',
    titleKey: 'quiz.q2.title',
    board: [
      { rank: 'A', suit: 'clubs' },
      { rank: '7', suit: 'diamonds' },
      { rank: '4', suit: 'spades' },
      { rank: '2', suit: 'hearts' },
      { rank: '8', suit: 'clubs' },
    ],
    leftHand: [
      { rank: 'A', suit: 'spades' },
      { rank: 'K', suit: 'diamonds' },
    ],
    rightHand: [
      { rank: 'A', suit: 'hearts' },
      { rank: '9', suit: 'clubs' },
    ],
    expectedWinner: 'left',
    oneLineReason: '双方同为一对 A，对比最大踢脚牌：K 大于 9，左边胜出！',
    oneLineReasonKey: 'quiz.q2.reason',
  },
  {
    id: 'q3-short-deck-flush',
    variant: 'short_deck',
    badge: '短牌: 同花>葫芦',
    badgeKey: 'quiz.q3.badge',
    title: '短牌 6+ 特殊规则对决',
    titleKey: 'quiz.q3.title',
    board: [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: '9', suit: 'spades' },
      { rank: '7', suit: 'spades' },
      { rank: '6', suit: 'spades' },
    ],
    leftHand: [
      { rank: 'K', suit: 'diamonds' },
      { rank: '9', suit: 'clubs' },
    ],
    rightHand: [
      { rank: 'Q', suit: 'spades' },
      { rank: '8', suit: 'clubs' },
    ],
    expectedWinner: 'right',
    oneLineReason: '短牌 6+ 中「同花大于葫芦」，右边 K 高同花胜过左边 K 带 9 葫芦！',
    oneLineReasonKey: 'quiz.q3.reason',
  },
  {
    id: 'q4-short-deck-wheel',
    variant: 'short_deck',
    badge: '短牌: A6789顺子',
    badgeKey: 'quiz.q4.badge',
    title: 'A-6-7-8-9 能成顺子吗？',
    titleKey: 'quiz.q4.title',
    board: [
      { rank: '9', suit: 'diamonds' },
      { rank: '8', suit: 'clubs' },
      { rank: '7', suit: 'hearts' },
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'clubs' },
    ],
    leftHand: [
      { rank: 'A', suit: 'spades' },
      { rank: '6', suit: 'diamonds' },
    ],
    rightHand: [
      { rank: 'K', suit: 'diamonds' },
      { rank: 'Q', suit: 'hearts' },
    ],
    expectedWinner: 'left',
    oneLineReason: '短牌去除了 2–5，因此 A-6-7-8-9 组成最小顺子，成功击败三条 K！',
    oneLineReasonKey: 'quiz.q4.reason',
  },
];

export interface QuizEvaluationResult {
  winner: 'left' | 'right';
  leftEval: EvaluatedHand;
  rightEval: EvaluatedHand;
  winningEval: EvaluatedHand;
  winningCardKeys: Set<string>;
}

export function evaluateQuizQuestion(question: QuizQuestion): QuizEvaluationResult {
  const leftEval = evaluateBestHand(question.leftHand, question.board, question.variant);
  const rightEval = evaluateBestHand(question.rightHand, question.board, question.variant);
  const winner: 'left' | 'right' = leftEval.score >= rightEval.score ? 'left' : 'right';
  const winningEval = winner === 'left' ? leftEval : rightEval;
  const winningCardKeys = new Set(winningEval.bestFiveCards.map(cardKey));

  return {
    winner,
    leftEval,
    rightEval,
    winningEval,
    winningCardKeys,
  };
}

// ============================================================================
// Stage 3: 3-Lesson Progressive Bootcamp
// ============================================================================

export interface LessonCoachGuidance {
  hint: string;
  recommended: ActionType;
  recommendedLabel: string;
  actionInput: PlayerActionInput;
}

export interface ScheduledBotAction {
  delayMs: number;
  playerId: string;
  input: PlayerActionInput;
}

export interface PracticeLessonConfig {
  id: LessonId;
  slug: 'blinds_check_call' | 'disciplined_fold' | 'value_allin';
  shortTitle: string;
  shortTitleKey: TranslationKey;
  title: string;
  titleKey: TranslationKey;
  subtitle: string;
  subtitleKey: TranslationKey;
  completionTitle: string;
  completionTitleKey: TranslationKey;
  completionMessage: string;
  completionMessageKey: TranslationKey;
  createInitialState: () => GameState;
  getGuidance: (state: GameState) => LessonCoachGuidance | null;
  getWrongActionHint: (state: GameState, clickedType: ActionType) => string;
  getBotFollowUps: (streetAtClick: GamePhase) => ScheduledBotAction[];
}

function createScriptedThreePlayerHand(
  heroHole: readonly [Card, Card],
  philHole: readonly [Card, Card],
  tomHole: readonly [Card, Card],
  scriptedBoard: readonly Card[]
): GameState {
  const table = createTable({
    config: {
      variant: 'standard',
      mode: 'cash',
      maxPlayers: 5,
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      rebuyAmount: 1000,
      blindIntervalHands: 0,
      squidGameEnabled: false,
    },
    players: [
      { id: TUTORIAL_HERO_ID, name: t('common.you', undefined, getLocale()), seatIndex: 0, isBot: false, stack: 1000 },
      {
        id: TUTORIAL_PHIL_ID,
        name: 'Phil Ivey',
        seatIndex: 1,
        isBot: true,
        botStyle: 'tight-aggressive',
        stack: 1000,
      },
      {
        id: TUTORIAL_TOM_ID,
        name: 'Tom Dwan',
        seatIndex: 2,
        isBot: true,
        botStyle: 'balanced',
        stack: 1000,
      },
    ],
    fillBots: false,
  });

  const started = startHand(table);
  const used = new Set<string>(
    [...heroHole, ...philHole, ...tomHole, ...scriptedBoard].map(cardKey)
  );
  const restDeck = createDeck('standard').filter((c) => !used.has(cardKey(c)));

  return {
    ...started,
    deck: [...scriptedBoard, ...restDeck],
    players: started.players.map((p) => {
      if (p.id === TUTORIAL_HERO_ID) {
        return { ...p, holeCards: [{ ...heroHole[0] }, { ...heroHole[1] }], holeCardCount: 2 };
      }
      if (p.id === TUTORIAL_PHIL_ID) {
        return { ...p, holeCards: [{ ...philHole[0] }, { ...philHole[1] }], holeCardCount: 2 };
      }
      if (p.id === TUTORIAL_TOM_ID) {
        return { ...p, holeCards: [{ ...tomHole[0] }, { ...tomHole[1] }], holeCardCount: 2 };
      }
      return p;
    }),
  };
}

// Lesson 1: Blinds + Free Check + Call with Two Pair
const L1_HERO_HOLE: [Card, Card] = [
  { rank: 'Q', suit: 'spades' },
  { rank: 'J', suit: 'diamonds' },
];
const L1_PHIL_HOLE: [Card, Card] = [
  { rank: 'Q', suit: 'diamonds' },
  { rank: '9', suit: 'clubs' },
];
const L1_TOM_HOLE: [Card, Card] = [
  { rank: '5', suit: 'hearts' },
  { rank: '6', suit: 'hearts' },
];
const L1_BOARD: readonly Card[] = [
  { rank: 'Q', suit: 'hearts' },
  { rank: '7', suit: 'clubs' },
  { rank: '2', suit: 'diamonds' },
  { rank: 'J', suit: 'spades' },
  { rank: '4', suit: 'clubs' },
];

// Lesson 2: Disciplined Fold facing heavy raise on scary board
const L2_HERO_HOLE: [Card, Card] = [
  { rank: '9', suit: 'clubs' },
  { rank: '4', suit: 'diamonds' },
];
const L2_PHIL_HOLE: [Card, Card] = [
  { rank: 'A', suit: 'spades' },
  { rank: 'K', suit: 'spades' },
];
const L2_TOM_HOLE: [Card, Card] = [
  { rank: 'K', suit: 'diamonds' },
  { rank: '7', suit: 'diamonds' },
];
const L2_BOARD: readonly Card[] = [
  { rank: 'A', suit: 'hearts' },
  { rank: 'K', suit: 'clubs' },
  { rank: '7', suit: 'spades' },
  { rank: '2', suit: 'diamonds' },
  { rank: '5', suit: 'clubs' },
];

// Lesson 3: Value Aggression & Nut Flush All-in
const L3_HERO_HOLE: [Card, Card] = [
  { rank: 'A', suit: 'spades' },
  { rank: 'K', suit: 'spades' },
];
const L3_PHIL_HOLE: [Card, Card] = [
  { rank: 'K', suit: 'hearts' },
  { rank: 'Q', suit: 'diamonds' },
];
const L3_TOM_HOLE: [Card, Card] = [
  { rank: 'J', suit: 'clubs' },
  { rank: 'T', suit: 'clubs' },
];
const L3_BOARD: readonly Card[] = [
  { rank: 'K', suit: 'diamonds' },
  { rank: '8', suit: 'spades' },
  { rank: '3', suit: 'spades' },
  { rank: '2', suit: 'clubs' },
  { rank: '7', suit: 'spades' },
];

function createLesson2FlopState(): GameState {
  let s = createScriptedThreePlayerHand(L2_HERO_HOLE, L2_PHIL_HOLE, L2_TOM_HOLE, L2_BOARD);
  s = applyAction(s, TUTORIAL_HERO_ID, { type: 'call' });
  s = applyAction(s, TUTORIAL_PHIL_ID, { type: 'call' });
  s = applyAction(s, TUTORIAL_TOM_ID, { type: 'check' });
  s = applyAction(s, TUTORIAL_PHIL_ID, { type: 'bet', amount: 120 });
  s = applyAction(s, TUTORIAL_TOM_ID, { type: 'raise', amount: 320 });
  return s;
}

export const PRACTICE_LESSONS: readonly PracticeLessonConfig[] = [
  {
    id: 1,
    slug: 'blinds_check_call',
    shortTitle: '局1 盲注与过牌',
    shortTitleKey: 'lesson.1.shortTitle',
    title: '局 1 · 认识盲注与过牌/跟注',
    titleKey: 'lesson.1.title',
    subtitle: '理解 D/SB/BB 盲注、免费过牌与两对跟注赢池',
    subtitleKey: 'lesson.1.subtitle',
    completionTitle: '✅ 局 1 通关：掌握盲注与过牌节奏！',
    completionTitleKey: 'lesson.1.completionTitle',
    completionMessage: '你已学会看懂 D/SB/BB 盲注、无人下注时免费过牌，并用两对稳稳跟注获胜。',
    completionMessageKey: 'lesson.1.completionMessage',
    createInitialState: () =>
      createScriptedThreePlayerHand(L1_HERO_HOLE, L1_PHIL_HOLE, L1_TOM_HOLE, L1_BOARD),
    getGuidance: (state) => {
      if (state.activePlayerId !== TUTORIAL_HERO_ID) return null;
      switch (state.phase) {
        case 'preflop':
          return {
            hint: t('lesson.1.hintPreflop'),
            recommended: 'call',
            recommendedLabel: t('lesson.1.labelPreflop'),
            actionInput: { type: 'call' },
          };
        case 'flop':
          return {
            hint: t('lesson.1.hintFlop'),
            recommended: 'check',
            recommendedLabel: t('lesson.1.labelFlop'),
            actionInput: { type: 'check' },
          };
        case 'turn':
          return {
            hint: t('lesson.1.hintTurn'),
            recommended: 'call',
            recommendedLabel: t('lesson.1.labelTurn'),
            actionInput: { type: 'call' },
          };
        case 'river':
          return {
            hint: t('lesson.1.hintRiver'),
            recommended: 'call',
            recommendedLabel: t('lesson.1.labelRiver'),
            actionInput: { type: 'call' },
          };
        default:
          return null;
      }
    },
    getWrongActionHint: (state, clickedType) => {
      if (state.phase === 'flop' && clickedType === 'fold') {
        return t('lesson.1.wrongFlopFold');
      }
      if (state.phase === 'preflop') {
        if (clickedType === 'fold') {
          return t('lesson.1.wrongPreflopFold');
        }
        return t('lesson.1.wrongPreflopOther');
      }
      if (state.phase === 'flop') {
        return t('lesson.1.wrongFlopOther');
      }
      if (clickedType === 'fold') {
        return t('lesson.1.wrongLaterFold');
      }
      return t('lesson.1.wrongLaterOther');
    },
    getBotFollowUps: (streetAtClick) => {
      if (streetAtClick === 'preflop') {
        return [
          { delayMs: 360, playerId: TUTORIAL_PHIL_ID, input: { type: 'call' } },
          { delayMs: 720, playerId: TUTORIAL_TOM_ID, input: { type: 'check' } },
          { delayMs: 1120, playerId: TUTORIAL_PHIL_ID, input: { type: 'check' } },
          { delayMs: 1460, playerId: TUTORIAL_TOM_ID, input: { type: 'check' } },
        ];
      }
      if (streetAtClick === 'flop') {
        return [
          { delayMs: 420, playerId: TUTORIAL_PHIL_ID, input: { type: 'bet', amount: 40 } },
          { delayMs: 820, playerId: TUTORIAL_TOM_ID, input: { type: 'fold' } },
        ];
      }
      if (streetAtClick === 'turn') {
        return [
          { delayMs: 460, playerId: TUTORIAL_PHIL_ID, input: { type: 'bet', amount: 60 } },
        ];
      }
      return [];
    },
  },
  {
    id: 2,
    slug: 'disciplined_fold',
    shortTitle: '局2 学会弃牌',
    shortTitleKey: 'lesson.2.shortTitle',
    title: '局 2 · 学会止损（弃牌）',
    titleKey: 'lesson.2.title',
    subtitle: '危险牌面遭遇重注加注，果断弃牌保住筹码',
    subtitleKey: 'lesson.2.subtitle',
    completionTitle: '✅ 漂亮！懂得及时止损是高手第一步',
    completionTitleKey: 'lesson.2.completionTitle',
    completionMessage: '面对危险牌面与对手重注，果断弃牌为你保住了 980 筹码！',
    completionMessageKey: 'lesson.2.completionMessage',
    createInitialState: createLesson2FlopState,
    getGuidance: (state) => {
      if (state.activePlayerId !== TUTORIAL_HERO_ID || state.phase !== 'flop') return null;
      return {
        hint: t('lesson.2.hintFlop'),
        recommended: 'fold',
        recommendedLabel: t('lesson.2.labelFlop'),
        actionInput: { type: 'fold' },
      };
    },
    getWrongActionHint: () => t('lesson.2.wrong'),
    getBotFollowUps: () => [],
  },
  {
    id: 3,
    slug: 'value_allin',
    shortTitle: '局3 进攻All-in',
    shortTitleKey: 'lesson.3.shortTitle',
    title: '局 3 · 价值进攻与 All-in 夺池',
    titleKey: 'lesson.3.title',
    subtitle: '用 AK 同花主动加注、控池听花，河牌坚果全下赢光对手',
    subtitleKey: 'lesson.3.subtitle',
    completionTitle: '🎓 实战训练营结业！',
    completionTitleKey: 'lesson.3.completionTitle',
    completionMessage: '坚果同花 All-in 收池，你已掌握核心节奏',
    completionMessageKey: 'lesson.3.completionMessage',
    createInitialState: () =>
      createScriptedThreePlayerHand(L3_HERO_HOLE, L3_PHIL_HOLE, L3_TOM_HOLE, L3_BOARD),
    getGuidance: (state) => {
      if (state.activePlayerId !== TUTORIAL_HERO_ID) return null;
      switch (state.phase) {
        case 'preflop':
          return {
            hint: t('lesson.3.hintPreflop'),
            recommended: 'raise',
            recommendedLabel: t('lesson.3.labelPreflop'),
            actionInput: { type: 'raise', amount: 60 },
          };
        case 'flop':
          return {
            hint: t('lesson.3.hintFlop'),
            recommended: 'bet',
            recommendedLabel: t('lesson.3.labelFlop'),
            actionInput: { type: 'bet', amount: 100 },
          };
        case 'turn':
          return {
            hint: t('lesson.3.hintTurn'),
            recommended: 'call',
            recommendedLabel: t('lesson.3.labelTurn'),
            actionInput: { type: 'call' },
          };
        case 'river':
          return {
            hint: t('lesson.3.hintRiver'),
            recommended: 'all_in',
            recommendedLabel: t('lesson.3.labelRiver'),
            actionInput: { type: 'all_in' },
          };
        default:
          return null;
      }
    },
    getWrongActionHint: (state, clickedType) => {
      switch (state.phase) {
        case 'preflop':
          if (clickedType === 'fold') {
            return t('lesson.3.wrongPreflopFold');
          }
          if (clickedType === 'all_in') {
            return t('lesson.3.wrongPreflopAllIn');
          }
          return t('lesson.3.wrongPreflopOther');
        case 'flop':
          if (clickedType === 'fold') {
            return t('lesson.3.wrongFlopFold');
          }
          return t('lesson.3.wrongFlopOther');
        case 'turn':
          if (clickedType === 'fold') {
            return t('lesson.3.wrongTurnFold');
          }
          return t('lesson.3.wrongTurnOther');
        case 'river':
          if (clickedType === 'fold') {
            return t('lesson.3.wrongRiverFold');
          }
          return t('lesson.3.wrongRiverOther');
        default:
          return t('lesson.3.wrongDefault');
      }
    },
    getBotFollowUps: (streetAtClick) => {
      if (streetAtClick === 'preflop') {
        return [
          { delayMs: 380, playerId: TUTORIAL_PHIL_ID, input: { type: 'call' } },
          { delayMs: 760, playerId: TUTORIAL_TOM_ID, input: { type: 'call' } },
          { delayMs: 1180, playerId: TUTORIAL_PHIL_ID, input: { type: 'check' } },
          { delayMs: 1520, playerId: TUTORIAL_TOM_ID, input: { type: 'check' } },
        ];
      }
      if (streetAtClick === 'flop') {
        return [
          { delayMs: 380, playerId: TUTORIAL_PHIL_ID, input: { type: 'call' } },
          { delayMs: 760, playerId: TUTORIAL_TOM_ID, input: { type: 'fold' } },
          { delayMs: 1200, playerId: TUTORIAL_PHIL_ID, input: { type: 'bet', amount: 180 } },
        ];
      }
      if (streetAtClick === 'turn') {
        return [
          { delayMs: 480, playerId: TUTORIAL_PHIL_ID, input: { type: 'bet', amount: 220 } },
        ];
      }
      if (streetAtClick === 'river') {
        return [
          { delayMs: 1050, playerId: TUTORIAL_PHIL_ID, input: { type: 'call' } },
        ];
      }
      return [];
    },
  },
];

export function getLessonConfig(lessonId: LessonId): PracticeLessonConfig {
  return PRACTICE_LESSONS.find((l) => l.id === lessonId) ?? PRACTICE_LESSONS[0];
}
