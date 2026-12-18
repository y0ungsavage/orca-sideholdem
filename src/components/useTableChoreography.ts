import { useEffect, useRef, useState } from 'react';
import {
  playCardFlip,
  playDeal,
  playDealerKnock,
  playRiverSettle,
} from '../audio/soundEngine';
import type { SanitizedGameState } from '../engine/types';
import {
  ALL_IN_RUNOUT_SUSPENSE_MS,
  computeHoleDealOrder,
  prefersReducedMotion,
} from './dealing';

export type CommunitySlotVisual = 'empty' | 'back' | 'faceup';

export interface TableChoreographyState {
  /** Keyed by `${playerId}:${cardIndex}` -> true once the card has been dealt */
  dealtHoleKeys: ReadonlySet<string>;
  /** Keyed by `${playerId}:${cardIndex}` -> true while actively dealing this hand */
  isDealingHoleCards: boolean;
  /** Visual state for each of the 5 community card slots */
  communitySlots: readonly CommunitySlotVisual[];
  /** True during the River card's subtle settle highlight */
  riverSettled: boolean;
  /** True while cards are actively flying from the Deck Stack */
  deckActive: boolean;
}

const INITIAL_SLOTS: readonly CommunitySlotVisual[] = [
  'empty',
  'empty',
  'empty',
  'empty',
  'empty',
];

export function useTableChoreography(
  gameState: SanitizedGameState | null,
  activeMode: string
): TableChoreographyState {
  const [dealtHoleKeys, setDealtHoleKeys] = useState<Set<string>>(() => new Set());
  const [isDealingHoleCards, setIsDealingHoleCards] = useState(false);
  const [communitySlots, setCommunitySlots] = useState<readonly CommunitySlotVisual[]>(
    INITIAL_SLOTS
  );
  const [riverSettled, setRiverSettled] = useState(false);
  const [deckActive, setDeckActive] = useState(false);

  const prevHandNumberRef = useRef<number>(0);
  const prevCommunityCountRef = useRef<number>(0);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const clearAllTimers = () => {
    for (const id of timersRef.current) {
      clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearAllTimers();
    };
  }, []);

  useEffect(() => {
    if (!gameState || activeMode === 'lobby') {
      clearAllTimers();
      prevHandNumberRef.current = 0;
      prevCommunityCountRef.current = 0;
      setDealtHoleKeys(new Set());
      setIsDealingHoleCards(false);
      setCommunitySlots(INITIAL_SLOTS);
      setRiverSettled(false);
      setDeckActive(false);
      return;
    }

    const schedule = (fn: () => void, ms: number) => {
      const id = setTimeout(fn, ms);
      timersRef.current.push(id);
    };

    const reduced = prefersReducedMotion();
    const handChanged = gameState.handNumber !== prevHandNumberRef.current;

    if (handChanged) {
      clearAllTimers();
      prevHandNumberRef.current = gameState.handNumber;
      prevCommunityCountRef.current = 0;
      setRiverSettled(false);

      if (gameState.handNumber > 0) {
        const plan = computeHoleDealOrder(
          gameState.players,
          gameState.config.maxPlayers,
          gameState.smallBlindSeatIndex,
          gameState.dealerSeatIndex
        );

        if (reduced || plan.steps.length === 0) {
          const allKeys = new Set<string>();
          for (const step of plan.steps) {
            allKeys.add(`${step.playerId}:${step.cardIndex}`);
          }
          setDealtHoleKeys(allKeys);
          setIsDealingHoleCards(false);
          setDeckActive(false);
          playDeal();
        } else {
          setDealtHoleKeys(new Set());
          setIsDealingHoleCards(true);
          setDeckActive(true);

          for (const step of plan.steps) {
            schedule(() => {
              playDeal();
              setDealtHoleKeys((prev) => {
                const next = new Set(prev);
                next.add(`${step.playerId}:${step.cardIndex}`);
                return next;
              });
            }, step.delayMs);
          }

          schedule(() => {
            setIsDealingHoleCards(false);
            setDeckActive(false);
          }, plan.totalDurationMs);
        }
      } else {
        setDealtHoleKeys(new Set());
        setIsDealingHoleCards(false);
        setDeckActive(false);
      }
    }

    const prevCount = prevCommunityCountRef.current;
    const nextCount = gameState.communityCards.length;

    if (nextCount === 0) {
      setCommunitySlots(INITIAL_SLOTS);
      setRiverSettled(false);
      prevCommunityCountRef.current = 0;
      return;
    }

    if (nextCount > prevCount) {
      prevCommunityCountRef.current = nextCount;

      if (reduced) {
        setCommunitySlots(
          [0, 1, 2, 3, 4].map((idx) => (idx < nextCount ? 'faceup' : 'empty'))
        );
        if (prevCount < 5 && nextCount >= 5) {
          playRiverSettle();
        } else {
          playCardFlip();
        }
        return;
      }

      const activePlayersCount = gameState.players.filter(
        (p) => p.status === 'active'
      ).length;
      const runoutSuspense =
        activePlayersCount <= 1 ? ALL_IN_RUNOUT_SUSPENSE_MS : 0;

      let cursorMs = 0;

      // Flop sequence (slots 0, 1, 2)
      if (prevCount < 3 && nextCount >= 3) {
        playDealerKnock();
        setDeckActive(true);

        // Slide 3 card backs out from deck stack
        [0, 1, 2].forEach((slotIdx, i) => {
          schedule(() => {
            if (i === 0) playDeal();
            setCommunitySlots((prev) => {
              const copy = [...prev];
              copy[slotIdx] = 'back';
              return copy;
            });
          }, 200 + i * 40);
        });

        // Sequential 3D flips staggered 90ms apart
        [0, 1, 2].forEach((slotIdx, i) => {
          schedule(() => {
            playCardFlip();
            setCommunitySlots((prev) => {
              const copy = [...prev];
              copy[slotIdx] = 'faceup';
              return copy;
            });
          }, 360 + i * 90);
        });

        cursorMs = 820;
      }

      // Turn sequence (slot 3)
      if (prevCount <= 3 && nextCount >= 4) {
        const turnStart = cursorMs + runoutSuspense;
        setDeckActive(true);

        schedule(() => {
          playDeal();
          setCommunitySlots((prev) => {
            const copy = [...prev];
            copy[3] = 'back';
            return copy;
          });
        }, turnStart);

        schedule(() => {
          playCardFlip();
          setCommunitySlots((prev) => {
            const copy = [...prev];
            copy[3] = 'faceup';
            return copy;
          });
        }, turnStart + 160);

        cursorMs = turnStart + 460;
      }

      // River sequence (slot 4)
      if (prevCount <= 4 && nextCount >= 5) {
        const riverStart = cursorMs;
        const dramaticBeat = 120 + runoutSuspense;
        setDeckActive(true);

        schedule(() => {
          playDeal();
          setCommunitySlots((prev) => {
            const copy = [...prev];
            copy[4] = 'back';
            return copy;
          });
        }, riverStart);

        schedule(() => {
          playRiverSettle();
          setCommunitySlots((prev) => {
            const copy = [...prev];
            copy[4] = 'faceup';
            return copy;
          });
          setRiverSettled(true);
        }, riverStart + 160 + dramaticBeat);

        cursorMs = riverStart + 160 + dramaticBeat + 380;
      }

      schedule(() => {
        setDeckActive(false);
      }, cursorMs);
    }
  }, [gameState, activeMode]);

  return {
    dealtHoleKeys,
    isDealingHoleCards,
    communitySlots,
    riverSettled,
    deckActive,
  };
}
