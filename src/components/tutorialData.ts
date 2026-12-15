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

export const TUTORIAL_HERO_ID = 'tutorial-hero';
export const TUTORIAL_PHIL_ID = 'tutorial-phil';
export const TUTORIAL_TOM_ID = 'tutorial-tom';

export type LessonId = 1 | 2 | 3;

export function cardKey(c: Card): string {
  return `${c.rank}-${c.suit}`;
}

const HAND_NAME_ZH: Record<string, string> = {
  'Royal Flush': '皇家同花顺',
  'Straight Flush': '同花顺',
  'Four of a Kind': '四条',
  'Full House': '葫芦',
  Flush: '同花',
  Straight: '顺子',
  'Three of a Kind': '三条',
  'Two Pair': '两对',
  Pair: '一对',
  'High Card': '高牌',
};

export function translateHandName(handName: string): string {
  return HAND_NAME_ZH[handName] ?? handName;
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
      baseLabel = `一对 ${pairRank === 'T' ? '10' : pairRank}`;
    }
  } else if (evaluated.handName === 'Two Pair') {
    const r1 = evaluated.bestFiveCards[0]?.rank;
    const r2 = evaluated.bestFiveCards[2]?.rank;
    if (r1 && r2) {
      baseLabel = `两对 ${r1 === 'T' ? '10' : r1}&${r2 === 'T' ? '10' : r2}`;
    }
  } else if (
    evaluated.handName === 'Flush' &&
    evaluated.bestFiveCards.some((c) => c.rank === 'A') &&
    holeCards.some((c) => c.rank === 'A' && c.suit === evaluated.bestFiveCards[0]?.suit)
  ) {
    baseLabel = '坚果同花';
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
      drawSuffix = ' · 同花听牌';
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
        drawSuffix = ' · 顺子听牌';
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
  title: string;
  board: readonly Card[];
  leftHand: readonly [Card, Card];
  rightHand: readonly [Card, Card];
  expectedWinner: 'left' | 'right';
  oneLineReason: string;
}

export const QUIZ_QUESTIONS: readonly QuizQuestion[] = [
  {
    id: 'q1-seven-pick-five',
    variant: 'standard',
    badge: '7选5凑牌',
    title: '一定要用两张手牌吗？',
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
  },
  {
    id: 'q2-kicker',
    variant: 'standard',
    badge: '踢脚比大小',
    title: '同样击中顶对 A，谁赢？',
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
  },
  {
    id: 'q3-short-deck-flush',
    variant: 'short_deck',
    badge: '短牌: 同花>葫芦',
    title: '短牌 6+ 特殊规则对决',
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
  },
  {
    id: 'q4-short-deck-wheel',
    variant: 'short_deck',
    badge: '短牌: A6789顺子',
    title: 'A-6-7-8-9 能成顺子吗？',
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
  title: string;
  subtitle: string;
  completionTitle: string;
  completionMessage: string;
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
      { id: TUTORIAL_HERO_ID, name: '你', seatIndex: 0, isBot: false, stack: 1000 },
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
    title: '局 1 · 认识盲注与过牌/跟注',
    subtitle: '理解 D/SB/BB 盲注、免费过牌与两对跟注赢池',
    completionTitle: '✅ 局 1 通关：掌握盲注与过牌节奏！',
    completionMessage: '你已学会看懂 D/SB/BB 盲注、无人下注时免费过牌，并用两对稳稳跟注获胜。',
    createInitialState: () =>
      createScriptedThreePlayerHand(L1_HERO_HOLE, L1_PHIL_HOLE, L1_TOM_HOLE, L1_BOARD),
    getGuidance: (state) => {
      if (state.activePlayerId !== TUTORIAL_HERO_ID) return null;
      switch (state.phase) {
        case 'preflop':
          return {
            hint: 'Phil 下小盲 10、Tom 下大盲 20，你在庄位(D)！点【跟注 20】一起看翻牌。',
            recommended: 'call',
            recommendedLabel: '跟注 20',
            actionInput: { type: 'call' },
          };
        case 'flop':
          return {
            hint: '翻牌两位对手都过牌！当前无人下注，点【过牌】免费看下一张牌。',
            recommended: 'check',
            recommendedLabel: '过牌',
            actionInput: { type: 'check' },
          };
        case 'turn':
          return {
            hint: '转牌落 J 组成两对！对手小注 40，点【跟注 40】稳步收池。',
            recommended: 'call',
            recommendedLabel: '跟注 40',
            actionInput: { type: 'call' },
          };
        case 'river':
          return {
            hint: '河牌安全落定，两对优势明显！点【跟注 60】直接摊牌收池。',
            recommended: 'call',
            recommendedLabel: '跟注 60',
            actionInput: { type: 'call' },
          };
        default:
          return null;
      }
    },
    getWrongActionHint: (state, clickedType) => {
      if (state.phase === 'flop' && clickedType === 'fold') {
        return '别急！当前没人下注，点【过牌】免费看下一张牌哦';
      }
      if (state.phase === 'preflop') {
        if (clickedType === 'fold') {
          return '手牌 Q♠J♦ 不错，先点【跟注 20】花小筹码看看翻牌吧！';
        }
        return '这一步先体验稳健入池，点【跟注 20】看看翻牌！';
      }
      if (state.phase === 'flop') {
        return '无人下注时可以免费看牌，试试点【过牌】吧！';
      }
      if (clickedType === 'fold') {
        return '我们拿着强力两对领先对手，千万别弃牌！试试点【跟注】吧。';
      }
      return '面对小额下注，点高亮的【跟注】即可稳稳赢下摊牌！';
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
    title: '局 2 · 学会止损（弃牌）',
    subtitle: '危险牌面遭遇重注加注，果断弃牌保住筹码',
    completionTitle: '✅ 漂亮！懂得及时止损是高手第一步',
    completionMessage: '面对危险牌面与对手重注，果断弃牌为你保住了 980 筹码！',
    createInitialState: createLesson2FlopState,
    getGuidance: (state) => {
      if (state.activePlayerId !== TUTORIAL_HERO_ID || state.phase !== 'flop') return null;
      return {
        hint: '危险牌面 A♥ K♣ 7♠，对手已加注到 320！你只有高牌落后，果断【弃牌】止损！',
        recommended: 'fold',
        recommendedLabel: '弃牌止损',
        actionInput: { type: 'fold' },
      };
    },
    getWrongActionHint: () => '等一下！对手重注且我们仅高牌落后，试试【弃牌】保住筹码吧',
    getBotFollowUps: () => [],
  },
  {
    id: 3,
    slug: 'value_allin',
    shortTitle: '局3 进攻All-in',
    title: '局 3 · 价值进攻与 All-in 夺池',
    subtitle: '用 AK 同花主动加注、控池听花，河牌坚果全下赢光对手',
    completionTitle: '🎓 实战训练营结业！',
    completionMessage: '坚果同花 All-in 收池，你已掌握核心节奏',
    createInitialState: () =>
      createScriptedThreePlayerHand(L3_HERO_HOLE, L3_PHIL_HOLE, L3_TOM_HOLE, L3_BOARD),
    getGuidance: (state) => {
      if (state.activePlayerId !== TUTORIAL_HERO_ID) return null;
      switch (state.phase) {
        case 'preflop':
          return {
            hint: '拿到顶阶起手牌 AK 同花，点高亮的【加注至 60】主动进攻！',
            recommended: 'raise',
            recommendedLabel: '加注至 60',
            actionInput: { type: 'raise', amount: 60 },
          };
        case 'flop':
          return {
            hint: '翻牌击中顶对+同花听牌，点高亮的【下注 100】继续施压！',
            recommended: 'bet',
            recommendedLabel: '下注 100',
            actionInput: { type: 'bet', amount: 100 },
          };
        case 'turn':
          return {
            hint: '仍有强顶对与听花机会，点高亮的【跟注 180】看河牌！',
            recommended: 'call',
            recommendedLabel: '跟注 180',
            actionInput: { type: 'call' },
          };
        case 'river':
          return {
            hint: '河牌成坚果同花！点【All-in】打满价值！',
            recommended: 'all_in',
            recommendedLabel: 'All-in',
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
            return 'AK 同花是顶级起手牌！千万别弃，点【加注至 60】主动进攻。';
          }
          if (clickedType === 'all_in') {
            return '翻前直接 All-in 容易吓跑弱牌，先点【加注至 60】吧！';
          }
          return '拿强牌要主动抢占底池主动权，点【加注至 60】试试！';
        case 'flop':
          if (clickedType === 'fold') {
            return '我们有顶对 K 和强力同花听牌！点【下注 100】继续施压。';
          }
          return '顶对带同花听牌优势很大，点【下注 100】打价值！';
        case 'turn':
          if (clickedType === 'fold') {
            return '还有 9 张黑桃听坚果同花且顶对领先，点【跟注 180】看河牌！';
          }
          return '转牌先点【跟注 180】留住对手，河牌成牌后再打满价值！';
        case 'river':
          if (clickedType === 'fold') {
            return '已经是全场最大坚果同花啦！快点【All-in】收光底池！';
          }
          return '坚果同花只跟注太亏啦，直接点【All-in】打满价值！';
        default:
          return '试试点击带有金色提示框的推荐动作吧！';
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
