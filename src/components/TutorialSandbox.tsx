import { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  applyAction,
  createTable,
  decideBotAction,
  getCoachAdvice,
  getLegalActions,
  rebuyPlayer,
  startHand,
  submitRunItTwiceVote,
  type CoachAdvice,
  type GameState,
  type GameVariant,
  type PlayerActionInput,
} from '../engine';
import { getLocale, t, useLocale } from '../i18n';
import { localizeCoachAdvice } from '../lib/coachAdviceLabels';
import { getPhaseLabel } from '../lib/phaseLabels';
import { AllInHoverSparks, AllInTableVfxOverlay, useAllInTableVfx } from './AllInVfx';
import { CardView } from './CardView';
import { ChipStack, TableRoleChip } from './ChipStack';
import { cardKey, evaluateHeroLiveHand, translateHandName } from './tutorialData';

export const SANDBOX_HERO_ID = 'hero';
const SANDBOX_PHIL_ID = 'sandbox-phil';
const SANDBOX_TOM_ID = 'sandbox-tom';

const SANDBOX_OPPONENT_COORDS = [
  { left: 22, top: 18, betOffsetX: 20, betOffsetY: 30 },
  { left: 78, top: 18, betOffsetX: -20, betOffsetY: 30 },
] as const;

export function createSandboxTable(variant: GameVariant): GameState {
  const table = createTable({
    config: {
      variant,
      mode: 'cash',
      maxPlayers: 5,
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      rebuyAmount: 1000,
      blindIntervalHands: 0,
      squidGameEnabled: false,
      runItTwiceEnabled: false,
    },
    players: [
      { id: SANDBOX_HERO_ID, name: t('common.you', undefined, getLocale()), seatIndex: 0, isBot: false, stack: 1000 },
      {
        id: SANDBOX_PHIL_ID,
        name: 'Phil Ivey',
        seatIndex: 1,
        isBot: true,
        botStyle: 'balanced',
        stack: 1000,
      },
      {
        id: SANDBOX_TOM_ID,
        name: 'Tom Dwan',
        seatIndex: 2,
        isBot: true,
        botStyle: 'loose-passive',
        stack: 1000,
      },
    ],
    fillBots: false,
  });

  return startHand(table);
}

function autoResolveSandboxRit(state: GameState): GameState {
  const prompt = state.runItTwicePrompt;
  if (!prompt || prompt.resolvedRuns !== undefined) {
    return state;
  }
  let next = state;
  for (const id of prompt.eligiblePlayerIds) {
    if (prompt.votes[id] === undefined) {
      next = submitRunItTwiceVote(next, id, 1);
    }
  }
  return next;
}

interface TutorialSandboxProps {
  onHandCompleted: () => void;
}

export function TutorialSandbox({ onHandCompleted }: TutorialSandboxProps) {
  const { locale, t } = useLocale();
  const [variant, setVariant] = useState<GameVariant>('standard');
  const [sandboxState, setSandboxState] = useState<GameState>(() =>
    createSandboxTable('standard')
  );
  const [coachAdvice, setCoachAdvice] = useState<CoachAdvice | null>(null);
  const [betTarget, setBetTarget] = useState<number>(20);
  const [allInHovered, setAllInHovered] = useState(false);

  const reportedHandRef = useRef<number>(0);
  const onHandCompletedRef = useRef(onHandCompleted);
  onHandCompletedRef.current = onHandCompleted;

  const activeAllInVfx = useAllInTableVfx(sandboxState.lastAction, sandboxState.handNumber);

  const isShowdown = sandboxState.phase === 'showdown';
  const handActive = !isShowdown && sandboxState.phase !== 'waiting';
  const isHeroTurn = handActive && sandboxState.activePlayerId === SANDBOX_HERO_ID;
  const legal = isHeroTurn ? getLegalActions(sandboxState, SANDBOX_HERO_ID) : null;

  const canBetOrRaise = Boolean(legal && (legal.canBet || legal.canRaise));
  const minSlider = legal ? (legal.canBet ? legal.minBet : legal.minRaiseTo) : 0;
  const maxSlider = legal ? (legal.canBet ? legal.maxBet : legal.maxRaiseTo) : 0;
  const step = sandboxState.config.smallBlind;

  useEffect(() => {
    setBetTarget(minSlider);
    setAllInHovered(false);
  }, [minSlider, sandboxState.handNumber, sandboxState.phase, sandboxState.activePlayerId]);

  // Snappy bot turn loop (~450ms), cleanly cancelled on unmount / tab switch / reset
  useEffect(() => {
    if (
      sandboxState.phase === 'waiting' ||
      sandboxState.phase === 'showdown' ||
      !sandboxState.activePlayerId ||
      sandboxState.activePlayerId === SANDBOX_HERO_ID
    ) {
      return;
    }

    const actorId = sandboxState.activePlayerId;
    const timerId = window.setTimeout(() => {
      setSandboxState((prev) => {
        if (
          prev.phase === 'waiting' ||
          prev.phase === 'showdown' ||
          prev.activePlayerId !== actorId
        ) {
          return prev;
        }
        const botAction = decideBotAction(prev, actorId);
        return autoResolveSandboxRit(applyAction(prev, actorId, botAction));
      });
    }, 450);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [sandboxState]);

  // Record sandbox completion progress once per finished hand
  useEffect(() => {
    if (isShowdown && sandboxState.handNumber > reportedHandRef.current) {
      reportedHandRef.current = sandboxState.handNumber;
      onHandCompletedRef.current();
    }
  }, [isShowdown, sandboxState.handNumber]);

  const handleVariantSwitch = (nextVariant: GameVariant) => {
    if (nextVariant === variant) return;
    reportedHandRef.current = 0;
    setVariant(nextVariant);
    setCoachAdvice(null);
    setAllInHovered(false);
    setSandboxState(createSandboxTable(nextVariant));
  };

  const handleResetTable = () => {
    reportedHandRef.current = 0;
    setCoachAdvice(null);
    setAllInHovered(false);
    setSandboxState(createSandboxTable(variant));
  };

  const handleHeroAction = (input: PlayerActionInput) => {
    if (!isHeroTurn) return;
    setCoachAdvice(null);
    setAllInHovered(false);
    setSandboxState((prev) => {
      if (prev.activePlayerId !== SANDBOX_HERO_ID) return prev;
      return autoResolveSandboxRit(applyAction(prev, SANDBOX_HERO_ID, input));
    });
  };

  const handleAskCoach = () => {
    if (!isHeroTurn) return;
    const advice = getCoachAdvice(sandboxState, SANDBOX_HERO_ID);
    setCoachAdvice(advice);
    if (
      (advice.recommendedAction.type === 'bet' || advice.recommendedAction.type === 'raise') &&
      advice.recommendedAction.amount !== undefined &&
      canBetOrRaise
    ) {
      const clamped = Math.max(minSlider, Math.min(maxSlider, advice.recommendedAction.amount));
      setBetTarget(clamped);
    }
  };

  const handleSubmitBetOrRaise = () => {
    if (!legal) return;
    if (legal.canBet) {
      if (betTarget >= legal.maxBet && legal.canAllIn) {
        handleHeroAction({ type: 'all_in' });
      } else {
        handleHeroAction({ type: 'bet', amount: betTarget });
      }
    } else if (legal.canRaise) {
      if (betTarget >= legal.maxRaiseTo && legal.canAllIn) {
        handleHeroAction({ type: 'all_in' });
      } else {
        handleHeroAction({ type: 'raise', amount: betTarget });
      }
    }
  };

  const handleNextHand = (autoRebuyHero: boolean) => {
    setCoachAdvice(null);
    setAllInHovered(false);
    setSandboxState((prev) => {
      let next = prev;
      for (const p of next.players) {
        if (p.stack === 0 && (p.id !== SANDBOX_HERO_ID || autoRebuyHero)) {
          next = rebuyPlayer(next, p.id);
        }
      }
      return startHand(next);
    });
  };

  const handleHeroFreeRebuy = () => {
    setCoachAdvice(null);
    setSandboxState((prev) => {
      let next = prev;
      for (const p of next.players) {
        if (p.stack === 0) {
          next = rebuyPlayer(next, p.id);
        }
      }
      return next;
    });
  };

  const clampTarget = (val: number): number => {
    if (!canBetOrRaise) return 0;
    const rounded = Math.round(val / Math.max(1, step)) * Math.max(1, step);
    return Math.max(minSlider, Math.min(maxSlider, rounded));
  };

  const hero = sandboxState.players.find((p) => p.id === SANDBOX_HERO_ID)!;
  const opponents = sandboxState.players.filter((p) => p.id !== SANDBOX_HERO_ID);
  const totalPot = sandboxState.pots.reduce((sum, p) => sum + p.amount, 0);
  const showdown = sandboxState.showdownResult;
  const heroPayout = showdown?.totalPayouts[SANDBOX_HERO_ID] ?? 0;
  const heroShowdownHand = showdown?.handResults.find((hr) => hr.playerId === SANDBOX_HERO_ID);
  const heroHandZh = heroShowdownHand ? translateHandName(heroShowdownHand.handName) : '';

  const liveHeroEval =
    hero.status !== 'folded'
      ? evaluateHeroLiveHand(
          hero.holeCards,
          sandboxState.communityCards,
          sandboxState.config.variant
        )
      : null;

  const allInActor = activeAllInVfx
    ? sandboxState.players.find((p) => p.id === activeAllInVfx.playerId) ?? null
    : null;
  let allInOrigin = { left: 50, top: 90 };
  if (allInActor && allInActor.id !== SANDBOX_HERO_ID) {
    const oppIdx = opponents.findIndex((p) => p.id === allInActor.id);
    if (oppIdx >= 0) {
      allInOrigin = {
        left: SANDBOX_OPPONENT_COORDS[oppIdx].left,
        top: SANDBOX_OPPONENT_COORDS[oppIdx].top,
      };
    }
  }

  const coachActionType = coachAdvice?.recommendedAction.type ?? null;
  const isFoldRecommended = coachActionType === 'fold';
  const isCheckCallRecommended = coachActionType === 'check' || coachActionType === 'call';
  const isBetRaiseRecommended = coachActionType === 'bet' || coachActionType === 'raise';
  const isAllInRecommended = coachActionType === 'all_in';

  const canCheckOrCall = Boolean(legal && (legal.canCheck || legal.canCall));
  const checkCallActionType = legal?.canCheck ? 'check' : 'call';
  const checkCallLabel = legal?.canCheck
    ? t('action.check')
    : legal?.canCall
      ? t('action.call', { amount: legal.callAmount })
      : t('tutorial.checkOrCall');
  const betRaiseLabel = legal?.canBet
    ? t('action.bet', { amount: betTarget })
    : legal?.canRaise
      ? t('action.raiseTo', { amount: betTarget })
      : t('tutorial.betOrRaise');

  const isAllInChargeActive = allInHovered && Boolean(legal?.canAllIn);
  const holeAuraClass = isAllInChargeActive
    ? 'rounded-md ring-2 ring-amber-400/90 shadow-[0_0_16px_rgba(251,191,36,0.55)] transition-all duration-200'
    : 'rounded-md transition-all duration-200';

  const winnerNames = showdown
    ? Array.from(
        new Set(
          showdown.potPayouts.flatMap((pp) =>
            pp.winnerIds.map(
              (id) => sandboxState.players.find((p) => p.id === id)?.name ?? t('common.player')
            )
          )
        )
      )
    : [];

  const activeOpponent = sandboxState.players.find((p) => p.id === sandboxState.activePlayerId);

  const localizedCoachAdvice = coachAdvice ? localizeCoachAdvice(coachAdvice, locale) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Compact Variant Switcher + Hand Counter */}
      <div className="shrink-0 border-b border-white/10 bg-slate-950/90 px-2.5 py-1.5">
        <div className="flex items-center justify-between gap-1.5">
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-lg border border-white/10 bg-white/[0.04] p-0.5">
            <button
              type="button"
              onClick={() => handleVariantSwitch('standard')}
              className={`rounded-md py-1 text-[10px] font-bold transition ${
                variant === 'standard'
                  ? 'border border-emerald-400/50 bg-emerald-500/25 text-emerald-200'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('lobby.variantStandard')}
            </button>
            <button
              type="button"
              onClick={() => handleVariantSwitch('short_deck')}
              className={`rounded-md py-1 text-[10px] font-bold transition ${
                variant === 'short_deck'
                  ? 'border border-amber-400/55 bg-amber-500/25 text-amber-200'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('lobby.variantShortDeck')}
            </button>
          </div>

          <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-slate-300">
            {t('sandbox.handCount', { hand: sandboxState.handNumber })}
          </span>

          <button
            type="button"
            onClick={handleResetTable}
            aria-label={t('sandbox.resetAria')}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-semibold text-slate-200 transition hover:bg-white/10"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            <span>{t('sandbox.newTable')}</span>
          </button>
        </div>
      </div>

      {/* Emerald Felt Table */}
      <div className="relative flex min-h-0 flex-1 w-full items-center justify-center overflow-hidden bg-slate-950 px-2 py-1.5">
        <div className="relative h-full min-h-[205px] w-full max-w-[396px]">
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

                {/* Center Felt */}
                <div className="pointer-events-none absolute left-1/2 top-[51%] z-10 flex w-[184px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[8px] font-bold uppercase tracking-[0.12em] text-emerald-200/45">
                      {variant === 'short_deck'
                        ? t('sandbox.watermarkShort')
                        : t('sandbox.watermarkStandard')}
                    </span>
                    <span className="rounded bg-slate-950/55 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200/90">
                      {getPhaseLabel(sandboxState.phase, locale)}
                    </span>
                  </div>

                  <ChipStack amount={totalPot} variant="pot" />

                  <div className="flex items-center justify-center gap-[3px]">
                    {[0, 1, 2, 3, 4].map((idx) => {
                      const card = sandboxState.communityCards[idx] ?? null;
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

                  {isShowdown && (
                    <div
                      className={`mt-0.5 max-w-[180px] truncate rounded-full border px-2.5 py-0.5 text-center text-[10px] font-bold shadow-md ${
                        heroPayout > 0
                          ? 'border-amber-400/60 bg-slate-950/90 text-amber-300'
                          : 'border-white/20 bg-slate-950/85 text-slate-200'
                      }`}
                    >
                      {heroPayout > 0
                        ? heroHandZh
                          ? t('tutorial.heroWonBanner', {
                              hand: heroHandZh,
                              amount: heroPayout.toLocaleString('en-US'),
                            })
                          : t('sandbox.heroWonPot', {
                              amount: heroPayout.toLocaleString('en-US'),
                            })
                        : t('sandbox.opponentWonPot', {
                            names: winnerNames.join(' / ') || t('sandbox.opponentFallback'),
                          })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 2 Opponent Seats */}
          {opponents.map((player, idx) => {
            const pos = SANDBOX_OPPONENT_COORDS[idx];
            const isActiveTurn = sandboxState.activePlayerId === player.id;
            const isFolded = player.status === 'folded';
            const showHoleCards =
              isShowdown && !isFolded && !showdown?.endedByFold && player.holeCards !== null;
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
                      {t('table.statusFolded')}
                    </div>
                  )}
                  {player.status === 'all_in' && handActive && (
                    <div className="mt-0.5 rounded border border-amber-400/50 bg-amber-500/20 px-1 text-center text-[8px] font-semibold text-amber-300">
                      All-in
                    </div>
                  )}
                  {isShowdown && player.stack === 0 && (
                    <div className="mt-0.5 rounded border border-emerald-500/40 bg-emerald-950/80 px-1 text-center text-[8px] font-semibold text-emerald-300">
                      {t('sandbox.autoRebuy')}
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

          {/* Hero Seat */}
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
                    : isHeroTurn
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
              {hero.isDealer && <TableRoleChip role="D" />}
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

      {/* Bottom Sandbox Footer: Coach Card + Hole Cards + Action Controls */}
      <footer className="shrink-0 border-t border-emerald-900/40 bg-slate-950/95 px-2.5 py-2 backdrop-blur-md">
        <div className="space-y-1.5">
          {/* Sleek Apple Frosted-Glass AI Coach Card (when asked on Hero's turn) */}
          {localizedCoachAdvice && isHeroTurn && (
            <div
              role="region"
              aria-label={t('sandbox.coachRegionAria')}
              className="rounded-2xl border border-amber-300/45 bg-slate-900/80 px-2.5 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-xl"
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                    {t('sandbox.equityApprox', { pct: localizedCoachAdvice.equityPercent })}
                  </span>
                  <span className="truncate rounded-full border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-slate-100">
                    {localizedCoachAdvice.handLabel}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <span className="rounded-full border border-amber-400/55 bg-amber-400/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-200">
                    {t('sandbox.coachRecommend', { action: localizedCoachAdvice.actionLabel })}
                  </span>
                  <button
                    type="button"
                    aria-label={t('sandbox.closeCoachAria')}
                    onClick={() => setCoachAdvice(null)}
                    className="rounded-full p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-100">
                {localizedCoachAdvice.reason}
              </p>
            </div>
          )}

          {/* Main Strip: Hero Cards + Live Strength + Action Area */}
          <div className="flex items-center gap-2">
            {/* Hero 2 Hole Cards + Live Strength Badge */}
            <div className="flex w-[88px] shrink-0 flex-col items-center gap-1">
              <div className="flex items-center gap-1">
                {hero.holeCards ? (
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
                ) : (
                  <>
                    <CardView size="md" />
                    <CardView size="md" />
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
                  {hero.status === 'folded'
                    ? t('sandbox.foldedSpectating')
                    : t('tutorial.preflopStarting')}
                </span>
              )}
            </div>

            {/* Right Column: Turn Actions or Between-Hand Controls */}
            <div className="min-w-0 flex-1 space-y-1.5">
              {isShowdown ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-300">
                    {hero.stack === 0
                      ? t('sandbox.bustedRebuyHint')
                      : t('sandbox.freePracticeHint')}
                  </p>
                  <div className="flex items-center gap-1.5">
                    {hero.stack === 0 && (
                      <button
                        type="button"
                        onClick={handleHeroFreeRebuy}
                        className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-amber-400/50 bg-amber-500/20 py-2.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/30 active:scale-[0.98]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{t('sandbox.freeRebuy')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleNextHand(true)}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-500 active:scale-[0.98]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>{hero.stack === 0 ? t('sandbox.rebuyAndNext') : t('action.nextHand')}</span>
                    </button>
                  </div>
                </div>
              ) : isHeroTurn && legal ? (
                <>
                  {/* Top Bar: Turn prompt + Tactile 💡 问导师 Button */}
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[11px] font-semibold text-emerald-300">
                      {t('action.statusYourTurn')}
                    </span>
                    <button
                      type="button"
                      onClick={handleAskCoach}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold transition active:scale-[0.97] ${
                        coachAdvice
                          ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.5)]'
                          : 'border-amber-400/60 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                      }`}
                    >
                      <span>{t('sandbox.askCoach')}</span>
                    </button>
                  </div>

                  {/* 2x2 Tactile Action Grid */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={!legal.canFold}
                      onClick={() => handleHeroAction({ type: 'fold' })}
                      className={`rounded-lg border py-1.5 text-xs font-bold transition ${
                        isFoldRecommended
                          ? 'animate-pulse border-rose-300 bg-rose-600 text-white ring-2 ring-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.55)] hover:bg-rose-500 active:scale-[0.98]'
                          : legal.canFold
                            ? 'border-rose-500/35 bg-rose-950/50 text-rose-200 hover:bg-rose-900/60 active:scale-[0.98]'
                            : 'border-rose-500/20 bg-rose-950/30 text-rose-200/45 opacity-45'
                      }`}
                    >
                      {t('action.fold')}
                    </button>

                    <button
                      type="button"
                      disabled={!canCheckOrCall}
                      onClick={() => handleHeroAction({ type: checkCallActionType })}
                      className={`truncate rounded-lg border px-1 py-1.5 text-xs font-bold transition ${
                        isCheckCallRecommended
                          ? 'animate-pulse border-sky-300 bg-sky-600 text-white ring-2 ring-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.55)] hover:bg-sky-500 active:scale-[0.98]'
                          : canCheckOrCall
                            ? 'border-sky-500/35 bg-sky-950/50 text-sky-200 hover:bg-sky-900/60 active:scale-[0.98]'
                            : 'border-sky-500/20 bg-sky-950/30 text-sky-200/45 opacity-45'
                      }`}
                    >
                      {checkCallLabel}
                    </button>

                    <button
                      type="button"
                      disabled={!canBetOrRaise}
                      onClick={handleSubmitBetOrRaise}
                      className={`truncate rounded-lg border px-1 py-1.5 text-xs font-bold transition ${
                        isBetRaiseRecommended
                          ? 'animate-pulse border-emerald-300 bg-emerald-600 text-white ring-2 ring-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.55)] hover:bg-emerald-500 active:scale-[0.98]'
                          : canBetOrRaise
                            ? 'border-emerald-500/35 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/60 active:scale-[0.98]'
                            : 'border-emerald-500/20 bg-emerald-950/30 text-emerald-200/45 opacity-45'
                      }`}
                    >
                      {betRaiseLabel}
                    </button>

                    <button
                      type="button"
                      disabled={!legal.canAllIn}
                      onClick={() => handleHeroAction({ type: 'all_in' })}
                      onMouseEnter={() => legal.canAllIn && setAllInHovered(true)}
                      onMouseLeave={() => setAllInHovered(false)}
                      onFocus={() => legal.canAllIn && setAllInHovered(true)}
                      onBlur={() => setAllInHovered(false)}
                      className={`relative overflow-visible rounded-lg border py-1.5 text-xs font-extrabold transition ${
                        isAllInChargeActive
                          ? 'animate-allin-btn-charge border-amber-300 bg-gradient-to-r from-amber-500 via-rose-600 to-amber-500 text-white'
                          : isAllInRecommended
                            ? 'animate-pulse border-amber-300 bg-amber-500 text-slate-950 ring-2 ring-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.65)] hover:bg-amber-400 active:scale-[0.98]'
                            : legal.canAllIn
                              ? 'border-amber-500/35 bg-amber-950/50 text-amber-200 hover:bg-amber-900/60 active:scale-[0.98]'
                              : 'border-amber-500/20 bg-amber-950/30 text-amber-200/45 opacity-45'
                      }`}
                    >
                      {isAllInChargeActive && <AllInHoverSparks />}
                      <span className="relative z-10">All-in</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2.5 text-xs font-medium text-slate-300">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span className="truncate">
                    {activeOpponent
                      ? t('action.statusWaitingPlayer', { name: activeOpponent.name })
                      : t('sandbox.dealing')}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Compact Sizing Slider & Presets when Bet/Raise is available */}
          {isHeroTurn && canBetOrRaise && maxSlider > minSlider && (
            <div className="flex items-center gap-1.5 border-t border-white/10 pt-1.5">
              <button
                type="button"
                onClick={() =>
                  setBetTarget(
                    clampTarget(
                      (sandboxState.currentHighestBet || 0) +
                        Math.max(step, Math.round(totalPot * 0.5))
                    )
                  )
                }
                className="shrink-0 rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-white/10"
              >
                {t('action.halfPot')}
              </button>
              <button
                type="button"
                onClick={() =>
                  setBetTarget(
                    clampTarget(
                      (sandboxState.currentHighestBet || 0) + Math.max(step, totalPot)
                    )
                  )
                }
                className="shrink-0 rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-white/10"
              >
                {t('action.pot')}
              </button>
              <input
                type="range"
                min={minSlider}
                max={maxSlider}
                step={Math.max(1, Math.min(step, maxSlider - minSlider))}
                value={betTarget}
                onChange={(e) => setBetTarget(Number(e.target.value))}
                aria-label={t('sandbox.sliderAria')}
                className="h-1.5 min-w-0 flex-1 cursor-pointer accent-emerald-500"
              />
              <span className="w-11 shrink-0 text-right font-mono text-[10px] font-bold tabular-nums text-emerald-300">
                {betTarget}
              </span>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
