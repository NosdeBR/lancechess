/** Tipos mínimos da API do Lichess usados pelo app (somente xadrez padrão). */

export type Side = 'white' | 'black';

export interface Account {
  id: string;
  username: string;
  title?: string;
}

export interface PlayerInfo {
  id?: string;
  name?: string;
  title?: string | null;
  rating?: number;
  provisional?: boolean;
  aiLevel?: number;
}

export type GameStatus =
  | 'created'
  | 'started'
  | 'aborted'
  | 'mate'
  | 'resign'
  | 'stalemate'
  | 'timeout'
  | 'draw'
  | 'outoftime'
  | 'cheat'
  | 'noStart'
  | 'unknownFinish'
  | 'variantEnd';

export interface GameStateEvent {
  type: 'gameState';
  /** Lances em UCI separados por espaço, ex.: "e2e4 e7e5 g1f3" */
  moves: string;
  wtime: number;
  btime: number;
  winc: number;
  binc: number;
  status: GameStatus;
  winner?: Side;
  wdraw?: boolean;
  bdraw?: boolean;
}

export interface GameFullEvent {
  type: 'gameFull';
  id: string;
  variant: { key: string; name: string };
  speed: string;
  rated: boolean;
  white: PlayerInfo;
  black: PlayerInfo;
  initialFen: string;
  clock?: { initial: number; increment: number } | null;
  state: GameStateEvent;
}

export interface ChatLineEvent {
  type: 'chatLine';
  username: string;
  text: string;
  room: string;
}

export interface OpponentGoneEvent {
  type: 'opponentGone';
  gone: boolean;
  claimWinInSeconds?: number;
}

export type GameStreamEvent = GameFullEvent | GameStateEvent | ChatLineEvent | OpponentGoneEvent;

export interface GameStartEvent {
  type: 'gameStart';
  game: { gameId?: string; id?: string; fullId: string; color: Side };
}

export interface OtherAccountEvent {
  type: 'gameFinish' | 'challenge' | 'challengeCanceled' | 'challengeDeclined';
}

export type AccountEvent = GameStartEvent | OtherAccountEvent;

export interface SeekParams {
  /** Minutos iniciais (aceita frações: 0.25, 0.5, 0.75). */
  minutes: number;
  /** Incremento em segundos. */
  increment: number;
  rated: boolean;
  /** Faixa absoluta de rating, ex.: "1500-1900". */
  ratingRange?: string;
}
