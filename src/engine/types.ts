export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

export type Rank =
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'T'
  | 'J'
  | 'Q'
  | 'K'
  | 'A';

export interface Card {
  rank: Rank;
  suit: Suit;
}

export type GameVariant = 'standard' | 'short_deck';

export type BotStyle = 'tight-aggressive' | 'loose-passive' | 'balanced';

export type PlayerStatus = 'active' | 'folded' | 'all_in' | 'sitting_out' | 'busted';

export type GamePhase = 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export type ActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in';

export interface PlayerActionInput {
  type: ActionType;
  /**
   * For 'bet' and 'raise', target total bet on the current betting street
   * (e.g., "bet to 40" or "raise to 80"). Ignored for 'fold', 'check', 'call', 'all_in'.
   */
  amount?: number;
}

export interface LegalActions {
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  canBet: boolean;
  minBet: number;
  maxBet: number;
  canRaise: boolean;
  minRaiseTo: number;
  maxRaiseTo: number;
  canAllIn: boolean;
  allInAmount: number;
  allowedActions: ActionType[];
}

export interface PlayerState {
  id: string;
  name: string;
  seatIndex: number;
  isBot: boolean;
  botStyle?: BotStyle;
  stack: number;
  currentBet: number;
  totalCommitted: number;
  status: PlayerStatus;
  /**
   * Null when hidden (pre-deal, folded, or redacted in a peer snapshot).
   */
  holeCards: [Card, Card] | null;
  /**
   * Number of hole cards held by this player in the current hand (0 or 2),
   * allowing UI to render hidden card backs when holeCards is redacted to null.
   */
  holeCardCount: number;
  hasActedThisRound: boolean;
  /**
   * Tracks whether this player is allowed to re-raise on the current street
   * (false if they already acted and only an incomplete all-in raise occurred after).
   */
  canReopenBetting: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  rebuyCount: number;
}

export interface Pot {
  id: string;
  amount: number;
  eligiblePlayerIds: string[];
  isMain: boolean;
}

export interface ShowdownHandResult {
  playerId: string;
  holeCards: [Card, Card];
  handName: string;
  handDescription: string;
  bestFiveCards: Card[];
}

export interface PotPayout {
  potId: string;
  potAmount: number;
  winnerIds: string[];
  payouts: Record<string, number>;
}

export interface ShowdownResult {
  endedByFold: boolean;
  handResults: ShowdownHandResult[];
  potPayouts: PotPayout[];
  totalPayouts: Record<string, number>;
}

export interface TableConfig {
  variant: GameVariant;
  /** Allowed range: 5 to 9 seats for 'standard', 3 to 9 seats for 'short_deck' */
  maxPlayers: number;
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
  rebuyAmount: number;
}

export interface LastActionRecord {
  playerId: string;
  type: ActionType;
  amount: number;
  street: GamePhase;
}

export interface GameState {
  handNumber: number;
  phase: GamePhase;
  config: TableConfig;
  players: PlayerState[];
  dealerSeatIndex: number;
  smallBlindSeatIndex: number | null;
  bigBlindSeatIndex: number | null;
  activePlayerId: string | null;
  communityCards: Card[];
  /** Authoritative remaining deck; always stripped in sanitized snapshots. */
  deck: Card[];
  pots: Pot[];
  currentHighestBet: number;
  minRaiseIncrement: number;
  lastFullBet: number;
  lastAggressorId: string | null;
  lastAction: LastActionRecord | null;
  showdownResult: ShowdownResult | null;
}

/**
 * Redacted state safe to transmit from Host to a specific peer.
 * Never includes remaining deck cards or unauthorized opponents' hole cards.
 */
export type SanitizedGameState = Omit<GameState, 'deck'>;

export interface SeatSetupInput {
  id: string;
  name: string;
  seatIndex?: number;
  isBot?: boolean;
  botStyle?: BotStyle;
  stack?: number;
}

export interface CreateTableOptions {
  config?: Partial<TableConfig>;
  players?: SeatSetupInput[];
  fillBots?: boolean;
  botPrefix?: string;
}

export type Rng = () => number;
