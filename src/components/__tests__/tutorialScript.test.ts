import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, setLocale } from '../../i18n';
import { applyAction, decideBotAction, evaluateBestHand, getCoachAdvice, getLegalActions, submitRunItTwiceVote } from '../../engine';
import {
  cardKey,
  evaluateHeroLiveHand,
  evaluateQuizQuestion,
  getLessonConfig,
  PRACTICE_LESSONS,
  QUIZ_QUESTIONS,
  TUTORIAL_HERO_ID,
} from '../tutorialData';
import {
  DEFAULT_TUTORIAL_PROGRESS,
  loadTutorialProgress,
  normalizeTutorialProgress,
  saveTutorialProgress,
  TUTORIAL_PROGRESS_STORAGE_KEY,
} from '../tutorialProgress';
import { createSandboxTable, SANDBOX_HERO_ID } from '../TutorialSandbox';
import { createScriptedPracticeState, getCoachGuidance } from '../TutorialView';

describe('Tutorial Academy: 4-Scenario Lightning Quiz (QUIZ_QUESTIONS)', () => {
  it('verifies all 4 quiz answers and best-5 highlights directly against evaluateBestHand', () => {
    expect(QUIZ_QUESTIONS).toHaveLength(4);

    for (const q of QUIZ_QUESTIONS) {
      // Ensure all 9 cards in each quiz scenario are unique
      const allKeys = [...q.board, ...q.leftHand, ...q.rightHand].map(cardKey);
      expect(new Set(allKeys).size).toBe(9);

      const leftEval = evaluateBestHand(q.leftHand, q.board, q.variant);
      const rightEval = evaluateBestHand(q.rightHand, q.board, q.variant);
      const result = evaluateQuizQuestion(q);

      const expectedWinner: 'left' | 'right' =
        leftEval.score > rightEval.score ? 'left' : 'right';
      expect(q.expectedWinner).toBe(expectedWinner);
      expect(result.winner).toBe(q.expectedWinner);
      expect(result.winningCardKeys.size).toBe(5);
    }

    // Q1: Standard 7-pick-5 Flush (1 hole card 9♥ + 4 board hearts) beats Three of a Kind
    const q1 = evaluateQuizQuestion(QUIZ_QUESTIONS[0]);
    expect(QUIZ_QUESTIONS[0].variant).toBe('standard');
    expect(q1.winner).toBe('left');
    expect(q1.leftEval.handName).toBe('Flush');
    expect(q1.rightEval.handName).toBe('Three of a Kind');
    expect(q1.winningCardKeys.has('9-hearts')).toBe(true);
    expect(q1.winningCardKeys.has('3-clubs')).toBe(false);

    // Q2: Standard Kicker comparison (A♠ K♦ beats A♥ 9♣)
    const q2 = evaluateQuizQuestion(QUIZ_QUESTIONS[1]);
    expect(QUIZ_QUESTIONS[1].variant).toBe('standard');
    expect(q2.winner).toBe('left');
    expect(q2.leftEval.handName).toBe('Pair');
    expect(q2.rightEval.handName).toBe('Pair');
    expect(q2.winningCardKeys.has('K-diamonds')).toBe(true);

    // Q3: Short Deck 6+ Flush > Full House
    const q3 = evaluateQuizQuestion(QUIZ_QUESTIONS[2]);
    expect(QUIZ_QUESTIONS[2].variant).toBe('short_deck');
    expect(q3.winner).toBe('right');
    expect(q3.rightEval.handName).toBe('Flush');
    expect(q3.leftEval.handName).toBe('Full House');

    // Q4: Short Deck 6+ A-6-7-8-9 straight beats Three of a Kind
    const q4 = evaluateQuizQuestion(QUIZ_QUESTIONS[3]);
    expect(QUIZ_QUESTIONS[3].variant).toBe('short_deck');
    expect(q4.winner).toBe('left');
    expect(q4.leftEval.handName).toBe('Straight');
    expect(q4.rightEval.handName).toBe('Three of a Kind');
  });
});

describe('Tutorial Academy: 3-Lesson Progressive Bootcamp (PRACTICE_LESSONS)', () => {
  beforeEach(() => {
    setLocale('zh-CN', { persist: false });
  });
  afterEach(() => {
    setLocale(DEFAULT_LOCALE, { persist: false });
  });
  it('Lesson 1 (blinds_check_call): teaches D/SB/BB blinds, free check with gentle fold correction, and Two Pair call victory', () => {
    const lesson1 = getLessonConfig(1);
    expect(lesson1.slug).toBe('blinds_check_call');

    let state = lesson1.createInitialState();
    const hero = state.players.find((p) => p.id === TUTORIAL_HERO_ID)!;
    const phil = state.players.find((p) => p.id === 'tutorial-phil')!;
    const tom = state.players.find((p) => p.id === 'tutorial-tom')!;
    expect(hero.isDealer).toBe(true);
    expect(phil.isSmallBlind).toBe(true);
    expect(phil.currentBet).toBe(10);
    expect(tom.isBigBlind).toBe(true);
    expect(tom.currentBet).toBe(20);

    // Preflop: Call 20
    const preflopGuide = lesson1.getGuidance(state)!;
    expect(preflopGuide.recommended).toBe('call');
    expect(getLegalActions(state, TUTORIAL_HERO_ID).callAmount).toBe(20);
    state = applyAction(state, TUTORIAL_HERO_ID, preflopGuide.actionInput);
    for (const step of lesson1.getBotFollowUps('preflop')) {
      state = applyAction(state, step.playerId, step.input);
    }

    // Flop: Free Check available; clicking Fold shows exact gentle prompt
    expect(state.phase).toBe('flop');
    expect(getLegalActions(state, TUTORIAL_HERO_ID).canCheck).toBe(true);
    expect(lesson1.getWrongActionHint(state, 'fold')).toBe(
      '别急！当前没人下注，点【过牌】免费看下一张牌哦'
    );
    const flopLive = evaluateHeroLiveHand(
      state.players.find((p) => p.id === TUTORIAL_HERO_ID)!.holeCards,
      state.communityCards
    );
    expect(flopLive?.strengthLabel).toBe('一对 Q');
    expect(flopLive?.bestCardKeys.size).toBe(5);

    const flopGuide = lesson1.getGuidance(state)!;
    expect(flopGuide.recommended).toBe('check');
    state = applyAction(state, TUTORIAL_HERO_ID, flopGuide.actionInput);
    for (const step of lesson1.getBotFollowUps('flop')) {
      state = applyAction(state, step.playerId, step.input);
    }

    // Turn: Two Pair -> Call 40
    expect(state.phase).toBe('turn');
    const turnLive = evaluateHeroLiveHand(
      state.players.find((p) => p.id === TUTORIAL_HERO_ID)!.holeCards,
      state.communityCards
    );
    expect(turnLive?.strengthLabel).toBe('两对 Q&J');
    const turnGuide = lesson1.getGuidance(state)!;
    expect(turnGuide.recommended).toBe('call');
    expect(getLegalActions(state, TUTORIAL_HERO_ID).callAmount).toBe(40);
    state = applyAction(state, TUTORIAL_HERO_ID, turnGuide.actionInput);
    for (const step of lesson1.getBotFollowUps('turn')) {
      state = applyAction(state, step.playerId, step.input);
    }

    // River: Call 60 -> Showdown Two Pair victory
    expect(state.phase).toBe('river');
    const riverGuide = lesson1.getGuidance(state)!;
    expect(riverGuide.recommended).toBe('call');
    expect(getLegalActions(state, TUTORIAL_HERO_ID).callAmount).toBe(60);
    state = applyAction(state, TUTORIAL_HERO_ID, riverGuide.actionInput);

    expect(state.phase).toBe('showdown');
    expect(state.showdownResult?.totalPayouts[TUTORIAL_HERO_ID]).toBe(260);
    const heroHand = state.showdownResult?.handResults.find(
      (hr) => hr.playerId === TUTORIAL_HERO_ID
    );
    expect(heroHand?.handName).toBe('Two Pair');
  });

  it('Lesson 2 (disciplined_fold): faces heavy raise on scary board, corrects call/all-in gently, and preserves chips on fold', () => {
    const lesson2 = getLessonConfig(2);
    expect(lesson2.slug).toBe('disciplined_fold');

    let state = lesson2.createInitialState();
    expect(state.phase).toBe('flop');
    expect(state.activePlayerId).toBe(TUTORIAL_HERO_ID);

    const legal = getLegalActions(state, TUTORIAL_HERO_ID);
    expect(legal.canFold).toBe(true);
    expect(legal.canCall).toBe(true);
    expect(legal.callAmount).toBe(320);

    const live = evaluateHeroLiveHand(
      state.players.find((p) => p.id === TUTORIAL_HERO_ID)!.holeCards,
      state.communityCards
    );
    expect(live?.evaluated.handName).toBe('High Card');

    expect(lesson2.getWrongActionHint(state, 'call')).toBe(
      '等一下！对手重注且我们仅高牌落后，试试【弃牌】保住筹码吧'
    );
    expect(lesson2.getWrongActionHint(state, 'all_in')).toBe(
      '等一下！对手重注且我们仅高牌落后，试试【弃牌】保住筹码吧'
    );

    const guide = lesson2.getGuidance(state)!;
    expect(guide.recommended).toBe('fold');
    state = applyAction(state, TUTORIAL_HERO_ID, guide.actionInput);
    const heroAfterFold = state.players.find((p) => p.id === TUTORIAL_HERO_ID)!;
    expect(heroAfterFold.status).toBe('folded');
    expect(heroAfterFold.stack).toBe(980);
  });

  it('Lesson 3 (value_allin) & backwards-compatible exports: plays through to nut flush all-in victory', () => {
    let state = createScriptedPracticeState();

    // Step 1: Preflop (Hero raises to 60)
    const preflopCoach = getCoachGuidance(state);
    expect(preflopCoach?.recommended).toBe('raise');
    expect(getLegalActions(state, TUTORIAL_HERO_ID).canRaise).toBe(true);
    state = applyAction(state, TUTORIAL_HERO_ID, preflopCoach!.actionInput);
    state = applyAction(state, 'tutorial-phil', { type: 'call' });
    state = applyAction(state, 'tutorial-tom', { type: 'call' });
    state = applyAction(state, 'tutorial-phil', { type: 'check' });
    state = applyAction(state, 'tutorial-tom', { type: 'check' });

    // Step 2: Flop (K♦ 8♠ 3♠, Hero bets 100)
    expect(state.phase).toBe('flop');
    const flopLive = evaluateHeroLiveHand(
      state.players.find((p) => p.id === TUTORIAL_HERO_ID)!.holeCards,
      state.communityCards
    );
    expect(flopLive?.strengthLabel).toBe('一对 K · 同花听牌');

    const flopCoach = getCoachGuidance(state);
    expect(flopCoach?.recommended).toBe('bet');
    expect(getLegalActions(state, TUTORIAL_HERO_ID).canBet).toBe(true);
    state = applyAction(state, TUTORIAL_HERO_ID, flopCoach!.actionInput);
    state = applyAction(state, 'tutorial-phil', { type: 'call' });
    state = applyAction(state, 'tutorial-tom', { type: 'fold' });
    state = applyAction(state, 'tutorial-phil', { type: 'bet', amount: 180 });

    // Step 3: Turn (2♣, Hero calls 180)
    expect(state.phase).toBe('turn');
    const turnCoach = getCoachGuidance(state);
    expect(turnCoach?.recommended).toBe('call');
    expect(getLegalActions(state, TUTORIAL_HERO_ID).callAmount).toBe(180);
    state = applyAction(state, TUTORIAL_HERO_ID, turnCoach!.actionInput);
    state = applyAction(state, 'tutorial-phil', { type: 'bet', amount: 220 });

    // Step 4: River (7♠ completing Nut Flush, Hero goes All-in)
    expect(state.phase).toBe('river');
    const riverLive = evaluateHeroLiveHand(
      state.players.find((p) => p.id === TUTORIAL_HERO_ID)!.holeCards,
      state.communityCards
    );
    expect(riverLive?.strengthLabel).toBe('坚果同花');
    expect(riverLive?.bestCardKeys.size).toBe(5);

    const riverCoach = getCoachGuidance(state);
    expect(riverCoach?.recommended).toBe('all_in');
    expect(getLegalActions(state, TUTORIAL_HERO_ID).canAllIn).toBe(true);
    state = applyAction(state, TUTORIAL_HERO_ID, riverCoach!.actionInput);
    expect(state.lastAction).toEqual({
      playerId: TUTORIAL_HERO_ID,
      type: 'all_in',
      amount: 660,
      street: 'river',
    });

    // Phil calls -> Showdown victory
    state = applyAction(state, 'tutorial-phil', { type: 'call' });
    expect(state.phase).toBe('showdown');
    expect(state.showdownResult?.totalPayouts[TUTORIAL_HERO_ID]).toBe(2060);
    const heroHand = state.showdownResult?.handResults.find(
      (hr) => hr.playerId === TUTORIAL_HERO_ID
    );
    expect(heroHand?.handName).toBe('Flush');
  });

  it('contains zero currency symbols across all tutorial quiz and lesson copy', () => {
    const serialized = JSON.stringify({
      quizzes: QUIZ_QUESTIONS,
      lessons: PRACTICE_LESSONS.map((l) => ({
        title: l.title,
        shortTitle: l.shortTitle,
        subtitle: l.subtitle,
        completionTitle: l.completionTitle,
        completionMessage: l.completionMessage,
      })),
    });
    expect(serialized).not.toMatch(/[\u0024\u00A5]/);
  });
});

describe('Tutorial Academy: Progress Persistence (tutorialProgress)', () => {
  const originalChrome = (globalThis as Record<string, unknown>).chrome;
  const originalLocalStorage = (globalThis as Record<string, unknown>).localStorage;

  afterEach(() => {
    (globalThis as Record<string, unknown>).chrome = originalChrome;
    (globalThis as Record<string, unknown>).localStorage = originalLocalStorage;
  });

  it('normalizes malformed or duplicate progress records cleanly', () => {
    expect(normalizeTutorialProgress(null)).toEqual(DEFAULT_TUTORIAL_PROGRESS);
    expect(
      normalizeTutorialProgress({
        rankingsViewed: 1,
        quizCompleted: true,
        completedLessons: [3, 1, 3, 99, -1, '2'],
      })
    ).toEqual({
      rankingsViewed: true,
      quizCompleted: true,
      completedLessons: [1, 3],
    });
  });

  it('saves and loads via window.orca.storage when available', async () => {
    const mem = new Map<string, unknown>();
    (globalThis as Record<string, unknown>).orca = {
      storage: {
        get: async (key: string) => (mem.has(key) ? mem.get(key) : null),
        set: async (key: string, value: unknown) => {
          mem.set(key, value);
        },
        delete: async (key: string) => {
          mem.delete(key);
        },
      },
    };

    await saveTutorialProgress({
      rankingsViewed: true,
      quizCompleted: true,
      completedLessons: [2, 1],
    });

    const loaded = await loadTutorialProgress();
    expect(loaded).toEqual({
      rankingsViewed: true,
      quizCompleted: true,
      completedLessons: [1, 2],
    });
    delete (globalThis as Record<string, unknown>).orca;
  });

  it('falls back to localStorage when window.orca.storage is unavailable', async () => {
    delete (globalThis as Record<string, unknown>).orca;
    const store = new Map<string, string>();
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    await saveTutorialProgress({
      rankingsViewed: true,
      quizCompleted: false,
      completedLessons: [1, 2, 3],
    });

    expect(store.has(TUTORIAL_PROGRESS_STORAGE_KEY)).toBe(true);
    const loaded = await loadTutorialProgress();
    expect(loaded).toEqual({
      rankingsViewed: true,
      quizCompleted: false,
      completedLessons: [1, 2, 3],
    });
  });

  it('remains backwards-compatible with V6.1 saved JSON lacking sandboxHandsPlayed and normalizes sandboxHandsPlayed', async () => {
    delete (globalThis as Record<string, unknown>).chrome;
    const store = new Map<string, string>();
    store.set(
      TUTORIAL_PROGRESS_STORAGE_KEY,
      JSON.stringify({
        rankingsViewed: true,
        quizCompleted: true,
        completedLessons: [1],
      })
    );
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    const legacyLoaded = await loadTutorialProgress();
    expect(legacyLoaded.rankingsViewed).toBe(true);
    expect(legacyLoaded.quizCompleted).toBe(true);
    expect(legacyLoaded.completedLessons).toEqual([1]);
    expect(legacyLoaded.sandboxHandsPlayed ?? 0).toBe(0);

    expect(
      normalizeTutorialProgress({
        rankingsViewed: false,
        quizCompleted: false,
        completedLessons: [],
        sandboxHandsPlayed: -3,
      }).sandboxHandsPlayed
    ).toBe(0);

    await saveTutorialProgress({
      rankingsViewed: true,
      quizCompleted: false,
      completedLessons: [1, 2],
      sandboxHandsPlayed: 4,
    });
    const updatedLoaded = await loadTutorialProgress();
    expect(updatedLoaded.sandboxHandsPlayed).toBe(4);
  });
});

describe('Tutorial Academy: Live Real-Engine Practice Sandbox (TutorialSandbox)', () => {
  it('creates 3-player standard & short_deck tables and plays a full hand with AI Coach advice', () => {
    for (const variant of ['standard', 'short_deck'] as const) {
      let state = createSandboxTable(variant);
      expect(state.config.variant).toBe(variant);
      expect(state.players).toHaveLength(3);
      expect(state.phase).toBe('preflop');

      let steps = 0;
      while (state.phase !== 'showdown') {
        steps++;
        expect(steps).toBeLessThan(100);
        const prompt = state.runItTwicePrompt;
        if (prompt && prompt.resolvedRuns === undefined) {
          for (const id of prompt.eligiblePlayerIds) {
            if (prompt.votes[id] === undefined) {
              state = submitRunItTwiceVote(state, id, 1);
            }
          }
          continue;
        }
        if (!state.activePlayerId) break;
        const actor = state.activePlayerId;
        if (actor === SANDBOX_HERO_ID) {
          const advice = getCoachAdvice(state, SANDBOX_HERO_ID);
          expect(getLegalActions(state, SANDBOX_HERO_ID).allowedActions).toContain(
            advice.recommendedAction.type
          );
          state = applyAction(state, SANDBOX_HERO_ID, advice.recommendedAction);
        } else {
          const botAction = decideBotAction(state, actor);
          state = applyAction(state, actor, botAction);
        }
      }

      expect(state.phase).toBe('showdown');
      expect(state.players.reduce((sum, p) => sum + p.stack, 0)).toBe(3000);
    }
  });
});
