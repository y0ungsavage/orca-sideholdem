import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Play, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import {
  applyAction,
  createDeck,
  createTable,
  getLegalActions,
  startHand,
  type Card,
  type GameState,
  type GameVariant,
  type PlayerActionInput,
} from '../engine';
import { AllInHoverSparks, AllInTableVfxOverlay, useAllInTableVfx } from './AllInVfx';
import { CardView } from './CardView';
import { ChipStack, TableRoleChip } from './ChipStack';
import { HandRankings } from './HandRankings';

interface TutorialViewProps {
  onBack: () => void;
  onStartGame: () => void;
}

type TutorialStep = 'rankings' | 'practice';

const HERO_ID = 'tutorial-hero';
const PHIL_ID = 'tutorial-phil';
const TOM_ID = 'tutorial-tom';

const HERO_HOLE: [Card, Card] = [
  { rank: 'A', suit: 'spades' },
  { rank: 'K', suit: 'spades' },
];
const PHIL_HOLE: [Card, Card] = [
  { rank: 'K', suit: 'hearts' },
  { rank: 'Q', suit: 'diamonds' },
];
const TOM_HOLE: [Card, Card] = [
  { rank: 'J', suit: 'clubs' },
  { rank: 'T', suit: 'clubs' },
];
const SCRIPTED_BOARD: readonly Card[] = [
  { rank: 'K', suit: 'diamonds' },
  { rank: '8', suit: 'spades' },
  { rank: '3', suit: 'spades' },
  { rank: '2', suit: 'clubs' },
  { rank: '7', suit: 'spades' },
];

function cardKey(c: Card): string {
  return `${c.rank}-${c.suit}`;
}

export function createScriptedPracticeState(): GameState {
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
      { id: HERO_ID, name: '你', seatIndex: 0, isBot: false, stack: 1000 },
      {
        id: PHIL_ID,
        name: 'Phil Ivey',
        seatIndex: 1,
        isBot: true,
        botStyle: 'tight-aggressive',
        stack: 1000,
      },
      {
        id: TOM_ID,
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
    [...HERO_HOLE, ...PHIL_HOLE, ...TOM_HOLE, ...SCRIPTED_BOARD].map(cardKey)
  );
  const restDeck = createDeck('standard').filter((c) => !used.has(cardKey(c)));

  return {
    ...started,
    deck: [...SCRIPTED_BOARD, ...restDeck],
    players: started.players.map((p) => {
      if (p.id === HERO_ID) {
        return { ...p, holeCards: [{ ...HERO_HOLE[0] }, { ...HERO_HOLE[1] }], holeCardCount: 2 };
      }
      if (p.id === PHIL_ID) {
        return { ...p, holeCards: [{ ...PHIL_HOLE[0] }, { ...PHIL_HOLE[1] }], holeCardCount: 2 };
      }
      if (p.id === TOM_ID) {
        return { ...p, holeCards: [{ ...TOM_HOLE[0] }, { ...TOM_HOLE[1] }], holeCardCount: 2 };
      }
      return p;
    }),
  };
}

interface CoachGuidance {
  hint: string;
  recommended: 'raise' | 'bet' | 'call' | 'all_in';
  recommendedLabel: string;
  actionInput: PlayerActionInput;
}

export function getCoachGuidance(state: GameState): CoachGuidance | null {
  if (state.activePlayerId !== HERO_ID) return null;
  switch (state.phase) {
    case 'preflop':
      return {
        hint: '拿到顶阶起手牌 AK 同花，点高亮的【加注】主动进攻！',
        recommended: 'raise',
        recommendedLabel: '加注至 60',
        actionInput: { type: 'raise', amount: 60 },
      };
    case 'flop':
      return {
        hint: '翻牌击中顶对+同花听牌，点高亮的【下注】继续施压！',
        recommended: 'bet',
        recommendedLabel: '下注 100',
        actionInput: { type: 'bet', amount: 100 },
      };
    case 'turn':
      return {
        hint: '仍有强顶对与听花机会，点高亮的【跟注】看河牌！',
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
}

const PHASE_LABELS: Record<string, string> = {
  preflop: '翻前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  showdown: '摊牌',
};

const PRACTICE_OPPONENT_COORDS = [
  { left: 22, top: 18, betOffsetX: 20, betOffsetY: 30 },
  { left: 78, top: 18, betOffsetX: -20, betOffsetY: 30 },
] as const;

export function TutorialView({ onBack, onStartGame }: TutorialViewProps) {
  const [step, setStep] = useState<TutorialStep>('rankings');
  const [selectedVariant, setSelectedVariant] = useState<GameVariant>('standard');
  const [practiceState, setPracticeState] = useState<GameState>(() =>
    createScriptedPracticeState()
  );
  const [isAnimatingBots, setIsAnimatingBots] = useState(false);
  const [practiceComplete, setPracticeComplete] = useState(false);
  const [allInHovered, setAllInHovered] = useState(false);

  const timersRef = useRef<number[]>([]);
  const activeAllInVfx = useAllInTableVfx(
    step === 'practice' ? practiceState.lastAction : null,
    practiceState.handNumber
  );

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

  const resetPracticeHand = () => {
    clearScheduledTimers();
    setPracticeState(createScriptedPracticeState());
    setIsAnimatingBots(false);
    setPracticeComplete(false);
    setAllInHovered(false);
  };

  const handleEnterPractice = () => {
    resetPracticeHand();
    setStep('practice');
  };

  const scheduleStep = (delayMs: number, fn: () => void) => {
    const id = window.setTimeout(fn, delayMs);
    timersRef.current.push(id);
  };

  const handleHeroPracticeAction = (input: PlayerActionInput) => {
    if (isAnimatingBots || practiceState.activePlayerId !== HERO_ID) return;

    setAllInHovered(false);
    const streetAtClick = practiceState.phase;
    let nextState = applyAction(practiceState, HERO_ID, input);
    setPracticeState(nextState);
    setIsAnimatingBots(true);

    if (streetAtClick === 'preflop') {
      scheduleStep(380, () => {
        nextState = applyAction(nextState, PHIL_ID, { type: 'call' });
        setPracticeState(nextState);
      });
      scheduleStep(760, () => {
        nextState = applyAction(nextState, TOM_ID, { type: 'call' });
        setPracticeState(nextState);
      });
      scheduleStep(1180, () => {
        nextState = applyAction(nextState, PHIL_ID, { type: 'check' });
        setPracticeState(nextState);
      });
      scheduleStep(1520, () => {
        nextState = applyAction(nextState, TOM_ID, { type: 'check' });
        setPracticeState(nextState);
        setIsAnimatingBots(false);
      });
      return;
    }

    if (streetAtClick === 'flop') {
      scheduleStep(380, () => {
        nextState = applyAction(nextState, PHIL_ID, { type: 'call' });
        setPracticeState(nextState);
      });
      scheduleStep(760, () => {
        nextState = applyAction(nextState, TOM_ID, { type: 'fold' });
        setPracticeState(nextState);
      });
      scheduleStep(1200, () => {
        nextState = applyAction(nextState, PHIL_ID, { type: 'bet', amount: 180 });
        setPracticeState(nextState);
        setIsAnimatingBots(false);
      });
      return;
    }

    if (streetAtClick === 'turn') {
      scheduleStep(480, () => {
        nextState = applyAction(nextState, PHIL_ID, { type: 'bet', amount: 220 });
        setPracticeState(nextState);
        setIsAnimatingBots(false);
      });
      return;
    }

    if (streetAtClick === 'river') {
      scheduleStep(1050, () => {
        nextState = applyAction(nextState, PHIL_ID, { type: 'call' });
        setPracticeState(nextState);
        setIsAnimatingBots(false);
      });
      scheduleStep(1650, () => {
        setPracticeComplete(true);
      });
    }
  };

  if (step === 'rankings') {
    return (
      <div className="relative flex min-h-full w-full flex-col bg-gradient-to-b from-emerald-950/65 via-slate-950 to-slate-950 px-3 py-2.5 text-slate-100">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-2 pb-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-100 backdrop-blur-md transition hover:bg-white/15 active:scale-[0.98]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回</span>
          </button>
          <h1 className="text-sm font-bold tracking-tight text-white">牌型大小速览</h1>
          <span className="min-w-[36px] text-right font-mono text-[11px] font-semibold tabular-nums text-emerald-300">
            1/2
          </span>
        </header>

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
            标准长牌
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
            短牌 6+
          </button>
        </div>

        {/* Minimal-Text Apple Micro-Pixel Hand Rankings */}
        <section className="flex-1">
          <HandRankings variant={selectedVariant} />
        </section>

        {/* Prominent Yellow Bottom CTA */}
        <div className="pt-2.5">
          <button
            type="button"
            onClick={handleEnterPractice}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-amber-400 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
          >
            <span>来一盘实战教学 →</span>
          </button>
        </div>
      </div>
    );
  }

  // Step 2: 1 Guided Practice Hand on real emerald felt look
  const hero = practiceState.players.find((p) => p.id === HERO_ID)!;
  const opponents = practiceState.players.filter((p) => p.id !== HERO_ID);
  const totalPot = practiceState.pots.reduce((sum, p) => sum + p.amount, 0);
  const guidance = isAnimatingBots ? null : getCoachGuidance(practiceState);
  const legal =
    !isAnimatingBots && practiceState.activePlayerId === HERO_ID
      ? getLegalActions(practiceState, HERO_ID)
      : null;

  const isShowdown = practiceState.phase === 'showdown';
  const handActive = !isShowdown && practiceState.phase !== 'waiting';
  const showdown = practiceState.showdownResult;
  const heroPayout = showdown?.totalPayouts[HERO_ID] ?? 0;
  const rawWinnerHandName =
    showdown?.handResults.find((hr) => hr.playerId === HERO_ID)?.handName ?? '';
  const winnerHandName = rawWinnerHandName === 'Flush' ? '坚果同花' : rawWinnerHandName || '坚果同花';

  const allInActor = activeAllInVfx
    ? practiceState.players.find((p) => p.id === activeAllInVfx.playerId) ?? null
    : null;
  let allInOrigin = { left: 50, top: 90 };
  if (allInActor && allInActor.id !== HERO_ID) {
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

  return (
    <div className="relative flex h-screen w-full flex-col overflow-hidden bg-slate-950 text-slate-100">
      {/* Top Practice Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/95 px-2.5 py-1.5 backdrop-blur">
        <button
          type="button"
          onClick={() => {
            clearScheduledTimers();
            setStep('rankings');
          }}
          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-100 transition hover:bg-white/15"
        >
          <ArrowLeft className="h-3 w-3" />
          <span>牌型表</span>
        </button>

        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold text-white">手把手实战教学</span>
          <span className="rounded-md border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            2/2
          </span>
        </div>

        <button
          type="button"
          onClick={resetPracticeHand}
          aria-label="重来本手教学"
          className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-300 transition hover:text-white"
        >
          <RotateCcw className="h-3 w-3" />
          <span>重开</span>
        </button>
      </header>

      {/* Compact Emerald Felt Oval */}
      <div className="relative flex min-h-0 flex-1 w-full items-center justify-center overflow-hidden bg-slate-950 px-2 py-1.5">
        <div className="relative h-full min-h-[250px] w-full max-w-[396px]">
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

                {/* Center Felt: Phase + Pot + 5 Community Cards + Showdown Result */}
                <div className="pointer-events-none absolute left-1/2 top-[51%] z-10 flex w-[184px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[8px] font-bold uppercase tracking-[0.14em] text-emerald-200/35">
                      PRACTICE · 实战教学
                    </span>
                    <span className="rounded bg-slate-950/55 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200/90">
                      {PHASE_LABELS[practiceState.phase] ?? practiceState.phase}
                    </span>
                  </div>

                  <ChipStack amount={totalPot} variant="pot" />

                  <div className="flex items-center justify-center gap-[3px]">
                    {[0, 1, 2, 3, 4].map((idx) => (
                      <CardView
                        key={idx}
                        card={practiceState.communityCards[idx] ?? null}
                        size="sm"
                        highlighted={
                          isShowdown &&
                          (idx === 1 || idx === 2 || idx === 4)
                        }
                      />
                    ))}
                  </div>

                  {isShowdown && heroPayout > 0 && (
                    <div className="mt-0.5 max-w-[180px] truncate rounded-full border border-amber-400/60 bg-slate-950/90 px-2.5 py-0.5 text-center text-[10px] font-bold text-amber-300 shadow-md">
                      你 · {winnerHandName} +{heroPayout.toLocaleString('en-US')}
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

            return (
              <div
                key={player.id}
                style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
                className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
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
                    <div className="absolute -right-1.5 -top-1.5 z-10 flex items-center gap-0.5">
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
                      弃牌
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
          <div className="absolute bottom-1 left-1/2 z-20 -translate-x-1/2">
            {hero.currentBet > 0 && (
              <div className="pointer-events-none absolute -top-6 left-1/2 z-30 -translate-x-1/2">
                <ChipStack amount={hero.currentBet} variant="bet" />
              </div>
            )}

            <div
              className={`relative flex items-center gap-1.5 rounded-full border px-3 py-1 backdrop-blur-md transition ${
                heroPayout > 0
                  ? 'border-amber-400 bg-amber-950/85 shadow-[0_0_14px_rgba(251,191,36,0.45)]'
                  : hero.status === 'all_in' && handActive
                    ? 'animate-seat-allin-pulse border-amber-400/90 bg-slate-900/95'
                    : practiceState.activePlayerId === HERO_ID
                      ? 'border-emerald-400 bg-slate-900/95 ring-2 ring-emerald-400/50'
                      : 'border-slate-700/90 bg-slate-950/90'
              }`}
            >
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                你
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums text-amber-300">
                {hero.stack.toLocaleString('en-US')}
              </span>
              {hero.isDealer && <TableRoleChip role="D" />}
              {heroPayout > 0 ? (
                <span className="font-mono text-[10px] font-bold text-amber-300">
                  +{heroPayout.toLocaleString('en-US')}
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
      <footer className="shrink-0 border-t border-emerald-900/40 bg-slate-950/95 px-2.5 py-2 backdrop-blur-md">
        {practiceComplete ? (
          <div className="space-y-2 rounded-2xl border border-amber-400/45 bg-gradient-to-br from-amber-500/15 via-emerald-950/60 to-slate-950/80 p-3 backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 shrink-0 text-amber-400" />
                <div>
                  <h2 className="text-sm font-extrabold text-amber-200">
                    🎉 实战教学通关！
                  </h2>
                  <p className="text-[11px] text-emerald-200/90">
                    坚果同花 All-in 收池，你已掌握核心节奏
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onStartGame}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-400/20 transition hover:bg-amber-300 active:scale-[0.98]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>进入正式对局</span>
              </button>
              <button
                type="button"
                onClick={onBack}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 py-2.5 text-xs font-semibold text-white transition hover:bg-white/15 active:scale-[0.98]"
              >
                <span>返回主菜单</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {/* Apple Frosted-Glass Coach Bubble */}
            <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-3 py-2 shadow-inner backdrop-blur-md">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
              <p className="text-xs font-semibold leading-snug text-slate-100">
                {guidance
                  ? guidance.hint
                  : isShowdown
                    ? '摊牌结算！坚果同花大胜收池…'
                    : '对手思考行动中…'}
              </p>
            </div>

            {/* Hero Hole Cards + Guided Action Buttons */}
            <div className="flex items-center gap-2">
              <div className="flex shrink-0 items-center gap-1">
                {hero.holeCards && (
                  <>
                    <div className={holeAuraClass}>
                      <CardView card={hero.holeCards[0]} size="md" />
                    </div>
                    <div className={holeAuraClass}>
                      <CardView card={hero.holeCards[1]} size="md" />
                    </div>
                  </>
                )}
              </div>

              <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled
                  className="rounded-lg border border-rose-500/25 bg-rose-950/35 py-2 text-xs font-semibold text-rose-200/50 opacity-45"
                >
                  弃牌
                </button>

                <button
                  type="button"
                  disabled={!guidance || guidance.recommended !== 'call'}
                  onClick={() =>
                    guidance?.recommended === 'call' &&
                    handleHeroPracticeAction(guidance.actionInput)
                  }
                  className={`rounded-lg border py-2 text-xs font-bold transition ${
                    guidance?.recommended === 'call'
                      ? 'border-sky-300 bg-sky-600 text-white ring-2 ring-amber-300/80 shadow-[0_0_12px_rgba(56,189,248,0.5)] hover:bg-sky-500 active:scale-[0.98]'
                      : 'border-sky-500/25 bg-sky-950/35 text-sky-200/50 opacity-45'
                  }`}
                >
                  {guidance?.recommended === 'call' ? guidance.recommendedLabel : '过牌/跟注'}
                </button>

                <button
                  type="button"
                  disabled={
                    !guidance ||
                    (guidance.recommended !== 'bet' && guidance.recommended !== 'raise')
                  }
                  onClick={() =>
                    guidance &&
                    (guidance.recommended === 'bet' || guidance.recommended === 'raise') &&
                    handleHeroPracticeAction(guidance.actionInput)
                  }
                  className={`rounded-lg border py-2 text-xs font-bold transition ${
                    guidance?.recommended === 'bet' || guidance?.recommended === 'raise'
                      ? 'border-emerald-300 bg-emerald-600 text-white ring-2 ring-amber-300/85 shadow-[0_0_14px_rgba(16,185,129,0.55)] hover:bg-emerald-500 active:scale-[0.98]'
                      : 'border-emerald-500/25 bg-emerald-950/35 text-emerald-200/50 opacity-45'
                  }`}
                >
                  {guidance?.recommended === 'bet' || guidance?.recommended === 'raise'
                    ? guidance.recommendedLabel
                    : '下注/加注'}
                </button>

                <button
                  type="button"
                  disabled={!isAllInRecommended || !legal?.canAllIn}
                  onClick={() =>
                    isAllInRecommended &&
                    guidance &&
                    handleHeroPracticeAction(guidance.actionInput)
                  }
                  onMouseEnter={() => isAllInRecommended && legal?.canAllIn && setAllInHovered(true)}
                  onMouseLeave={() => setAllInHovered(false)}
                  onFocus={() => isAllInRecommended && legal?.canAllIn && setAllInHovered(true)}
                  onBlur={() => setAllInHovered(false)}
                  className={`relative overflow-visible rounded-lg border py-2 text-xs font-extrabold transition ${
                    isAllInChargeActive
                      ? 'animate-allin-btn-charge border-amber-300 bg-gradient-to-r from-amber-500 via-rose-600 to-amber-500 text-white'
                      : isAllInRecommended
                        ? 'border-amber-300 bg-amber-500 text-slate-950 ring-2 ring-amber-300/85 shadow-[0_0_14px_rgba(251,191,36,0.6)] hover:bg-amber-400 active:scale-[0.98]'
                        : 'border-amber-500/25 bg-amber-950/35 text-amber-200/50 opacity-45'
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
