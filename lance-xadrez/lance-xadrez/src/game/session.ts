import { Chess, type Move, type Square } from 'chess.js';
import type { Key, MoveMetadata } from '@lichess-org/chessground/types';
import { isAbort, LichessError, type LichessClient } from '../lichess/client';
import type {
  Account,
  GameFullEvent,
  GameStateEvent,
  GameStreamEvent,
  Side,
} from '../types';
import type { BoardView } from '../ui/board';
import type { GameUI } from '../ui/gameUI';
import { errorMessage, sleep, toast } from '../util';

export interface SessionDeps {
  client: LichessClient;
  me: Account;
  board: BoardView;
  ui: GameUI;
  /** Chamado uma única vez quando a sessão termina (fim da partida, erro fatal ou dispose). */
  onEnd(): void;
}

const toSide = (c: 'w' | 'b'): Side => (c === 'w' ? 'white' : 'black');
const OPPOSITE: Record<Side, Side> = { white: 'black', black: 'white' };
const SIDE_LABEL: Record<Side, string> = { white: 'Brancas', black: 'Pretas' };

function resultText(state: GameStateEvent, mine: Side): string {
  const winner = state.winner;
  const outcome = winner ? (winner === mine ? 'Você venceu. ' : 'Você perdeu. ') : '';
  switch (state.status) {
    case 'mate':
      return `${outcome}Xeque-mate.`;
    case 'resign':
      return winner ? `${outcome}${SIDE_LABEL[OPPOSITE[winner]]} abandonaram.` : 'Partida encerrada.';
    case 'timeout':
    case 'outoftime':
      return winner ? `${outcome}Tempo esgotado.` : 'Empate: tempo esgotado sem material para mate.';
    case 'stalemate':
      return 'Empate por afogamento.';
    case 'draw':
      return 'Empate.';
    case 'aborted':
    case 'noStart':
      return 'Partida abortada.';
    case 'cheat':
      return `${outcome}Partida encerrada por violação das regras do Lichess.`;
    default:
      return winner ? `${outcome}Partida encerrada.` : 'Partida encerrada.';
  }
}

/**
 * Uma partida em andamento. O chess.js é a fonte local da verdade das regras
 * (destinos legais, xeque, SAN); o servidor do Lichess é a fonte da verdade da partida
 * (lances confirmados, relógios, resultado).
 */
export class GameSession {
  private readonly abortCtl = new AbortController();
  private chess = new Chess();
  private uci: string[] = [];
  private san: string[] = [];
  private serverMoves: string[] = [];
  private lastMove: [Key, Key] | undefined;
  private initialFen: string | undefined;
  private myColor: Side = 'white';
  private ready = false;
  private finished = false;
  private endNotified = false;

  constructor(
    readonly gameId: string,
    private readonly d: SessionDeps,
  ) {}

  get ended(): boolean {
    return this.endNotified;
  }

  /** Mantém o stream da partida aberto, reconectando se a conexão cair. */
  async run(): Promise<void> {
    const { client, ui } = this.d;
    ui.bind({
      resign: () => void this.action(() => client.resign(this.gameId)),
      abort: () => void this.action(() => client.abort(this.gameId)),
      drawYes: () => void this.action(() => client.draw(this.gameId, 'yes')),
      drawNo: () => void this.action(() => client.draw(this.gameId, 'no')),
    });
    ui.setStatus('Conectando à partida…');

    try {
      while (!this.finished && !this.abortCtl.signal.aborted) {
        try {
          await client.streamGame(this.gameId, (e) => this.onEvent(e), this.abortCtl.signal);
        } catch (e) {
          if (isAbort(e)) return;
          if (e instanceof LichessError && (e.status === 401 || e.status === 403 || e.status === 404)) {
            toast(`Não foi possível acompanhar a partida: ${e.message}`);
            return;
          }
          toast('Conexão com a partida perdida. Reconectando…');
        }
        if (this.finished) return;
        await sleep(1500, this.abortCtl.signal);
      }
    } finally {
      this.notifyEnd();
    }
  }

  dispose(): void {
    this.abortCtl.abort();
    this.d.ui.bind(null);
    this.notifyEnd();
  }

  /** Chamado pelo tabuleiro: lance do usuário ou premove disparado pelo Chessground. */
  handleBoardMove(orig: Key, dest: Key, meta: MoveMetadata): void {
    if (!this.ready || this.finished) return;

    const piece = this.chess.get(orig as Square);
    const lastRank = dest.endsWith('8') || dest.endsWith('1');
    if (piece?.type !== 'p' || !lastRank) {
      this.commit(`${orig}${dest}`);
      return;
    }
    // Premove com promoção: promove automaticamente a dama.
    if (meta.premove) {
      this.commit(`${orig}${dest}q`);
      return;
    }
    this.d.board.askPromotion(
      this.myColor,
      (role) => this.commit(`${orig}${dest}${role}`),
      () => this.syncBoard(),
    );
  }

  // ---------------------------------------------------------------- eventos

  private onEvent(e: GameStreamEvent): void {
    switch (e.type) {
      case 'gameFull':
        this.onGameFull(e);
        break;
      case 'gameState':
        if (this.ready) this.onState(e, true);
        break;
      case 'opponentGone':
        if (!this.finished) {
          this.d.ui.setStatus(
            e.gone ? 'O adversário desconectou. Aguardando a volta dele…' : 'O adversário voltou.',
          );
        }
        break;
      case 'chatLine':
        break;
    }
  }

  private onGameFull(full: GameFullEvent): void {
    const { board, ui, me } = this.d;

    if (full.variant.key !== 'standard') {
      toast('Esta partida não é de xadrez padrão e não é suportada.');
      this.abortCtl.abort();
      return;
    }

    this.myColor = full.white.id === me.id ? 'white' : 'black';
    this.initialFen = full.initialFen && full.initialFen !== 'startpos' ? full.initialFen : undefined;

    ui.setPlayers(this.myColor, full.white, full.black);
    board.start(this.myColor, this.myColor);
    this.ready = true;
    this.onState(full.state, false);
  }

  private onState(state: GameStateEvent, animate: boolean): void {
    const { board, ui } = this.d;
    const server = state.moves ? state.moves.split(' ') : [];
    this.serverMoves = server;

    const inSync =
      server.length >= this.uci.length && this.uci.every((m, i) => m === server[i]);
    const extra = inSync ? server.slice(this.uci.length) : [];

    if (!inSync) {
      this.rebuild(server);
    } else {
      for (const m of extra) {
        if (!this.tryApply(m)) {
          this.rebuild(server);
          break;
        }
      }
      // Anima o lance do adversário quando chega exatamente um lance novo.
      if (animate && extra.length === 1 && this.lastMove) {
        board.animateMove(this.lastMove[0], this.lastMove[1]);
      }
    }

    this.syncBoard();
    ui.setMoves(this.san);

    const turn = toSide(this.chess.turn());
    const over = state.status !== 'started' && state.status !== 'created';
    const ply = this.uci.length;

    // O Lichess só começa a contar o tempo depois do primeiro lance de cada lado.
    ui.clocks.set(state.wtime ?? 0, state.btime ?? 0, !over && ply >= 2 ? turn : null);
    ui.setControls({
      running: !over,
      ply,
      opponentOffersDraw: this.myColor === 'white' ? !!state.bdraw : !!state.wdraw,
      iOfferedDraw: this.myColor === 'white' ? !!state.wdraw : !!state.bdraw,
    });

    if (over) {
      this.finish(state);
      return;
    }

    const check = this.chess.isCheck() ? ' Xeque!' : '';
    ui.setStatus(turn === this.myColor ? `Sua vez.${check}` : `Vez do adversário.${check}`);

    // Gatilho do premove: a posição já tem a vez e os destinos do usuário, então
    // o Chessground consegue validar e executar o premove (disparando `handleBoardMove`).
    if (turn === this.myColor) board.playPremove();
  }

  private finish(state: GameStateEvent): void {
    if (this.finished) return;
    this.finished = true;

    const { board, ui } = this.d;
    board.freeze();
    ui.clocks.freeze();
    ui.setPremoveHint(null);
    const text = resultText(state, this.myColor);
    ui.showResult(text);
    ui.setStatus(text);

    this.abortCtl.abort(); // encerra o stream; `run()` sai e chama notifyEnd()
  }

  // ------------------------------------------------------------ lances locais

  private commit(uci: string): void {
    if (!this.tryApply(uci)) {
      this.syncBoard();
      return;
    }
    this.syncBoard();
    this.d.ui.setMoves(this.san);
    this.d.ui.setStatus('Vez do adversário.');
    void this.sendMove(uci);
  }

  private async sendMove(uci: string): Promise<void> {
    try {
      await this.d.client.move(this.gameId, uci);
    } catch (e) {
      toast(`Lance recusado pelo Lichess: ${errorMessage(e)}`);
      this.rebuild(this.serverMoves);
      this.syncBoard();
      this.d.ui.setMoves(this.san);
    }
  }

  private tryApply(uci: string): Move | null {
    if (uci.length < 4) return null;
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length > 4 ? uci.slice(4, 5) : undefined;
    try {
      const move = this.chess.move({ from, to, promotion });
      this.uci.push(uci);
      this.san.push(move.san);
      this.lastMove = [from as Key, to as Key];
      return move;
    } catch {
      return null;
    }
  }

  private rebuild(moves: readonly string[]): void {
    this.chess = new Chess(this.initialFen);
    this.uci = [];
    this.san = [];
    this.lastMove = undefined;
    for (const m of moves) {
      if (!this.tryApply(m)) {
        console.error('Lance inesperado ao reconstruir a posição:', m);
        break;
      }
    }
  }

  private syncBoard(): void {
    const dests = new Map<Key, Key[]>();
    for (const m of this.chess.moves({ verbose: true })) {
      const from = m.from as Key;
      const list = dests.get(from) ?? [];
      list.push(m.to as Key);
      dests.set(from, list);
    }
    this.d.board.sync({
      fen: this.chess.fen(),
      turn: toSide(this.chess.turn()),
      inCheck: this.chess.isCheck(),
      lastMove: this.lastMove,
      dests,
    });
  }

  private async action(fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (e) {
      toast(errorMessage(e));
    }
  }

  private notifyEnd(): void {
    if (this.endNotified) return;
    this.endNotified = true;
    this.d.onEnd();
  }
}
