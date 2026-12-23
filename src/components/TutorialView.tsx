import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  GraduationCap,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  applyAction,
  getLegalActions,
  type ActionType,
  type GameState,
  type GameVariant,
  type PlayerActionInput,
} from '../engine';
import { useLocale } from '../i18n';
import { getPhaseLabel } from '../lib/phaseLabels';
import { AllInHoverSparks, AllInTableVfxOverlay, useAllInTableVfx } from './AllInVfx';
import { CardView } from './CardView';
import { ChipStack, TableRoleChip } from './ChipStack';
import { HandRankings } from './HandRankings';
import {
  cardKey,
  evaluateHeroLiveHand,
  evaluateQuizQuestion,
  getLessonConfig,
  PRACTICE_LESSONS,
  QUIZ_QUESTIONS,
  translateHandName,
  TUTORIAL_HERO_ID,
  type LessonCoachGuidance,
  type LessonId,
} from './tutorialData';
import {
  DEFAULT_TUTORIAL_PROGRESS,
  loadTutorialProgress,
  saveTutorialProgress,
  type TutorialProgress,
} from './tutorialProgress';
import { TutorialSandbox } from './TutorialSandbox';

interface TutorialViewProps {
  onBack: () => void;
  onStartGame: () => void;
}

export type TutorialStage = 'practice' | 'sandbox' | 'quiz' | 'rankings';

export function createScriptedPracticeState(): GameState {
  return getLessonConfig(3).createInitialState();
}

export function getCoachGuidance(state: GameState): LessonCoachGuidance | null {
  return getLessonConfig(3).getGuidance(state);
}

const PRACTICE_OPPONENT_COORDS = [
  { left: 22, top: 18, betOffsetX: 20, betOffsetY: 30 },
  { left: 78, top: 18, betOffsetX: -20, betOffsetY: 30 },
] as const;

export function TutorialView({ onBack, onStartGame }: TutorialViewProps) {
  const { locale, t } = useLocale();
  const [stage, setStage] = useState<TutorialStage>('practice');
  const [selectedVariant, setSelectedVariant] = useState<GameVariant>('standard');
  const [progress, setProgress] = useState<TutorialProgress>(DEFAULT_TUTORIAL_PROGRESS);

  // Stage 3: Lightning Quiz state
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedQuizSide, setSelectedQuizSide] = useState<'left' | 'right' | null>(null);

  // Stage 1: 3-Lesson Progressive Practice state
  const [lessonId, setLessonId] = useState<LessonId>(1);
  const [practiceState, setPracticeState] = useState<GameState>(() =>
    getLessonConfig(1).createInitialState()
  );
  const [isAnimatingBots, setIsAnimatingBots] = useState(false);
  const [lessonComplete, setLessonComplete] = useState(false);
  const [wrongActionMessage, setWrongActionMessage] = useState<string | null>(null);
  const [allInHovered, setAllInHovered] = useState(false);
  const [spotlightEnabled, setSpotlightEnabled] = useState(true);

  const timersRef = useRef<number[]>([]);
  const activeAllInVfx = useAllInTableVfx(
    stage === 'practice' ? practiceState.lastAction : null,
    practiceState.handNumber
  );

  useEffect(() => {
    let mounted = true;
    void loadTutorialProgress().then((loaded) => {
      if (mounted) {
        setProgress(loaded);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const persistProgressUpdate = (updater: (prev: TutorialProgress) => TutorialProgress) => {
    setProgress((prev) => {
      const next = updater(prev);
      void saveTutorialProgress(next);
      return next;
    });
  };

  const clearScheduledTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearScheduledTimers();
    };
  }, []);

  const startLesson = (targetId: LessonId) => {
    clearScheduledTimers();
    setLessonId(targetId);
    setPracticeState(getLessonConfig(targetId).createInitialState());
    setIsAnimatingBots(false);
    setLessonComplete(false);
    setWrongActionMessage(null);
    setAllInHovered(false);
  };

  const switchStage = (nextStage: TutorialStage) => {
    clearScheduledTimers();
    setWrongActionMessage(null);
    setAllInHovered(false);
    setIsAnimatingBots(false);
    if (stage === 'rankings' && nextStage !== 'rankings') {
      persistProgressUpdate((prev) => ({ ...prev, rankingsViewed: true }));
    }
    setStage(nextStage);
  };

  const handleEnterSandboxFromRankings = () => {
    persistProgressUpdate((prev) => ({ ...prev, rankingsViewed: true }));
    setStage('sandbox');
  };

  const handleEnterSandboxFromQuiz = () => {
    persistProgressUpdate((prev) => ({ ...prev, quizCompleted: true }));
    setStage('sandbox');
  };

  const handleSandboxHandCompleted = () => {
    persistProgressUpdate((prev) => ({
      ...prev,
      sandboxHandsPlayed: (prev.sandboxHandsPlayed ?? 0) + 1,
    }));
  };

  const scheduleStep = (delayMs: number, fn: () => void) => {
    const id = window.setTimeout(fn, delayMs);
    timersRef.current.push(id);
  };

  const currentLesson = getLessonConfig(lessonId);

  const executeRecommendedAction = (input: PlayerActionInput) => {
    if (isAnimatingBots || practiceState.activePlayerId !== TUTORIAL_HERO_ID) return;

    setWrongActionMessage(null);
    setAllInHovered(false);
    const streetAtClick = practiceState.phase;
    let nextState = applyAction(practiceState, TUTORIAL_HERO_ID, input);
    setPracticeState(nextState);

    // Lesson 2 completes immediately upon Hero's disciplined fold
    if (lessonId === 2 && input.type === 'fold') {
      persistProgressUpdate((prev) => ({
        ...prev,
        completedLessons: Array.from(new Set([...prev.completedLessons, 2])).sort((a, b) => a - b),
      }));
      setLessonComplete(true);
      return;
    }

    const followUps = currentLesson.getBotFollowUps(streetAtClick);
    if (followUps.length === 0) {
      if (nextState.phase === 'showdown') {
        persistProgressUpdate((prev) => ({
          ...prev,
          completedLessons: Array.from(new Set([...prev.completedLessons, lessonId])).sort(
            (a, b) => a - b
          ),
        }));
        scheduleStep(650, () => {
          setLessonComplete(true);
        });
      }
      return;
    }

    setIsAnimatingBots(true);
    followUps.forEach((step, idx) => {
      const isLast = idx === followUps.length - 1;
      scheduleStep(step.delayMs, () => {
        nextState = applyAction(nextState, step.playerId, step.input);
        setPracticeState(nextState);
        if (isLast) {
          setIsAnimatingBots(false);
          if (nextState.phase === 'showdown') {
            persistProgressUpdate((prev) => ({
              ...prev,
              completedLessons: Array.from(new Set([...prev.completedLessons, lessonId])).sort(
                (a, b) => a - b
              ),
            }));
            scheduleStep(650, () => {
              setLessonComplete(true);
            });
          }
        }
      });
    });
  };

  const handlePracticeButtonClick = (
    clickedType: ActionType,
    guidance: LessonCoachGuidance | null
  ) => {
    if (isAnimatingBots || !guidance || practiceState.activePlayerId !== TUTORIAL_HERO_ID) {
      return;
    }
    if (clickedType === guidance.recommended) {
      executeRecommendedAction(guidance.actionInput);
      return;
    }
    setWrongActionMessage(currentLesson.getWrongActionHint(practiceState, clickedType));
  };

  const allLessonsCompleted =
    progress.completedLessons.includes(1) &&
    progress.completedLessons.includes(2) &&
    progress.completedLessons.includes(3);

  const activeQuiz = QUIZ_QUESTIONS[quizIndex] ?? QUIZ_QUESTIONS[0];
  const quizEval = useMemo(() => evaluateQuizQuestion(activeQuiz), [activeQuiz]);

  const handleSelectQuizSide = (side: 'left' | 'right') => {
    if (selectedQuizSide !== null) return;
    setSelectedQuizSide(side);
    if (quizIndex === QUIZ_QUESTIONS.length - 1) {
      persistProgressUpdate((prev) => ({ ...prev, quizCompleted: true }));
    }
  };

  const handleNextQuiz = () => {
    if (quizIndex < QUIZ_QUESTIONS.length - 1) {
      setQuizIndex((i) => i + 1);
      setSelectedQuizSide(null);
    } else {
      handleEnterSandboxFromQuiz();
    }
  };

  const sandboxCompleted = (progress.sandboxHandsPlayed ?? 0) >= 1;

  // Top Shared Navigation Header + 4-Stage Pills
  const renderHeader = () => (
    <header className="relative z-30 shrink-0 border-b border-white/10 bg-slate-950/95 px-2.5 pb-2 pt-2 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            clearScheduledTimers();
            onBack();
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-100 backdrop-blur-md transition hover:bg-white/15 active:scale-[0.98]"
        >
          <ArrowLeft className="h-3 w-3" />
          <span>{t('common.back')}</span>
        </button>

        <div className="flex min-w-0 items-center gap-1.5">
          <GraduationCap className="h-4 w-4 shrink-0 text-amber-300" />
          <h1 className="truncate text-sm font-extrabold tracking-tight text-white">
            {t('tutorial.title')}
          </h1>
        </div>

        {stage === 'practice' ? (
          <button
            type="button"
            onClick={() => startLesson(lessonId)}
            aria-label={t('tutorial.restartAria')}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-white/15 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{t('tutorial.restart')}</span>
          </button>
        ) : (
          <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-emerald-300">
            {stage === 'sandbox' ? '2 / 4' : stage === 'quiz' ? '3 / 4' : '4 / 4'}
          </span>
        )}
      </div>

      {/* 4 Clickable Stage Pills with Progress Checkmarks */}
      <nav
        aria-label={t('tutorial.stagesAria')}
        className="mt-2 grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-white/[0.06] p-1 backdrop-blur-md"
      >
        {(
          [
            { id: 'practice', label: t('tutorial.stagePractice'), done: allLessonsCompleted },
            { id: 'sandbox', label: t('tutorial.stageSandbox'), done: sandboxCompleted },
            { id: 'quiz', label: t('tutorial.stageQuiz'), done: progress.quizCompleted },
            { id: 'rankings', label: t('tutorial.stageRankings'), done: progress.rankingsViewed },
          ] as const
        ).map((pill) => {
          const isActive = stage === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => switchStage(pill.id)}
              className={`flex min-w-0 items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[10.5px] font-bold transition ${
                isActive
                  ? 'border border-amber-400/55 bg-amber-400/20 text-amber-200 shadow-sm'
                  : 'border border-transparent text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
              }`}
            >
              <span className="truncate">{pill.label}</span>
              {pill.done && (
                <Check
                  aria-label={t('tutorial.doneAria')}
                  className="h-2.5 w-2.5 shrink-0 text-emerald-400"
                  strokeWidth={3}
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );

  // ============================================================================
  // Stage 2: Live AI Coach Practice Sandbox
  // ============================================================================
  if (stage === 'sandbox') {
    return (
      <div className="relative flex h-screen w-full flex-col overflow-x-hidden bg-slate-950 text-slate-100">
        {renderHeader()}
        <TutorialSandbox onHandCompleted={handleSandboxHandCompleted} />
      </div>
    );
  }

  // ============================================================================
  // Stage 4: Hand Rankings Quick Reference
  // ============================================================================
  if (stage === 'rankings') {
    return (
      <div className="relative flex h-screen w-full flex-col overflow-x-hidden bg-slate-950 text-slate-100">
        {renderHeader()}

        <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-emerald-950/60 via-slate-950 to-slate-950 px-3 py-2.5">
          {/* Compact Standard / Short Deck Toggle */}
          <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.06] p-1 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setSelectedVariant('standard')}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                selectedVariant === 'standard'
                  ? 'border border-emerald-400/50 bg-emerald-500/25 text-emerald-200 shadow-sm'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('lobby.variantStandard')}
            </button>
            <button
              type="button"
              onClick={() => setSelectedVariant('short_deck')}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                selectedVariant === 'short_deck'
                  ? 'border border-amber-400/55 bg-amber-500/25 text-amber-200 shadow-sm'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('lobby.variantShortDeck')}
            </button>
          </div>

          <HandRankings variant={selectedVariant} />
        </main>

        <footer className="shrink-0 border-t border-white/10 bg-slate-950/95 px-3 py-2.5 backdrop-blur-md">
          <button
            type="button"
            onClick={handleEnterSandboxFromRankings}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-amber-400 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
          >
            <span>{t('tutorial.goToSandbox')}</span>
          </button>
        </footer>
      </div>
    );
  }

  // ============================================================================
  // Stage 2: "哪边赢？" 4-Question Lightning Quiz
  // ============================================================================
  if (stage === 'quiz') {
    const isAnswered = selectedQuizSide !== null;
    const isCorrect = selectedQuizSide === quizEval.winner;
    const leftHandZh = translateHandName(quizEval.leftEval.handName);
    const rightHandZh = translateHandName(quizEval.rightEval.handName);
    const winningHandZh = translateHandName(quizEval.winningEval.handName);

    return (
      <div className="relative flex h-screen w-full flex-col overflow-x-hidden bg-slate-950 text-slate-100">
        {renderHeader()}

        <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-emerald-950/60 via-slate-950 to-slate-950 px-3 py-2.5">
          <div className="flex flex-col gap-2.5">
            {/* Progress + Variant + Topic Tag */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                    activeQuiz.variant === 'short_deck'
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                      : 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200'
                  }`}
                >
                  {activeQuiz.variant === 'short_deck'
                    ? t('lobby.variantShortDeck')
                    : t('lobby.variantStandard')}
                </span>
                <span className="truncate rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                  {t(activeQuiz.badgeKey)}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <div className="flex items-center gap-1">
                  {QUIZ_QUESTIONS.map((q, idx) => (
                    <span
                      key={q.id}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === quizIndex
                          ? 'w-4 bg-amber-400'
                          : idx < quizIndex
                            ? 'w-1.5 bg-emerald-400'
                            : 'w-1.5 bg-white/20'
                      }`}
                    />
                  ))}
                </div>
                <span className="font-mono text-[11px] font-bold tabular-nums text-amber-300">
                  {quizIndex + 1} / {QUIZ_QUESTIONS.length}
                </span>
              </div>
            </div>

            {/* Prompt Title */}
            <div className="text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/80">
                {t('tutorial.quizKicker')}
              </p>
              <h2 className="mt-0.5 text-sm font-extrabold text-white">
                {t(activeQuiz.titleKey)}
              </h2>
            </div>

            {/* 5 Community Cards on Emerald Felt Strip */}
            <section className="rounded-2xl border border-emerald-400/25 bg-gradient-to-b from-emerald-900/45 to-emerald-950/65 px-2.5 py-2.5 shadow-inner backdrop-blur-md">
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-emerald-200/80">
                <span>{t('tutorial.communityCards5')}</span>
                {isAnswered && (
                  <span className="text-amber-300">{t('tutorial.goldFrameHint')}</span>
                )}
              </div>
              <div className="flex items-center justify-center gap-1.5">
                {activeQuiz.board.map((card, idx) => {
                  const key = cardKey(card);
                  const inBestFive = isAnswered && quizEval.winningCardKeys.has(key);
                  const unused = isAnswered && !quizEval.winningCardKeys.has(key);
                  return (
                    <CardView
                      key={`${activeQuiz.id}-board-${idx}`}
                      card={card}
                      size="sm"
                      highlighted={inBestFive}
                      dimmed={unused}
                    />
                  );
                })}
              </div>
            </section>

            {/* Side-by-Side Selectable Hole Card Containers */}
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    side: 'left' as const,
                    label: t('tutorial.leftHand'),
                    pickLabel: t('tutorial.pickLeft'),
                    cards: activeQuiz.leftHand,
                    handZh: leftHandZh,
                  },
                  {
                    side: 'right' as const,
                    label: t('tutorial.rightHand'),
                    pickLabel: t('tutorial.pickRight'),
                    cards: activeQuiz.rightHand,
                    handZh: rightHandZh,
                  },
                ] as const
              ).map((option) => {
                const isWinner = isAnswered && quizEval.winner === option.side;
                const isPicked = selectedQuizSide === option.side;
                const isWrongPick = isAnswered && isPicked && !isWinner;

                let cardContainerStyle =
                  'border-white/15 bg-white/[0.07] hover:border-amber-400/60 hover:bg-white/[0.11]';
                if (isWinner && isPicked) {
                  cardContainerStyle = 'border-emerald-400/80 bg-emerald-500/15';
                } else if (isWinner) {
                  cardContainerStyle = 'border-amber-400/80 bg-amber-500/15';
                } else if (isWrongPick) {
                  cardContainerStyle = 'border-rose-400/80 bg-rose-500/15';
                } else if (isAnswered) {
                  cardContainerStyle = 'border-white/10 bg-white/[0.03] opacity-75';
                }

                return (
                  <button
                    key={option.side}
                    type="button"
                    disabled={isAnswered}
                    onClick={() => handleSelectQuizSide(option.side)}
                    className={`flex flex-col items-center gap-2 rounded-2xl border p-2.5 text-center backdrop-blur-md transition active:scale-[0.98] ${cardContainerStyle}`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-bold text-white">{option.label}</span>
                      {isAnswered && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                            isWinner
                              ? 'bg-amber-400/25 text-amber-200'
                              : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {option.handZh}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-center gap-1.5 py-0.5">
                      {option.cards.map((card, cIdx) => {
                        const key = cardKey(card);
                        const inBestFive = isWinner && quizEval.winningCardKeys.has(key);
                        const shouldDim =
                          isAnswered && (!isWinner || !quizEval.winningCardKeys.has(key));
                        return (
                          <CardView
                            key={`${activeQuiz.id}-${option.side}-${cIdx}`}
                            card={card}
                            size="md"
                            highlighted={inBestFive}
                            dimmed={shouldDim}
                          />
                        );
                      })}
                    </div>

                    <span
                      className={`w-full rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                        !isAnswered
                          ? 'border border-white/15 bg-white/10 text-white'
                          : isWinner
                            ? 'bg-emerald-500/25 text-emerald-200'
                            : isWrongPick
                              ? 'bg-rose-500/25 text-rose-200'
                              : 'bg-white/5 text-slate-400'
                      }`}
                    >
                      {!isAnswered
                        ? option.pickLabel
                        : isWinner
                          ? t('tutorial.bestHandWins')
                          : isWrongPick
                            ? t('tutorial.didNotWin')
                            : t('tutorial.lost')}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Immediate Engine-Verified Feedback */}
            {isAnswered && (
              <div
                className={`space-y-2 rounded-2xl border p-3 backdrop-blur-md ${
                  isCorrect
                    ? 'border-emerald-400/45 bg-emerald-950/55'
                    : 'border-rose-400/45 bg-rose-950/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {isCorrect ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <span
                      className={`text-xs font-extrabold ${
                        isCorrect ? 'text-emerald-200' : 'text-rose-200'
                      }`}
                    >
                      {isCorrect ? t('tutorial.quizCorrect') : t('tutorial.quizWrong')}
                    </span>
                  </div>
                  <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                    {t('tutorial.winningHandLabel', { hand: winningHandZh })}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-slate-100">
                  {t(activeQuiz.oneLineReasonKey)}
                </p>

                <button
                  type="button"
                  onClick={handleNextQuiz}
                  className="flex w-full items-center justify-center rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-400/20 transition hover:bg-amber-300 active:scale-[0.99]"
                >
                  {quizIndex < QUIZ_QUESTIONS.length - 1
                    ? t('tutorial.nextQuestion')
                    : t('tutorial.goToSandbox')}
                </button>
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ============================================================================
  // Stage 3: 3-Lesson Progressive Bootcamp
  // ============================================================================
  const hero = practiceState.players.find((p) => p.id === TUTORIAL_HERO_ID)!;
  const opponents = practiceState.players.filter((p) => p.id !== TUTORIAL_HERO_ID);
  const totalPot = practiceState.pots.reduce((sum, p) => sum + p.amount, 0);
  const guidance = isAnimatingBots ? null : currentLesson.getGuidance(practiceState);
  const legal =
    !isAnimatingBots && practiceState.activePlayerId === TUTORIAL_HERO_ID
      ? getLegalActions(practiceState, TUTORIAL_HERO_ID)
      : null;

  const isShowdown = practiceState.phase === 'showdown';
  const handActive = !isShowdown && practiceState.phase !== 'waiting';
  const showdown = practiceState.showdownResult;
  const heroPayout = showdown?.totalPayouts[TUTORIAL_HERO_ID] ?? 0;
  const rawWinnerHandName =
    showdown?.handResults.find((hr) => hr.playerId === TUTORIAL_HERO_ID)?.handName ?? '';
  const winnerHandName =
    rawWinnerHandName === 'Flush'
      ? t('hand.nutFlush')
      : rawWinnerHandName
        ? translateHandName(rawWinnerHandName, locale)
        : '';

  const liveHeroEval =
    hero.status !== 'folded'
      ? evaluateHeroLiveHand(
          hero.holeCards,
          practiceState.communityCards,
          practiceState.config.variant
        )
      : null;

  const allInActor = activeAllInVfx
    ? practiceState.players.find((p) => p.id === activeAllInVfx.playerId) ?? null
    : null;
  let allInOrigin = { left: 50, top: 90 };
  if (allInActor && allInActor.id !== TUTORIAL_HERO_ID) {
    const oppIdx = opponents.findIndex((p) => p.id === allInActor.id);
    if (oppIdx >= 0) {
      allInOrigin = {
        left: PRACTICE_OPPONENT_COORDS[oppIdx].left,
        top: PRACTICE_OPPONENT_COORDS[oppIdx].top,
      };
    }
  }

  const isAllInRecommended = guidance?.recommended === 'all_in';
  const isAllInChargeActive = allInHovered && isAllInRecommended && Boolean(legal?.canAllIn);
  const holeAuraClass = isAllInChargeActive
    ? 'rounded-md ring-2 ring-amber-400/90 shadow-[0_0_16px_rgba(251,191,36,0.55)] transition-all duration-200'
    : 'rounded-md transition-all duration-200';

  const canCheckOrCall = Boolean(legal && (legal.canCheck || legal.canCall));
  const checkCallActionType: ActionType = legal?.canCheck ? 'check' : 'call';
  const isCheckCallRecommended =
    guidance?.recommended === 'check' || guidance?.recommended === 'call';
  const checkCallLabel = isCheckCallRecommended
    ? guidance.recommendedLabel
    : legal?.canCheck
      ? t('action.check')
      : legal?.canCall
        ? t('action.call', { amount: legal.callAmount })
        : t('tutorial.checkOrCall');

  const canBetOrRaise = Boolean(legal && (legal.canBet || legal.canRaise));
  const betRaiseActionType: ActionType = legal?.canBet ? 'bet' : 'raise';
  const isBetRaiseRecommended =
    guidance?.recommended === 'bet' || guidance?.recommended === 'raise';
  const betRaiseLabel = isBetRaiseRecommended ? guidance.recommendedLabel : t('tutorial.betOrRaise');

  const isFoldRecommended = guidance?.recommended === 'fold';
  const showGraduationCard = lessonComplete && lessonId === 3;
  const nextLessonId: LessonId | null = lessonId === 1 ? 2 : lessonId === 2 ? 3 : null;
  const nextLessonConfig = nextLessonId ? getLessonConfig(nextLessonId) : null;

  const canToggleSpotlight =
    lessonId === 1 &&
    !lessonComplete &&
    (practiceState.phase === 'preflop' || practiceState.phase === 'flop');

  const spotlightStep: 'preflop' | 'flop' | null =
    lessonId === 1 &&
    spotlightEnabled &&
    !isAnimatingBots &&
    !lessonComplete &&
    practiceState.activePlayerId === TUTORIAL_HERO_ID
      ? practiceState.phase === 'preflop'
        ? 'preflop'
        : practiceState.phase === 'flop'
          ? 'flop'
          : null
      : null;

  return (
    <div className="relative flex h-screen w-full flex-col overflow-x-hidden bg-slate-950 text-slate-100">
      {renderHeader()}

      {/* Compact 3-Lesson Switcher Pills */}
      <div className="relative z-30 shrink-0 border-b border-white/10 bg-slate-950/90 px-2.5 py-1.5">
        <div className="grid grid-cols-3 gap-1">
          {PRACTICE_LESSONS.map((l) => {
            const active = l.id === lessonId;
            const done = progress.completedLessons.includes(l.id);
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => startLesson(l.id)}
                className={`flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-bold transition ${
                  active
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/10 bg-white/[0.04] text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <span className="truncate">{t(l.shortTitleKey)}</span>
                {done && (
                  <Check
                    aria-label={t('tutorial.lessonDoneAria', { title: t(l.shortTitleKey) })}
                    className="h-2.5 w-2.5 shrink-0 text-emerald-400"
                    strokeWidth={3}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Emerald Felt Oval */}
      <div className="relative flex min-h-0 flex-1 w-full items-center justify-center overflow-hidden bg-slate-950 px-2 py-1.5">
        {spotlightStep !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 bg-slate-950/55 transition-opacity duration-300"
          />
        )}

        {canToggleSpotlight && (
          <button
            type="button"
            onClick={() => setSpotlightEnabled((prev) => !prev)}
            className="absolute right-2 top-1.5 z-40 rounded-full border border-white/20 bg-slate-900/80 px-2 py-0.5 text-[10px] font-semibold text-slate-200 backdrop-blur-md transition hover:border-amber-400/50 hover:text-amber-200"
          >
            {spotlightEnabled ? t('tutorial.skipSpotlight') : t('tutorial.enableSpotlight')}
          </button>
        )}

        <div className="relative h-full min-h-[220px] w-full max-w-[396px]">
          {/* Outer Rail */}
          <div
            className={`h-full w-full rounded-[104px] border border-amber-900/40 bg-gradient-to-b from-stone-800 via-neutral-900 to-stone-950 p-[6px] shadow-[0_10px_28px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.12)] ${
              activeAllInVfx ? 'animate-table-rail-allin' : ''
            }`}
          >
            <div className="h-full w-full rounded-[98px] border border-amber-400/25 p-[2px]">
              <div
                className="relative h-full w-full overflow-hidden rounded-[95px]"
                style={{
                  background:
                    'radial-gradient(ellipse at 50% 45%, #136047 0%, #0d4a36 48%, #072d20 82%, #041b13 100%)',
                }}
              >
                <div className="pointer-events-none absolute inset-3.5 rounded-[82px] border border-emerald-200/10" />

                {/* Center Felt: Lesson + Phase + Pot + 5 Community Cards + Showdown Result */}
                <div
                  className={`pointer-events-none absolute left-1/2 top-[51%] flex w-[184px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 ${
                    spotlightStep === 'flop' ? 'z-30' : 'z-10'
                  }`}
                >
                  <div className="relative z-10 flex items-center gap-1.5">
                    <span className="text-[8px] font-bold uppercase tracking-[0.14em] text-emerald-200/40">
                      {t('tutorial.lessonBadge', { id: lessonId })}
                    </span>
                    <span className="rounded bg-slate-950/55 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200/90">
                      {getPhaseLabel(practiceState.phase, locale)}
                    </span>
                  </div>

                  <div className="relative z-10">
                    <ChipStack amount={totalPot} variant="pot" />
                  </div>

                  <div
                    className={`relative flex items-center justify-center gap-[3px] transition-all duration-300 ${
                      spotlightStep === 'flop'
                        ? 'z-30 rounded-xl bg-emerald-950/75 p-1 ring-2 ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.55)] animate-spotlight-ring'
                        : 'z-10'
                    }`}
                  >
                    {[0, 1, 2, 3, 4].map((idx) => {
                      const card = practiceState.communityCards[idx] ?? null;
                      const isBestFive = Boolean(
                        card && liveHeroEval?.bestCardKeys.has(cardKey(card))
                      );
                      return (
                        <CardView
                          key={idx}
                          card={card}
                          size="sm"
                          highlighted={isBestFive}
                        />
                      );
                    })}
                  </div>

                  {isShowdown && heroPayout > 0 && (
                    <div className="relative z-10 mt-0.5 max-w-[180px] truncate rounded-full border border-amber-400/60 bg-slate-950/90 px-2.5 py-0.5 text-center text-[10px] font-bold text-amber-300 shadow-md">
                      {t('tutorial.heroWonBanner', {
                        hand: winnerHandName,
                        amount: heroPayout.toLocaleString('en-US'),
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 2 Opponent Seats (Phil Ivey & Tom Dwan) */}
          {opponents.map((player, idx) => {
            const pos = PRACTICE_OPPONENT_COORDS[idx];
            const isActiveTurn = practiceState.activePlayerId === player.id;
            const isFolded = player.status === 'folded';
            const showHoleCards = isShowdown && !isFolded && player.holeCards !== null;
            const showCardBacks = !showHoleCards && player.holeCardCount > 0 && !isFolded;
            const opponentSeatZ =
              spotlightStep === 'preflop'
                ? 'z-30'
                : spotlightStep === 'flop'
                  ? 'z-10'
                  : 'z-20';

            return (
              <div
                key={player.id}
                style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
                className={`absolute ${opponentSeatZ} -translate-x-1/2 -translate-y-1/2 transition-all`}
              >
                <div
                  className={`relative w-[82px] rounded-xl border px-1.5 py-1 backdrop-blur-md transition ${
                    player.status === 'all_in' && handActive
                      ? 'animate-seat-allin-pulse border-amber-400/90 bg-slate-900/95'
                      : isActiveTurn
                        ? 'border-emerald-400 bg-slate-900/95 ring-2 ring-emerald-400/50'
                        : isFolded
                          ? 'border-slate-700/70 bg-slate-950/70 opacity-60'
                          : 'border-slate-700/90 bg-slate-950/85 shadow-md'
                  }`}
                >
                  {(player.isDealer || player.isSmallBlind || player.isBigBlind) && (
                    <div
                      className={`absolute -right-1.5 -top-1.5 z-10 flex items-center gap-0.5 rounded-full ${
                        spotlightStep === 'preflop'
                          ? 'ring-2 ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.55)] animate-spotlight-ring'
                          : ''
                      }`}
                    >
                      {player.isDealer && <TableRoleChip role="D" />}
                      {player.isSmallBlind && <TableRoleChip role="SB" />}
                      {player.isBigBlind && <TableRoleChip role="BB" />}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-0.5">
                    <span className="min-w-0 truncate text-[10px] font-semibold text-slate-100">
                      {player.name}
                    </span>
                    <span className="shrink-0 rounded bg-slate-800 px-1 text-[8px] font-medium text-slate-400">
                      AI
                    </span>
                  </div>

                  <div className="mt-0.5 flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] font-bold tabular-nums text-emerald-300">
                      {player.stack.toLocaleString('en-US')}
                    </span>

                    <div className="flex shrink-0 items-center gap-[1.5px]">
                      {showHoleCards && player.holeCards ? (
                        <>
                          <CardView card={player.holeCards[0]} size="xs" />
                          <CardView card={player.holeCards[1]} size="xs" />
                        </>
                      ) : showCardBacks ? (
                        <>
                          <CardView hidden size="xs" />
                          <CardView hidden size="xs" />
                        </>
                      ) : null}
                    </div>
                  </div>

                  {isFolded && (
                    <div className="mt-0.5 rounded border border-slate-700 bg-slate-800/90 px-1 text-center text-[8px] font-semibold text-slate-400">
                      {t('table.statusFolded')}
                    </div>
                  )}
                  {player.status === 'all_in' && handActive && (
                    <div className="mt-0.5 rounded border border-amber-400/50 bg-amber-500/20 px-1 text-center text-[8px] font-semibold text-amber-300">
                      All-in
                    </div>
                  )}
                </div>

                {player.currentBet > 0 && (
                  <div
                    style={{
                      transform: `translate(calc(-50% + ${pos.betOffsetX}px), calc(-50% + ${pos.betOffsetY}px))`,
                    }}
                    className="pointer-events-none absolute left-1/2 top-1/2 z-30"
                  >
                    <ChipStack amount={player.currentBet} variant="bet" />
                  </div>
                )}
              </div>
            );
          })}

          {/* Hero Seat at 6 o'clock */}
          <div
            className={`absolute bottom-1 left-1/2 -translate-x-1/2 transition-all ${
              spotlightStep === 'preflop'
                ? 'z-30'
                : spotlightStep === 'flop'
                  ? 'z-10'
                  : 'z-20'
            }`}
          >
            {hero.currentBet > 0 && (
              <div className="pointer-events-none absolute -top-6 left-1/2 z-30 -translate-x-1/2">
                <ChipStack amount={hero.currentBet} variant="bet" />
              </div>
            )}

            <div
              className={`relative flex items-center gap-1.5 rounded-full border px-3 py-1 backdrop-blur-md transition ${
                spotlightStep === 'preflop'
                  ? 'border-amber-400 bg-slate-900/95 ring-2 ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.55)] animate-spotlight-ring'
                  : heroPayout > 0
                    ? 'border-amber-400 bg-amber-950/85 shadow-[0_0_14px_rgba(251,191,36,0.45)]'
                    : hero.status === 'all_in' && handActive
                      ? 'animate-seat-allin-pulse border-amber-400/90 bg-slate-900/95'
                      : practiceState.activePlayerId === TUTORIAL_HERO_ID
                        ? 'border-emerald-400 bg-slate-900/95 ring-2 ring-emerald-400/50'
                        : 'border-slate-700/90 bg-slate-950/90'
              }`}
            >
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                {t('common.you')}
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums text-amber-300">
                {hero.stack.toLocaleString('en-US')}
              </span>
              {hero.isDealer && (
                <span
                  className={
                    spotlightStep === 'preflop'
                      ? 'inline-flex rounded-full ring-2 ring-amber-300'
                      : 'inline-flex'
                  }
                >
                  <TableRoleChip role="D" />
                </span>
              )}
              {hero.isSmallBlind && <TableRoleChip role="SB" />}
              {hero.isBigBlind && <TableRoleChip role="BB" />}
              {heroPayout > 0 ? (
                <span className="font-mono text-[10px] font-bold text-amber-300">
                  +{heroPayout.toLocaleString('en-US')}
                </span>
              ) : hero.status === 'folded' ? (
                <span className="rounded border border-slate-600 bg-slate-800/90 px-1 text-[9px] font-semibold text-slate-300">
                  {t('tutorial.foldedStatus')}
                </span>
              ) : hero.status === 'all_in' && handActive ? (
                <span className="rounded border border-amber-400/50 bg-amber-500/20 px-1 text-[9px] font-semibold text-amber-300">
                  All-in
                </span>
              ) : null}
            </div>
          </div>

          {activeAllInVfx && allInActor && (
            <AllInTableVfxOverlay
              vfxKey={activeAllInVfx.key}
              playerName={allInActor.name}
              amount={activeAllInVfx.amount}
              originLeftPct={allInOrigin.left}
              originTopPct={allInOrigin.top}
            />
          )}
        </div>
      </div>

      {/* Bottom Coach Bubble + Interactive Action Controls OR Completion Banner */}
      <footer className="relative z-30 shrink-0 border-t border-emerald-900/40 bg-slate-950/95 px-2.5 py-2 backdrop-blur-md">
        {spotlightStep !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 bg-slate-950/55 transition-opacity duration-300"
          />
        )}

        {lessonComplete ? (
          showGraduationCard ? (
            <div className="space-y-2 rounded-2xl border border-amber-400/45 bg-gradient-to-br from-amber-500/15 via-emerald-950/60 to-slate-950/80 p-3 backdrop-blur-md">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 shrink-0 text-amber-400" />
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold text-amber-200">
                    {t('tutorial.graduationTitle')}
                  </h2>
                  <p className="text-[11px] text-emerald-200/90">
                    {t(currentLesson.completionMessageKey)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => switchStage('sandbox')}
                  className="flex items-center justify-center gap-1 rounded-xl border border-emerald-400/50 bg-emerald-500/20 py-2.5 text-[11px] font-extrabold text-emerald-200 transition hover:bg-emerald-500/30 active:scale-[0.98]"
                >
                  <span>{t('tutorial.goSandboxShort')}</span>
                </button>
                <button
                  type="button"
                  onClick={onStartGame}
                  className="flex items-center justify-center gap-1 rounded-xl bg-amber-400 py-2.5 text-[11px] font-extrabold text-slate-950 shadow-md shadow-amber-400/20 transition hover:bg-amber-300 active:scale-[0.98]"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>{t('tutorial.enterRealMatch')}</span>
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="flex items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/10 py-2.5 text-[11px] font-semibold text-white transition hover:bg-white/15 active:scale-[0.98]"
                >
                  <span>{t('tutorial.backToMenu')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2 rounded-2xl border border-emerald-400/40 bg-gradient-to-br from-emerald-900/45 via-slate-900/80 to-slate-950/90 p-3 backdrop-blur-md">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div className="min-w-0">
                  <h2 className="text-xs font-extrabold text-emerald-200">
                    {t(currentLesson.completionTitleKey)}
                  </h2>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-200/90">
                    {t(currentLesson.completionMessageKey)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {nextLessonConfig && (
                  <button
                    type="button"
                    onClick={() => startLesson(nextLessonConfig.id)}
                    className="flex items-center justify-center gap-1 rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-400/20 transition hover:bg-amber-300 active:scale-[0.98]"
                  >
                    <span>
                      {t('tutorial.nextLessonBtn', { title: t(nextLessonConfig.shortTitleKey) })}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => startLesson(lessonId)}
                  className="flex items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/10 py-2.5 text-xs font-semibold text-white transition hover:bg-white/15 active:scale-[0.98]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{t('tutorial.replayLesson')}</span>
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="space-y-2">
            {/* Gentle Error-Correction or Apple Frosted-Glass Coach Guidance Bubble */}
            <div
              role="status"
              aria-live="polite"
              className={`relative z-30 flex items-center gap-2 rounded-2xl border px-3 py-2 shadow-inner transition ${
                wrongActionMessage
                  ? 'border-amber-400/75 bg-amber-500/20 backdrop-blur-md'
                  : spotlightStep !== null
                    ? 'border-amber-300/60 bg-slate-900/85 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-xl'
                    : 'border-white/15 bg-white/10 backdrop-blur-md'
              }`}
            >
              {wrongActionMessage ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-300" />
              ) : (
                <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
              )}
              <p
                className={`min-w-0 flex-1 text-xs font-semibold leading-snug ${
                  wrongActionMessage ? 'text-amber-100' : 'text-slate-100'
                }`}
              >
                {wrongActionMessage
                  ? wrongActionMessage
                  : guidance
                    ? guidance.hint
                    : isShowdown
                      ? t('tutorial.settling')
                      : t('tutorial.opponentThinking')}
              </p>
              {spotlightStep !== null && !wrongActionMessage && (
                <span className="shrink-0 rounded-full border border-amber-400/45 bg-amber-400/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                  {t('tutorial.spotlightStep', { step: spotlightStep === 'preflop' ? 1 : 2 })}
                </span>
              )}
            </div>

            {/* Hero Hole Cards + Live Strength Badge + Interactive Action Buttons */}
            <div className="flex items-center gap-2">
              <div
                className={`relative flex w-[92px] shrink-0 flex-col items-center gap-1 transition-all duration-300 ${
                  spotlightStep === 'preflop'
                    ? 'z-30 rounded-xl bg-slate-950/90 p-1 ring-2 ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.55)] animate-spotlight-ring'
                    : spotlightStep === 'flop'
                      ? 'z-30 rounded-xl bg-slate-950/80 p-0.5'
                      : 'z-10'
                }`}
              >
                <div className="flex items-center gap-1">
                  {hero.holeCards && (
                    <>
                      <div className={holeAuraClass}>
                        <CardView
                          card={hero.holeCards[0]}
                          size="md"
                          highlighted={Boolean(
                            liveHeroEval?.bestCardKeys.has(cardKey(hero.holeCards[0]))
                          )}
                        />
                      </div>
                      <div className={holeAuraClass}>
                        <CardView
                          card={hero.holeCards[1]}
                          size="md"
                          highlighted={Boolean(
                            liveHeroEval?.bestCardKeys.has(cardKey(hero.holeCards[1]))
                          )}
                        />
                      </div>
                    </>
                  )}
                </div>

                {liveHeroEval ? (
                  <span
                    title={t('tutorial.currentHandTitle', { label: liveHeroEval.strengthLabel })}
                    className="max-w-full truncate rounded-full border border-amber-400/45 bg-amber-400/15 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-200"
                  >
                    {t('tutorial.currentHandLabel', { label: liveHeroEval.strengthLabel })}
                  </span>
                ) : (
                  <span className="max-w-full truncate rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-300">
                    {t('tutorial.preflopStarting')}
                  </span>
                )}
              </div>

              <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!legal?.canFold}
                  onClick={() => handlePracticeButtonClick('fold', guidance)}
                  className={`relative rounded-lg border py-2 text-xs font-bold transition ${
                    isFoldRecommended
                      ? 'z-30 border-rose-300 bg-rose-600 text-white ring-2 ring-amber-300/85 shadow-[0_0_14px_rgba(244,63,94,0.55)] hover:bg-rose-500 active:scale-[0.98]'
                      : legal?.canFold
                        ? 'z-10 border-rose-500/35 bg-rose-950/50 text-rose-200 hover:bg-rose-900/60 active:scale-[0.98]'
                        : 'z-10 border-rose-500/20 bg-rose-950/30 text-rose-200/45 opacity-45'
                  }`}
                >
                  {isFoldRecommended ? guidance?.recommendedLabel : t('action.fold')}
                </button>

                <button
                  type="button"
                  disabled={!canCheckOrCall}
                  onClick={() => handlePracticeButtonClick(checkCallActionType, guidance)}
                  className={`relative rounded-lg border py-2 text-xs font-bold transition ${
                    isCheckCallRecommended
                      ? spotlightStep !== null
                        ? 'z-30 border-sky-300 bg-sky-600 text-white ring-2 ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.55)] animate-spotlight-ring hover:bg-sky-500 active:scale-[0.98]'
                        : 'z-30 border-sky-300 bg-sky-600 text-white ring-2 ring-amber-300/80 shadow-[0_0_12px_rgba(56,189,248,0.5)] hover:bg-sky-500 active:scale-[0.98]'
                      : canCheckOrCall
                        ? 'z-10 border-sky-500/35 bg-sky-950/50 text-sky-200 hover:bg-sky-900/60 active:scale-[0.98]'
                        : 'z-10 border-sky-500/20 bg-sky-950/30 text-sky-200/45 opacity-45'
                  }`}
                >
                  {checkCallLabel}
                </button>

                <button
                  type="button"
                  disabled={!canBetOrRaise}
                  onClick={() => handlePracticeButtonClick(betRaiseActionType, guidance)}
                  className={`relative rounded-lg border py-2 text-xs font-bold transition ${
                    isBetRaiseRecommended
                      ? 'z-30 border-emerald-300 bg-emerald-600 text-white ring-2 ring-amber-300/85 shadow-[0_0_14px_rgba(16,185,129,0.55)] hover:bg-emerald-500 active:scale-[0.98]'
                      : canBetOrRaise
                        ? 'z-10 border-emerald-500/35 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/60 active:scale-[0.98]'
                        : 'z-10 border-emerald-500/20 bg-emerald-950/30 text-emerald-200/45 opacity-45'
                  }`}
                >
                  {betRaiseLabel}
                </button>

                <button
                  type="button"
                  disabled={!legal?.canAllIn}
                  onClick={() => handlePracticeButtonClick('all_in', guidance)}
                  onMouseEnter={() => isAllInRecommended && legal?.canAllIn && setAllInHovered(true)}
                  onMouseLeave={() => setAllInHovered(false)}
                  onFocus={() => isAllInRecommended && legal?.canAllIn && setAllInHovered(true)}
                  onBlur={() => setAllInHovered(false)}
                  className={`relative overflow-visible rounded-lg border py-2 text-xs font-extrabold transition ${
                    isAllInChargeActive
                      ? 'z-30 animate-allin-btn-charge border-amber-300 bg-gradient-to-r from-amber-500 via-rose-600 to-amber-500 text-white'
                      : isAllInRecommended
                        ? 'z-30 border-amber-300 bg-amber-500 text-slate-950 ring-2 ring-amber-300/85 shadow-[0_0_14px_rgba(251,191,36,0.6)] hover:bg-amber-400 active:scale-[0.98]'
                        : legal?.canAllIn
                          ? 'z-10 border-amber-500/35 bg-amber-950/50 text-amber-200 hover:bg-amber-900/60 active:scale-[0.98]'
                          : 'z-10 border-amber-500/20 bg-amber-950/30 text-amber-200/45 opacity-45'
                  }`}
                >
                  {isAllInChargeActive && <AllInHoverSparks />}
                  <span className="relative z-10">All-in</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}
