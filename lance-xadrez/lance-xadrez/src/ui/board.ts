import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Color, Key, MoveMetadata, Role } from '@lichess-org/chessground/types';
import '@lichess-org/chessground/assets/chessground.base.css';

export interface BoardPosition {
  fen: string;
  /** De quem é a vez. */
  turn: Color;
  inCheck: boolean;
  lastMove?: [Key, Key];
  /** Destinos legais para o lado da vez (vindos do chess.js). */
  dests: Map<Key, Key[]>;
}

export interface BoardHandlers {
  /** Disparado por lances do usuário e por premoves executados (`meta.premove`). */
  onMove(orig: Key, dest: Key, meta: MoveMetadata): void;
  onPremoveSet(orig: Key, dest: Key): void;
  onPremoveUnset(): void;
}

export type PromotionRole = 'q' | 'r' | 'b' | 'n';

const PROMOTION_ROLES: ReadonlyArray<{ uci: PromotionRole; role: Role }> = [
  { uci: 'q', role: 'queen' },
  { uci: 'n', role: 'knight' },
  { uci: 'r', role: 'rook' },
  { uci: 'b', role: 'bishop' },
];

export class BoardView {
  private readonly cg: Api;
  private interactive: Color | undefined;

  constructor(
    host: HTMLElement,
    private readonly promotionEl: HTMLElement,
    handlers: BoardHandlers,
  ) {
    this.cg = Chessground(host, {
      orientation: 'white',
      coordinates: true,
      animation: { enabled: true, duration: 200 },
      highlight: { lastMove: true, check: true },
      draggable: { enabled: true, showGhost: true },
      selectable: { enabled: true },
      movable: {
        free: false,
        color: undefined,
        dests: new Map(),
        showDests: true,
        events: { after: (orig, dest, meta) => handlers.onMove(orig, dest, meta) },
      },
      premovable: {
        enabled: true,
        showDests: true,
        castle: true,
        events: {
          set: (orig, dest) => handlers.onPremoveSet(orig, dest),
          unset: () => handlers.onPremoveUnset(),
        },
      },
    });
  }

  /** Define orientação e lado controlado pelo usuário; reabilita a interação. */
  start(orientation: Color, mine: Color): void {
    this.interactive = mine;
    this.cg.set({ orientation, viewOnly: false, premovable: { enabled: true } });
  }

  /** Aplica o estado completo da posição (a FEN vem do chess.js, que é a fonte local da verdade). */
  sync(pos: BoardPosition): void {
    this.cg.set({
      fen: pos.fen,
      turnColor: pos.turn,
      check: pos.inCheck ? pos.turn : false,
      lastMove: pos.lastMove,
      movable: {
        color: this.interactive,
        // Só há destinos quando é a vez do usuário; fora dela, o Chessground cuida dos premoves.
        dests: pos.turn === this.interactive ? pos.dests : new Map(),
      },
    });
  }

  /** Anima o lance do adversário (trata roque e en passant) antes do `sync`. */
  animateMove(orig: Key, dest: Key): void {
    this.cg.move(orig, dest);
  }

  /**
   * Executa o premove registrado, se ainda for legal na nova posição.
   * Chame depois de `sync` para que os destinos legais já estejam atualizados.
   * O Chessground dispara `onMove` com `meta.premove === true`.
   */
  playPremove(): void {
    this.cg.playPremove();
  }

  cancelPremove(): void {
    this.cg.cancelPremove();
  }

  /** Congela o tabuleiro (fim de partida). */
  freeze(): void {
    this.cg.cancelPremove();
    this.hidePromotion();
    this.cg.set({ viewOnly: true, movable: { color: undefined, dests: new Map() } });
  }

  /** Mostra o seletor de promoção; `onCancel` deve restaurar a posição. */
  askPromotion(
    color: Color,
    onPick: (role: PromotionRole) => void,
    onCancel: () => void,
  ): void {
    this.promotionEl.replaceChildren();

    const backdrop = document.createElement('div');
    backdrop.className = 'promotion-backdrop';
    backdrop.addEventListener('click', () => {
      this.hidePromotion();
      onCancel();
    });

    const box = document.createElement('div');
    box.className = 'promotion-box';
    for (const { uci, role } of PROMOTION_ROLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promotion-choice';
      btn.setAttribute('aria-label', role);
      // O CSS dos conjuntos de peças também casa `piece.<role>.<color>` fora do .cg-wrap.
      const piece = document.createElement('piece');
      piece.className = `${role} ${color}`;
      btn.append(piece);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.hidePromotion();
        onPick(uci);
      });
      box.append(btn);
    }

    this.promotionEl.append(backdrop, box);
    this.promotionEl.hidden = false;
  }

  hidePromotion(): void {
    this.promotionEl.hidden = true;
    this.promotionEl.replaceChildren();
  }
}
