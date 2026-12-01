import type { PlayerInfo, Side } from '../types';
import { $ } from '../util';
import { ClockView } from './clock';

export interface GameActions {
  resign(): void;
  abort(): void;
  drawYes(): void;
  drawNo(): void;
}

export interface GameControls {
  running: boolean;
  ply: number;
  opponentOffersDraw: boolean;
  iOfferedDraw: boolean;
}

const OPPOSITE: Record<Side, Side> = { white: 'black', black: 'white' };

function playerName(p: PlayerInfo): string {
  const name = p.name ?? (p.aiLevel ? `Stockfish nível ${p.aiLevel}` : 'Anônimo');
  return p.title ? `${p.title} ${name}` : name;
}

function playerRating(p: PlayerInfo): string {
  return p.rating ? `${p.rating}${p.provisional ? '?' : ''}` : '';
}

/** Dono do DOM da área da partida: nomes, relógios, lances, status e botões de ação. */
export class GameUI {
  clocks: ClockView;

  private actions: GameActions | null = null;
  private readonly statusEl = $('game-status');
  private readonly hintEl = $('premove-hint');
  private readonly movesEl = $('moves');
  private readonly banner = $('result-banner');
  private readonly drawBtn = $<HTMLButtonElement>('draw-btn');
  private readonly drawNoBtn = $<HTMLButtonElement>('draw-no-btn');
  private readonly abortBtn = $<HTMLButtonElement>('abort-btn');
  private readonly resignBtn = $<HTMLButtonElement>('resign-btn');

  constructor() {
    this.clocks = new ClockView({ white: $('bottom-clock'), black: $('top-clock') });
    this.drawBtn.addEventListener('click', () => this.actions?.drawYes());
    this.drawNoBtn.addEventListener('click', () => this.actions?.drawNo());
    this.abortBtn.addEventListener('click', () => this.actions?.abort());
    this.resignBtn.addEventListener('click', () => {
      if (window.confirm('Abandonar a partida?')) this.actions?.resign();
    });
  }

  bind(actions: GameActions | null): void {
    this.actions = actions;
  }

  /** `mine` fica embaixo; o adversário em cima. */
  setPlayers(mine: Side, white: PlayerInfo, black: PlayerInfo): void {
    const players: Record<Side, PlayerInfo> = { white, black };
    const opp = OPPOSITE[mine];

    $('bottom-name').textContent = playerName(players[mine]);
    $('bottom-rating').textContent = playerRating(players[mine]);
    $('top-name').textContent = playerName(players[opp]);
    $('top-rating').textContent = playerRating(players[opp]);

    this.clocks.reset();
    this.clocks = new ClockView({ [mine]: $('bottom-clock'), [opp]: $('top-clock') } as Record<Side, HTMLElement>);
    this.showResult(null);
  }

  setStatus(text: string): void {
    this.statusEl.textContent = text;
  }

  setPremoveHint(text: string | null): void {
    this.hintEl.hidden = text === null;
    this.hintEl.textContent = text ?? '';
  }

  setMoves(san: readonly string[]): void {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < san.length; i += 2) {
      const no = document.createElement('span');
      no.className = 'move-no';
      no.textContent = `${i / 2 + 1}.`;
      frag.append(no, this.moveCell(san[i], i === san.length - 1));
      const black = san[i + 1];
      frag.append(black !== undefined ? this.moveCell(black, i + 1 === san.length - 1) : document.createElement('span'));
    }
    this.movesEl.replaceChildren(frag);
    this.movesEl.scrollTop = this.movesEl.scrollHeight;
  }

  private moveCell(san: string | undefined, current: boolean): HTMLElement {
    const cell = document.createElement('span');
    cell.className = current ? 'move current' : 'move';
    cell.textContent = san ?? '';
    return cell;
  }

  setControls(c: GameControls): void {
    const canDraw = c.running && c.ply >= 2;
    const pending = c.opponentOffersDraw || c.iOfferedDraw;

    this.abortBtn.hidden = !(c.running && c.ply < 2);
    this.resignBtn.hidden = !(c.running && c.ply >= 2);
    this.drawBtn.hidden = !canDraw || c.iOfferedDraw;
    this.drawBtn.textContent = c.opponentOffersDraw ? 'Aceitar empate' : 'Oferecer empate';
    this.drawNoBtn.hidden = !(canDraw && pending);
    this.drawNoBtn.textContent = c.opponentOffersDraw ? 'Recusar empate' : 'Cancelar oferta';
  }

  showResult(text: string | null): void {
    this.banner.hidden = text === null;
    this.banner.textContent = text ?? '';
  }

  /** Volta ao estado "sem partida". */
  reset(): void {
    this.bind(null);
    this.clocks.reset();
    this.setControls({ running: false, ply: 0, opponentOffersDraw: false, iOfferedDraw: false });
    this.setPremoveHint(null);
    this.setMoves([]);
    this.showResult(null);
    this.setStatus('Nenhuma partida em andamento.');
    for (const id of ['top-name', 'bottom-name']) $(id).textContent = '—';
    for (const id of ['top-rating', 'bottom-rating']) $(id).textContent = '';
  }
}
