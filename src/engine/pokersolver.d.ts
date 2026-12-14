declare module 'pokersolver' {
  export interface SolverCard {
    value: string;
    suit: string;
    rank: number;
    wildValue: string;
    toString(): string;
  }

  export interface SolvedHand {
    name: string;
    descr: string;
    rank: number;
    cards: SolverCard[];
    cardPool: SolverCard[];
  }

  export const Hand: {
    solve(cards: string[]): SolvedHand;
    winners(hands: SolvedHand[]): SolvedHand[];
  };
}
