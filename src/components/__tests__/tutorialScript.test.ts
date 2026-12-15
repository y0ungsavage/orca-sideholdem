import { describe, expect, it } from 'vitest';
import { applyAction, getLegalActions } from '../../engine';
import { createScriptedPracticeState, getCoachGuidance } from '../TutorialView';

describe('TutorialView scripted 4-step practice hand', () => {
  it('plays through preflop raise, flop bet, turn call, and river all-in to nut flush victory', () => {
    let state = createScriptedPracticeState();

    // Step 1: Preflop (Hero raises to 60)
    const preflopCoach = getCoachGuidance(state);
    expect(preflopCoach?.recommended).toBe('raise');
    expect(getLegalActions(state, 'tutorial-hero').canRaise).toBe(true);
    state = applyAction(state, 'tutorial-hero', preflopCoach!.actionInput);
    state = applyAction(state, 'tutorial-phil', { type: 'call' });
    state = applyAction(state, 'tutorial-tom', { type: 'call' });
    state = applyAction(state, 'tutorial-phil', { type: 'check' });
    state = applyAction(state, 'tutorial-tom', { type: 'check' });

    // Step 2: Flop (K♦ 8♠ 3♠, Hero bets 100)
    expect(state.phase).toBe('flop');
    const flopCoach = getCoachGuidance(state);
    expect(flopCoach?.recommended).toBe('bet');
    expect(getLegalActions(state, 'tutorial-hero').canBet).toBe(true);
    state = applyAction(state, 'tutorial-hero', flopCoach!.actionInput);
    state = applyAction(state, 'tutorial-phil', { type: 'call' });
    state = applyAction(state, 'tutorial-tom', { type: 'fold' });
    state = applyAction(state, 'tutorial-phil', { type: 'bet', amount: 180 });

    // Step 3: Turn (2♣, Hero calls 180)
    expect(state.phase).toBe('turn');
    const turnCoach = getCoachGuidance(state);
    expect(turnCoach?.recommended).toBe('call');
    expect(getLegalActions(state, 'tutorial-hero').callAmount).toBe(180);
    state = applyAction(state, 'tutorial-hero', turnCoach!.actionInput);
    state = applyAction(state, 'tutorial-phil', { type: 'bet', amount: 220 });

    // Step 4: River (7♠ completing Nut Flush, Hero goes All-in)
    expect(state.phase).toBe('river');
    const riverCoach = getCoachGuidance(state);
    expect(riverCoach?.recommended).toBe('all_in');
    expect(getLegalActions(state, 'tutorial-hero').canAllIn).toBe(true);
    state = applyAction(state, 'tutorial-hero', riverCoach!.actionInput);
    expect(state.lastAction).toEqual({
      playerId: 'tutorial-hero',
      type: 'all_in',
      amount: 660,
      street: 'river',
    });

    // Phil calls -> Showdown victory
    state = applyAction(state, 'tutorial-phil', { type: 'call' });
    expect(state.phase).toBe('showdown');
    expect(state.showdownResult?.totalPayouts['tutorial-hero']).toBe(2060);
    const heroHand = state.showdownResult?.handResults.find(
      (hr) => hr.playerId === 'tutorial-hero'
    );
    expect(heroHand?.handName).toBe('Flush');
  });
});
